"""Golden synthetic end-to-end pipeline test connecting video-pose, edgework-video, and TS motion.

Runs unconditionally in CI (`ice-lab-checks.yml` sets up Node 24/26 before running
`python3 -m unittest discover -s tools/edgework-video/tests`):
  1. Generates a synthetic `edgework-wireframe/1` file in a temporary directory via
     `tools/video-pose/backends.py` (`generate_synthetic_sequence`, stdlib-compatible) and,
     when `numpy` is installed, cross-checks `tools/video-pose/cli.py demo`.
  2. Runs `edgework-video export` (Clip + Track + QA) on that file for both `arms-head` and `full`.
  3. Runs TypeScript `parseWireframeJson` + `wireframeToClip` + `sample()` + `joints()` + `bakeTrack()`
     from `tools/ice-lab/game/motion/` on the exact same file.
  4. Asserts the Python-exported Clip and TS `wireframeToClip` agree within the writer profile's
     rounding (directions <= 5e-7, pelvis <= 5e-6 m, twist <= 5e-4 deg), and that both Clips satisfy
     all `Clip` invariants and sample to finite unit-norm poses over their entire duration.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import types
import unittest

PKG_ROOT = Path(__file__).resolve().parents[1]
TOOLS_DIR = PKG_ROOT.parent
VIDEO_POSE_DIR = TOOLS_DIR / "video-pose"
ICE_LAB_MOTION_DIR = TOOLS_DIR / "ice-lab" / "game" / "motion"

if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from edgework_video import EXIT_OK
from edgework_video.cli import main as edgework_video_main
from edgework_video.schemas import validate_wireframe_export


def _load_video_pose_backends() -> types.ModuleType:
    pkg_name = "_golden_video_pose"
    if pkg_name not in sys.modules:
        pkg = types.ModuleType(pkg_name)
        pkg.__path__ = [str(VIDEO_POSE_DIR)]  # type: ignore[attr-defined]
        sys.modules[pkg_name] = pkg
    spec = importlib.util.spec_from_file_location(f"{pkg_name}.backends", VIDEO_POSE_DIR / "backends.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[f"{pkg_name}.backends"] = mod
    spec.loader.exec_module(mod)
    return mod


_TS_HARNESS = """
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [motionDir, wfPath, ewClipPath, mask] = process.argv.slice(2);
const typesMod = await import(pathToFileURL(`${motionDir}/types.ts`).href);
const trackMod = await import(pathToFileURL(`${motionDir}/track.ts`).href);
const wfMod = await import(pathToFileURL(`${motionDir}/wireframe.ts`).href);

const CATEGORIES = new Set(["fall", "expression", "spin", "transition", "leg", "recovery", "step", "ceremony", "idle"]);

function validateMotionClip(c, label) {
  if (!c || typeof c !== "object") throw new Error(`${label}: clip must be object`);
  if (typeof c.id !== "string" || !c.id) throw new Error(`${label}: missing id`);
  if (typeof c.name !== "string" || !c.name) throw new Error(`${label}: missing name`);
  if (!CATEGORIES.has(c.category)) throw new Error(`${label}: invalid category ${c.category}`);
  if (typeof c.duration !== "number" || !Number.isFinite(c.duration) || c.duration <= 0) {
    throw new Error(`${label}: invalid duration ${c.duration}`);
  }
  if (typeof c.loop !== "boolean") throw new Error(`${label}: loop must be boolean`);
  if (!Array.isArray(c.tags) || !c.tags.every(t => typeof t === "string")) throw new Error(`${label}: invalid tags`);
  if (typeof c.note !== "string" || c.note.length <= 15) throw new Error(`${label}: note too short`);
  if (!Array.isArray(c.keys) || c.keys.length === 0) throw new Error(`${label}: empty keys`);
  if (c.keys[c.keys.length - 1].t > c.duration + 1e-9) throw new Error(`${label}: key exceeds duration`);

  let prevT = -Infinity;
  for (let i = 0; i < c.keys.length; i++) {
    const k = c.keys[i];
    if (typeof k.t !== "number" || !Number.isFinite(k.t) || k.t <= prevT) {
      throw new Error(`${label}: non-increasing key.t at ${i}`);
    }
    prevT = k.t;
  }

  for (let s = 0; s <= 24; s++) {
    const t = (c.duration * s) / 24;
    const p = typesMod.sample(c, t);
    for (const [seg, vec] of Object.entries(p.seg ?? {})) {
      if (!typesMod.SEGMENTS.includes(seg)) throw new Error(`${label}: unknown segment ${seg}`);
      if (!Array.isArray(vec) || vec.length !== 3 || !vec.every(Number.isFinite)) {
        throw new Error(`${label}: non-finite segment ${seg} at t=${t}`);
      }
      const n = Math.hypot(vec[0], vec[1], vec[2]);
      if (Math.abs(n - 1) > 1e-5) throw new Error(`${label}: non-unit segment ${seg} norm=${n}`);
    }
    if (p.pelvis !== undefined && !Number.isFinite(p.pelvis)) throw new Error(`${label}: non-finite pelvis`);
    if (p.twist !== undefined && !Number.isFinite(p.twist)) throw new Error(`${label}: non-finite twist`);
    const fk = typesMod.joints(p);
    for (const [jName, pt] of Object.entries(fk)) {
      if (!pt.every(Number.isFinite)) throw new Error(`${label}: non-finite FK joint ${jName}`);
    }
    // Same ice-penetration invariant as tools/ice-lab/test/motion.test.ts line 47.
    if (p.pelvis !== undefined && typesMod.lowestPoint(p) <= -0.12) {
      throw new Error(`${label}: pose penetrates ice (${typesMod.lowestPoint(p)} m)`);
    }
  }
  const baked = trackMod.bakeTrack(c);
  const midPose = trackMod.trackPose(baked, c.duration * 0.5);
  if (!midPose || typeof midPose !== "object") throw new Error(`${label}: trackPose failed`);
}

