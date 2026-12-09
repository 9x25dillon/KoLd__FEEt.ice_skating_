"""Unit tests for `edgework-video preflight` and unified O1-O7 `edgework-video review`.

Pure Python standard-library synthetic regressions: no external video files,
GPU, or third-party packages. Synthetic fixtures verify readiness rules,
multi-observable HTML rendering, and offline security boundaries only.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

PKG_ROOT = Path(__file__).resolve().parents[1]
if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from edgework_video import EXIT_INVALID_INPUT, EXIT_OK, EXIT_PRECONDITION_UNMET
from edgework_video import evidence_review
from edgework_video.cli import main
from edgework_video.intake import _deterministic_json_bytes, sha256_bytes
from edgework_video.metrics import run_metrics
from edgework_video.preflight import evaluate_preflight


def _frames_doc(fps: int, duration_s: float, *, vfr: bool = False, interlaced: bool = False, break_pts: bool = False) -> dict:
    n = max(2, int(round(fps * duration_s)) + 1)
    frames = []
    for i in range(n):
        t = round(i / fps, 6)
        if break_pts and i == n // 2:
            t = round((i - 1) / fps, 6)
        frames.append({
            "index": i,
            "pts": i,
            "timeBase": f"1/{fps}",
            "tExact": f"{i}/{fps}",
            "tSec": t,
            "durationSec": round(1.0 / fps, 6),
            "keyFrame": i == 0,
            "interlacedFrame": interlaced,
            "topFieldFirst": False,
        })
    return {
        "schema": "edgework-frames/1",
        "sourceSha256": "c" * 64,
        "frameCount": n,
        "timeBase": f"1/{fps}",
        "nominalFps": fps,
        "medianDurationSec": 1.0 / fps,
        "vfr": vfr,
        "interlaced": interlaced,
        "frames": frames,
    }


def _make_multi_obs_take(root: Path, fps: int = 60, duration_s: float = 7.0) -> Path:
    take = root / "take-multi"
    frames_doc = _frames_doc(fps, duration_s)

    def write_json(path: Path, doc: dict) -> str:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = _deterministic_json_bytes(doc)
        path.write_bytes(payload)
        return sha256_bytes(payload)

    f_hash = write_json(take / "probe/frames.json", frames_doc)
    s_hash = write_json(take / "probe/streams.json", {"streams": []})
    write_json(
        take / "shots/shots.json",
        {
            "schema": "edgework-shots/1",
            "sourceSha256": "c" * 64,
            "shots": [{"id": "S01", "startFrame": 0, "endFrame": len(frames_doc["frames"]) - 1, "kind": "live", "accepted": True}],
        },
    )
    write_json(
        take / "manifest.json",
        {
            "schema": "edgework-take/1",
            "takeId": "synthetic-multi",
            "authorization": {"basis": "synthetic-fixture", "by": "test", "date": "2026-12-08", "scope": "research-only"},
            "subject": {"id": "synthetic", "consent": "not-a-person"},
            "mirrored": False,
            "playback": "live",
            "venue": "synthetic",
            "source": {"filename": "not-a-real-video", "sha256": "c" * 64, "sizeBytes": 1},
            "video": {
                "codec": "synthetic",
                "width": 1280,
                "height": 720,
                "frameCount": len(frames_doc["frames"]),
                "timeBase": f"1/{fps}",
                "nominalFps": fps,
                "vfr": False,
                "interlaced": False,
                "fieldOrder": "progressive",
                "rotationDeg": 0,
                "sar": "1:1",
                "dar": "16:9",
            },
            "probe": {
                "streamsFile": "probe/streams.json",
                "streamsSha256": s_hash,
                "framesFile": "probe/frames.json",
                "framesSha256": f_hash,
            },
            "tools": {"edgeworkVideo": "0.1.0", "python": "3.12", "ffprobe": "synthetic"},
        },
    )
    return take


def _pose2d_doc(annotator: str, fps: int = 60, angle_deg: float = 28.0) -> dict:
    theta = math.radians(angle_deg)
    mid_u, mid_v = 500.0 + 300.0 * math.sin(theta), 600.0 - 300.0 * math.cos(theta)
    start, end = 2 * fps, 3 * fps
    return {
        "schema": "edgework-pose2d/1",
        "shot": "S01",
        "annotator": annotator,
        "view": {"cameraRollDeg": 0.0, "cameraRollErrorDeg": 0.5, "offPerpendicularDeg": 0.0, "steadySettleSec": 2.0},
        "window": {"startFrame": start, "endFrame": end, "lastInputChangeFrame": 0, "noSkid": True, "noPush": True, "noFall": True},
        "frames": [
            {
                "frameIndex": i,
                "bladeContact": [500.0, 600.0],
                "hipL": [mid_u - 10.0, mid_v + 30.0],
                "hipR": [mid_u + 10.0, mid_v + 30.0],
                "shoulderL": [mid_u - 20.0, mid_v - 30.0],
                "shoulderR": [mid_u + 20.0, mid_v - 30.0],
            }
            for i in range(start, end + 1)
        ],
    }


class TestPreflightAndUnifiedReview(unittest.TestCase):
    def test_preflight_verdicts_across_fps_vfr_duration_and_playback(self) -> None:
        # 60 fps live CFR 7s clip -> ready for O1/O5/O6, caution for O2 without calibration, ready with calibration.
        ok = evaluate_preflight(frames_doc=_frames_doc(60, 7.0), observables=["O1", "O5", "O6", "O2"])
        self.assertEqual(ok["observables"]["O1"]["verdict"], "ready")
        self.assertEqual(ok["observables"]["O5"]["verdict"], "ready")
        self.assertEqual(ok["observables"]["O6"]["verdict"], "ready")
        self.assertEqual(ok["observables"]["O2"]["verdict"], "caution")
        self.assertEqual(ok["overallVerdict"], "caution")

        ok_cal = evaluate_preflight(frames_doc=_frames_doc(60, 7.0), observables=["O2", "O4"], has_calibration=True)
        self.assertEqual(ok_cal["overallVerdict"], "ready")

        # 30 fps 4s clip -> O5 caution (resolution > 0.05s), O1 caution (<6s assisted), O6 ready.
        fps30 = evaluate_preflight(frames_doc=_frames_doc(30, 4.0), observables=["O1", "O5", "O6"])
        self.assertEqual(fps30["observables"]["O5"]["verdict"], "caution")
        self.assertEqual(fps30["observables"]["O1"]["verdict"], "caution")
        self.assertEqual(fps30["observables"]["O6"]["verdict"], "ready")

        # Short 2s VFR clip -> O1 and O3 blocked.
        bad = evaluate_preflight(frames_doc=_frames_doc(30, 2.0, vfr=True), observables=["O1", "O3"])
        self.assertEqual(bad["observables"]["O1"]["verdict"], "blocked")
        self.assertEqual(bad["observables"]["O3"]["verdict"], "blocked")
        self.assertEqual(bad["overallVerdict"], "blocked")

        # Non-monotonic PTS -> blocked everywhere.
        nonmono = evaluate_preflight(frames_doc=_frames_doc(60, 4.0, break_pts=True), observables=["O6"])
        self.assertEqual(nonmono["observables"]["O6"]["verdict"], "blocked")

        # Slow-mo & unknown playback + rotation/interlacing cautions.
        slow = evaluate_preflight(
            frames_doc=_frames_doc(60, 7.0, interlaced=True),
            observables=["O1", "O5", "O6"],
            playback="slow-mo",
            rotation_deg=90,
        )
        self.assertEqual(slow["observables"]["O1"]["verdict"], "blocked")
        self.assertEqual(slow["observables"]["O5"]["verdict"], "caution")
        self.assertEqual(slow["observables"]["O6"]["verdict"], "caution")
        self.assertTrue(any("rotation" in c.lower() for c in slow["observables"]["O6"]["cautions"]))

        unk = evaluate_preflight(frames_doc=_frames_doc(60, 7.0), observables=["O6"], playback="unknown")
        self.assertEqual(unk["observables"]["O6"]["verdict"], "blocked")

    def test_cli_preflight_and_unified_o1_o5_o6_o2_review_report(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take_dir = _make_multi_obs_take(root, fps=60, duration_s=7.0)

            # Preflight on take directory.
            self.assertEqual(main(["preflight", str(take_dir), "--observables", "O1,O5,O6,O2"]), EXIT_OK)

            # Annotate O1 (frames 120..180), O5 (jump at 220..252), and O6 (open+tucked spins at 280..400).
            p1 = root / "a1.pose2d.json"
            p2 = root / "a2.pose2d.json"
            p1.write_text(json.dumps(_pose2d_doc("A1", fps=60, angle_deg=28.0)), encoding="utf-8")
            p2.write_text(json.dumps(_pose2d_doc("A2", fps=60, angle_deg=28.4)), encoding="utf-8")
            self.assertEqual(main(["annotate-pose2d", str(take_dir), "--shot", "S01", "--pose2d", str(p1), "--annotator", "A1"]), EXIT_OK)
            self.assertEqual(main(["annotate-pose2d", str(take_dir), "--shot", "S01", "--pose2d", str(p2), "--annotator", "A2"]), EXIT_OK)

            e1 = root / "a1.csv"
            e2 = root / "a2.csv"
            e1.write_text(
                "event,frame_index,phase,value,note\n"
                "blade_off,220,,,\n"
                "touchdown,252,,,\n"
                "rev_pass,280,open,1,\n"
                "rev_pass,320,open,2,\n"
                "rev_pass,350,tucked,3,\n"
                "rev_pass,368,tucked,4,\n"
                "rev_pass,387,tucked,5,\n",
                encoding="utf-8",
            )
            e2.write_text(
                "event,frame_index,phase,value,note\n"
                "blade_off,220,,,\n"
                "touchdown,253,,,\n"
                "rev_pass,280,open,1,\n"
                "rev_pass,321,open,2,\n"
                "rev_pass,350,tucked,3,\n"
                "rev_pass,369,tucked,4,\n"
                "rev_pass,387,tucked,5,\n",
                encoding="utf-8",
            )
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(e1), "--annotator", "A1"]), EXIT_OK)
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(e2), "--annotator", "A2"]), EXIT_OK)

            ev_path = run_metrics(take_dir, "S01", ["O1", "O5", "O6", "O2"], clip_id="multi-01")
            out_html = root / "unified-review.html"
            self.assertEqual(main(["review", str(ev_path), "--out", str(out_html)]), EXIT_OK)

            html = out_html.read_text(encoding="utf-8")
            self.assertIn("default-src 'none'", html)
            self.assertNotIn("<script", html.lower())
            self.assertIn("Fidelity-Gate Scorecard", html)
            self.assertIn("O1 · Carve Lean Over Time", html)
            self.assertIn("O5 · Jump Air-Time Annotator Spans", html)
            self.assertIn("O6 · Upright Spin Rate Timeline", html)
            self.assertIn("trace_radius_m", html)
            self.assertGreaterEqual(html.count("<svg"), 3)

            # Security & overwrite guardrails.
            self.assertEqual(evidence_review.main([str(ev_path), "--out", str(out_html)]), EXIT_INVALID_INPUT)
            self.assertEqual(evidence_review.main([str(ev_path), "--out", str(out_html), "--replace"]), EXIT_OK)
            self.assertEqual(evidence_review.main([str(ev_path), "--out", str(ev_path), "--replace"]), EXIT_INVALID_INPUT)
            sym = root / "sym.html"
            sym.symlink_to(out_html)
            self.assertEqual(evidence_review.main([str(ev_path), "--out", str(sym), "--replace"]), EXIT_INVALID_INPUT)
            self.assertEqual(
                evidence_review.main([str(ev_path), "--out", str(PKG_ROOT / "bad-unified.html")]),
                EXIT_PRECONDITION_UNMET,
            )
            self.assertEqual(
                evidence_review.main([str(ev_path), "--out", str(take_dir / "shots/S01/annotations/bad.html")]),
                EXIT_PRECONDITION_UNMET,
            )


if __name__ == "__main__":
    unittest.main()
