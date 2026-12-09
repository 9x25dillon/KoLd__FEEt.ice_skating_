"""Unit tests for O6 upright-spin draft pre-annotator and offline HTML review.

Pure Python standard-library synthetic regressions (no video files, GPU, or
external packages). Synthetic spin signals test zero-crossing pass detection,
period-based open/tucked segmentation, non-spin negative controls, and offline
HTML rendering; they are never fidelity evidence.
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
from edgework_video import o6_review
from edgework_video.cli import main
from edgework_video.intake import _deterministic_json_bytes, sha256_bytes
from edgework_video.metrics import run_metrics
from edgework_video.o6_spin import O6_DRAFT_NOTE_MARKER, preannotate_spin_from_pose2d


def _make_synthetic_spin_pose2d(
    *,
    fps: float = 60.0,
    duration_s: float = 4.0,
    omega_fn,
    camera_roll_deg: float = 0.0,
    shoulder_half_w: float = 52.0,
    frame_start: int = 0,
) -> dict:
    """Build synthetic `edgework-pose2d/1` frames where shoulders rotate at angular speed `omega_fn(t)` (rev/s)."""
    n = int(round(fps * duration_s))
    body_h = 260.0
    rad = math.radians(camera_roll_deg)
    c, s = math.cos(rad), math.sin(rad)

    def world_to_img(x_w: float, y_w: float) -> list[float]:
        x_img = c * x_w + s * y_w
        y_img = -s * x_w + c * y_w
        return [round(x_img, 3), round(-y_img, 3)]

    theta = -math.pi * 0.6
    frames = []
    dt = 1.0 / fps
    for i in range(n):
        t = i * dt
        w = omega_fn(t)
        theta += 2.0 * math.pi * w * dt
        proj = shoulder_half_w * math.sin(theta)
        cx, cy = 640.0, -640.0
        mid_y = cy + body_h
        frames.append({
            "frameIndex": frame_start + i,
            "bladeContact": world_to_img(cx, cy),
            "hipL": world_to_img(cx - 0.6 * proj, mid_y - 30.0),
            "hipR": world_to_img(cx + 0.6 * proj, mid_y - 30.0),
            "shoulderL": world_to_img(cx - proj, mid_y + 30.0),
            "shoulderR": world_to_img(cx + proj, mid_y + 30.0),
        })

    return {
        "schema": "edgework-pose2d/1",
        "shot": "S01",
        "annotator": "SYNTH",
        "view": {
            "cameraRollDeg": camera_roll_deg,
            "cameraRollErrorDeg": 0.5,
            "offPerpendicularDeg": 0.0,
            "steadySettleSec": 2.0,
        },
        "frames": frames,
    }


def _make_synthetic_spin_coco17(*, fps: float = 60.0, duration_s: float = 3.0, omega_rps: float = 2.5) -> dict:
    n = int(round(fps * duration_s))
    body_h = 240.0
    frames = []
    for i in range(n):
        theta = 2.0 * math.pi * omega_rps * (i / fps) - math.pi * 0.5
        proj = 48.0 * math.sin(theta)
        u_c, v_ice = 600.0, 660.0
        kps = [[u_c, v_ice - body_h - 40.0, 0.95] for _ in range(17)]
        kps[5] = [u_c - proj, v_ice - body_h - 30.0, 0.95]
        kps[6] = [u_c + proj, v_ice - body_h - 30.0, 0.95]
        kps[11] = [u_c - 0.6 * proj, v_ice - body_h + 30.0, 0.95]
        kps[12] = [u_c + 0.6 * proj, v_ice - body_h + 30.0, 0.95]
        kps[15] = [u_c - 5.0, v_ice, 0.95]
        kps[16] = [u_c + 5.0, v_ice, 0.95]
        frames.append({"frameIndex": i, "keypoints": kps})
    return {"format": "coco-17", "frames": frames}


def _make_synthetic_o6_take(root: Path, fps: int = 60) -> Path:
    take = root / "take-o6"
    n_frames = 5 * fps
    frames_doc = {
        "schema": "edgework-frames/1",
        "sourceSha256": "b" * 64,
        "frameCount": n_frames,
        "timeBase": f"1/{fps}",
        "nominalFps": fps,
        "medianDurationSec": 1.0 / fps,
        "vfr": False,
        "interlaced": False,
        "frames": [
            {
                "index": i,
                "pts": i,
                "timeBase": f"1/{fps}",
                "tExact": f"{i}/{fps}",
                "tSec": round(i / fps, 6),
                "durationSec": round(1.0 / fps, 6),
                "keyFrame": i == 0,
                "interlacedFrame": False,
                "topFieldFirst": False,
            }
            for i in range(n_frames)
        ],
    }

    def write_json(path: Path, doc: dict) -> str:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = _deterministic_json_bytes(doc)
        path.write_bytes(payload)
        return sha256_bytes(payload)

    f_hash = write_json(take / "probe/frames.json", frames_doc)
    s_hash = write_json(take / "probe/streams.json", {"streams": []})
    write_json(
        take / "manifest.json",
        {
            "schema": "edgework-take/1",
            "takeId": "synthetic-o6",
            "authorization": {"basis": "synthetic-fixture", "by": "test", "date": "2026-12-08", "scope": "research-only"},
            "subject": {"id": "synthetic", "consent": "not-a-person"},
            "mirrored": False,
            "playback": "live",
            "venue": "synthetic",
            "source": {"filename": "not-a-real-video", "sha256": "b" * 64, "sizeBytes": 1},
            "video": {
                "codec": "synthetic",
                "width": 1280,
                "height": 720,
                "frameCount": n_frames,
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


class TestO6SpinDraftAndReview(unittest.TestCase):
    def test_pull_in_spin_splits_open_and_tucked_with_camera_roll(self) -> None:
        # 1.5 rev/s open for 2.0s, then 3.5 rev/s tucked for 2.0s (true ratio = 2.333).
        pose = _make_synthetic_spin_pose2d(
            fps=60.0,
            duration_s=4.0,
            omega_fn=lambda t: 1.5 if t < 2.0 else 3.5,
            camera_roll_deg=7.0,
            frame_start=30,
        )
        draft = preannotate_spin_from_pose2d(pose, fps=60.0)
        self.assertEqual(draft["status"], "draft-unreviewed")
        self.assertFalse(draft["promotable"])
        seg = draft["segmentation"]
        self.assertEqual(seg["mode"], "open-tucked-split")
        self.assertAlmostEqual(seg["openRateRps"], 1.5, delta=0.15)
        self.assertAlmostEqual(seg["tuckedRateRps"], 3.5, delta=0.25)
        self.assertAlmostEqual(seg["pullInRatio"], 3.5 / 1.5, delta=0.35)
        self.assertTrue(all(ev["frame_index"] >= 30 for ev in draft["draftEvents"]))
        self.assertTrue(all(O6_DRAFT_NOTE_MARKER in ev["note"] for ev in draft["draftEvents"]))

    def test_constant_spin_coco17_and_steady_carve_negative_control(self) -> None:
        coco = _make_synthetic_spin_coco17(fps=60.0, duration_s=3.0, omega_rps=2.5)
        draft = preannotate_spin_from_pose2d(coco, fps=60.0)
        self.assertEqual(draft["segmentation"]["mode"], "constant-phase")
        self.assertAlmostEqual(draft["segmentation"]["meanRateRps"], 2.5, delta=0.15)

        # Steady carve with zero revolutions (tiny 1% shoulder jitter only) -> 0 false passes.
        carve = _make_synthetic_spin_pose2d(
            fps=60.0,
            duration_s=3.0,
            omega_fn=lambda t: 0.0,
            shoulder_half_w=40.0,
        )
        draft_carve = preannotate_spin_from_pose2d(carve, fps=60.0)
        self.assertEqual(draft_carve["passFrames"], [])
        self.assertEqual(draft_carve["draftEvents"], [])

    def test_cli_o6_draft_and_o6_review_for_draft_and_real_evidence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # 1. Draft flow: o6-draft -> o6-review.
            pose_path = root / "spin.pose2d.json"
            pose_path.write_text(
                json.dumps(
                    _make_synthetic_spin_pose2d(
                        fps=60.0, duration_s=4.0, omega_fn=lambda t: 1.5 if t < 2.0 else 3.5
                    )
                ),
                encoding="utf-8",
            )
            draft_csv = root / "spin.draft.csv"
            draft_json = root / "spin.o6-draft.json"
            self.assertEqual(
                main([
                    "o6-draft",
                    str(pose_path),
                    "--fps",
                    "60",
                    "--out",
                    str(draft_csv),
                    "--draft-json",
                    str(draft_json),
                ]),
                EXIT_OK,
            )
            draft_html = root / "spin-draft-review.html"
            self.assertEqual(main(["o6-review", str(draft_json), "--out", str(draft_html)]), EXIT_OK)
            html = draft_html.read_text(encoding="utf-8")
            self.assertIn("default-src 'none'", html)
            self.assertNotIn("<script", html.lower())
            self.assertIn("<svg", html)
            self.assertIn("draft-unreviewed", html)
            self.assertIn("open-tucked-split", html)

            # 2. Real O6 evidence sidecar flow: annotate A1 & A2 -> metrics O6 -> o6-review.
            take_dir = _make_synthetic_o6_take(root, fps=60)
            a1 = root / "a1.csv"
            a2 = root / "a2.csv"
            a1.write_text(
                "event,frame_index,phase,value,note\n"
                "rev_pass,10,open,1,\n"
                "rev_pass,50,open,2,\n"
                "rev_pass,90,open,3,\n"
                "rev_pass,120,tucked,4,\n"
                "rev_pass,138,tucked,5,\n"
                "rev_pass,157,tucked,6,\n"
                "rev_pass,177,tucked,7,\n",
                encoding="utf-8",
            )
            a2.write_text(
                "event,frame_index,phase,value,note\n"
                "rev_pass,10,open,1,\n"
                "rev_pass,51,open,2,\n"
                "rev_pass,90,open,3,\n"
                "rev_pass,120,tucked,4,\n"
                "rev_pass,139,tucked,5,\n"
                "rev_pass,157,tucked,6,\n"
                "rev_pass,178,tucked,7,\n",
                encoding="utf-8",
            )
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(a1), "--annotator", "A1"]), EXIT_OK)
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(a2), "--annotator", "A2"]), EXIT_OK)
            ev_path = run_metrics(take_dir, "S01", ["O6"], clip_id="spin-01")

            ev_html = root / "spin-evidence-review.html"
            self.assertEqual(o6_review.main([str(ev_path), "--out", str(ev_html)]), EXIT_OK)
            ev_text = ev_html.read_text(encoding="utf-8")
            self.assertIn("default-src 'none'", ev_text)
            self.assertNotIn("<script", ev_text.lower())
            self.assertIn("Upright Spin Evidence Review", ev_text)
            self.assertIn("pull_in_ratio", ev_text)
            self.assertIn("spin_decay_per_s", ev_text)
            self.assertIn("<svg", ev_text)

            # 3. Safety guardrails.
            self.assertEqual(
                main(["o6-draft", str(pose_path), "--out", str(take_dir / "shots/S01/annotations/DRAFT.csv")]),
                EXIT_PRECONDITION_UNMET,
            )
            self.assertEqual(
                main(["o6-draft", str(pose_path), "--out", str(PKG_ROOT / "never-write.csv")]),
                EXIT_PRECONDITION_UNMET,
            )
            self.assertEqual(o6_review.main([str(ev_path), "--out", str(ev_html)]), EXIT_INVALID_INPUT)
            self.assertEqual(o6_review.main([str(ev_path), "--out", str(ev_html), "--replace"]), EXIT_OK)
            self.assertEqual(o6_review.main([str(ev_path), "--out", str(ev_path), "--replace"]), EXIT_INVALID_INPUT)
            sym = root / "sym.html"
            sym.symlink_to(ev_html)
            self.assertEqual(o6_review.main([str(ev_path), "--out", str(sym), "--replace"]), EXIT_INVALID_INPUT)
            self.assertEqual(
                o6_review.main([str(ev_path), "--out", str(PKG_ROOT / "never-review.html")]),
                EXIT_PRECONDITION_UNMET,
            )


if __name__ == "__main__":
    unittest.main()
