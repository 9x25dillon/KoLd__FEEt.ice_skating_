"""Unit tests for YourSkatingCoach (arXiv:2410.20427v2) BIOES toolkit.

Pure Python standard-library synthetic regressions: no video files, GPU, or
external packages. Synthetic trajectories test decoder math, Eq. 1-3 metrics,
spin-vs-jump guardrails, and draft-only safety boundaries; they are never
fidelity evidence.
"""

from __future__ import annotations

import csv
import itertools
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

PKG_ROOT = Path(__file__).resolve().parents[1]
if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from edgework_video import EXIT_INVALID_INPUT, EXIT_OK, EXIT_PRECONDITION_UNMET, EdgeworkVideoError
from edgework_video.bioes import (
    BIOES_LABELS,
    DRAFT_NOTE_MARKER,
    augment_context_windows,
    bioes_to_events,
    default_transition_matrix,
    evaluate_bioes,
    evaluate_bioes_dataset,
    events_to_bioes,
    extract_flight_spans,
    levenshtein_distance,
    preannotate_jumps_from_pose2d,
    score_sequence,
    sequence_probability,
    track_skater_coco17,
    validate_bioes_tags,
    viterbi_decode,
)
from edgework_video import bioes_review
from edgework_video.cli import main


def _make_synthetic_pose2d(
    frame_count: int = 120,
    *,
    fps: float = 30.0,
    jumps: list[tuple[int, int, float]] | None = None,
    camera_roll_deg: float = 0.0,
    pan_v_per_frame: float = 0.25,
    frame_start: int = 0,
    spin_wobble_px: float = 0.0,
) -> dict:
    """Build a synthetic `edgework-pose2d/1` trajectory with optional parabolic jumps and camera pan."""
    jumps = jumps or []
    body_h = 260.0
    rad = math.radians(camera_roll_deg)
    c, s = math.cos(rad), math.sin(rad)

    def world_to_img(x_w: float, y_w: float) -> list[float]:
        # Inverse of _rotate_to_world_up: x_img = c*x_w + s*y_w, y_img = -s*x_w + c*y_w, v = -y_img
        x_img = c * x_w + s * y_w
        y_img = -s * x_w + c * y_w
        return [round(x_img, 3), round(-y_img, 3)]

    frames = []
    for t in range(frame_count):
        # Baseline ice y_up drifts slowly to simulate skating across perspective / camera pan.
        y_ice = -620.0 - pan_v_per_frame * t
        elev_px = 0.0
        for t0, t1, peak_norm in jumps:
            if t0 < t < t1:
                u = (t - t0) / (t1 - t0)
                # Parabolic flight curve: 0 at takeoff/landing, peak_norm * body_h at apex.
                elev_px = max(elev_px, 4.0 * u * (1.0 - u) * peak_norm * body_h)
        y_blade = y_ice + elev_px
        x_base = 520.0 + 1.5 * t
        wobble = spin_wobble_px * math.sin(2.0 * math.pi * t / 7.0)
        mid_y = y_blade + body_h
        frames.append({
            "frameIndex": frame_start + t,
            "bladeContact": world_to_img(x_base, y_blade),
            "hipL": world_to_img(x_base - 14.0 + wobble, mid_y - 30.0),
            "hipR": world_to_img(x_base + 14.0 - wobble, mid_y - 30.0),
            "shoulderL": world_to_img(x_base - 22.0 - wobble, mid_y + 30.0),
            "shoulderR": world_to_img(x_base + 22.0 + wobble, mid_y + 30.0),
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


def _make_synthetic_coco17(
    frame_count: int = 100,
    *,
    jumps: list[tuple[int, int, float]] | None = None,
    free_leg_lift_px: float = 0.0,
) -> dict:
    """Build a synthetic COCO-17 skeleton sequence (optionally with raised free ankle during spin)."""
    jumps = jumps or []
    body_h = 240.0
    frames = []
    for t in range(frame_count):
        v_ice = 650.0 + 0.2 * t
        elev_px = 0.0
        for t0, t1, peak_norm in jumps:
            if t0 < t < t1:
                u = (t - t0) / (t1 - t0)
                elev_px = max(elev_px, 4.0 * u * (1.0 - u) * peak_norm * body_h)
        v_support = v_ice - elev_px
        v_free = v_support - free_leg_lift_px * abs(math.sin(0.25 * t))
        u_c = 600.0 + 1.0 * t
        kps = [[u_c, v_support - body_h - 40.0, 0.95] for _ in range(17)]
        kps[5] = [u_c - 20.0, v_support - body_h - 30.0, 0.95]   # L shoulder
        kps[6] = [u_c + 20.0, v_support - body_h - 30.0, 0.95]   # R shoulder
        kps[11] = [u_c - 12.0, v_support - body_h + 30.0, 0.95]  # L hip
        kps[12] = [u_c + 12.0, v_support - body_h + 30.0, 0.95]  # R hip
        kps[15] = [u_c - 4.0, v_support, 0.95]                   # L ankle (supporting)
        kps[16] = [u_c + 12.0, v_free, 0.95]                     # R ankle (free)
        frames.append({"frameIndex": t, "keypoints": kps})
    return {"format": "coco-17", "frames": frames}


class TestBioesCrfAndViterbi(unittest.TestCase):
    def test_viterbi_and_partition_match_brute_force(self) -> None:
        emissions = [
            [0.4, 0.9, 2.5, -1.0],
            [0.1, 1.8, 0.6, -0.5],
            [-0.4, -0.2, 2.2, 0.3],
            [-0.6, 0.1, 2.0, 0.4],
            [0.2, -0.3, 0.5, 2.1],
            [1.3, 0.2, -0.9, 0.1],
        ]
        trans = default_transition_matrix(enter_jump_score=-0.4, stay_in_air_score=0.2)

        best_tags, best_score = viterbi_decode(emissions, transitions=trans)
        self.assertEqual(validate_bioes_tags(best_tags, strict_grammar=True), [])

        brute_best_score = -math.inf
        brute_best_tags: list[str] | None = None
        prob_sum = 0.0
        for seq in itertools.product(BIOES_LABELS, repeat=len(emissions)):
            s = score_sequence(emissions, seq, transitions=trans)
            p = sequence_probability(emissions, seq, transitions=trans)
            if validate_bioes_tags(seq, strict_grammar=True):
                self.assertEqual(s, -math.inf)
                self.assertEqual(p, 0.0)
            else:
                prob_sum += p
                if s > brute_best_score:
                    brute_best_score = s
                    brute_best_tags = list(seq)

        self.assertEqual(best_tags, brute_best_tags)
        self.assertAlmostEqual(best_score, brute_best_score, places=9)
        self.assertAlmostEqual(prob_sum, 1.0, places=9)

    def test_viterbi_repairs_illegal_argmax_sequences(self) -> None:
        # Raw argmax here is ["I", "E", "B", "B", "I", "I"] — completely illegal.
        emissions = [
            [0.0, 0.1, 5.0, 0.0],
            [0.0, 0.0, 0.0, 5.0],
            [0.0, 4.0, 0.0, 0.0],
            [0.0, 4.0, 2.0, 0.0],
            [0.0, 0.0, 4.0, 1.0],
            [0.0, 0.0, 4.0, 2.0],
        ]
        tags, _ = viterbi_decode(emissions)
        self.assertEqual(validate_bioes_tags(tags, strict_grammar=True), [])

    def test_back_to_back_combination_jump_grammar(self) -> None:
        tags = ["O", "B", "I", "E", "B", "I", "I", "E", "O"]
        self.assertEqual(validate_bioes_tags(tags, strict_grammar=True), [])
        spans = extract_flight_spans(tags, strict=True)
        self.assertEqual(len(spans), 2)
        self.assertEqual((spans[0].takeoff_frame, spans[0].landing_frame, spans[0].in_air_frames), (1, 3, 1))
        self.assertEqual((spans[1].takeoff_frame, spans[1].landing_frame, spans[1].in_air_frames), (4, 7, 2))


class TestBioesCsvBridgeAndMetrics(unittest.TestCase):
    def test_events_roundtrip_and_boundary_semantics(self) -> None:
        # Paper Table 1 style record: takeoff=31, landing=40 -> 8 strictly in-air I frames, 9 boundary intervals.
        rows = [
            {"event": "blade_off", "frame_index": 31},
            {"event": "touchdown", "frame_index": 40},
            {"event": "blade_off", "frame_index": 60},
            {"event": "touchdown", "frame_index": 72},
        ]
        tags = events_to_bioes(rows, frame_count=90)
        self.assertEqual(validate_bioes_tags(tags, strict_grammar=True), [])
        spans = extract_flight_spans(tags, strict=True)
        self.assertEqual(len(spans), 2)
        self.assertEqual(spans[0].in_air_frames, 8)
        self.assertEqual(spans[0].boundary_span_frames, 9)
        self.assertAlmostEqual(spans[0].to_dict(fps=30.0)["yourskatingcoachAirTimeSec"], 8 / 30.0, places=6)
        self.assertAlmostEqual(spans[0].to_dict(fps=30.0)["boundaryAirTimeSec"], 9 / 30.0, places=6)

        back = bioes_to_events(tags)
        self.assertEqual(
            [(r["event"], r["frame_index"]) for r in back],
            [("blade_off", 31), ("touchdown", 40), ("blade_off", 60), ("touchdown", 72)],
        )

    def test_events_to_bioes_rejects_bad_pairs(self) -> None:
        with self.assertRaises(EdgeworkVideoError):
            events_to_bioes([{"event": "blade_off", "frame_index": 10}], frame_count=30)
        with self.assertRaises(EdgeworkVideoError):
            # Adjacent frames leave zero `I` frames.
            events_to_bioes(
                [{"event": "blade_off", "frame_index": 10}, {"event": "touchdown", "frame_index": 11}],
                frame_count=30,
            )
        with self.assertRaises(EdgeworkVideoError):
            # Overlapping jumps.
            events_to_bioes(
                [
                    {"event": "blade_off", "frame_index": 10},
                    {"event": "touchdown", "frame_index": 20},
                    {"event": "blade_off", "frame_index": 20},
                    {"event": "touchdown", "frame_index": 28},
                ],
                frame_count=40,
            )

    def test_evaluate_bioes_eq3_exact_and_no_overlap_none(self) -> None:
        # GT: jump 1 has 10 I-frames (10..21), jump 2 has 8 I-frames (40..49).
        gt = events_to_bioes(
            [
                {"event": "blade_off", "frame_index": 10},
                {"event": "touchdown", "frame_index": 21},
                {"event": "blade_off", "frame_index": 40},
                {"event": "touchdown", "frame_index": 49},
            ],
            frame_count=70,
        )
        # Pred: jump 1 has 12 I-frames (+20%), jump 2 has 6 I-frames (-25%) -> mean = 22.5%.
        pred = events_to_bioes(
            [
                {"event": "blade_off", "frame_index": 9},
                {"event": "touchdown", "frame_index": 22},
                {"event": "blade_off", "frame_index": 41},
                {"event": "touchdown", "frame_index": 48},
            ],
            frame_count=70,
        )
        res = evaluate_bioes(pred, gt, fps=30.0)
        self.assertAlmostEqual(res["meanErrorPercentage"], 22.5, places=4)
        self.assertEqual(res["overlappingPredictions"], 2)
        self.assertEqual(res["unmatchedPredictions"], 0)
        self.assertEqual(res["missedGroundTruth"], 0)
        self.assertGreater(res["accuracyPct"], 85.0)
        self.assertEqual(res["segmentEditDistance"], 0)
        self.assertEqual(res["editDistance"], levenshtein_distance(pred, gt))

        # Total miss must report None, never 0.0%.
        all_o = ["O"] * 70
        miss = evaluate_bioes(all_o, gt, fps=30.0)
        self.assertIsNone(miss["meanErrorPercentage"])
        self.assertEqual(miss["overlappingPredictions"], 0)
        self.assertEqual(miss["missedGroundTruth"], 2)


class TestBioesDraftPreannotatorAndCli(unittest.TestCase):
    def test_preannotate_single_and_combo_jumps_with_roll_and_pan(self) -> None:
        # Combo of two jumps with non-zero camera roll (8 deg) and frame offset 50.
        pose_doc = _make_synthetic_pose2d(
            frame_count=150,
            fps=30.0,
            jumps=[(30, 48, 0.35), (85, 100, 0.30)],
            camera_roll_deg=8.0,
            pan_v_per_frame=0.35,
            frame_start=50,
        )
        draft = preannotate_jumps_from_pose2d(pose_doc, fps=30.0)
        self.assertEqual(draft["status"], "draft-unreviewed")
        self.assertFalse(draft["promotable"])
        self.assertEqual(len(draft["spans"]), 2)

        sp1, sp2 = draft["spans"]
        self.assertLessEqual(abs(sp1["takeoffFrame"] - (50 + 30)), 2)
        self.assertLessEqual(abs(sp1["landingFrame"] - (50 + 48)), 2)
        self.assertLessEqual(abs(sp2["takeoffFrame"] - (50 + 85)), 2)
        self.assertLessEqual(abs(sp2["landingFrame"] - (50 + 100)), 2)

        self.assertTrue(all(DRAFT_NOTE_MARKER in row["note"] for row in draft["draftEvents"]))

    def test_upright_spin_negative_control_produces_zero_false_jumps(self) -> None:
        # Upright spin on ice: horizontal shoulder/hip oscillation + slow perspective drift, zero jump.
        pose_spin = _make_synthetic_pose2d(
            frame_count=120,
            fps=30.0,
            jumps=[],
            camera_roll_deg=-4.0,
            pan_v_per_frame=0.2,
            spin_wobble_px=18.0,
        )
        draft_pose = preannotate_jumps_from_pose2d(pose_spin, fps=30.0)
        self.assertEqual(draft_pose["spans"], [])
        self.assertEqual(draft_pose["draftEvents"], [])

        # COCO-17 upright spin with lifted free foot (supporting ankle stays on ice).
        coco_spin = _make_synthetic_coco17(frame_count=100, jumps=[], free_leg_lift_px=95.0)
        draft_coco = preannotate_jumps_from_pose2d(coco_spin, fps=30.0)
        self.assertEqual(draft_coco["spans"], [])

        # COCO-17 actual jump is detected cleanly.
        coco_jump = _make_synthetic_coco17(frame_count=100, jumps=[(35, 51, 0.34)], free_leg_lift_px=20.0)
        draft_coco_jump = preannotate_jumps_from_pose2d(coco_jump, fps=30.0)
        self.assertEqual(len(draft_coco_jump["spans"]), 1)
        self.assertLessEqual(abs(draft_coco_jump["spans"][0]["takeoffFrame"] - 35), 2)
        self.assertLessEqual(abs(draft_coco_jump["spans"][0]["landingFrame"] - 51), 2)

    def test_cli_roundtrip_eval_draft_and_safety_guardrails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pose_path = root / "jump.pose2d.json"
            pose_doc = _make_synthetic_pose2d(
                frame_count=120, fps=30.0, jumps=[(35, 52, 0.35)], frame_start=10
            )
            pose_path.write_text(json.dumps(pose_doc), encoding="utf-8")

            draft_csv = root / "jump.draft.csv"
            draft_bioes = root / "jump.draft.bioes.json"
            rc = main([
                "bioes-draft",
                str(pose_path),
                "--fps",
                "30",
                "--out",
                str(draft_csv),
                "--bioes-out",
                str(draft_bioes),
            ])
            self.assertEqual(rc, EXIT_OK)
            self.assertTrue(draft_csv.is_file())
            self.assertTrue(draft_bioes.is_file())

            # Round-trip draft BIOES JSON -> events CSV preserves frameStart=10 offset.
            rt_csv = root / "roundtrip.csv"
            rc_rt = main(["bioes-convert", str(draft_bioes), "--to-events", "--out", str(rt_csv)])
            self.assertEqual(rc_rt, EXIT_OK)
            with rt_csv.open("r", encoding="utf-8", newline="") as fh:
                rt_rows = list(csv.DictReader(fh))
            self.assertEqual(len(rt_rows), 2)
            self.assertGreaterEqual(int(rt_rows[0]["frame_index"]), 43)

            # Convert GT CSV (frameStart=0) -> BIOES; mismatched frameStart (10 vs 0) must be rejected.
            gt_csv = root / "gt.csv"
            gt_csv.write_text(
                "event,frame_index,phase,value,note\n"
                "blade_off,35,,,gt\n"
                "touchdown,52,,,gt\n",
                encoding="utf-8",
            )
            gt_bioes = root / "gt.bioes.json"
            self.assertEqual(
                main([
                    "bioes-convert",
                    str(gt_csv),
                    "--to-bioes",
                    "--frame-count",
                    "120",
                    "--fps",
                    "30",
                    "--out",
                    str(gt_bioes),
                ]),
                EXIT_OK,
            )

            eval_out = root / "eval.json"
            self.assertEqual(
                main([
                    "bioes-eval",
                    "--pred",
                    str(draft_bioes),
                    "--gt",
                    str(gt_bioes),
                    "--fps",
                    "30",
                    "--out",
                    str(eval_out),
                ]),
                EXIT_INVALID_INPUT,
            )

            # Matching origin (frameStart=0) evaluates cleanly.
            pose_zero_path = root / "jump0.pose2d.json"
            pose_zero_path.write_text(
                json.dumps(_make_synthetic_pose2d(frame_count=120, fps=30.0, jumps=[(35, 52, 0.35)], frame_start=0)),
                encoding="utf-8",
            )
            draft0_csv = root / "jump0.draft.csv"
            draft0_bioes = root / "jump0.draft.bioes.json"
            self.assertEqual(
                main([
                    "bioes-draft",
                    str(pose_zero_path),
                    "--fps",
                    "30",
                    "--out",
                    str(draft0_csv),
                    "--bioes-out",
                    str(draft0_bioes),
                ]),
                EXIT_OK,
            )
            self.assertEqual(
                main([
                    "bioes-eval",
                    "--pred",
                    str(draft0_bioes),
                    "--gt",
                    str(gt_bioes),
                    "--fps",
                    "30",
                    "--out",
                    str(eval_out),
                ]),
                EXIT_OK,
            )
            report = json.loads(eval_out.read_text(encoding="utf-8"))
            self.assertEqual(report["overlappingPredictions"], 1)
            self.assertIsNotNone(report["meanErrorPercentage"])
            self.assertLess(report["meanErrorPercentage"], 25.0)

            # Safety guardrail 1: refuse writing into any annotations/ directory.
            bad_ann = root / "take-01" / "shots" / "S01" / "annotations" / "DRAFT.csv"
            self.assertEqual(
                main(["bioes-draft", str(pose_path), "--out", str(bad_ann)]),
                EXIT_PRECONDITION_UNMET,
            )

            # Safety guardrail 2: refuse writing inside a git worktree.
            bad_repo_path = PKG_ROOT / "should-never-be-written.csv"
            self.assertEqual(
                main(["bioes-draft", str(pose_path), "--out", str(bad_repo_path)]),
                EXIT_PRECONDITION_UNMET,
            )
            self.assertFalse(bad_repo_path.exists())

            # Safety guardrail 3: refuse clobbering different content without --replace.
            draft_csv.write_text("event,frame_index\n", encoding="utf-8")
            self.assertEqual(
                main(["bioes-draft", str(pose_path), "--out", str(draft_csv)]),
                EXIT_INVALID_INPUT,
            )
            self.assertEqual(
                main(["bioes-draft", str(pose_path), "--out", str(draft_csv), "--replace"]),
                EXIT_OK,
            )


class TestBioesTrackerDatasetAugmentAndReview(unittest.TestCase):
    def test_alphapose_tracker_tracks_skater_past_coach_and_flags_gaps(self) -> None:
        # Build flat-51 AlphaPose results: skater glides and jumps; a higher-score coach stands at u=180.
        base_skater = _make_synthetic_coco17(frame_count=90, jumps=[(30, 46, 0.34)])["frames"]
        alphapose_rows = []
        for fr in base_skater:
            t = fr["frameIndex"]
            # Coach standing near the boards (higher score after frame 0 so naive max-score would fail!).
            coach_kps = []
            for j in range(17):
                coach_kps.extend([180.0 + (j % 3) * 6.0, 420.0 + j * 12.0, 0.99])
            alphapose_rows.append({
                "image_id": f"frame_{t:04d}.jpg",
                "score": 1.2 if t == 0 else 4.5,
                "keypoints": coach_kps,
            })
            # Drop the skater on frame 15 to test gap handling with max_step_px.
            if t == 15:
                continue
            skater_flat = []
            for j, pt in enumerate(fr["keypoints"]):
                # Occlude wrists (joints 9, 10) mid-jump to test confidence weighting.
                conf = 0.05 if (32 <= t <= 42 and j in (9, 10)) else pt[2]
                skater_flat.extend([pt[0], pt[1], conf])
            alphapose_rows.append({
                "image_id": f"frame_{t:04d}.jpg",
                "score": 3.0,
                "keypoints": skater_flat,
            })

        tracked = track_skater_coco17(alphapose_rows, min_conf=0.2, max_step_px=120.0)
        summary = tracked["trackingSummary"]
        self.assertEqual(summary["frameCount"], 90)
        self.assertEqual(summary["gapFrames"], 1)
        self.assertEqual(summary["trackingGaps"], [15])
        self.assertTrue(tracked["frames"][15]["heldFromPrevious"])

        # Tracked skater stays around u>=600 (never snapped to coach at u=180) and detects the jump.
        self.assertGreater(tracked["frames"][50]["keypoints"][15][0], 500.0)
        draft = preannotate_jumps_from_pose2d(tracked, fps=30.0)
        self.assertEqual(len(draft["spans"]), 1)
        self.assertLessEqual(abs(draft["spans"][0]["takeoffFrame"] - 30), 2)
        self.assertLessEqual(abs(draft["spans"][0]["landingFrame"] - 46), 2)

    def test_context_window_augmentation_paper_section4(self) -> None:
        # 120-frame clip with jump at [40, 52]: 30-frame margin gives start in [0..10], end in [82..119].
        tags = events_to_bioes(
            [{"event": "blade_off", "frame_index": 40}, {"event": "touchdown", "frame_index": 52}],
            frame_count=120,
        )
        windows = augment_context_windows(tags, min_context_frames=30, step_frames=5)
        self.assertGreater(len(windows), 1)
        for win in windows:
            self.assertFalse(win["contextLimited"])
            spans = extract_flight_spans(win["tags"], strict=True)
            self.assertEqual(len(spans), 1)
            self.assertGreaterEqual(spans[0].takeoff_frame, 30)
            self.assertGreaterEqual(len(win["tags"]) - 1 - spans[0].landing_frame, 30)

        capped = augment_context_windows(tags, min_context_frames=30, step_frames=1, max_samples=12)
        self.assertEqual(len(capped), 12)

        # Short clip without 30 frames of margin returns full clip flagged contextLimited=True.
        short_tags = events_to_bioes(
            [{"event": "blade_off", "frame_index": 10}, {"event": "touchdown", "frame_index": 20}],
            frame_count=35,
        )
        short_win = augment_context_windows(short_tags, min_context_frames=30)
        self.assertEqual(len(short_win), 1)
        self.assertTrue(short_win[0]["contextLimited"])

    def test_dataset_evaluation_and_cli_track_eval_review_pipeline(self) -> None:
        # Pooled Eq. 3 check: clip A has +20% (12 vs 10), clip B has -25% (6 vs 8) -> pooled 22.5%.
        gt_a = events_to_bioes([{"event": "blade_off", "frame_index": 10}, {"event": "touchdown", "frame_index": 21}], 50)
        pr_a = events_to_bioes([{"event": "blade_off", "frame_index": 9}, {"event": "touchdown", "frame_index": 22}], 50)
        gt_b = events_to_bioes([{"event": "blade_off", "frame_index": 15}, {"event": "touchdown", "frame_index": 24}], 50)
        pr_b = events_to_bioes([{"event": "blade_off", "frame_index": 16}, {"event": "touchdown", "frame_index": 23}], 50)

        ds = evaluate_bioes_dataset([("clip-a", pr_a, gt_a, 30.0), ("clip-b", pr_b, gt_b, 30.0)])
        self.assertEqual(ds["clipCount"], 2)
        self.assertAlmostEqual(ds["meanErrorPercentage"], 22.5, places=4)
        self.assertEqual(ds["overlappingPredictions"], 2)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # Multi-person grouped JSON -> bioes-track -> bioes-draft -> bioes-eval --dataset -> bioes-review.
            coco_frames = _make_synthetic_coco17(frame_count=100, jumps=[(35, 51, 0.34)])["frames"]
            multi_path = root / "multi.json"
            multi_path.write_text(
                json.dumps({
                    "frames": [
                        {"frameIndex": fr["frameIndex"], "people": [{"score": 2.5, "keypoints": fr["keypoints"]}]}
                        for fr in coco_frames
                    ]
                }),
                encoding="utf-8",
            )
            tracked_path = root / "tracked.coco17.json"
            self.assertEqual(
                main(["bioes-track", str(multi_path), "--out", str(tracked_path), "--max-step-px", "100"]),
                EXIT_OK,
            )

            draft_csv = root / "tracked.draft.csv"
            draft_bioes = root / "tracked.draft.bioes.json"
            self.assertEqual(
                main(["bioes-draft", str(tracked_path), "--fps", "30", "--out", str(draft_csv), "--bioes-out", str(draft_bioes)]),
                EXIT_OK,
            )

            gt_csv = root / "gt.csv"
            gt_csv.write_text("event,frame_index\nblade_off,35\ntouchdown,51\n", encoding="utf-8")
            manifest = root / "dataset.json"
            manifest.write_text(
                json.dumps([{"clip": "jump-01", "pred": str(draft_bioes), "gt": str(gt_csv), "frameCount": 100, "fps": 30}]),
                encoding="utf-8",
            )
            eval_json = root / "dataset-eval.json"
            self.assertEqual(main(["bioes-eval", "--dataset", str(manifest), "--out", str(eval_json)]), EXIT_OK)

            html_out = root / "review.html"
            self.assertEqual(
                main(["bioes-review", str(draft_bioes), "--eval", str(eval_json), "--out", str(html_out)]),
                EXIT_OK,
            )
            html = html_out.read_text(encoding="utf-8")
            self.assertIn("default-src 'none'", html)
            self.assertNotIn("<script", html.lower())
            self.assertIn("<svg", html)
            self.assertIn("<polyline", html)
            self.assertIn("draft-unreviewed", html)
            self.assertIn("Benchmark Evaluation", html)

            # Standalone module entrypoint also works and enforces --replace / security rules.
            self.assertEqual(bioes_review.main([str(draft_bioes), "--out", str(html_out)]), EXIT_INVALID_INPUT)
            self.assertEqual(
                bioes_review.main([str(draft_bioes), "--out", str(html_out), "--replace"]),
                EXIT_OK,
            )
            self.assertEqual(
                bioes_review.main([str(draft_bioes), "--out", str(draft_bioes), "--replace"]),
                EXIT_INVALID_INPUT,
            )
            sym = root / "link.html"
            sym.symlink_to(html_out)
            self.assertEqual(bioes_review.main([str(draft_bioes), "--out", str(sym), "--replace"]), EXIT_INVALID_INPUT)
            self.assertEqual(
                bioes_review.main([str(draft_bioes), "--out", str(PKG_ROOT / "bad-review.html")]),
                EXIT_PRECONDITION_UNMET,
            )


if __name__ == "__main__":
    unittest.main()
