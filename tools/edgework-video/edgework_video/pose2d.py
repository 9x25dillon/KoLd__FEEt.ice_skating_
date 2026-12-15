"""Human image-plane annotations and O1 lean extraction (no learned 3D inputs)."""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
import statistics
import tempfile
from typing import Any

from . import EXIT_INVALID_INPUT, EXIT_PRECONDITION_UNMET, EdgeworkVideoError
from .annotate import _validate_safe_id
from .intake import _deterministic_json_bytes, is_inside_git_worktree, sha256_bytes, verify_take
from .schemas import POSE2D_REQUIRED_POINTS, _is_int, _is_real_number, validate_pose2d_doc

# Blueprint §7 O1 and fidelity-gate §4.4 / §5.1; existing L2 limits, not tuned here.
MAX_OFF_PERPENDICULAR_DEG = 10.0
LEAN_BAND_DEG = 3.0
MIN_WINDOW_SEC = 1.0
MAX_LEAN_RANGE_DEG = 1.0
# AUTHORED: intake serializes source seconds to six decimals; allow that rounding only.
PTS_ROUNDING_SEC = 1e-6


def _invalid(message: str) -> EdgeworkVideoError:
    return EdgeworkVideoError(message, EXIT_INVALID_INPUT)


def _inside_take(take_dir: Path, *parts: str) -> Path:
    path = take_dir.joinpath(*parts)
    if not path.resolve().is_relative_to(take_dir.resolve()):
        raise _invalid("Pose2d path escapes the take directory (including via symlink).")
    return path


def _read_json(path: Path) -> tuple[Any, str]:
    def constant(value: str) -> None:
        raise ValueError(f"non-finite JSON constant {value}")

    def pairs(items: list[tuple[str, Any]]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for key, value in items:
            if key in out:
                raise ValueError(f"duplicate JSON key {key}")
            out[key] = value
        return out

    try:
        raw = path.read_bytes()
        doc = json.loads(raw, parse_constant=constant, object_pairs_hook=pairs)
    except (OSError, ValueError, UnicodeError) as exc:
        raise _invalid(f"Cannot read pose2d input {path.name}: {exc}") from exc
    return doc, sha256_bytes(raw)


def _load_shot(take_dir: Path, shot_id: str, frames_doc: dict) -> dict:
    doc, _ = _read_json(_inside_take(take_dir, "shots", "shots.json"))
    if (not isinstance(doc, dict) or doc.get("schema") != "edgework-shots/1"
            or doc.get("sourceSha256") != frames_doc["sourceSha256"]
            or not isinstance(doc.get("shots"), list)):
        raise _invalid("shots/shots.json must identify this source timeline; run shots first.")
    matches = [s for s in doc["shots"] if isinstance(s, dict) and s.get("id") == shot_id]
    if len(matches) != 1:
        raise _invalid(f"Shot {shot_id} must appear exactly once in shots/shots.json.")
    shot = matches[0]
    start, end = shot.get("startFrame"), shot.get("endFrame")
    if (not _is_int(start) or not _is_int(end)
            or not 0 <= start <= end < len(frames_doc["frames"])):
        raise _invalid("Shot frame bounds are invalid.")
    if shot.get("accepted") is not True:
        raise _invalid(f"Shot {shot_id} was rejected by shot segmentation.")
    return shot


def _validate_annotation(doc: Any, frames_doc: dict, shot: dict, annotator: str) -> None:
    errors = validate_pose2d_doc(doc, len(frames_doc["frames"]))
    if errors:
        raise _invalid("Invalid pose2d document: " + "; ".join(errors))
    if doc["shot"] != shot["id"] or doc["annotator"] != annotator:
        raise _invalid("Pose2d shot/annotator must match the requested shot and filename identity.")
    indices = [fr["frameIndex"] for fr in doc["frames"]]
    if "window" in doc:
        indices.extend(doc["window"][key] for key in ("startFrame", "endFrame", "lastInputChangeFrame"))
    if any(not shot["startFrame"] <= idx <= shot["endFrame"] for idx in indices):
        raise _invalid("Pose2d frames and settling interval must stay inside one accepted shot.")


def run_annotate_pose2d(
    take_dir: Path, shot_id: str, pose2d_path: Path, annotator_id: str, *, replace: bool = False,
) -> Path:
    """Import one annotation atomically; replacing different data requires --replace."""
    _validate_safe_id(shot_id, "shot")
    _validate_safe_id(annotator_id, "annotator")
    if is_inside_git_worktree(take_dir):
        raise EdgeworkVideoError("Pose2d take output must stay outside git worktrees.", EXIT_PRECONDITION_UNMET)
    verify_take(take_dir)
    frames_doc, frames_hash = _read_json(_inside_take(take_dir, "probe", "frames.json"))
    manifest, _ = _read_json(_inside_take(take_dir, "manifest.json"))
    if frames_hash != manifest["probe"]["framesSha256"] or frames_doc["sourceSha256"] != manifest["source"]["sha256"]:
        raise _invalid("Source timeline changed after verification.")
    shot = _load_shot(take_dir, shot_id, frames_doc)
    doc, _ = _read_json(pose2d_path)
    _validate_annotation(doc, frames_doc, shot, annotator_id)
    binding = {"sourceSha256": frames_doc["sourceSha256"], "framesSha256": frames_hash}
    if any(key in doc and doc[key] != value for key, value in binding.items()):
        raise _invalid("Annotation source or timeline hash does not match this take.")
    doc.update(binding)
    output = _inside_take(take_dir, "shots", shot_id, "annotations", f"{annotator_id}.pose2d.json")
    payload = _deterministic_json_bytes(doc)
    try:
        output.parent.mkdir(parents=True, exist_ok=True)
        if output.exists():
            if output.read_bytes() == payload:
                return output
            if not replace:
                raise _invalid("Annotation already exists with different content; use --replace to update it.")
        with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".pose2d-", delete=False) as handle:
            temp = Path(handle.name)
            try:
                handle.write(payload)
                handle.flush()
                os.fsync(handle.fileno())
            except BaseException:
                temp.unlink(missing_ok=True)
                raise
        try:
            if replace:
                os.replace(temp, output)
            else:
                # Exclusive publication: another annotator cannot be overwritten after the check.
                os.link(temp, output)
        finally:
            temp.unlink(missing_ok=True)
    except OSError as exc:
        raise _invalid(f"Cannot store pose2d annotation: {exc}") from exc
    return output


