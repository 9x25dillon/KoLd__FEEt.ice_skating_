"""edgework-video's writer profile over the canonical `edgework-wireframe/1` reader.

The owner's call (2026-11-27): `tools/video-pose/reader.py` is the canonical Python reader, the
line-for-line twin of `tools/ice-lab/game/motion/wireframe.ts`. This module no longer translates
frames itself: `translate_wireframe` hands the sequence to `reader.translate_wireframe_frames`
and keeps only what the edgework-export/1 profile adds on top:
  - the writer-profile validation (`schemas.validate_wireframe_export`) and its exit codes;
  - the cosmetic-mask rule (`arms-head`, or `full` for a showcase Track; `upper-body` refused);
  - deterministic rounding (directions 6 dp, pelvis 5 dp, twist 3 dp) and the Clip + Track + QA
    documents, with per-frame flags (basis, lrSwap, dropped, rejected + reason).
The six Blueprint §3.3 reader corrections (strict confidence, mirroring, heading continuity and
L/R swap, degenerate hold, cosmetic mask, pelvis retargeting) live in the reader, once.
`tools/wireframe-parity` and `tools/ice-lab/test/wireframe-crosslang.test.ts` hold all three
readers' outputs together. Stdlib only: the reader is loaded without video-pose's package
`__init__`, which imports numpy for the extraction side.
"""

from __future__ import annotations

import datetime as _dt
import importlib
import json
import math
import os
from pathlib import Path
import statistics
import sys
import time
import types
from typing import Any

from . import EXIT_INVALID_INPUT, EdgeworkVideoError
from .intake import _deterministic_json_bytes, sha256_bytes
from .schemas import validate_wireframe_export

Vec3 = tuple[float, float, float]

DEFAULT_RIG = {
    "thigh": 0.4105,
    "shin": 0.3755,
    "ankleHeight": 0.105,
}
DEFAULT_LEG_LENGTH = DEFAULT_RIG["thigh"] + DEFAULT_RIG["shin"]  # 0.786 m

ARMS_HEAD_SEGMENTS = frozenset({"upperArmL", "forearmL", "upperArmR", "forearmR", "head"})
FULL_SEGMENTS = (
    "trunk", "head", "upperArmL", "forearmL", "upperArmR", "forearmR",
    "thighL", "shinL", "footL", "thighR", "shinR", "footR",
)
VALID_MASKS = frozenset({"arms-head", "full"})

# For the QA's source leg length only (the reader does the retargeting).
SEGMENT_JOINTS: tuple[tuple[str, str, str], ...] = (
    ("thighL", "hipL", "kneeL"),
    ("shinL", "kneeL", "ankleL"),
    ("thighR", "hipR", "kneeR"),
    ("shinR", "kneeR", "ankleR"),
)

_VIDEO_POSE = Path(__file__).resolve().parents[2] / "video-pose"
_READER_PACKAGE = "edgework_video._video_pose"


def canonical_reader() -> types.ModuleType:
    """`tools/video-pose/reader.py`, imported as `edgework_video._video_pose.reader`.

    A bare package object stands in for video-pose's `__init__` (which pulls numpy for the extraction
    side), so the reader's own `from .constants import ...` resolves inside video-pose and nothing is
    added to sys.path."""
    if _READER_PACKAGE not in sys.modules:
        if not (_VIDEO_POSE / "reader.py").is_file():
            raise EdgeworkVideoError(f"Canonical reader not found at {_VIDEO_POSE / 'reader.py'}", EXIT_INVALID_INPUT)
        pkg = types.ModuleType(_READER_PACKAGE)
        pkg.__path__ = [str(_VIDEO_POSE)]  # type: ignore[attr-defined]
        sys.modules[_READER_PACKAGE] = pkg
    return importlib.import_module(f"{_READER_PACKAGE}.reader")


