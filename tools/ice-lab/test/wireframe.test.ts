// tools/ice-lab/test/wireframe.test.ts — verifies edgework-wireframe/1 schema,
// proportion-independent Pose/Clip/Track retargeting, physics-safe masking,
// coordinate-space conversion, confidence gating, and kinematics extraction.

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { DEFAULT_RIG, dir, norm } from "../game/motion/types.ts";
import type { Pose, Rig, Segment, Vec3 } from "../game/motion/types.ts";
import {
  WIREFRAME_BONES,
  WIREFRAME_SCHEMA,
  measureWireframeKinematics,
  poseToWireframeFrame,
  toYUp,
  wireframeFrameToPose,
  wireframeToClip,
  wireframeToTrack,
} from "../game/motion/wireframe.ts";
import type { WireframeSequence } from "../game/motion/wireframe.ts";

function angleDeg(a: Vec3, b: Vec3): number {
  const na = norm(a), nb = norm(b);
  const d = Math.max(-1, Math.min(1, na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]));
  return Math.acos(d) * 180 / Math.PI;
}

test("Pose -> Wireframe -> Pose round-trips cleanly across different skater proportions", () => {
  const original: Pose = {
    pelvis: 0.88,
    twist: 24,
    seg: {
      trunk: dir(0, 82),
      head: dir(15, 86),
      upperArmL: dir(-75, 10),
      forearmL: dir(-45, 25),
      upperArmR: dir(85, -15),
      forearmR: dir(60, 5),
      thighL: dir(0, -85),
      shinL: dir(180, -80),
      footL: dir(0, -15),
      thighR: dir(180, -35),
      shinR: dir(180, -45),
      footR: dir(180, -25),
    },
  };

  // Source skater is tall (1.78 m scale); target rig is compact (1.50 m scale).
  const tallRig: Rig = {
    ...DEFAULT_RIG,
    trunk: DEFAULT_RIG.trunk * 1.12,
    upperArm: DEFAULT_RIG.upperArm * 1.12,
    forearm: DEFAULT_RIG.forearm * 1.12,
    thigh: DEFAULT_RIG.thigh * 1.12,
    shin: DEFAULT_RIG.shin * 1.12,
  };
  const compactRig: Rig = {
    ...DEFAULT_RIG,
    trunk: DEFAULT_RIG.trunk * 0.90,
    upperArm: DEFAULT_RIG.upperArm * 0.90,
    forearm: DEFAULT_RIG.forearm * 0.90,
    thigh: DEFAULT_RIG.thigh * 0.90,
    shin: DEFAULT_RIG.shin * 0.90,
  };

  const wf = poseToWireframeFrame(original, 0, tallRig);
  assert.equal(WIREFRAME_BONES.length, 17);
  const recovered = wireframeFrameToPose(wf, "skater-local", { mask: "full-body", settleOnIce: false, rig: compactRig });

  for (const segName of Object.keys(original.seg ?? {}) as Segment[]) {
    assert.ok(recovered.seg?.[segName], `missing segment ${segName}`);
    assert.ok(angleDeg(original.seg![segName]!, recovered.seg![segName]!) < 1.0, `${segName} drifted over 1 deg`);
  }
  assert.ok(recovered.twist !== undefined && Math.abs(recovered.twist - 24) < 1.0);
});

test("arms-only and upper-body masks omit legs and pelvis so physics controls blade contact", () => {
  const wf = poseToWireframeFrame({
    pelvis: 0.85,
    twist: 18,
    seg: {
      trunk: dir(0, 80),
      upperArmL: dir(-80, 20),
      forearmL: dir(-60, 35),
      upperArmR: dir(80, 15),
      forearmR: dir(55, 20),
      thighL: dir(0, -70),
    },
  }, 0);

  const armsOnly = wireframeFrameToPose(wf, "skater-local", { mask: "arms-only" });
  assert.equal(armsOnly.pelvis, undefined);
  assert.equal(armsOnly.twist, undefined);
  assert.equal(armsOnly.seg?.thighL, undefined);
  assert.equal(armsOnly.seg?.trunk, undefined);
  assert.ok(armsOnly.seg?.upperArmL && armsOnly.seg?.forearmR);

  const upper = wireframeFrameToPose(wf, "skater-local", { mask: "upper-body" });
  assert.equal(upper.pelvis, undefined);
  assert.equal(upper.seg?.thighL, undefined);
  assert.ok(upper.seg?.trunk && upper.seg?.upperArmL && upper.twist !== undefined);
});

test("low-confidence joints are gated out and world-zup converts to right-handed Y-up", () => {
  assert.deepEqual(toYUp([1, 2, 3], "world-zup"), [1, 3, -2]);

  const wf = poseToWireframeFrame({ seg: { upperArmL: dir(-90, 0), forearmL: dir(-90, 15) } }, 0);
  const noisy = { ...wf, confidence: { wristL: 0.10, elbowL: 0.95, shoulderL: 0.95 } };
  const pose = wireframeFrameToPose(noisy, "skater-local", { mask: "arms-only", minConfidence: 0.5 });
  assert.ok(pose.seg?.upperArmL);
  assert.equal(pose.seg?.forearmL, undefined);
});

test("wireframe sequence converts to Clip/Track and measures pull-in ratio and yaw rate", () => {
  const wide = poseToWireframeFrame({ seg: { upperArmL: dir(-90, 0), forearmL: dir(-90, 0), upperArmR: dir(90, 0), forearmR: dir(90, 0) } }, 0);
  const tucked = poseToWireframeFrame({ seg: { upperArmL: dir(-15, -35), forearmL: dir(45, -10), upperArmR: dir(15, -35), forearmR: dir(-45, -10) } }, 0.5);

  const seq: WireframeSequence = {
    schema: WIREFRAME_SCHEMA,
    id: "wf-tuck-demo",
    name: "Tuck transition",
    category: "expression",
    meta: {
      fps: 30,
      coordSpace: "skater-local",
      extractor: "test-synthetic",
      cameraCompensated: true,
      provenance: "synthetic-roundtrip",
      styleTag: "lyrical",
      note: "Wide arms pulling into tight spin tuck.",
    },
    frames: [
      { ...wide, t: 0, rootYawRad: 0 },
      { ...wide, t: 0.1, rootYawRad: 0.6 },
      { ...tucked, t: 0.2, rootYawRad: 2.6 },
    ],
  };

  const kin = measureWireframeKinematics(seq);
  assert.equal(kin.frames, 3);
  assert.ok(kin.pullInRatio < 0.6, `expected pull-in ratio < 0.6, got ${kin.pullInRatio}`);
  assert.ok(kin.peakYawRateRadS > 15, `expected peak yaw rate > 15 rad/s, got ${kin.peakYawRateRadS}`);

  const c = wireframeToClip(seq, { mask: "upper-body" });
  assert.equal(c.id, "wf-tuck-demo");
  assert.ok(c.tags.includes("style:lyrical"));

  const tr = wireframeToTrack(seq, { mask: "upper-body" }, 30);
  assert.equal(tr.fps, 30);
  assert.ok(tr.poses.length >= 6);
});