def load_pose2d_annotations(take_dir: Path, shot_id: str, frames_doc: dict, frames_hash: str) -> tuple[dict, dict, dict | None]:
    """Return validated documents, hashes of the exact bytes read, and shot metadata."""
    _validate_safe_id(shot_id, "shot")
    folder = _inside_take(take_dir, "shots", shot_id, "annotations")
    files = sorted(folder.glob("*.pose2d.json")) if folder.is_dir() else []
    if not files:
        return {}, {}, None
    shot = _load_shot(take_dir, shot_id, frames_doc)
    documents, hashes = {}, {}
    for path in files:
        path = _inside_take(take_dir, "shots", shot_id, "annotations", path.name)
        annotator = path.name.removesuffix(".pose2d.json")
        _validate_safe_id(annotator, "annotator")
        doc, digest = _read_json(path)
        _validate_annotation(doc, frames_doc, shot, annotator)
        if doc.get("sourceSha256") != frames_doc["sourceSha256"] or doc.get("framesSha256") != frames_hash:
            raise _invalid("Pose2d source/timeline binding is missing or stale; import annotations for this take with annotate-pose2d.")
        documents[annotator] = doc
        hashes[path.relative_to(take_dir).as_posix()] = digest
    return documents, hashes, shot


def _unavailable(reason: str) -> dict[str, Any]:
    return {"name": "carve_lean_deg", "observable": "O1", "status": "unavailable",
            "reason": reason, "promotable": False}


def _event_conflict(annotations: dict, start: int, end: int) -> str | None:
    """Conservatively honor rejection markers, including unmatched/overlapping intervals."""
    for annotator, rows in sorted(annotations.items()):
        opened: dict[str, int] = {}
        for row in sorted(rows, key=lambda r: (r["frame_index"], r["event"])):
            event, idx = row["event"], row["frame_index"]
            key = row.get("value") or "unspecified"
            if event == "reject_start":
                if key in opened:
                    return f"{annotator}: overlapping rejection markers"
                opened[key] = idx
            elif event == "reject_end":
                if key not in opened:
                    return f"{annotator}: unmatched rejection marker"
                first = opened.pop(key)
                if first <= end and idx >= start:
                    return f"{annotator}: rejected interval overlaps settling or measurement"
            elif event in {"blade_off", "touchdown"} and start <= idx <= end:
                return f"{annotator}: airborne event conflicts with held-edge attestation"
        if any(first <= end for first in opened.values()):
            return f"{annotator}: open rejection interval overlaps settling or measurement"
    return None


