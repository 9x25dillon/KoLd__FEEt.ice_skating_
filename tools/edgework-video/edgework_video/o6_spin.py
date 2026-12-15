"""Draft-only O6 upright spin `rev_pass` pre-annotator from 2D pose skeletons.

Pure Python standard-library helper for `edgework-video o6-draft`. Reads
`edgework-pose2d/1` or COCO-17 2D skeleton JSON (such as output from
`bioes-track`), tracks the signed horizontal shoulder projection `dx(t)` after
camera-roll removal, detects full-revolution zero-crossings with hysteresis,
and splits `open` vs. `tucked` phases strictly from revolution-period speedup
(never from wrist spread, honoring `docs/fidelity-gate.md` §4.3 O6).

Evidence-lane safety boundary:
- Output is strictly `status: "draft-unreviewed"` and `promotable: false`.
- Refuses writing inside any git worktree or directly into an `annotations/`
  directory. A human reviewer must inspect and verify every `rev_pass` frame
  visually before importing with `edgework-video annotate`.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import statistics
from typing import Any, Mapping, Sequence

from . import EdgeworkVideoError
from .bioes import (
    COCO_LEFT_ANKLE,
    COCO_LEFT_HIP,
    COCO_LEFT_SHOULDER,
    COCO_RIGHT_ANKLE,
    COCO_RIGHT_HIP,
    COCO_RIGHT_SHOULDER,
    _atomic_write_bytes,
    _check_safe_output_path,
    _format_events_csv,
    _invalid,
    _is_finite_number,
    _rotate_to_world_up,
)
from .intake import _deterministic_json_bytes

O6_DRAFT_SCHEMA = "edgework-o6-draft/1"
O6_DRAFT_NOTE_MARKER = "draft:edgework-o6-spin;unreviewed;verify-visually"


def _extract_shoulder_series(pose_doc: Mapping[str, Any]) -> tuple[list[int], list[float], float, str]:
    """Return `(frame_indices, normalized_shoulder_dx, median_body_height_px, format_id)`."""
    frames = pose_doc.get("frames")
    if not isinstance(frames, list) or not frames:
        raise _invalid("Pose JSON must contain a non-empty 'frames' list.")

    roll_deg = 0.0
    view = pose_doc.get("view")
    if isinstance(view, Mapping) and _is_finite_number(view.get("cameraRollDeg")):
        roll_deg = float(view["cameraRollDeg"])

    schema = pose_doc.get("schema")
    by_index: dict[int, tuple[float, float]] = {}

    if schema == "edgework-pose2d/1" or (isinstance(frames[0], Mapping) and "bladeContact" in frames[0]):
        fmt = "edgework-pose2d/1"
        for i, fr in enumerate(frames):
            if not isinstance(fr, Mapping):
                raise _invalid(f"Frame entry {i} must be an object.")
            f_idx = fr.get("frameIndex")
            if not isinstance(f_idx, int) or isinstance(f_idx, bool) or f_idx < 0:
                raise _invalid(f"Frame entry {i} has invalid frameIndex.")
            if f_idx in by_index:
                raise _invalid(f"Duplicate frameIndex {f_idx} in pose2d input.")
            pts = {}
            for key in ("bladeContact", "hipL", "hipR", "shoulderL", "shoulderR"):
                raw = fr.get(key)
                if not isinstance(raw, list) or len(raw) != 2 or not all(_is_finite_number(v) for v in raw):
                    raise _invalid(f"Frame {f_idx}: invalid '{key}' coordinates.")
                pts[key] = _rotate_to_world_up(float(raw[0]), float(raw[1]), roll_deg)
            dx = pts["shoulderR"][0] - pts["shoulderL"][0]
            mid_y = (pts["hipL"][1] + pts["hipR"][1] + pts["shoulderL"][1] + pts["shoulderR"][1]) / 4.0
            body_h = abs(mid_y - pts["bladeContact"][1])
            by_index[f_idx] = (dx, body_h)
    else:
        fmt = "coco-17"
        for i, fr in enumerate(frames):
            if not isinstance(fr, Mapping):
                raise _invalid(f"Frame entry {i} must be an object.")
            f_idx = fr.get("frameIndex", i)
            if not isinstance(f_idx, int) or isinstance(f_idx, bool) or f_idx < 0:
                raise _invalid(f"Frame entry {i} has invalid frameIndex.")
            if f_idx in by_index:
                raise _invalid(f"Duplicate frameIndex {f_idx} in skeleton input.")
            kps = fr.get("keypoints")
            if not isinstance(kps, list) or len(kps) < 17:
                raise _invalid(f"Frame {f_idx}: COCO-17 input requires at least 17 keypoints.")
            world: dict[int, tuple[float, float]] = {}
            for j in (
                COCO_LEFT_SHOULDER,
                COCO_RIGHT_SHOULDER,
                COCO_LEFT_HIP,
                COCO_RIGHT_HIP,
                COCO_LEFT_ANKLE,
                COCO_RIGHT_ANKLE,
            ):
                pt = kps[j]
                if not isinstance(pt, list) or len(pt) < 2 or not (_is_finite_number(pt[0]) and _is_finite_number(pt[1])):
                    raise _invalid(f"Frame {f_idx}: invalid COCO keypoint {j}.")
                world[j] = _rotate_to_world_up(float(pt[0]), float(pt[1]), roll_deg)
            dx = world[COCO_RIGHT_SHOULDER][0] - world[COCO_LEFT_SHOULDER][0]
            blade_y = min(world[COCO_LEFT_ANKLE][1], world[COCO_RIGHT_ANKLE][1])
            mid_y = (
                world[COCO_LEFT_HIP][1]
                + world[COCO_RIGHT_HIP][1]
                + world[COCO_LEFT_SHOULDER][1]
                + world[COCO_RIGHT_SHOULDER][1]
            ) / 4.0
            by_index[f_idx] = (dx, abs(mid_y - blade_y))

    sorted_indices = sorted(by_index)
    for a, b in zip(sorted_indices, sorted_indices[1:]):
        if b != a + 1:
            raise _invalid(
                f"Pose frames must be contiguous for O6 spin pre-annotation (gap between {a} and {b})."
            )
    heights = [by_index[idx][1] for idx in sorted_indices if by_index[idx][1] > 1e-6]
    if not heights:
        raise _invalid("Degenerate pose geometry: zero blade-to-body height across all frames.")
    median_h = statistics.median(heights)
    norm_dx = [by_index[idx][0] / median_h for idx in sorted_indices]
    return sorted_indices, norm_dx, median_h, fmt


def _detect_spin_passes(
    frame_indices: Sequence[int],
    signal: Sequence[float],
    *,
    fps: float,
    min_amp_norm: float,
    min_rev_sec: float,
    max_rev_sec: float,
) -> list[int]:
    """Detect full-revolution positive-going zero-crossings with two-sided hysteresis.

    A crossing is accepted only after the signal has visited `<= -min_amp_norm`
    (facing away) and subsequently rises through `0` toward `>= +min_amp_norm`
    (facing forward), preventing jitter or a steady carve from triggering passes.
    """
    n = len(signal)
    if n < 4:
        return []

    raw_crossings: list[tuple[int, float]] = []
    # State tracks whether we have seen a clear negative excursion since last crossing.
    saw_negative = False
    last_crossing_idx: int | None = None
    pending_crossing: tuple[int, float] | None = None

    for i in range(n):
        val = signal[i]
        if val <= -min_amp_norm:
            saw_negative = True
        if pending_crossing is not None and val >= min_amp_norm:
            c_idx, c_frac = pending_crossing
            if last_crossing_idx is None:
                raw_crossings.append((c_idx, c_frac))
                last_crossing_idx = c_idx
            else:
                dt = (c_frac - raw_crossings[-1][1]) / fps
                if dt >= min_rev_sec:
                    raw_crossings.append((c_idx, c_frac))
                    last_crossing_idx = c_idx
            pending_crossing = None
            saw_negative = False

        if i + 1 < n and saw_negative and val <= 0.0 < signal[i + 1]:
            denom = signal[i + 1] - val
            frac = i + (-val / denom) if denom > 1e-12 else float(i)
            nearest = int(round(frac))
            nearest = max(0, min(n - 1, nearest))
            pending_crossing = (nearest, frac)

    # Filter out isolated passes whose nearest neighbor gap exceeds max_rev_sec.
    if len(raw_crossings) < 2:
        return []
    kept: list[int] = []
    for k, (rel_idx, frac_idx) in enumerate(raw_crossings):
        prev_ok = k > 0 and ((frac_idx - raw_crossings[k - 1][1]) / fps) <= max_rev_sec
        next_ok = (k + 1 < len(raw_crossings)) and ((raw_crossings[k + 1][1] - frac_idx) / fps) <= max_rev_sec
        if prev_ok or next_ok:
            kept.append(frame_indices[rel_idx])
    return kept


def _segment_open_tucked(
    pass_frames: Sequence[int],
    *,
    fps: float,
    pull_in_min_ratio: float,
) -> tuple[list[tuple[int, str]], dict[str, Any]]:
    """Classify passes into `open` / `tucked` (if clear pull-in speedup) or `spin`.

    Strictly uses revolution-period angular speed (`omega_tucked / omega_open`),
    never wrist spread. Requires >=2 intervals (>=3 passes) in total; a split
    requires >=1 full revolution in open and >=1 full revolution in tucked
    (>=2 passes each) with `ratio >= pull_in_min_ratio`.
    """
    if len(pass_frames) < 2:
        return [(f, "spin") for f in pass_frames], {"mode": "insufficient"}

    inst_rates = [
        fps / (b - a)
        for a, b in zip(pass_frames, pass_frames[1:])
        if b > a
    ]
    n_intervals = len(inst_rates)
    if n_intervals < 3:
        return [(f, "spin") for f in pass_frames], {
            "mode": "constant-phase",
            "phase": "spin",
            "meanRateRps": round(statistics.mean(inst_rates), 5) if inst_rates else None,
        }

    # Search split index `k` (pass_frames[0..k] = open, pass_frames[k+1..] = tucked,
    # leaving one transition interval between open and tucked when n_intervals >= 4,
    # or contiguous split at k when n_intervals == 3).
    best_split: tuple[float, int, int, float, float] | None = None
    for open_end in range(1, len(pass_frames) - 2):
        for tucked_start in (open_end + 1, open_end + 2):
            if tucked_start >= len(pass_frames) - 1:
                continue
            open_revs = open_end
            tucked_revs = (len(pass_frames) - 1) - tucked_start
            if open_revs < 1 or tucked_revs < 1:
                continue
            dt_open = (pass_frames[open_end] - pass_frames[0]) / fps
            dt_tucked = (pass_frames[-1] - pass_frames[tucked_start]) / fps
            if dt_open <= 0 or dt_tucked <= 0:
                continue
            w_open = open_revs / dt_open
            w_tucked = tucked_revs / dt_tucked
            ratio = w_tucked / w_open
            if ratio < pull_in_min_ratio:
                continue
            # Score balances high ratio with low within-phase variance (step-change fit).
            open_rs = inst_rates[:open_end]
            tucked_rs = inst_rates[tucked_start:]
            sse = sum((r - w_open) ** 2 for r in open_rs) + sum((r - w_tucked) ** 2 for r in tucked_rs)
            score = ratio - 0.35 * sse
            if best_split is None or score > best_split[0]:
                best_split = (score, open_end, tucked_start, w_open, w_tucked)

    if best_split is None:
        dt_all = (pass_frames[-1] - pass_frames[0]) / fps
        return [(f, "spin") for f in pass_frames], {
            "mode": "constant-phase",
            "phase": "spin",
            "meanRateRps": round((len(pass_frames) - 1) / dt_all, 5),
        }

    _, open_end, tucked_start, w_open, w_tucked = best_split
    labeled: list[tuple[int, str]] = []
    for idx, f in enumerate(pass_frames):
        if idx <= open_end:
            labeled.append((f, "open"))
        elif idx >= tucked_start:
            labeled.append((f, "tucked"))
        else:
            # Transition pass sits between open and tucked windows; omit phase or tag transition.
            labeled.append((f, "spin"))
    return labeled, {
        "mode": "open-tucked-split",
        "openRateRps": round(w_open, 5),
        "tuckedRateRps": round(w_tucked, 5),
        "pullInRatio": round(w_tucked / w_open, 5),
        "openPasses": list(pass_frames[: open_end + 1]),
        "tuckedPasses": list(pass_frames[tucked_start:]),
    }


def preannotate_spin_from_pose2d(
    pose_doc: Mapping[str, Any],
    *,
    fps: float = 30.0,
    min_amp_norm: float = 0.08,
    min_rev_sec: float = 0.12,
    max_rev_sec: float = 1.50,
    pull_in_min_ratio: float = 1.25,
) -> dict[str, Any]:
    """Generate a **draft-only** O6 `rev_pass` pre-annotation from 2D shoulder rotation.

    All outputs are strictly `status: "draft-unreviewed"` and `promotable: False`.
    """
    if not _is_finite_number(fps) or float(fps) <= 0:
        raise _invalid("fps must be a positive finite number.")
    if not _is_finite_number(min_amp_norm) or float(min_amp_norm) <= 0:
        raise _invalid("min_amp_norm must be a positive finite number.")
    if not _is_finite_number(min_rev_sec) or float(min_rev_sec) <= 0:
        raise _invalid("min_rev_sec must be a positive finite number.")
    if not _is_finite_number(max_rev_sec) or float(max_rev_sec) <= float(min_rev_sec):
        raise _invalid("max_rev_sec must be greater than min_rev_sec.")
    if not _is_finite_number(pull_in_min_ratio) or float(pull_in_min_ratio) <= 1.0:
        raise _invalid("pull_in_min_ratio must be > 1.0.")

    fps_f = float(fps)
    frame_indices, norm_dx, median_h, fmt = _extract_shoulder_series(pose_doc)
    pass_frames = _detect_spin_passes(
        frame_indices,
        norm_dx,
        fps=fps_f,
        min_amp_norm=float(min_amp_norm),
        min_rev_sec=float(min_rev_sec),
        max_rev_sec=float(max_rev_sec),
    )
    labeled, seg_info = _segment_open_tucked(
        pass_frames,
        fps=fps_f,
        pull_in_min_ratio=float(pull_in_min_ratio),
    )

    intervals: list[dict[str, Any]] = []
    for k, (f0, f1) in enumerate(zip(pass_frames, pass_frames[1:]), start=1):
        dt = (f1 - f0) / fps_f
        intervals.append({
            "revolution": k,
            "startFrame": f0,
            "endFrame": f1,
            "midFrame": round(0.5 * (f0 + f1), 2),
            "periodSec": round(dt, 6),
            "rateRps": round(1.0 / dt, 5) if dt > 0 else None,
        })

    draft_events: list[dict[str, Any]] = []
    for idx, (frame_idx, phase) in enumerate(labeled, start=1):
        draft_events.append({
            "event": "rev_pass",
            "frame_index": frame_idx,
            "phase": phase,
            "value": str(idx),
            "note": f"{O6_DRAFT_NOTE_MARKER};landmark=shoulder-cross-pos",
        })

    return {
        "schema": O6_DRAFT_SCHEMA,
        "status": "draft-unreviewed",
        "promotable": False,
        "warning": (
            "Automated O6 spin draft pre-annotation for human inspection only; "
            "never fidelity-gate evidence. Confirm fixed camera, no cuts/slow-mo, "
            "and verify every rev_pass frame visually before `edgework-video annotate`."
        ),
        "inputFormat": fmt,
        "fps": fps_f,
        "frameStart": frame_indices[0],
        "frameEnd": frame_indices[-1],
        "frameIndices": frame_indices,
        "shoulderDxNorm": [round(v, 4) for v in norm_dx],
        "medianBodyHeightPx": round(median_h, 4),
        "passFrames": pass_frames,
        "intervals": intervals,
        "segmentation": seg_info,
        "parameters": {
            "minAmpNorm": float(min_amp_norm),
            "minRevSec": float(min_rev_sec),
            "maxRevSec": float(max_rev_sec),
            "pullInMinRatio": float(pull_in_min_ratio),
        },
        "draftEvents": draft_events,
    }


def run_o6_draft(
    pose_path: Path,
    out_csv: Path,
    *,
    fps: float = 30.0,
    min_amp_norm: float = 0.08,
    min_rev_sec: float = 0.12,
    max_rev_sec: float = 1.50,
    pull_in_min_ratio: float = 1.25,
    draft_json_out: Path | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """CLI handler for `edgework-video o6-draft` (strictly draft-only output)."""
    if not pose_path.is_file():
        raise _invalid(f"Pose JSON not found: {pose_path}")
    _check_safe_output_path(out_csv, allow_annotations_dir=False)
    if draft_json_out is not None:
        _check_safe_output_path(draft_json_out, allow_annotations_dir=False)
    try:
        pose_doc = json.loads(pose_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise _invalid(f"Cannot read pose JSON {pose_path.name}: {exc}") from exc

    draft = preannotate_spin_from_pose2d(
        pose_doc,
        fps=fps,
        min_amp_norm=min_amp_norm,
        min_rev_sec=min_rev_sec,
        max_rev_sec=max_rev_sec,
        pull_in_min_ratio=pull_in_min_ratio,
    )
    _atomic_write_bytes(out_csv, _format_events_csv(draft["draftEvents"]), replace=replace)
    if draft_json_out is not None:
        _atomic_write_bytes(draft_json_out, _deterministic_json_bytes(draft), replace=replace)

    summary: dict[str, Any] = {
        "status": draft["status"],
        "promotable": False,
        "draftCsv": str(out_csv),
        "passCount": len(draft["passFrames"]),
        "segmentation": draft["segmentation"],
        "warning": draft["warning"],
    }
    if draft_json_out is not None:
        summary["draftJson"] = str(draft_json_out)
    return summary
