"""Synthetic O1 contract and pipeline regressions; no video, GPU or external packages.

Expected angles come from the constructed body line, not the extractor. These
fixtures exercise plumbing and geometry only; they are never fidelity evidence.
"""

from __future__ import annotations

import copy
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

PKG_ROOT = Path(__file__).resolve().parents[1]
if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from edgework_video import EdgeworkVideoError
from edgework_video.cli import main
from edgework_video.intake import _deterministic_json_bytes, sha256_bytes
from edgework_video.metrics import run_metrics
from edgework_video.pose2d import compute_o1_lean, run_annotate_pose2d
from edgework_video.schemas import validate_evidence_sidecar, validate_pose2d_doc


def timeline(fps: int = 30) -> dict:
    # AUTHORED synthetic timeline: seven seconds, nonzero source PTS origin.
    return {
        "schema": "edgework-frames/1", "sourceSha256": "a" * 64,
        "frameCount": 7 * fps + 1, "timeBase": f"1/{fps}", "nominalFps": fps,
        "medianDurationSec": 1 / fps, "vfr": False, "interlaced": False,
        "frames": [{"index": i, "pts": 100 * fps + i, "timeBase": f"1/{fps}",
                    "tExact": f"{100 * fps + i}/{fps}", "tSec": 100 + i / fps,
                    "durationSec": 1 / fps, "keyFrame": False,
                    "interlacedFrame": False, "topFieldFirst": False}
                   for i in range(7 * fps + 1)],
    }


def annotation(annotator: str = "A1", *, angle: float = 30, roll: float = 0, fps: int = 30,
               settle: int = 2) -> dict:
    # AUTHORED geometry: a 300-pixel body line with specified inclination;
    # symmetric hips/shoulders have their combined midpoint on that line.
    theta = math.radians(angle + roll)
    mid_u, mid_v = 500 + 300 * math.sin(theta), 600 - 300 * math.cos(theta)
    start, end = settle * fps, (settle + 1) * fps
    return {
        "schema": "edgework-pose2d/1", "shot": "S01", "annotator": annotator,
        "view": {"cameraRollDeg": roll, "cameraRollErrorDeg": 0.5,
                 "offPerpendicularDeg": 0, "steadySettleSec": settle},
        "window": {"startFrame": start, "endFrame": end, "lastInputChangeFrame": 0,
                   "noSkid": True, "noPush": True, "noFall": True},
        "frames": [{"frameIndex": i, "bladeContact": [500, 600],
                    "hipL": [mid_u - 10, mid_v + 30], "hipR": [mid_u + 10, mid_v + 30],
                    "shoulderL": [mid_u - 20, mid_v - 30], "shoulderR": [mid_u + 20, mid_v - 30]}
                   for i in range(start, end + 1)],
    }


def evaluate(a: dict, b: dict, *, fps: int = 30, events: dict | None = None,
             playback: str = "live", vfr: bool = False) -> dict:
    frames = timeline(fps)
    frames["vfr"] = vfr
    return compute_o1_lean({"playback": playback}, frames, {"A1": a, "A2": b},
                           events or {}, {"kind": "live"})


def write_json(path: Path, doc: dict) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = _deterministic_json_bytes(doc)
    path.write_bytes(payload)
    return sha256_bytes(payload)


def make_take(root: Path) -> Path:
    take = root / "take"
    frames = timeline()
    frames_hash = write_json(take / "probe/frames.json", frames)
    streams_hash = write_json(take / "probe/streams.json", {"streams": []})
    write_json(take / "manifest.json", {
        "schema": "edgework-take/1", "takeId": "synthetic-o1",
        "authorization": {"basis": "synthetic-fixture", "by": "test", "date": "2026-11-29", "scope": "research-only"},
        "subject": {"id": "synthetic", "consent": "not-a-person"},
        "mirrored": False, "playback": "live", "venue": "synthetic",
        "source": {"filename": "not-a-real-video", "sha256": "a" * 64, "sizeBytes": 1},
        "video": {"codec": "synthetic", "width": 1280, "height": 720, "frameCount": frames["frameCount"],
                  "timeBase": "1/30", "nominalFps": 30, "vfr": False, "rotationDeg": 0,
                  "fieldOrder": "progressive", "interlaced": False},
        "probe": {"streamsFile": "probe/streams.json", "framesFile": "probe/frames.json",
                  "streamsSha256": streams_hash, "framesSha256": frames_hash},
        "tools": {"edgeworkVideo": "synthetic", "python": "synthetic", "ffprobe": "not-run"},
    })
    write_json(take / "shots/shots.json", {
        "schema": "edgework-shots/1", "sourceSha256": "a" * 64,
        "shots": [{"id": "S01", "startFrame": 0, "endFrame": frames["frameCount"] - 1,
                   "accepted": True, "kind": "live"}],
    })
    return take


