"""Standard-library argparse CLI for `edgework-video`."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Sequence

from . import EXIT_INVALID_INPUT, EXIT_OK, EdgeworkVideoError, __version__
from .annotate import run_annotate
from .bioes import (
    run_bioes_convert,
    run_bioes_draft,
    run_bioes_eval,
    run_bioes_eval_dataset,
    run_bioes_track,
)
from .bioes_review import run_bioes_review
from .calibrate import DEFAULT_HOLDOUT, DEFAULT_MAX_RESIDUAL_M, run_calibrate
from .evidence_review import run_evidence_review
from .intake import run_intake, verify_take
from .metrics import run_metrics
from .o6_review import run_o6_review
from .o6_spin import run_o6_draft
from .pose2d import run_annotate_pose2d
from .preflight import run_preflight
from .preview import run_preview
from .shots import run_shots
from .wireframe import run_export


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="edgework-video",
        description="EDGEWORK offline video intake, shots, annotation, evidence & wireframe export CLI.",
    )
    parser.add_argument("--version", action="version", version=f"edgework-video {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p_intake = sub.add_parser("intake", help="Probe an authorized video and write a take folder.")
    p_intake.add_argument("video", type=Path, help="Path to the source video file (never copied).")
    p_intake.add_argument("--manifest", required=True, type=Path, help="Operator take manifest JSON.")
    p_intake.add_argument("--takes-root", required=True, type=Path, help="Output root outside any git worktree.")
    p_intake.add_argument("--ffprobe", default="ffprobe", help="ffprobe executable (default: ffprobe).")

    p_shots = sub.add_parser("shots", help="Detect scene cuts and partition a take into shots.")
    p_shots.add_argument("take", type=Path, help="Path to a take directory containing manifest.json.")
    p_shots.add_argument("--video", required=True, type=Path, help="Path to the source video file.")
    p_shots.add_argument("--threshold", type=float, default=0.35, help="ffmpeg scene cut threshold in (0,1).")
    p_shots.add_argument("--min-shot-s", type=float, default=2.0, help="Minimum accepted shot duration in seconds.")
    p_shots.add_argument("--ffmpeg", default="ffmpeg", help="ffmpeg executable (default: ffmpeg).")

    p_annotate = sub.add_parser("annotate", help="Validate and record human event annotations CSV for a shot.")
    p_annotate.add_argument("take", type=Path, help="Path to a take directory containing manifest.json.")
    p_annotate.add_argument("--shot", required=True, help="Shot id (e.g. S01).")
    p_annotate.add_argument("--events", required=True, type=Path, help="Path to annotator events CSV.")
    p_annotate.add_argument("--annotator", required=True, help="Annotator id (e.g. A1, A2).")

    p_pose2d = sub.add_parser("annotate-pose2d", help="Validate and import human 2D keypoints for O1 lean evidence.")
    p_pose2d.add_argument("take", type=Path, help="Take directory outside any git worktree.")
    p_pose2d.add_argument("--shot", required=True, help="Accepted shot id from shots/shots.json.")
    p_pose2d.add_argument("--pose2d", required=True, type=Path, help="edgework-pose2d/1 JSON document.")
    p_pose2d.add_argument("--annotator", required=True, help="Independent human annotator id matching the document.")
    p_pose2d.add_argument("--replace", action="store_true", help="Explicitly replace different annotations for this identity.")

    p_calib = sub.add_parser("calibrate", help="Fit and hold-out-validate an ice-plane homography.")
    p_calib.add_argument("take", type=Path, help="Path to a take directory containing manifest.json.")
    p_calib.add_argument("--shot", required=True, help="Shot id (e.g. S01).")
    p_calib.add_argument("--venue", required=True, type=Path, help="Surveyed venue landmarks JSON.")
    p_calib.add_argument("--landmarks", required=True, type=Path, help="Image landmark pixel picks JSON.")
    p_calib.add_argument("--holdout", type=int, default=DEFAULT_HOLDOUT, help="Number of held-out landmarks (>=2).")
    p_calib.add_argument("--max-residual-m", type=float, default=DEFAULT_MAX_RESIDUAL_M, help="Gate B max held-out residual in metres (default 0.10).")

    p_metrics = sub.add_parser("metrics", help="Compute evidence-lane observables into edgework-evidence/1.")
    p_metrics.add_argument("take", type=Path, help="Path to a take directory containing manifest.json.")
    p_metrics.add_argument("--shot", required=True, help="Shot id (e.g. S01).")
    p_metrics.add_argument("--observables", required=True, help="Comma-separated observables (e.g. O5,O6).")
    p_metrics.add_argument("--clip", default=None, help="Optional clip id for the evidence filename.")

    p_export = sub.add_parser("export", help="Translate an edgework-wireframe/1 file into Clip, Track & QA JSON.")
    p_export.add_argument("wireframe", type=Path, help="Path to an edgework-wireframe/1 JSON file.")
    p_export.add_argument("--out-dir", required=True, type=Path, help="Output directory for clip/track/qa JSON.")
    p_export.add_argument("--mask", default="arms-head", help="Pose mask: 'arms-head' (cosmetic) or 'full' (showcase Track).")
    p_export.add_argument("--min-conf", type=float, default=0.5, help="Minimum per-joint confidence score.")

    p_preview = sub.add_parser("preview", help="Render an HTML wireframe preview strictly from an export JSON.")
    p_preview.add_argument("wireframe", type=Path, help="Path to an edgework-wireframe/1 JSON file.")
    p_preview.add_argument("--out", required=True, type=Path, help="Output HTML preview path.")

    p_verify = sub.add_parser("verify", help="Verify schemas, hashes, and PTS monotonicity of a take.")
    p_verify.add_argument("take", type=Path, help="Path to a take directory containing manifest.json.")

    p_bconv = sub.add_parser(
        "bioes-convert",
        help="Convert between EDGEWORK events CSV (blade_off/touchdown) and YourSkatingCoach BIOES JSON.",
    )
    p_bconv.add_argument("input", type=Path, help="Input events CSV or edgework-bioes/1 JSON.")
    p_bconv.add_argument("--out", required=True, type=Path, help="Output file path (outside git worktrees).")
    bconv_mode = p_bconv.add_mutually_exclusive_group(required=True)
    bconv_mode.add_argument("--to-bioes", action="store_true", help="Convert events CSV to edgework-bioes/1 JSON.")
    bconv_mode.add_argument("--to-events", action="store_true", help="Convert edgework-bioes/1 JSON to events CSV.")
    p_bconv.add_argument("--frame-count", type=int, default=None, help="Total frame count (required for CSV input without --frames-json).")
    p_bconv.add_argument("--frames-json", type=Path, default=None, help="Optional probe/frames.json for frame count, FPS, and PTS air time.")
    p_bconv.add_argument("--fps", type=float, default=None, help="Optional constant frame rate for air-time seconds.")
    p_bconv.add_argument("--replace", action="store_true", help="Overwrite an existing output file if content differs.")

    p_beval = sub.add_parser(
        "bioes-eval",
        help="Evaluate predicted vs. ground-truth jump BIOES sequences (YourSkatingCoach Eq. 3, F1, edit distance).",
    )
    p_beval.add_argument("--pred", type=Path, default=None, help="Predicted BIOES JSON or events CSV (single-clip mode).")
    p_beval.add_argument("--gt", type=Path, default=None, help="Ground-truth BIOES JSON or events CSV (single-clip mode).")
    p_beval.add_argument("--dataset", type=Path, default=None, help="Multi-clip JSON manifest [{clip, pred, gt, fps?, frameCount?}, ...].")
    p_beval.add_argument("--frame-count", type=int, default=None, help="Frame count when reading CSV inputs.")
    p_beval.add_argument("--frames-json", type=Path, default=None, help="Optional probe/frames.json for frame count, FPS, and PTS air time.")
    p_beval.add_argument("--fps", type=float, default=None, help="Optional constant frame rate for air-time seconds.")
    p_beval.add_argument("--out", type=Path, default=None, help="Optional JSON report path (outside git worktrees).")
    p_beval.add_argument("--replace", action="store_true", help="Overwrite an existing --out file if content differs.")

    p_btrack = sub.add_parser(
        "bioes-track",
        help="Track one skater across multi-person AlphaPose or COCO-17 pose JSON (YourSkatingCoach §3.1).",
    )
    p_btrack.add_argument("poses", type=Path, help="Multi-person AlphaPose list JSON or {frames: [{frameIndex, people}]} JSON.")
    p_btrack.add_argument("--out", required=True, type=Path, help="Output single-skater COCO-17 JSON (outside git worktrees).")
    p_btrack.add_argument("--init-person", type=int, default=None, help="Optional 0-based person index on first populated frame.")
    p_btrack.add_argument("--min-conf", type=float, default=0.2, help="Minimum joint confidence for weighted matching (default: 0.2).")
    p_btrack.add_argument("--max-step-px", type=float, default=None, help="Optional max pixel step before flagging a tracking gap.")
    p_btrack.add_argument("--replace", action="store_true", help="Overwrite an existing output file if content differs.")

    p_bdraft = sub.add_parser(
        "bioes-draft",
        help="Draft-only constrained Viterbi jump air-time pre-annotator from 2D pose JSON (never evidence).",
    )
    p_bdraft.add_argument("pose", type=Path, help="Input edgework-pose2d/1 or COCO-17 2D skeleton JSON.")
    p_bdraft.add_argument("--out", required=True, type=Path, help="Output draft events CSV (outside git worktrees and annotations/).")
    p_bdraft.add_argument("--bioes-out", type=Path, default=None, help="Optional companion edgework-bioes/1 draft JSON.")
    p_bdraft.add_argument("--fps", type=float, default=30.0, help="Frame rate in fps (default: 30.0).")
    p_bdraft.add_argument("--elevation-threshold", type=float, default=0.12, help="Normalized blade elevation threshold (default: 0.12).")
    p_bdraft.add_argument("--min-air-s", type=float, default=0.10, help="Minimum airborne duration in seconds (default: 0.10).")
    p_bdraft.add_argument("--enter-penalty", type=float, default=-3.0, help="CRF O->B transition penalty (default: -3.0).")
    p_bdraft.add_argument("--replace", action="store_true", help="Overwrite an existing output file if content differs.")

    p_breview = sub.add_parser(
        "bioes-review",
        help="Render a standalone offline HTML timeline review report from a BIOES JSON (read-only).",
    )
    p_breview.add_argument("bioes", type=Path, help="Input edgework-bioes/1 JSON file.")
    p_breview.add_argument("--out", required=True, type=Path, help="Output HTML report path (outside git worktrees).")
    p_breview.add_argument("--eval", dest="eval_json", type=Path, default=None, help="Optional bioes-eval JSON report to include.")
    p_breview.add_argument("--replace", action="store_true", help="Overwrite an existing HTML report.")

    p_o6draft = sub.add_parser(
        "o6-draft",
        help="Draft-only O6 upright-spin rev_pass pre-annotator from 2D pose JSON (never evidence).",
    )
    p_o6draft.add_argument("pose", type=Path, help="Input edgework-pose2d/1 or COCO-17 2D skeleton JSON.")
    p_o6draft.add_argument("--out", required=True, type=Path, help="Output draft rev_pass CSV (outside git worktrees and annotations/).")
    p_o6draft.add_argument("--draft-json", type=Path, default=None, help="Optional companion edgework-o6-draft/1 JSON.")
    p_o6draft.add_argument("--fps", type=float, default=30.0, help="Frame rate in fps (default: 30.0).")
    p_o6draft.add_argument("--min-amp", type=float, default=0.08, help="Minimum normalized shoulder oscillation amplitude (default: 0.08).")
    p_o6draft.add_argument("--min-rev-s", type=float, default=0.12, help="Minimum single-revolution period in seconds (default: 0.12).")
    p_o6draft.add_argument("--max-rev-s", type=float, default=1.50, help="Maximum single-revolution period in seconds (default: 1.50).")
    p_o6draft.add_argument("--pull-in-ratio", type=float, default=1.25, help="Minimum omega_tucked/omega_open ratio to split open vs tucked (default: 1.25).")
    p_o6draft.add_argument("--replace", action="store_true", help="Overwrite an existing output file if content differs.")

    p_o6review = sub.add_parser(
        "o6-review",
        help="Render a standalone offline HTML review report for an O6 evidence sidecar or O6 draft JSON.",
    )
    p_o6review.add_argument("input", type=Path, help="Input edgework-evidence/1 (O6) or edgework-o6-draft/1 JSON.")
    p_o6review.add_argument("--out", required=True, type=Path, help="Output HTML report path (outside git worktrees).")
    p_o6review.add_argument("--replace", action="store_true", help="Overwrite an existing HTML report.")

    p_preflight = sub.add_parser(
        "preflight",
        help="Check a raw video or ingested take against O1-O7 fidelity-gate prerequisites before annotating.",
    )
    p_preflight.add_argument("target", type=Path, help="Path to a take directory or raw video file (never copied).")
    p_preflight.add_argument("--observables", default="O1,O5,O6", help="Comma-separated observables (default: O1,O5,O6).")
    p_preflight.add_argument("--playback", default="live", help="Playback assumption for raw video (default: live).")
    p_preflight.add_argument("--shot", default="S01", help="Shot id to inspect for calibration in take directories (default: S01).")
    p_preflight.add_argument("--ffprobe", default="ffprobe", help="ffprobe executable for raw videos (default: ffprobe).")

    p_review = sub.add_parser(
        "review",
        help="Render a unified offline HTML review report for ANY edgework-evidence/1 sidecar (O1-O7).",
    )
    p_review.add_argument("evidence", type=Path, help="Input edgework-evidence/1 JSON file.")
    p_review.add_argument("--out", required=True, type=Path, help="Output HTML report path (outside git worktrees).")
    p_review.add_argument("--replace", action="store_true", help="Overwrite an existing HTML report.")

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        code = exc.code if isinstance(exc.code, int) else EXIT_INVALID_INPUT
        return code

    try:
        if args.command == "intake":
            take_dir = run_intake(
                video_path=args.video,
                manifest_path=args.manifest,
                takes_root=args.takes_root,
                ffprobe_bin=args.ffprobe,
            )
            print(json.dumps({"ok": True, "takeDir": str(take_dir)}))
            return EXIT_OK
        if args.command == "shots":
            shots_path = run_shots(
                take_dir=args.take,
                video_path=args.video,
                threshold=args.threshold,
                min_shot_s=args.min_shot_s,
                ffmpeg_bin=args.ffmpeg,
            )
            print(json.dumps({"ok": True, "shotsFile": str(shots_path)}))
            return EXIT_OK
        if args.command == "annotate":
            ann_path = run_annotate(
                take_dir=args.take,
                shot_id=args.shot,
                events_csv=args.events,
                annotator_id=args.annotator,
            )
            print(json.dumps({"ok": True, "annotationsFile": str(ann_path)}))
            return EXIT_OK
        if args.command == "annotate-pose2d":
            ann_path = run_annotate_pose2d(args.take, args.shot, args.pose2d, args.annotator, replace=args.replace)
            print(json.dumps({"ok": True, "annotationsFile": str(ann_path)}))
            return EXIT_OK
        if args.command == "calibrate":
            calib_path = run_calibrate(
                take_dir=args.take,
                shot_id=args.shot,
                venue_path=args.venue,
                landmarks_path=args.landmarks,
                holdout=args.holdout,
                max_residual_m=args.max_residual_m,
            )
            print(json.dumps({"ok": True, "calibrationFile": str(calib_path)}))
            return EXIT_OK
        if args.command == "metrics":
            obs_list = [item.strip() for item in args.observables.split(",") if item.strip()]
            ev_path = run_metrics(
                take_dir=args.take,
                shot_id=args.shot,
                observables=obs_list,
                clip_id=args.clip,
            )
            print(json.dumps({"ok": True, "evidenceFile": str(ev_path)}))
            return EXIT_OK
        if args.command == "export":
            written = run_export(
                wireframe_path=args.wireframe,
                out_dir=args.out_dir,
                mask=args.mask,
                min_conf=args.min_conf,
            )
            print(json.dumps({"ok": True, **{k: str(v) for k, v in written.items()}}))
            return EXIT_OK
        if args.command == "preview":
            info = run_preview(wireframe_path=args.wireframe, out_path=args.out)
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "verify":
            summary = verify_take(args.take)
            print(json.dumps({"ok": True, **summary}))
            return EXIT_OK
        if args.command == "bioes-convert":
            mode = "to-bioes" if args.to_bioes else "to-events"
            info = run_bioes_convert(
                input_path=args.input,
                out_path=args.out,
                mode=mode,
                frame_count=args.frame_count,
                frames_json=args.frames_json,
                fps=args.fps,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "bioes-eval":
            if args.dataset is not None:
                if args.pred is not None or args.gt is not None:
                    raise EdgeworkVideoError("Use either --dataset or --pred/--gt, not both.", EXIT_INVALID_INPUT)
                info = run_bioes_eval_dataset(
                    manifest_path=args.dataset,
                    out_path=args.out,
                    replace=args.replace,
                )
            else:
                if args.pred is None or args.gt is None:
                    raise EdgeworkVideoError("bioes-eval requires --pred and --gt (or --dataset).", EXIT_INVALID_INPUT)
                info = run_bioes_eval(
                    pred_path=args.pred,
                    gt_path=args.gt,
                    frame_count=args.frame_count,
                    frames_json=args.frames_json,
                    fps=args.fps,
                    out_path=args.out,
                    replace=args.replace,
                )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "bioes-track":
            info = run_bioes_track(
                input_path=args.poses,
                out_path=args.out,
                init_person=args.init_person,
                min_conf=args.min_conf,
                max_step_px=args.max_step_px,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "bioes-draft":
            info = run_bioes_draft(
                pose_path=args.pose,
                out_csv=args.out,
                fps=args.fps,
                elevation_threshold=args.elevation_threshold,
                min_air_sec=args.min_air_s,
                enter_jump_penalty=args.enter_penalty,
                bioes_out=args.bioes_out,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "bioes-review":
            info = run_bioes_review(
                bioes_path=args.bioes,
                out_path=args.out,
                eval_path=args.eval_json,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "o6-draft":
            info = run_o6_draft(
                pose_path=args.pose,
                out_csv=args.out,
                fps=args.fps,
                min_amp_norm=args.min_amp,
                min_rev_sec=args.min_rev_s,
                max_rev_sec=args.max_rev_s,
                pull_in_min_ratio=args.pull_in_ratio,
                draft_json_out=args.draft_json,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "o6-review":
            info = run_o6_review(
                input_path=args.input,
                out_path=args.out,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "preflight":
            obs_list = [item.strip() for item in args.observables.split(",") if item.strip()]
            info = run_preflight(
                target=args.target,
                observables=obs_list,
                playback=args.playback,
                shot_id=args.shot,
                ffprobe_bin=args.ffprobe,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        if args.command == "review":
            info = run_evidence_review(
                evidence_path=args.evidence,
                out_path=args.out,
                replace=args.replace,
            )
            print(json.dumps({"ok": True, **info}))
            return EXIT_OK
        raise EdgeworkVideoError(f"Unknown command: {args.command}", EXIT_INVALID_INPUT)
    except EdgeworkVideoError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return exc.exit_code


if __name__ == "__main__":
    raise SystemExit(main())