const rawText = readFileSync(wfPath, "utf8");
const seq = wfMod.parseWireframeJson(rawText, true);
const tsClip = wfMod.wireframeToClip(seq, { mask, minConfidence: 0.5, strictConfidence: true });
const ewClip = JSON.parse(readFileSync(ewClipPath, "utf8"));

validateMotionClip(tsClip, "tsClip");
validateMotionClip(ewClip, "ewClip");

let maxSegDiff = 0, maxPelvisDiff = 0, maxAxisDiff = 0, maxTwistDiff = 0, maxTimeDiff = 0;
if (tsClip.keys.length !== ewClip.keys.length) {
  throw new Error(`key count mismatch: TS=${tsClip.keys.length} vs EW=${ewClip.keys.length}`);
}
for (let i = 0; i < tsClip.keys.length; i++) {
  const kt = tsClip.keys[i];
  // wireframeToClip wraps keys through types.ts clip(), which applies onIce(pose), whereas
  // edgework-video's export profile leaves poses unsettled (sample() applies onIce at playback).
  // Compare raw poses when unsettled poses are above ice floors, and onIce-settled poses when full-body leans touch floor.
  const rawKePose = ewClip.keys[i].pose;
  const settledKePose = mask === "full" ? typesMod.onIce(rawKePose) : rawKePose;
  maxTimeDiff = Math.max(maxTimeDiff, Math.abs(kt.t - ewClip.keys[i].t));
  const st = Object.keys(kt.pose.seg ?? {}).sort();
  const se = Object.keys(settledKePose.seg ?? {}).sort();
  if (JSON.stringify(st) !== JSON.stringify(se)) {
    throw new Error(`frame ${i} segment set mismatch: ${st} vs ${se}`);
  }
  for (const seg of st) {
    for (let d = 0; d < 3; d++) {
      maxSegDiff = Math.max(maxSegDiff, Math.abs(kt.pose.seg[seg][d] - settledKePose.seg[seg][d]));
    }
  }
  if (kt.pose.pelvis !== undefined || rawKePose.pelvis !== undefined) {
    maxPelvisDiff = Math.max(maxPelvisDiff, Math.abs((kt.pose.pelvis ?? 0) - (rawKePose.pelvis ?? 0)));
  }
  for (const ax of ["pelvisRight", "pelvisUp"]) {
    if (kt.pose[ax] || rawKePose[ax]) {
      for (let d = 0; d < 3; d++) {
        maxAxisDiff = Math.max(maxAxisDiff, Math.abs(kt.pose[ax][d] - rawKePose[ax][d]));
      }
    }
  }
  if (kt.pose.twist !== undefined || rawKePose.twist !== undefined) {
    maxTwistDiff = Math.max(maxTwistDiff, Math.abs((kt.pose.twist ?? 0) - (rawKePose.twist ?? 0)));
  }
}

