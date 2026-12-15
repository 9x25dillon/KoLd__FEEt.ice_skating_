"""`edgework-video preflight` — pre-annotation fidelity-gate readiness checker.

Evaluates either an already-ingested take directory (`manifest.json` +
`probe/frames.json`) or a raw video file (via `ffprobe`, never copying or
mutating the source video) against the fidelity-gate rules for any requested
subset of observables (`O1`..`O7`), reporting a plain-English `ready`,
`caution`, or `blocked` verdict BEFORE an operator spends time annotating.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Mapping, Sequence

from . import EXIT_BACKEND_FAILURE, EXIT_INVALID_INPUT, EdgeworkVideoError
from .intake import _build_frames_doc, _extract_rotation_deg, _run_ffprobe, verify_take
from .metrics import ALL_OBSERVABLES, O5_AIR_TIME_BAND_S
from .pose2d import MIN_WINDOW_SEC

O1_SPEC_MIN_SEC = 2.0 + MIN_WINDOW_SEC        # 2 s settle + 1 s steady window
O1_ASSISTED_MIN_SEC = 5.0 + MIN_WINDOW_SEC    # 5 s settle + 1 s steady window
O6_RECOMMENDED_MIN_SEC = 1.5                  # enough time for open + tucked passes
ICE_PLANE_OBSERVABLES = frozenset({"O2", "O3", "O4", "O7"})


def _is_finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def _check_pts_monotonic(frames: Sequence[Mapping[str, Any]]) -> tuple[bool, float]:
    """Return `(is_strictly_monotonic, duration_sec)` from a probed frame list."""
    if len(frames) < 2:
        return False, 0.0
    prev_t: float | None = None
    first_t: float | None = None
    last_t: float | None = None
    for fr in frames:
        t = fr.get("tSec")
        if not _is_finite(t):
            return False, 0.0
        tf = float(t)
        if first_t is None:
            first_t = tf
        if prev_t is not None and tf <= prev_t:
            return False, 0.0
        prev_t = tf
        last_t = tf
    return True, round((last_t or 0.0) - (first_t or 0.0), 6)


def evaluate_preflight(
    *,
    frames_doc: Mapping[str, Any],
    observables: Sequence[str],
    playback: str = "live",
    rotation_deg: int = 0,
    interlaced: bool = False,
    has_calibration: bool = False,
    source_label: str = "clip",
) -> dict[str, Any]:
    """Evaluate fidelity-gate readiness for each requested observable from probed timeline metadata."""
    if not observables:
        raise EdgeworkVideoError("Preflight requires at least one observable (O1..O7).", EXIT_INVALID_INPUT)
    for obs in observables:
        if obs not in ALL_OBSERVABLES:
            raise EdgeworkVideoError(
                f"Unknown observable '{obs}' (expected subset of {', '.join(ALL_OBSERVABLES)}).",
                EXIT_INVALID_INPUT,
            )

    frames = frames_doc.get("frames") or []
    frame_count = len(frames)
    monotonic, duration_s = _check_pts_monotonic(frames)
    vfr = bool(frames_doc.get("vfr"))
    is_interlaced = bool(interlaced or frames_doc.get("interlaced"))
    nominal_fps_raw = frames_doc.get("nominalFps")
    fps = float(nominal_fps_raw) if _is_finite(nominal_fps_raw) and float(nominal_fps_raw) > 0 else 0.0
    med_dt_raw = frames_doc.get("medianDurationSec")
    step_s = float(med_dt_raw) if _is_finite(med_dt_raw) and float(med_dt_raw) > 0 else (1.0 / fps if fps > 0 else 0.0)

    global_blockers: list[str] = []
    global_cautions: list[str] = []
    if frame_count < 2:
        global_blockers.append(f"Clip has fewer than 2 frames ({frame_count}).")
    if not monotonic:
        global_blockers.append("Frame PTS timestamps are not strictly increasing.")
    if is_interlaced:
        global_cautions.append("Stream is interlaced; fields are not split and timing resolution is degraded.")
    if rotation_deg % 360 != 0:
        global_cautions.append(
            f"Container rotation tag is {rotation_deg} deg; annotate 2D keypoints in displayed post-rotation pixels."
        )

    per_obs: dict[str, dict[str, Any]] = {}
    rank = {"ready": 0, "caution": 1, "blocked": 2}
    worst_verdict = "ready"

    for obs in observables:
        blockers = list(global_blockers)
        cautions = list(global_cautions)
        notes: list[str] = []

        if obs == "O1":
            if playback != "live":
                blockers.append(f"playback='{playback}' blocks O1 steady-window timing (requires live).")
            if vfr:
                blockers.append("Variable frame rate (vfr=true) is not supported for O1 steady-window evidence.")
            if duration_s < O1_SPEC_MIN_SEC:
                blockers.append(
                    f"Clip duration {duration_s:.2f}s is shorter than O1 minimum {O1_SPEC_MIN_SEC:.1f}s "
                    "(2.0s settle + 1.0s steady carve)."
                )
            elif duration_s < O1_ASSISTED_MIN_SEC:
                cautions.append(
                    f"Clip duration {duration_s:.2f}s fits 2.0s spec settle (>=3.0s) but is too short for "
                    f"5.0s assisted/responsive settle (>={O1_ASSISTED_MIN_SEC:.1f}s)."
                )
            notes.append("No rink homography required; keep camera within 10 deg of perpendicular to the carve.")

        elif obs == "O5":
            if playback != "live":
                cautions.append(
                    f"playback='{playback}' blocks O5 air_time_s (real-time required), "
                    "though O5 revolutions_turned can still be annotated."
                )
            if vfr:
                cautions.append("Variable frame rate (vfr=true) degrades uniform frame-step air_time_s.")
            if step_s > 0:
                res_half = 2.0 * step_s
                if res_half > O5_AIR_TIME_BAND_S:
                    cautions.append(
                        f"Frame rate ({fps:.2f} fps) yields +/-1-frame boundary resolution um={res_half:.4f}s > "
                        f"O5 +/-{O5_AIR_TIME_BAND_S:.2f}s band (observed but promotable=False; >=60 fps recommended)."
                    )
            notes.append("No rink homography required; needs two independent annotators agreeing within 1 frame.")

        elif obs == "O6":
            if playback != "live":
                if playback in {"mixed", "unknown"}:
                    blockers.append(f"playback='{playback}' blocks all O6 metrics including pull_in_ratio.")
                else:
                    cautions.append(
                        f"playback='{playback}' blocks spin_rate_rps and spin_decay_per_s, "
                        "while pull_in_ratio may remain available if speed is constant across open/tucked windows."
                    )
            if vfr:
                cautions.append("Variable frame rate (vfr=true) may distort constant-step spin timing.")
            if duration_s < O6_RECOMMENDED_MIN_SEC:
                cautions.append(
                    f"Clip duration {duration_s:.2f}s is short (<{O6_RECOMMENDED_MIN_SEC:.1f}s) for open + tucked revolutions."
                )
            notes.append("No rink homography required; confirm fixed camera and whole-body visibility across open/tucked phases.")

        elif obs in ICE_PLANE_OBSERVABLES:
            if obs != "O2" and playback != "live":
                blockers.append(f"playback='{playback}' blocks {obs} timing metrics (requires live).")
            if obs == "O3" and vfr:
                blockers.append("Variable frame rate (vfr=true) blocks O3 twizzle/turn timing.")
            elif vfr:
                cautions.append(f"Variable frame rate (vfr=true) may degrade {obs} velocity derivatives.")
            if not has_calibration:
                cautions.append(
                    f"{obs} requires a surveyed ice-plane homography (`edgework-video calibrate`, holdoutRmseM <= 0.10m)."
                )
            notes.append(f"Requires two annotators picking blade_contact (and cusp for O3) on a fixed calibrated view.")

        if blockers:
            verdict = "blocked"
        elif cautions:
            verdict = "caution"
        else:
            verdict = "ready"
        if rank[verdict] > rank[worst_verdict]:
            worst_verdict = verdict

        per_obs[obs] = {
            "verdict": verdict,
            "blockers": blockers,
            "cautions": cautions,
            "notes": notes,
        }

    return {
        "schema": "edgework-preflight/1",
        "source": source_label,
        "overallVerdict": worst_verdict,
        "stream": {
            "frameCount": frame_count,
            "durationSec": duration_s,
            "nominalFps": round(fps, 4),
            "medianStepSec": round(step_s, 6),
            "vfr": vfr,
            "interlaced": is_interlaced,
            "rotationDeg": int(rotation_deg),
            "playback": playback,
            "ptsMonotonic": monotonic,
            "hasCalibration": bool(has_calibration),
        },
        "observables": per_obs,
    }


def run_preflight(
    target: Path,
    *,
    observables: Sequence[str],
    playback: str = "live",
    shot_id: str = "S01",
    ffprobe_bin: str = "ffprobe",
) -> dict[str, Any]:
    """Run fidelity-gate preflight on either an ingested take directory or a raw video file."""
    if not target.exists():
        raise EdgeworkVideoError(f"Preflight target not found: {target}", EXIT_INVALID_INPUT)

    if target.is_dir():
        verify_take(target)
        manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
        frames_doc = json.loads((target / "probe/frames.json").read_text(encoding="utf-8"))
        video_meta = manifest.get("video") or {}
        calib_path = target / "shots" / shot_id / "calibration.json"
        has_calib = False
        if calib_path.is_file():
            try:
                calib_doc = json.loads(calib_path.read_text(encoding="utf-8"))
                has_calib = bool(calib_doc.get("accepted"))
            except (OSError, ValueError):
                has_calib = False
        return evaluate_preflight(
            frames_doc=frames_doc,
            observables=observables,
            playback=str(manifest.get("playback", playback)),
            rotation_deg=int(video_meta.get("rotationDeg", 0)),
            interlaced=bool(video_meta.get("interlaced", False)),
            has_calibration=has_calib,
            source_label=str(target.name),
        )

    # Raw video path: probe in-memory only (source video is never copied or modified).
    raw_probe = _run_ffprobe(target, ffprobe_bin)
    streams = raw_probe.get("streams") or []
    if not streams or not isinstance(streams[0], dict):
        raise EdgeworkVideoError("No video stream found by ffprobe.", EXIT_BACKEND_FAILURE)
    video_stream = streams[0]
    frames_doc = _build_frames_doc(video_stream, raw_probe.get("frames") or [], "0" * 64)
    return evaluate_preflight(
        frames_doc=frames_doc,
        observables=observables,
        playback=playback,
        rotation_deg=int(round(_extract_rotation_deg(video_stream))),
        interlaced=bool(frames_doc.get("interlaced", False)),
        has_calibration=False,
        source_label=str(target.name),
    )