def _sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _norm_len(v: Vec3) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def _compute_segment_medians(frames: list[dict[str, Any]], min_conf: float) -> dict[str, float]:
    lengths: dict[str, list[float]] = {seg: [] for seg, _, _ in SEGMENT_JOINTS}
    for fr in frames:
        jmap = fr["joints"]
        cmap = fr["confidence"]
        for seg, parent, child in SEGMENT_JOINTS:
            if (
                parent in jmap
                and child in jmap
                and cmap.get(parent, -1.0) >= min_conf
                and cmap.get(child, -1.0) >= min_conf
            ):
                p = tuple(float(x) for x in jmap[parent])
                c = tuple(float(x) for x in jmap[child])
                d = _norm_len(_sub(c, p))
                if d > 1e-5:
                    lengths[seg].append(d)
    return {seg: statistics.median(vals) for seg, vals in lengths.items() if vals}


def _rounded(v: Any, places: int) -> list[float]:
    return [round(float(x), places) for x in v]


def translate_wireframe(
    wireframe: dict[str, Any],
    *,
    mask: str = "arms-head",
    min_conf: float = 0.5,
    strict_confidence: bool = True,
    target_rig: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Translate a validated `edgework-wireframe/1` document into Clip + Track + QA report."""
    if mask not in VALID_MASKS:
        raise EdgeworkVideoError(
            f"Unsupported mask '{mask}'. Cosmetic video motion allows only 'arms-head' (or 'full' for showcase Track); 'upper-body' is forbidden.",
            EXIT_INVALID_INPUT,
        )

    errors = validate_wireframe_export(wireframe)
    if errors:
        raise EdgeworkVideoError(f"Invalid wireframe export: {'; '.join(errors)}", EXIT_INVALID_INPUT)

    raw_frames = wireframe["frames"]
    if strict_confidence:
        # The writer profile already requires a score for every written joint; kept as the reader's
        # strict mode so a hand-built document gets this module's exit code, not a ValueError.
        for i, fr in enumerate(raw_frames):
            for jname in fr["joints"]:
                if jname not in fr["confidence"]:
                    raise EdgeworkVideoError(f"Frame {i}: joint '{jname}' missing explicit confidence score.", EXIT_INVALID_INPUT)

    rig = {**DEFAULT_RIG, **(target_rig or {})}
    target_ankle = float(rig["ankleHeight"])
    target_leg = float(rig["thigh"]) + float(rig["shin"])
    mirrored = wireframe["meta"]["ext"].get("mirrored", False)
    try:
        frames_out = canonical_reader().translate_wireframe_frames(wireframe, {
            "mask": mask, "minConfidence": min_conf, "strictConfidence": strict_confidence,
            "mirrored": mirrored, "rig": rig,
        })
    except (ValueError, NotImplementedError) as exc:
        raise EdgeworkVideoError(f"Wireframe reader refused the export: {exc}", EXIT_INVALID_INPUT) from exc

    allowed = sorted(ARMS_HEAD_SEGMENTS) if mask == "arms-head" else list(FULL_SEGMENTS)
    keys: list[dict[str, Any]] = []
    frame_flags: list[dict[str, Any]] = []
    pelvis_ratios: list[float] = []
    t0 = float(raw_frames[0]["t"])

    for idx, (raw, tr) in enumerate(zip(raw_frames, frames_out)):
        t_pts = float(raw["t"])
        lr_swap = tr.get("lrSwap", "none")
        if tr.get("rejected"):
            flag: dict[str, Any] = {"index": idx, "t": t_pts, "rejected": True, "reason": tr["rejected"]}
            if lr_swap != "none":
                flag["lrSwap"] = lr_swap
            frame_flags.append(flag)
            continue
        src = tr["pose"]
        if not src.get("seg"):
            frame_flags.append({"index": idx, "t": t_pts, "rejected": True, "reason": "no-valid-segments"})
            continue
        pose: dict[str, Any] = {"seg": {k: _rounded(v, 6) for k, v in src["seg"].items()}}
        if mask == "full":
            if "pelvis" in src:
                pelvis_ratios.append((float(src["pelvis"]) - target_ankle) / target_leg)
                pose["pelvis"] = round(max(target_ankle, float(src["pelvis"])), 5)
            for axis in ("pelvisRight", "pelvisUp"):
                if axis in src:
                    pose[axis] = _rounded(src[axis], 6)
            if "twist" in src:
                pose["twist"] = round(float(src["twist"]), 3)
        keys.append({"t": round(t_pts - t0, 6), "pose": pose, "ease": "linear"})
        flag = {"index": idx, "t": t_pts, "rejected": False, "basis": tr["basis"]}
        if lr_swap != "none":
            flag["lrSwap"] = lr_swap
        dropped = [s for s in allowed if s not in src["seg"]]
        if dropped:
            flag["dropped"] = dropped
        frame_flags.append(flag)

    if not keys:
        raise EdgeworkVideoError("No valid frames remained after basis/quality checks.", EXIT_INVALID_INPUT)

    medians = _compute_segment_medians(raw_frames, min_conf)
    source_leg = (
        0.5 * (medians.get("thighL", medians.get("thighR", 0.0)) + medians.get("thighR", medians.get("thighL", 0.0)))
        + 0.5 * (medians.get("shinL", medians.get("shinR", 0.0)) + medians.get("shinR", medians.get("shinL", 0.0)))
    )
    if source_leg < 0.2:
        source_leg = DEFAULT_LEG_LENGTH

    duration = max(0.01, round(keys[-1]["t"], 6))
    tags = list(wireframe.get("tags", []))
    tags.append(f"mask:{mask}")
    if mirrored is True:
        tags.append("mirrored:corrected")
    elif mirrored == "unknown":
        tags.append("chirality:unknown")

    clip_doc: dict[str, Any] = {
        "id": wireframe["id"],
        "name": wireframe["name"],
        "category": wireframe["category"],
        "duration": duration,
        "loop": bool(wireframe["loop"]),
        "keys": keys,
        "tags": tags,
        "note": wireframe["meta"].get("note", "Translated from edgework-wireframe/1."),
        "ext": {
            "sourceSchema": "edgework-wireframe/1",
            "reader": "tools/video-pose/reader.py",
            "mask": mask,
            "mirrored": mirrored,
            "sourceLegLength_m": round(source_leg, 5),
            "medianPelvisLegRatio": round(statistics.median(pelvis_ratios), 5) if pelvis_ratios else None,
        },
    }

    track_doc: dict[str, Any] = {
        "id": wireframe["id"],
        "fps": wireframe["meta"]["fps"],
        "duration": duration,
        "loop": bool(wireframe["loop"]),
        "poses": [k["pose"] for k in keys],
    }

    return {
        "clip": clip_doc,
        "track": track_doc,
        "qa": {
            "acceptedFrames": len(keys),
            "rejectedFrames": sum(1 for f in frame_flags if f["rejected"]),
            "totalFrames": len(raw_frames),
            "frames": frame_flags,
        },
    }


def run_export(
    wireframe_path: Path,
    out_dir: Path,
    mask: str = "arms-head",
    min_conf: float = 0.5,
) -> dict[str, Path]:
    """Read an `edgework-wireframe/1` file and write deterministic `.clip.json`, `.track.json`, and `.qa.json`."""
    t0 = time.monotonic()
    if not wireframe_path.is_file():
        raise EdgeworkVideoError(f"Wireframe file not found: {wireframe_path}", EXIT_INVALID_INPUT)
    try:
        wf = json.loads(wireframe_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise EdgeworkVideoError(f"Could not parse wireframe JSON: {exc}", EXIT_INVALID_INPUT) from exc

    result = translate_wireframe(wf, mask=mask, min_conf=min_conf)
    clip_id = wf["id"]
    out_dir.mkdir(parents=True, exist_ok=True)

    clip_path = out_dir / f"{clip_id}.clip.json"
    track_path = out_dir / f"{clip_id}.track.json"
    qa_path = out_dir / f"{clip_id}.qa.json"

    clip_bytes = _deterministic_json_bytes(result["clip"])
    track_bytes = _deterministic_json_bytes(result["track"])
    qa_bytes = _deterministic_json_bytes(result["qa"])

    clip_path.write_bytes(clip_bytes)
    track_path.write_bytes(track_bytes)
    qa_path.write_bytes(qa_bytes)

    _ = (t0, _dt, os, sha256_bytes(clip_bytes))
    return {"clip": clip_path, "track": track_path, "qa": qa_path}