console.log(JSON.stringify({
  keys: tsClip.keys.length,
  durationDiff: Math.abs(tsClip.duration - ewClip.duration),
  maxTimeDiff,
  maxSegDiff,
  maxPelvisDiff,
  maxAxisDiff,
  maxTwistDiff,
}));
"""


@unittest.skipIf(shutil.which("node") is None, "node executable not on PATH")
class TestGoldenSyntheticPipeline(unittest.TestCase):
    def test_video_pose_to_edgework_export_and_ts_wireframe_to_clip_agree(self) -> None:
        backends = _load_video_pose_backends()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            seq = backends.generate_synthetic_sequence("carve", fps=30.0)
            self.assertEqual(validate_wireframe_export(seq), [])

            wf_path = root / "synthetic-carve.wireframe.json"
            wf_path.write_text(json.dumps(seq, indent=2) + "\n", encoding="utf-8")

            # When numpy is installed locally, also verify `cli.py demo --scenario carve` writes a valid export.
            if importlib.util.find_spec("numpy") is not None:
                demo_dir = root / "demo"
                demo_proc = subprocess.run(
                    [sys.executable, str(VIDEO_POSE_DIR / "cli.py"), "demo", "--scenario", "carve", "--fps", "30", "--out", str(demo_dir)],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(demo_proc.returncode, 0, demo_proc.stderr)
                demo_wf = json.loads((demo_dir / "synthetic-carve.wireframe.json").read_text(encoding="utf-8"))
                self.assertEqual(validate_wireframe_export(demo_wf), [])

            ts_runner = root / "check_clip.mjs"
            ts_runner.write_text(_TS_HARNESS, encoding="utf-8")

            for scenario, mask, seg_tol in (("carve", "arms-head", 5e-7), ("spin", "full", 5e-7), ("carve", "full", 2e-5)):
                sc_seq = seq if scenario == "carve" else backends.generate_synthetic_sequence(scenario, fps=30.0)
                sc_wf = wf_path if scenario == "carve" else (root / f"synthetic-{scenario}.wireframe.json")
                if scenario != "carve":
                    self.assertEqual(validate_wireframe_export(sc_seq), [])
                    sc_wf.write_text(json.dumps(sc_seq, indent=2) + "\n", encoding="utf-8")
                export_dir = root / f"export-{scenario}-{mask}"
                rc = edgework_video_main(["export", str(sc_wf), "--out-dir", str(export_dir), "--mask", mask, "--min-conf", "0.5"])
                self.assertEqual(rc, EXIT_OK)

                clip_path = export_dir / f"synthetic-{scenario}.clip.json"
                track_path = export_dir / f"synthetic-{scenario}.track.json"
                qa_path = export_dir / f"synthetic-{scenario}.qa.json"
                self.assertTrue(clip_path.is_file())
                self.assertTrue(track_path.is_file())
                self.assertTrue(qa_path.is_file())

                qa_doc = json.loads(qa_path.read_text(encoding="utf-8"))
                self.assertEqual(qa_doc["acceptedFrames"], len(sc_seq["frames"]))
                self.assertEqual(qa_doc["rejectedFrames"], 0)

                proc = subprocess.run(
                    ["node", str(ts_runner), str(ICE_LAB_MOTION_DIR), str(sc_wf), str(clip_path), mask],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(proc.returncode, 0, f"TS clip validation failed ({scenario}/{mask}): {proc.stderr}")
                summary = json.loads(proc.stdout.strip())
                self.assertEqual(summary["keys"], len(sc_seq["frames"]))
                self.assertLessEqual(summary["durationDiff"], 5e-7)
                self.assertLessEqual(summary["maxTimeDiff"], 5e-7)
                # Writer profile rounds unit directions to 6 dp (<= 5e-7), pelvis to 5 dp (<= 5e-6), twist to 3 dp (<= 5e-4);
                # when full-body 22-deg carve lean settles shinL onIce, 5e-6 pelvis rounding propagates to <= 2e-5 rad.
                self.assertLessEqual(summary["maxSegDiff"], seg_tol + 1e-12)
                self.assertLessEqual(summary["maxPelvisDiff"], 5e-6 + 1e-12)
                self.assertLessEqual(summary["maxAxisDiff"], 5e-7 + 1e-12)
                self.assertLessEqual(summary["maxTwistDiff"], 5e-4 + 1e-9)


if __name__ == "__main__":
    unittest.main()