def compute_o1_lean(manifest: dict, frames_doc: dict, documents: dict, events: dict, shot: dict | None) -> dict:
    """Measure signed image-plane lean, preserving all samples and uncertainty terms.

    Image-right is positive, even for mirrored footage: no anatomical handedness is inferred.
    Off-perpendicular projection is a sensitivity estimate, not a 3D reconstruction.
    """
    if len(documents) < 2:
        return _unavailable("requires at least two independent pose2d annotators")
    if manifest.get("playback") != "live" or not shot or shot.get("kind") != "live":
        return _unavailable("steady-window timing requires a live take and a live shot")
    if frames_doc.get("vfr") or (manifest.get("video") or {}).get("vfr"):
        return _unavailable("variable frame rate is not supported for O1 steady-window evidence")
    frames = frames_doc["frames"]
    windows, settle = [], []
    for annotator, doc in sorted(documents.items()):
        errors = validate_pose2d_doc(doc, len(frames))
        if errors:
            return _unavailable(f"{annotator}: invalid pose2d document: {'; '.join(errors)}")
        if doc["annotator"] != annotator:
            return _unavailable("pose2d annotator identity mismatch")
        if "window" not in doc:
            return _unavailable(f"{annotator}: missing steady-window and last-input-change annotation")
        window, view = doc["window"], doc["view"]
        if not all(window[key] for key in ("noSkid", "noPush", "noFall")):
            return _unavailable(f"{annotator}: steady window requires no skid, push or fall")
        if abs(view["offPerpendicularDeg"]) > MAX_OFF_PERPENDICULAR_DEG:
            return _unavailable(f"{annotator}: view exceeds 10 degrees off perpendicular")
        windows.append((window["startFrame"], window["endFrame"]))
        settle.append(view["steadySettleSec"])
    if len(set(windows)) != 1 or len(set(settle)) != 1:
        return _unavailable("annotators must select the same measurement window and settling regime")
    start, end = windows[0]
    times = [frames[i]["tSec"] for i in range(start, end + 1)]
    if not all(_is_real_number(t) for t in times) or any(b <= a for a, b in zip(times, times[1:])):
        return _unavailable("source PTS seconds must be finite and strictly increasing")
    duration = times[-1] - times[0]
    if duration + PTS_ROUNDING_SEC < MIN_WINDOW_SEC:
        return _unavailable("steady window must span at least 1.0 second of source PTS")
    changes = [doc["window"]["lastInputChangeFrame"] for doc in documents.values()]
    for idx in changes:
        changed_at = frames[idx]["tSec"]
        if not _is_real_number(changed_at) or times[0] - changed_at + PTS_ROUNDING_SEC < settle[0]:
            return _unavailable("measurement begins before the required settling time has elapsed")
    conflict = _event_conflict(events, min(changes), end)
    if conflict:
        return _unavailable(conflict)

    raw, samples, means = {}, [], []
    roll_error, projection_error = 0.0, 0.0
    for annotator, doc in sorted(documents.items()):
        view = doc["view"]
        by_index = {f["frameIndex"]: f for f in doc["frames"]}
        if any(i not in by_index for i in range(start, end + 1)):
            return _unavailable(f"{annotator}: every source frame in the window needs all five points; gaps are not interpolated")
        angles = []
        for i in range(start, end + 1):
            row = by_index[i]
            # Average the hip centre and shoulder centre, using divided terms to avoid overflow.
            mid_u = sum(row[key][0] / 4 for key in POSE2D_REQUIRED_POINTS[1:])
            mid_v = sum(row[key][1] / 4 for key in POSE2D_REQUIRED_POINTS[1:])
            dx, up = mid_u - row["bladeContact"][0], row["bladeContact"][1] - mid_v
            length = math.hypot(dx, up)
            if not math.isfinite(length) or length == 0:
                return _unavailable(f"{annotator}: degenerate blade-to-body line at frame {i}")
            angle = (math.degrees(math.atan2(dx, up)) - view["cameraRollDeg"] + 180) % 360 - 180
            if abs(angle) >= 90:
                return _unavailable(f"{annotator}: body line is not upright after roll correction at frame {i}")
            angles.append(angle)
            # AUTHORED method: orthographic planar projection sensitivity, assuming zero
            # sagittal lean. It estimates error only; it does not correct the reported angle.
            alpha = math.radians(view["offPerpendicularDeg"])
            projected_true = math.degrees(math.atan(math.tan(math.radians(angle)) / math.cos(alpha)))
            projection_error = max(projection_error, abs(projected_true - angle))
        peak_to_peak = max(angles) - min(angles)
        if peak_to_peak >= MAX_LEAN_RANGE_DEG:
            return _unavailable(f"{annotator}: lean varies by >=1 degree peak to peak in the selected window")
        # AUTHORED integration rule: trapezoidal PTS-weighted mean; no smoothing or resampling.
        mean = math.fsum((a + b) * 0.5 * (t1 - t0)
                         for a, b, t0, t1 in zip(angles, angles[1:], times, times[1:])) / duration
        samples.append(angles)
        means.append(mean)
        roll_error = max(roll_error, view["cameraRollErrorDeg"])
        raw[annotator] = {"frameIndices": list(range(start, end + 1)), "leanDeg": angles,
                          "meanDeg": mean, "peakToPeakDeg": peak_to_peak, "view": view,
                          "window": doc["window"]}
    # AUTHORED conservative spread: worst per-frame half-range, not just means that can cancel.
    annotator_error = max((max(column) - min(column)) / 2 for column in zip(*samples))
    uncertainty = math.hypot(annotator_error, roll_error, projection_error)
    mean_lean = statistics.mean(means)
    return {
        "name": "carve_lean_deg", "observable": "O1", "status": "observed",
        "value": mean_lean, "unit": "deg",
        "definition": "Mean signed angle from vertical of blade contact to the hip-shoulder midpoint; image-right positive, corrected for camera roll.",
        "interval": {"ptsStart": frames[start]["pts"], "ptsEnd": frames[end]["pts"],
                     "sourceStartSec": times[0], "sourceEndSec": times[-1],
                     "eventDurationSec": duration},
        "framesUsed": list(range(start, end + 1)),
        "method": {"id": "pose2d-carve-lean/1", "version": "1.0",
                   "rule": "phi=wrap180(degrees(atan2(mid_u-blade_u, blade_v-mid_v))-cameraRollDeg); trapezoidal PTS mean, then annotator mean",
                   "points": list(POSE2D_REQUIRED_POINTS), "annotators": sorted(documents),
                   "settleSec": settle[0], "minWindowSec": MIN_WINDOW_SEC,
                   "peakToPeakLimitDegExclusive": MAX_LEAN_RANGE_DEG,
                   "offPerpendicularLimitDeg": MAX_OFF_PERPENDICULAR_DEG,
                   "calibration": "per-annotator horizon roll and view angle; no ice-plane scale needed"},
        "raw": raw, "filtered": None,
        "uncertainty": {"kind": "annotator+roll+off-perpendicular", "halfWidth_deg": uncertainty,
                        "annotatorHalfSpreadDeg": annotator_error, "rollErrorDeg": roll_error,
                        "offPerpendicularErrorDeg": projection_error,
                        "derivation": "RSS(worst per-frame annotator half-range, maximum roll error, maximum |atan(tan(phi)/cos(alpha))-phi|); angular terms in degrees"},
        "assumptions": ["annotators are independent human observers; identities do not prove independence",
                        "hip-shoulder midpoint is a centre-of-mass proxy",
                        "camera roll and off-perpendicular angle stay constant over the window",
                        "off-perpendicular sensitivity assumes orthographic projection and no sagittal lean",
                        "no-skid/no-push/no-fall declarations are human attestations, not automated detection",
                        "2 or 5 second settling regime is an operator-selected comparison condition, not a measured human time constant"],
        "validity": "candidate image-plane evidence; unreviewed; perspective/COM-proxy bias is not quantified; image-right sign is not anatomical handedness",
        "promotable": uncertainty <= LEAN_BAND_DEG,
    }