class Pose2dTests(unittest.TestCase):
    def assertUnavailable(self, result: dict, reason: str) -> None:
        self.assertEqual(result["status"], "unavailable")
        self.assertFalse(result["promotable"])
        self.assertNotIn("value", result)
        self.assertIn(reason, result["reason"])

    def test_constructed_angle_roll_and_signed_direction_at_30_and_60fps(self) -> None:
        for fps in (30, 60):
            for angle, roll in ((30, 12), (-30, -17), (0, 179)):
                with self.subTest(fps=fps, angle=angle, roll=roll):
                    result = evaluate(annotation(angle=angle, roll=roll, fps=fps),
                                      annotation("A2", angle=angle, roll=roll, fps=fps), fps=fps)
                    self.assertEqual(result["status"], "observed")
                    self.assertAlmostEqual(result["value"], angle, places=10)
                    self.assertAlmostEqual(result["interval"]["eventDurationSec"], 1)
                    self.assertAlmostEqual(result["uncertainty"]["halfWidth_deg"], 0.5)

    def test_uncertainty_includes_spread_and_does_not_round_promotion(self) -> None:
        result = evaluate(annotation(angle=29.8), annotation("A2", angle=30.2))
        self.assertAlmostEqual(result["value"], 30)
        # Hand-computed RSS: sqrt(0.2² + 0.5²) = sqrt(0.29).
        self.assertAlmostEqual(result["uncertainty"]["halfWidth_deg"], math.sqrt(0.29))
        a, b = annotation(), annotation("A2")
        a["view"]["cameraRollErrorDeg"] = 3.0000001
        result = evaluate(a, b)
        self.assertEqual(result["status"], "observed")
        self.assertFalse(result["promotable"])

    def test_missing_window_annotator_and_frame_gaps_do_not_produce_values(self) -> None:
        a, b = annotation(), annotation("A2")
        missing = copy.deepcopy(a)
        del missing["window"]
        self.assertEqual(validate_pose2d_doc(missing), [])
        self.assertUnavailable(evaluate(missing, b), "missing steady-window")
        a["frames"].pop(5)
        self.assertUnavailable(evaluate(a, b), "every source frame")
        self.assertUnavailable(compute_o1_lean({"playback": "live"}, timeline(), {"A2": b}, {}, {"kind": "live"}), "two independent")

    def test_steady_window_timing_regimes_and_human_attestations(self) -> None:
        self.assertEqual(evaluate(annotation(settle=5), annotation("A2", settle=5))["status"], "observed")
        for flag in ("noSkid", "noPush", "noFall"):
            a = annotation()
            a["window"][flag] = False
            self.assertUnavailable(evaluate(a, annotation("A2")), "no skid, push or fall")
        a, b = annotation(), annotation("A2")
        a["window"]["lastInputChangeFrame"] = 1
        self.assertUnavailable(evaluate(a, b), "settling time")
        for doc in (a, b):
            doc["window"]["lastInputChangeFrame"] = 0
            doc["window"]["endFrame"] -= 1
        self.assertUnavailable(evaluate(a, b), "at least 1.0 second")

    def test_nonsteady_degenerate_and_view_limits(self) -> None:
        a, b = annotation(), annotation("A2")
        changed = annotation(angle=32)["frames"][0]
        a["frames"][0] = changed
        self.assertUnavailable(evaluate(a, b), "lean varies")
        a = annotation()
        for key in ("hipL", "hipR", "shoulderL", "shoulderR"):
            a["frames"][0][key] = [500, 600]
        self.assertUnavailable(evaluate(a, b), "degenerate")
        a = annotation()
        a["view"]["offPerpendicularDeg"] = 10.01
        self.assertUnavailable(evaluate(a, b), "exceeds 10")
        a["view"]["offPerpendicularDeg"] = 10
        result = evaluate(a, b)
        self.assertEqual(result["status"], "observed")
        self.assertGreater(result["uncertainty"]["offPerpendicularErrorDeg"], 0)

    def test_timing_and_rejection_markers(self) -> None:
        a, b = annotation(), annotation("A2")
        self.assertUnavailable(evaluate(a, b, playback="slowmo"), "live take")
        self.assertUnavailable(evaluate(a, b, vfr=True), "variable frame rate")
        events = {"A1": [{"event": "reject_start", "frame_index": 65, "value": "occluded"}]}
        self.assertUnavailable(evaluate(a, b, events=events), "open rejection")
        events["A1"].append({"event": "reject_end", "frame_index": 70, "value": "occluded"})
        self.assertUnavailable(evaluate(a, b, events=events), "rejected interval")
        events = {"A1": [{"event": "blade_off", "frame_index": 20}]}
        self.assertUnavailable(evaluate(a, b, events=events), "airborne")

    def test_validator_rejects_bad_types_and_indices(self) -> None:
        for value in (True, float("nan"), float("inf"), 10 ** 400):
            a = annotation()
            a["frames"][0]["hipL"][0] = value
            self.assertTrue(validate_pose2d_doc(a))
        for value in (True, -1, 500):
            a = annotation()
            a["frames"][0]["frameIndex"] = value
            self.assertTrue(validate_pose2d_doc(a, frame_count=211))
        a = annotation()
        a["frames"][1]["frameIndex"] = a["frames"][0]["frameIndex"]
        self.assertTrue(validate_pose2d_doc(a))
        a = annotation()
        a["hipConfidence"] = 1
        self.assertTrue(validate_pose2d_doc(a))

    def test_cli_import_metrics_provenance_and_determinism(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take = make_take(root)
            for who in ("A1", "A2"):
                path = root / f"{who}.json"
                write_json(path, annotation(who, roll=12))
                self.assertEqual(main(["annotate-pose2d", str(take), "--shot", "S01", "--pose2d", str(path), "--annotator", who]), 0)
            path = run_metrics(take, "S01", ["O1"])
            first = path.read_bytes()
            self.assertEqual(first, run_metrics(take, "S01", ["O1"]).read_bytes())
            result = json.loads(first)
            self.assertEqual(validate_evidence_sidecar(result), [])
            self.assertAlmostEqual(result["metrics"][0]["value"], 30)
            self.assertEqual(result["review"]["status"], "unreviewed")
            self.assertEqual(len(result["inputs"]["pose2dAnnotations"]), 2)
            for relpath, digest in result["inputs"]["pose2dSha256"].items():
                self.assertEqual(sha256_bytes((take / relpath).read_bytes()), digest)
            # Update a *valid* timeline and its manifest hash: stored annotations must still refuse it.
            frames = timeline()
            frames["frames"][65]["tSec"] += 0.001
            digest = write_json(take / "probe/frames.json", frames)
            manifest = json.loads((take / "manifest.json").read_text())
            manifest["probe"]["framesSha256"] = digest
            write_json(take / "manifest.json", manifest)
            with self.assertRaisesRegex(EdgeworkVideoError, "stale"):
                run_metrics(take, "S01", ["O1"])

    def test_import_identity_shot_bounds_overwrite_and_symlink_guards(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take = make_take(root)
            source = root / "input.json"
            write_json(source, annotation())
            dest = run_annotate_pose2d(take, "S01", source, "A1")
            self.assertEqual(dest, run_annotate_pose2d(take, "S01", source, "A1"))
            original = dest.read_bytes()
            write_json(source, annotation(angle=31))
            with self.assertRaisesRegex(EdgeworkVideoError, "already exists"):
                run_annotate_pose2d(take, "S01", source, "A1")
            self.assertEqual(original, dest.read_bytes())
            run_annotate_pose2d(take, "S01", source, "A1", replace=True)
            self.assertNotEqual(original, dest.read_bytes())
            with self.assertRaisesRegex(EdgeworkVideoError, "identity"):
                run_annotate_pose2d(take, "S01", source, "A2")
            doc = annotation("A2")
            write_json(source, doc)
            shots = json.loads((take / "shots/shots.json").read_text())
            shots["shots"][0]["startFrame"] = 1
            write_json(take / "shots/shots.json", shots)
            with self.assertRaisesRegex(EdgeworkVideoError, "one accepted shot"):
                run_annotate_pose2d(take, "S01", source, "A2")
            shots["shots"][0]["startFrame"] = 0
            write_json(take / "shots/shots.json", shots)
            outside = root / "outside.json"
            outside.write_text("untouched")
            (dest.parent / "A2.pose2d.json").symlink_to(outside)
            with self.assertRaisesRegex(EdgeworkVideoError, "escapes"):
                run_annotate_pose2d(take, "S01", source, "A2", replace=True)
            self.assertEqual(outside.read_text(), "untouched")

    def test_invalid_json_is_reported_and_missing_annotations_are_unavailable(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take = make_take(root)
            result = json.loads(run_metrics(take, "S01", ["O1"]).read_text())
            self.assertUnavailable(result["metrics"][0], "two independent")
            source = root / "input.json"
            for text in ('{"schema": "x", "schema": "y"}', '{"bad": NaN}', '{'):
                source.write_text(text)
                with self.assertRaises(EdgeworkVideoError):
                    run_annotate_pose2d(take, "S01", source, "A1")


class EvidenceSchemaParityTests(unittest.TestCase):
    """O1-D1 / O1-D2: validate_evidence_sidecar must mirror edgework-evidence-v1.schema.json.

    Expected validity derives from the JSON Schema required/properties, not the
    implementation. Synthetic documents only; never fidelity evidence.
    """

    def base_evidence(self) -> dict:
        return {
            "schema": "edgework-evidence/1", "take": "take-0001", "shot": "S01",
            "clip": "take-0001-s01-carve",
            "inputs": {"manifestSha256": "0" * 64, "sourceSha256": "1" * 64,
                       "exportSha256": None, "annotations": ["A1", "A2"]},
            "time": {"base": "source pts, seconds", "fps": 30, "playback": "live",
                     "eventTimeStatus": "assumed-live"},
            "frames": {"image": "I", "plane": None, "scale": {"status": "unknown", "reason": "x"}},
            "metrics": [{"name": "carve_lean_deg", "observable": "O1", "status": "observed",
                         "value": 30.0, "unit": "deg", "promotable": True}],
            "rejectedIntervals": [],
            "checks": {"performed": ["schema"], "planned": ["reference-camera-240fps"]},
            "review": {"status": "unreviewed"},
        }

    def test_base_evidence_is_valid(self) -> None:
        self.assertEqual(validate_evidence_sidecar(self.base_evidence()), [])

    def test_o1_d1_frames_sha256_pattern_independent_of_pose2d(self) -> None:
        # Schema constrains inputs.framesSha256 whenever present, even without pose2d keys.
        doc = self.base_evidence()
        doc["inputs"]["framesSha256"] = "not-a-hash"
        self.assertTrue(validate_evidence_sidecar(doc),
                        "invalid inputs.framesSha256 must fail without pose2d keys")
        doc["inputs"]["framesSha256"] = "c" * 64
        self.assertEqual(validate_evidence_sidecar(doc), [])

    def test_o1_d2_required_keys_enforced(self) -> None:
        required = [
            ("inputs", "manifestSha256"), ("inputs", "sourceSha256"),
            ("inputs", "exportSha256"), ("inputs", "annotations"),
            ("time", "base"), ("time", "fps"), ("time", "playback"), ("time", "eventTimeStatus"),
            ("frames", "image"), ("frames", "plane"), ("frames", "scale"),
            ("checks", "performed"), ("checks", "planned"),
        ]
        for section, key in required:
            with self.subTest(section=section, key=key):
                doc = self.base_evidence()
                del doc[section][key]
                self.assertTrue(validate_evidence_sidecar(doc),
                                f"missing required {section}.{key} must fail")

    def test_o1_d2_metric_observable_required_but_null_allowed(self) -> None:
        doc = self.base_evidence()
        del doc["metrics"][0]["observable"]
        self.assertTrue(validate_evidence_sidecar(doc), "missing metrics.observable must fail")
        doc = self.base_evidence()
        doc["metrics"][0]["observable"] = None
        self.assertEqual(validate_evidence_sidecar(doc), [])


if __name__ == "__main__":
    unittest.main()
