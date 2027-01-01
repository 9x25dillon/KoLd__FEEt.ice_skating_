// game/motion/falls.ts — what a fall looks like: a library of falls, and the choice of one from the sim's own fall.
//
// The sim decides THAT she falls and why (sim/types.ts FALL: lean exceeded, balance lost, toe pick,
// landing, the boards, pitched) and to which side; this only says how it looks, the way skater.gd's
// hip-first fall pose already does. Each fall is built from the physical phases a real one passes
// through: the tip (still on the blades, the body past what they hold), the buckle (knees give, arms
// react), the impact (the first part to take the ice), and the settle (where she ends). An IMPACT
// names which part takes the ice and where the body goes; it is written for her left side, mirrored
// for her right, and played with one of three arm reactions (brace toward the ice, tuck in, fling
// out), so every combination is its own distinct fall. Then a short library of getting up.
//
// AUTHORED shapes and timings, judged by eye against skating footage, not measured. Per the design
// bible's anti-goals a fall is ordinary and never shamed; the getting-up clips are part of the program.

import { clip, dir, mirrorClip, turnPose, UP } from "./types.ts";
import type { Clip, Key, Pose, Segment, Vec3 } from "./types.ts";
import { FALL } from "../../sim/types.ts";

type Arms = "brace" | "tuck" | "fling";
type Phase = "tip" | "buckle" | "impact" | "settle";
type BodyKind = "side" | "forward" | "prone" | "back" | "supine" | "boards" | "kneel";
const ARMS: readonly Arms[] = ["brace", "tuck", "fling"];

/** Arm segments for a reaction, tuned to how the body meets the ice and which phase of the fall plays. */
function arms(react: Arms, toward: number, kind: BodyKind, phase: Phase): Partial<Record<Segment, Vec3>> {
  const down = phase === "impact" || phase === "settle", settled = phase === "settle";
  if (react === "fling") {
    // Flail wide and upward while balance gives way; gravity brings both arms down onto/along the ice at settle.
    if (phase === "tip") return {
      upperArmL: dir(toward + 180 - 65, 22), forearmL: dir(toward + 180 - 75, 42),
      upperArmR: dir(toward + 180 + 65, 22), forearmR: dir(toward + 180 + 75, 42),
    };
    if (phase === "buckle") return {
      upperArmL: dir(toward + 180 - 70, 38), forearmL: dir(toward + 180 - 80, 52),
      upperArmR: dir(toward + 180 + 70, 38), forearmR: dir(toward + 180 + 80, 52),
    };
    if (kind === "prone") return settled
      ? { upperArmL: dir(-100, -10), forearmL: dir(-62, -4), upperArmR: dir(100, -10), forearmR: dir(62, -4) }
      : { upperArmL: dir(-112, 4), forearmL: dir(-88, -6), upperArmR: dir(112, 4), forearmR: dir(88, -6) };
    if (kind === "kneel") return settled
      ? { upperArmL: dir(-88, -42), forearmL: dir(-50, -35), upperArmR: dir(88, -42), forearmR: dir(50, -35) }
      : { upperArmL: dir(-105, -10), forearmL: dir(-80, 12), upperArmR: dir(105, -10), forearmR: dir(80, 12) };
    if (kind === "side") return settled
      ? { upperArmL: dir(-115, -12), forearmL: dir(-92, -4), upperArmR: dir(32, -32), forearmR: dir(-12, -16) }
      : { upperArmL: dir(-120, -4), forearmL: dir(-102, -8), upperArmR: dir(62, 6), forearmR: dir(28, -4) };
    return settled
      ? { upperArmL: dir(-108, -22), forearmL: dir(-122, -8), upperArmR: dir(108, -22), forearmR: dir(122, -8) }
      : { upperArmL: dir(-112, -6), forearmL: dir(-128, 2), upperArmR: dir(112, -6), forearmR: dir(128, 2) };
  }
  if (react === "tuck") {
    // Protect face, ribs and wrists relative to how the torso meets the ice.
    if (kind === "prone" && down) return settled
      ? { upperArmL: dir(-50, -32), forearmL: dir(-6, -4), upperArmR: dir(50, -32), forearmR: dir(6, -4) }
      : { upperArmL: dir(-38, -50), forearmL: dir(12, -8), upperArmR: dir(38, -50), forearmR: dir(-12, -8) };
    if (kind === "forward" && down) return {
      upperArmL: dir(-26, -68), forearmL: dir(14, -22),
      upperArmR: dir(26, -68), forearmR: dir(-14, -22),
    };
    if (kind === "supine" || (kind === "back" && down)) return {
      upperArmL: dir(-55, -22), forearmL: dir(55, 20),
      upperArmR: dir(55, -22), forearmR: dir(-55, 20),
    };
    if (kind === "side" && down) return {
      upperArmL: dir(-58, -28), forearmL: dir(-8, -8),
      upperArmR: dir(28, -42), forearmR: dir(-36, -12),
    };
    return {
      upperArmL: dir(-26, -54), forearmL: dir(36, 16),
      upperArmR: dir(26, -54), forearmR: dir(-36, 16),
    };
  }
  // brace: hands absorb the fall along the ice with wide, bent-elbow stance (no stiff props through the torso).
  if (kind === "side") {
    if (phase === "tip") return {
      upperArmL: dir(toward - 12, -26), forearmL: dir(toward + 5, -36),
      upperArmR: dir(toward + 145, -18), forearmR: dir(toward + 150, -4),
    };
    if (phase === "buckle") return {
      upperArmL: dir(toward - 14, -36), forearmL: dir(toward - 4, -46),
      upperArmR: dir(toward + 135, -14), forearmR: dir(toward + 125, -2),
    };
    return settled
      ? { upperArmL: dir(-78, -28), forearmL: dir(-48, -6), upperArmR: dir(22, -48), forearmR: dir(-24, -18) }
      : { upperArmL: dir(-84, -32), forearmL: dir(-56, -12), upperArmR: dir(48, -28), forearmR: dir(12, -16) };
  }
  if (kind === "boards") {
    if (phase === "tip" || phase === "buckle") return {
      upperArmL: dir(-22, -8), forearmL: dir(-10, 6), upperArmR: dir(22, -8), forearmR: dir(10, 6),
    };
    if (phase === "impact") return {
      upperArmL: dir(-18, 4), forearmL: dir(-6, 18), upperArmR: dir(18, 4), forearmR: dir(6, 18),
    };
    return {
      upperArmL: dir(-120, -46), forearmL: dir(-104, -32),
      upperArmR: dir(120, -46), forearmR: dir(104, -32),
    };
  }
  if (kind === "kneel") return down
    ? { upperArmL: dir(-24, -46), forearmL: dir(-10, -28), upperArmR: dir(24, -46), forearmR: dir(10, -28) }
    : { upperArmL: dir(-28, -32), forearmL: dir(-14, -18), upperArmR: dir(28, -32), forearmR: dir(14, -18) };
  if (kind === "forward" || kind === "prone") {
    if (!down) return {
      upperArmL: dir(-32, -30), forearmL: dir(-14, -18), upperArmR: dir(32, -30), forearmR: dir(14, -18),
    };
    if (kind === "prone") return settled
      ? { upperArmL: dir(-56, -12), forearmL: dir(-14, -2), upperArmR: dir(56, -12), forearmR: dir(14, -2) }
      : { upperArmL: dir(-48, -30), forearmL: dir(-8, -4), upperArmR: dir(48, -30), forearmR: dir(8, -4) };
    return { upperArmL: dir(-24, -56), forearmL: dir(-8, -38), upperArmR: dir(24, -56), forearmR: dir(8, -38) };
  }
  // Back / supine: hands planted wider behind/beside hips with elbows softened out.
  if (!down) return {
    upperArmL: dir(-132, -34), forearmL: dir(-118, -46), upperArmR: dir(132, -34), forearmR: dir(118, -46),
  };
  if (kind === "supine") return settled
    ? { upperArmL: dir(-124, -24), forearmL: dir(-108, -10), upperArmR: dir(124, -24), forearmR: dir(108, -10) }
    : { upperArmL: dir(-134, -30), forearmL: dir(-122, -20), upperArmR: dir(134, -30), forearmR: dir(122, -20) };
  return settled
    ? { upperArmL: dir(-128, -50), forearmL: dir(-110, -36), upperArmR: dir(128, -50), forearmR: dir(110, -36) }
    : { upperArmL: dir(-134, -52), forearmL: dir(-118, -58), upperArmR: dir(134, -52), forearmR: dir(118, -58) };
}

interface Impact {
  id: string; name: string;
  /** Bearing the body falls toward (degrees, 0 her front, -90 her left). Written for the left side. */
  toward: number;
  kind: BodyKind;
  /** Seconds to the impact and to the settle, at an ordinary speed. */
  impactAt: number; settleAt: number;
  tags: string[]; note: string;
  /** Pelvis height and segments at the buckle, the impact and the settle (arms come from the reaction). */
  buckle: Pose; impact: Pose; settle: Pose;
  /** Symmetric falls (straight forward or back) get one mirror at a slight angle, not a true left/right. */
  symmetric?: boolean;
}

// Shorthands for legs.
const legs = (thighL: Vec3, shinL: Vec3, thighR: Vec3, shinR: Vec3, footL: Vec3 = dir(0, -20), footR: Vec3 = dir(0, -20)) =>
  ({ thighL, shinL, thighR, shinR, footL, footR });
const knees = (bend: number, bearing = 0) => legs(dir(bearing, -90 + bend), dir(bearing + 180, -90 + bend * 0.9), dir(bearing, -90 + bend), dir(bearing + 180, -90 + bend * 0.9));

export const IMPACTS: readonly Impact[] = [
  {
    id: "hip-slide", name: "Hip slide", toward: -90, kind: "side", impactAt: 0.42, settleAt: 1.15,
    tags: ["side", "hip"], note: "The everyday fall: the edge washes out and she goes down on her hip and slides.",
    buckle: { pelvis: 0.72, pelvisUp: dir(-90, 72), seg: { trunk: dir(-90, 65), head: dir(-70, 75), ...knees(40) } },
    impact: { pelvis: 0.16, pelvisUp: dir(-90, 30), pelvisRight: dir(90, 55), seg: { trunk: dir(-95, 42), head: dir(-55, 62), ...legs(dir(-24, -18), dir(8, -28), dir(14, -4), dir(32, -32), dir(-20, -10), dir(25, -18)) } },
    settle: { pelvis: 0.13, pelvisUp: dir(-90, 26), pelvisRight: dir(90, 58), seg: { trunk: dir(-112, 28), head: dir(-68, 48), ...legs(dir(-12, -10), dir(8, -14), dir(18, -2), dir(28, -14), dir(-18, -6), dir(28, -12)) } },
  },
  {
    id: "sit-back", name: "Sit down", toward: 180, kind: "back", impactAt: 0.38, settleAt: 0.95, symmetric: true,
    tags: ["back", "seat"], note: "Weight too far back on a flat: knees fold and she sits straight down.",
    buckle: { pelvis: 0.6, seg: { trunk: dir(0, 70), head: dir(0, 80), ...knees(70) } },
    impact: { pelvis: 0.13, seg: { trunk: dir(180, 68), head: dir(0, 82), ...legs(dir(-10, 22), dir(-8, -32), dir(10, 22), dir(8, -32), dir(-12, -8), dir(12, -8)) } },
    settle: { pelvis: 0.12, seg: { trunk: dir(180, 58), head: dir(8, 74), ...legs(dir(-14, 12), dir(-12, -18), dir(14, 12), dir(12, -18), dir(-18, -6), dir(18, -6)) } },
  },
  {
    id: "knee-drop", name: "Knee drop", toward: 0, kind: "kneel", impactAt: 0.36, settleAt: 0.9, symmetric: true,
    tags: ["forward", "knees"], note: "Pitched forward at low speed: down onto both knees, upright from them.",
    buckle: { pelvis: 0.66, seg: { trunk: dir(0, 70), head: dir(0, 62), ...knees(60) } },
    impact: { pelvis: 0.46, seg: { trunk: dir(0, 72), head: dir(0, 66), ...legs(dir(0, -80), dir(180, -4), dir(0, -80), dir(180, -4), dir(180, 0), dir(180, 0)) } },
    settle: { pelvis: 0.4, seg: { trunk: dir(0, 78), head: dir(0, 78), ...legs(dir(0, -65), dir(180, -2), dir(0, -65), dir(180, -2), dir(180, 0), dir(180, 0)) } },
  },
  {
    id: "hands-knees", name: "Hands and knees", toward: 0, kind: "forward", impactAt: 0.34, settleAt: 0.9, symmetric: true,
    tags: ["forward", "knees", "hands"], note: "A toe pick catches: she goes forward onto hands and knees.",
    buckle: { pelvis: 0.6, seg: { trunk: dir(0, 42), head: dir(0, 34), ...knees(55) } },
    impact: { pelvis: 0.4, seg: { trunk: dir(0, 8), head: dir(0, 14), ...legs(dir(0, -84), dir(180, -3), dir(0, -84), dir(180, -3), dir(180, 0), dir(180, 0)) } },
    settle: { pelvis: 0.42, seg: { trunk: dir(0, 6), head: dir(0, 12), ...legs(dir(0, -88), dir(180, 0), dir(0, -88), dir(180, 0), dir(180, 0), dir(180, 0)) } },
  },
  {
    id: "belly-slide", name: "Belly slide", toward: 0, kind: "prone", impactAt: 0.4, settleAt: 1.3, symmetric: true,
    tags: ["forward", "prone", "slide"], note: "Forward at speed: she lands flat and slides on her front.",
    buckle: { pelvis: 0.62, seg: { trunk: dir(0, 32), head: dir(0, 28), ...knees(48) } },
    // At impact knees flex softly so calves and blades lift clear of the ice; chin stays up looking ahead.
    impact: { pelvis: 0.16, seg: { trunk: dir(0, 8), head: dir(0, 24), ...legs(dir(168, -18), dir(172, 16), dir(192, -18), dir(188, 16), dir(180, 14), dir(180, 14)) } },
    settle: { pelvis: 0.12, seg: { trunk: dir(0, 3), head: dir(10, 20), ...legs(dir(162, -10), dir(166, 2), dir(198, -10), dir(194, 2), dir(155, 8), dir(205, 8)) } },
  },
  {
    id: "back-slide", name: "Back slide", toward: 180, kind: "supine", impactAt: 0.4, settleAt: 1.3, symmetric: true,
    tags: ["back", "supine", "slide"], note: "Both feet go out in front at speed: down on her back, sliding.",
    buckle: { pelvis: 0.66, seg: { trunk: dir(180, 74), head: dir(0, 80), ...legs(dir(0, -44), dir(0, -78), dir(0, -44), dir(0, -78)) } },
    impact: { pelvis: 0.13, seg: { trunk: dir(180, 22), head: dir(180, 50), ...legs(dir(-8, 20), dir(-6, -10), dir(8, 20), dir(6, -10), dir(-12, -4), dir(12, -4)) } },
    settle: { pelvis: 0.12, seg: { trunk: dir(180, 8), head: dir(180, 34), ...legs(dir(-12, 12), dir(-10, -8), dir(12, 12), dir(10, -8), dir(-20, -4), dir(20, -4)) } },
  },
  {
    id: "shoulder-roll", name: "Shoulder roll", toward: -90, kind: "side", impactAt: 0.4, settleAt: 1.4,
    tags: ["side", "hip", "roll"], note: "Hard to the side at speed: hip, then shoulder, rolling onto her back.",
    buckle: { pelvis: 0.68, pelvisUp: dir(-90, 65), seg: { trunk: dir(-90, 55), head: dir(-80, 60), ...knees(45) } },
    impact: { pelvis: 0.15, pelvisUp: dir(-90, 22), pelvisRight: dir(90, 68), seg: { trunk: dir(-95, 14), head: dir(-82, 34), ...legs(dir(-24, -4), dir(-4, -22), dir(14, -2), dir(24, -18), dir(-16, -6), dir(16, -12)) } },
    settle: { pelvis: 0.12, pelvisUp: dir(180, 12), pelvisRight: dir(90, 0), seg: { trunk: dir(170, 8), head: dir(170, 32), ...legs(dir(-18, 10), dir(-14, -12), dir(16, 12), dir(18, -12), dir(-20, -6), dir(20, -6)) } },
  },
  {
    id: "split-out", name: "Split out", toward: 180, kind: "back", impactAt: 0.36, settleAt: 1.0,
    tags: ["back", "seat", "split"], note: "The feet run apart: she sits into a split, one leg forward, one back.",
    buckle: { pelvis: 0.68, seg: { trunk: dir(0, 75), head: dir(0, 80), ...legs(dir(0, -48), dir(0, -78), dir(180, -56), dir(180, -78)) } },
    impact: { pelvis: 0.15, seg: { trunk: dir(-10, 74), head: dir(0, 76), ...legs(dir(0, -8), dir(0, -10), dir(180, -10), dir(180, -12), dir(0, 10), dir(180, -20)) } },
    settle: { pelvis: 0.13, seg: { trunk: dir(-22, 66), head: dir(-10, 72), ...legs(dir(0, -6), dir(0, -8), dir(180, -6), dir(180, -10), dir(0, 15), dir(180, -10)) } },
  },
  {
    id: "landing-under", name: "Under-rotated landing", toward: -135, kind: "side", impactAt: 0.3, settleAt: 1.1,
    tags: ["jump", "landing", "hip", "twist"], note: "Short of rotation: a two-foot touch, the rotation carries on, down on the hip.",
    // Knees bend along each leg's own turned direction so neither hyperextends during the buckle.
    buckle: { pelvis: 0.7, pelvisRight: dir(70, 0), seg: { trunk: dir(-150, 70), head: dir(-120, 75), ...legs(dir(-30, -52), dir(-210, -76), dir(30, -52), dir(-150, -76)) } },
    impact: { pelvis: 0.16, pelvisUp: dir(-120, 35), pelvisRight: dir(50, 40), seg: { trunk: dir(-150, 36), head: dir(-115, 56), ...legs(dir(-36, -10), dir(-6, -24), dir(22, -2), dir(34, -22), dir(-24, -8), dir(24, -14)) } },
    settle: { pelvis: 0.13, pelvisUp: dir(-120, 26), pelvisRight: dir(40, 50), seg: { trunk: dir(-158, 22), head: dir(-120, 46), ...legs(dir(-28, -8), dir(-14, -14), dir(14, 0), dir(22, -12), dir(-22, -6), dir(22, -10)) } },
  },
  {
    id: "spin-out", name: "Spin-out", toward: -60, kind: "side", impactAt: 0.45, settleAt: 1.25,
    tags: ["spin", "hip", "twist"], note: "A spin travels off its centre: thrown out sideways, still turning, onto the hip.",
    buckle: { pelvis: 0.74, pelvisRight: dir(45, 0), seg: { trunk: dir(-60, 70), head: dir(-30, 72), ...legs(dir(-45, -56), dir(135, -76), dir(45, -42), dir(135, -62)) } },
    impact: { pelvis: 0.16, pelvisUp: dir(-70, 30), pelvisRight: dir(20, 55), seg: { trunk: dir(-80, 32), head: dir(-48, 52), ...legs(dir(-20, -14), dir(10, -28), dir(40, 4), dir(60, -20), dir(-18, -8), dir(30, -14)) } },
    settle: { pelvis: 0.13, pelvisUp: dir(-80, 26), pelvisRight: dir(10, 58), seg: { trunk: dir(-98, 20), head: dir(-65, 42), ...legs(dir(-10, -10), dir(4, -14), dir(30, -4), dir(40, -12), dir(-16, -6), dir(30, -10)) } },
  },
  {
    id: "boards", name: "Into the boards", toward: 0, kind: "boards", impactAt: 0.28, settleAt: 1.2, symmetric: true,
    tags: ["forward", "boards", "seat"], note: "Too fast into the boards: hands to the barrier, then a slump to sitting.",
    buckle: { pelvis: 0.82, seg: { trunk: dir(0, 62), head: dir(0, 64), ...knees(30) } },
    impact: { pelvis: 0.7, seg: { trunk: dir(0, 52), head: dir(0, 50), ...knees(45) } },
    settle: { pelvis: 0.14, seg: { trunk: dir(180, 72), head: dir(0, 76), ...legs(dir(-10, 22), dir(-10, -34), dir(10, 22), dir(10, -34), dir(-14, -8), dir(14, -8)) } },
  },
  {
    id: "edge-washout", name: "Edge wash-out", toward: 180, kind: "back", impactAt: 0.3, settleAt: 0.95,
    tags: ["back", "seat", "edge"], note: "An outside edge washes out underneath: the feet shoot forward, down hard on the seat.",
    buckle: { pelvis: 0.66, seg: { trunk: dir(180, 70), head: dir(0, 76), ...legs(dir(0, -45), dir(0, -60), dir(0, -50), dir(0, -65)) } },
    impact: { pelvis: 0.13, seg: { trunk: dir(180, 48), head: dir(0, 66), ...legs(dir(-8, 16), dir(-6, -12), dir(8, 16), dir(6, -12), dir(-14, -6), dir(14, -6)) } },
    settle: { pelvis: 0.12, seg: { trunk: dir(180, 60), head: dir(0, 72), ...legs(dir(-12, 10), dir(-12, -14), dir(12, 10), dir(12, -14), dir(-18, -6), dir(18, -6)) } },
    symmetric: true,
  },
  {
    id: "heel-pitch", name: "Heel pitch", toward: 180, kind: "supine", impactAt: 0.42, settleAt: 1.1, symmetric: true,
    tags: ["back", "pitched", "seat"], note: "Pitched back past the heel of the blade: a slow topple onto the seat and back.",
    buckle: { pelvis: 0.8, seg: { trunk: dir(180, 75), head: dir(0, 80), ...legs(dir(0, -72), dir(0, -82), dir(0, -72), dir(0, -82)) } },
    impact: { pelvis: 0.14, seg: { trunk: dir(180, 38), head: dir(0, 56), ...legs(dir(-6, 26), dir(-6, -6), dir(6, 26), dir(6, -6), dir(-14, -4), dir(14, -4)) } },
    settle: { pelvis: 0.12, seg: { trunk: dir(180, 14), head: dir(180, 48), ...legs(dir(-10, 20), dir(-10, -8), dir(10, 20), dir(10, -8), dir(-18, -4), dir(18, -4)) } },
  },
  {
    id: "toe-pitch", name: "Toe pitch", toward: 0, kind: "prone", impactAt: 0.3, settleAt: 1.0, symmetric: true,
    tags: ["forward", "pitched", "hands", "prone"], note: "Pitched over the toe pick: a quick fall forward, caught on the forearms.",
    buckle: { pelvis: 0.78, seg: { trunk: dir(0, 55), head: dir(0, 48), ...legs(dir(0, -74), dir(180, -80), dir(0, -74), dir(180, -80)) } },
    impact: { pelvis: 0.22, seg: { trunk: dir(0, 14), head: dir(0, 26), ...legs(dir(172, -32), dir(174, 18), dir(188, -32), dir(186, 18), dir(180, 16), dir(180, 16)) } },
    settle: { pelvis: 0.14, seg: { trunk: dir(0, 8), head: dir(0, 24), ...legs(dir(166, -14), dir(168, 4), dir(194, -14), dir(192, 4), dir(162, 10), dir(198, 10)) } },
  },
  {
    id: "knee-slide", name: "Knee slide", toward: -30, kind: "side", impactAt: 0.35, settleAt: 1.2,
    tags: ["forward", "knee", "slide"], note: "Down on one knee and sliding on it, the other foot still on its blade.",
    buckle: { pelvis: 0.62, seg: { trunk: dir(-20, 75), head: dir(-10, 76), ...legs(dir(0, -45), dir(180, -60), dir(0, -60), dir(180, -75)) } },
    impact: { pelvis: 0.45, seg: { trunk: dir(-15, 76), head: dir(0, 78), ...legs(dir(0, -80), dir(180, -3), dir(10, -10), dir(10, -80), dir(180, 0), dir(0, -20)) } },
    settle: { pelvis: 0.43, seg: { trunk: dir(-10, 78), head: dir(0, 80), ...legs(dir(0, -78), dir(180, -2), dir(10, -5), dir(10, -82), dir(180, 0), dir(0, -20)) } },
  },
  {
    id: "turn-collapse", name: "Turn collapse", toward: -150, kind: "side", impactAt: 0.5, settleAt: 1.3,
    tags: ["turn", "twist", "seat"], note: "Out of a twizzle or a bracket the turn keeps going: she spirals down to the ice.",
    buckle: { pelvis: 0.74, pelvisRight: dir(120, 0), seg: { trunk: dir(-160, 75), head: dir(-90, 80), ...legs(dir(30, -56), dir(-150, -76), dir(30, -52), dir(-150, -74)) } },
    impact: { pelvis: 0.15, pelvisUp: dir(-150, 45), pelvisRight: dir(150, 20), seg: { trunk: dir(-168, 48), head: dir(-135, 62), ...legs(dir(-50, 8), dir(-32, -20), dir(32, 12), dir(44, -20), dir(-30, -8), dir(30, -12)) } },
    settle: { pelvis: 0.12, pelvisUp: dir(-160, 40), pelvisRight: dir(160, 10), seg: { trunk: dir(-170, 38), head: dir(-145, 56), ...legs(dir(-44, 6), dir(-32, -12), dir(26, 6), dir(36, -12), dir(-26, -6), dir(26, -8)) } },
  },
  {
    id: "touchdown", name: "Hand down", toward: -100, kind: "side", impactAt: 0.3, settleAt: 0.75,
    tags: ["side", "touchdown", "hand"], note: "Not quite a fall: a hand to the ice to save a landing, still on the blades.",
    buckle: { pelvis: 0.7, pelvisUp: dir(-90, 75), seg: { trunk: dir(-90, 60), head: dir(-60, 70), ...knees(50) } },
    impact: { pelvis: 0.55, pelvisUp: dir(-90, 65), seg: { trunk: dir(-95, 42), head: dir(-60, 58), ...knees(70) } },
    settle: { pelvis: 0.6, pelvisUp: dir(-90, 75), seg: { trunk: dir(-80, 56), head: dir(-40, 72), ...knees(62) } },
  },
  {
    id: "two-foot-sit", name: "Two-foot sit", toward: 180, kind: "back", impactAt: 0.5, settleAt: 1.1, symmetric: true,
    tags: ["landing", "seat", "slow"], note: "A landing on two feet that sinks and keeps sinking until she is sitting.",
    buckle: { pelvis: 0.55, seg: { trunk: dir(0, 62), head: dir(0, 70), ...knees(78) } },
    impact: { pelvis: 0.18, seg: { trunk: dir(0, 78), head: dir(0, 80), ...legs(dir(-12, 26), dir(-10, -48), dir(12, 26), dir(10, -48), dir(-12, -10), dir(12, -10)) } },
    settle: { pelvis: 0.13, seg: { trunk: dir(180, 76), head: dir(0, 80), ...legs(dir(-14, 14), dir(-12, -32), dir(14, 14), dir(12, -32), dir(-16, -6), dir(16, -6)) } },
  },
];

/** A standing-on-the-blades start, tipped a little toward the fall. */
function tip(toward: number): Pose {
  return { pelvis: 0.88, seg: { trunk: dir(toward, 82), head: dir(toward, 85), ...knees(18) } };
}

function build(im: Impact, react: Arms, side: "left" | "right" | "centre"): Clip {
  const k = (t: number, p: Pose, phase: Phase, ease?: Key["ease"]): Key => ({ t, ease, pose: { ...p, seg: { ...p.seg, ...arms(react, im.toward, im.kind, phase) } } });
  const keys: Key[] = [
    k(0, tip(im.toward), "tip"),
    k(im.impactAt * 0.45, im.buckle, "buckle", "in"),
    k(im.impactAt, im.impact, "impact", "in"),
    k(im.settleAt, im.settle, "settle", "out"),
  ];
  const id = `fall.${im.id}.${react}`;
  const left = clip(`${id}${side === "centre" ? "" : ".left"}`, `${im.name} (${react}${side === "centre" ? "" : ", left"})`, "fall", keys,
    { tags: [...im.tags, react, ...(side === "centre" ? [] : ["left"])], note: im.note });
  return left;
}

/** Every fall: each impact, each arm reaction, on each side (or straight, with a slight-angle twin). */
export const FALLS: readonly Clip[] = IMPACTS.flatMap(im => ARMS.flatMap(react => {
  if (im.symmetric) {
    const straight = build(im, react, "centre");
    // A straight fall's twin: the body turned 25 degrees so one shoulder leads, then mirrored,
    // so it really is the other shoulder (a mirror alone of a symmetric fall changes nothing).
    const turned = { ...straight, keys: straight.keys.map(k => ({ ...k, pose: turnPose(k.pose, 25) })) };
    return [straight, mirrorClip(turned, `${straight.id}.mirror`, `${straight.name.replace(")", ", other shoulder)")}`)];
  }
  const left = build(im, react, "left");
  return [left, mirrorClip(left, left.id.replace(".left", ".right"), left.name.replace("left", "right"))];
}));

// ── getting up ────────────────────────────────────────────────────────────────

const kneelOnRight: Pose = { pelvis: 0.48, seg: { trunk: dir(0, 80), head: dir(0, 80), ...legs(dir(0, 0), dir(0, -90), dir(0, -85), dir(180, 0), dir(0, -20), dir(180, 0)) } };
const standing: Pose = { pelvis: 0.86, seg: { trunk: UP, head: UP, ...knees(15) } };
const sitting: Pose = { pelvis: 0.13, seg: { trunk: dir(180, 65), head: dir(0, 75), ...legs(dir(-8, 5), dir(-5, -15), dir(8, 5), dir(5, -15)) } };
const lyingSide: Pose = { pelvis: 0.13, pelvisUp: dir(-90, 25), pelvisRight: dir(90, 60), seg: { trunk: dir(-112, 28), head: dir(-68, 48), ...legs(dir(-12, -10), dir(8, -14), dir(18, -2), dir(28, -14)) } };
const allFours: Pose = { pelvis: 0.42, seg: { trunk: dir(0, 6), head: dir(0, 12), ...legs(dir(0, -88), dir(180, 0), dir(0, -88), dir(180, 0), dir(180, 0), dir(180, 0)) } };
const handsDown = { upperArmL: dir(-24, -66), forearmL: dir(-10, -82), upperArmR: dir(24, -66), forearmR: dir(10, -82) };
const handsOnIceLow = { upperArmL: dir(-20, -76), forearmL: dir(-8, -86), upperArmR: dir(20, -76), forearmR: dir(8, -86) };
// Hands reaching onto the front left thigh/knee to push upright from a half-kneel.
const handsOnLeftKnee = { upperArmL: dir(-10, -48), forearmL: dir(6, -34), upperArmR: dir(-28, -42), forearmR: dir(-48, -28) };
const sitHandsIce = { upperArmL: dir(-118, -62), forearmL: dir(-100, -48), upperArmR: dir(118, -62), forearmR: dir(100, -48) };
const armsOut = { upperArmL: dir(-90, -40), forearmL: dir(-80, -30), upperArmR: dir(90, -40), forearmR: dir(80, -30) };
const withArms = (p: Pose, a: Partial<Record<Segment, Vec3>>): Pose => ({ ...p, seg: { ...p.seg, ...a } });

const RECOVERIES_LEFT: Clip[] = [
  clip("recover.kneel-up", "Up through a kneel", "recovery", [
    { t: 0, pose: withArms(sitting, sitHandsIce) }, { t: 0.5, pose: withArms(allFours, handsOnIceLow) },
    { t: 1.0, pose: withArms(kneelOnRight, handsOnLeftKnee) }, { t: 1.6, pose: withArms(standing, armsOut), ease: "out" },
  ], { tags: ["seat", "kneel"], note: "From sitting: over onto hands and knees, one foot under her, up." }),
  clip("recover.push-up", "Push up off the hands", "recovery", [
    { t: 0, pose: withArms(allFours, handsOnIceLow) },
    // Deep crouch with feet firmly on the ice (ankle ~0.10 m) and hands pushing up off the ice.
    { t: 0.45, pose: withArms({ pelvis: 0.45, seg: { trunk: dir(0, 34), head: dir(0, 26), ...legs(dir(-10, 4), dir(0, -82), dir(10, 4), dir(0, -82)) } }, handsDown) },
    { t: 1.0, pose: withArms(standing, armsOut), ease: "out" },
  ], { tags: ["forward", "hands"], note: "From hands and knees: feet under, push off the ice, up." }),
  clip("recover.roll-to-knees", "Roll to the knees", "recovery", [
    { t: 0, pose: withArms(lyingSide, { upperArmL: dir(-78, -28), forearmL: dir(-48, -6), upperArmR: dir(22, -48), forearmR: dir(-24, -18) }) },
    { t: 0.6, pose: withArms(allFours, handsOnIceLow) },
    { t: 1.1, pose: withArms(kneelOnRight, handsOnLeftKnee) }, { t: 1.7, pose: withArms(standing, armsOut), ease: "out" },
  ], { tags: ["side", "hip", "left"], note: "From the hip: roll over onto the knees, then up through a kneel." }),
  clip("recover.quick-pop", "Quick pop up", "recovery", [
    { t: 0, pose: withArms(sitting, sitHandsIce) },
    // Deep athletic squat with blades planted on the ice rather than lifting off mid-rise.
    { t: 0.35, pose: withArms({ pelvis: 0.44, seg: { trunk: dir(0, 48), head: dir(0, 56), ...legs(dir(-10, 8), dir(180, -82), dir(10, 8), dir(180, -82)) } }, handsDown) },
    { t: 0.8, pose: withArms(standing, armsOut), ease: "out" },
  ], { tags: ["seat", "fast"], note: "Straight back up out of a sit, the way a competitor does mid-program." }),
  clip("recover.hand-on-knee", "Slow rise, hand on knee", "recovery", [
    { t: 0, pose: withArms(kneelOnRight, handsOnLeftKnee) },
    { t: 0.8, pose: withArms({ pelvis: 0.64, seg: { trunk: dir(0, 56), head: dir(0, 62), ...legs(dir(-6, -24), dir(180, -54), dir(6, -34), dir(180, -68)) } }, { upperArmL: dir(-8, -62), forearmL: dir(12, -38), upperArmR: dir(-22, -62), forearmR: dir(-42, -36) }) },
    { t: 1.6, pose: withArms(standing, armsOut), ease: "out" },
  ], { tags: ["kneel", "slow"], note: "A hand braced on her knee, a breath, then up: after a hard one." }),
  clip("recover.skate-out", "Skate it out", "recovery", [
    // Low knee-bend glide with blades grounded on the ice.
    { t: 0, pose: withArms({ pelvis: 0.56, seg: { trunk: dir(-28, 52), head: dir(-16, 60), ...legs(dir(-8, -22), dir(180, -52), dir(8, -26), dir(180, -58)) } }, { upperArmL: dir(-48, -42), forearmL: dir(-26, -24), upperArmR: dir(58, -30), forearmR: dir(72, -16) }) },
    { t: 0.5, pose: withArms({ pelvis: 0.78, seg: { trunk: dir(0, 75), head: dir(0, 80), ...knees(35) } }, armsOut) },
    { t: 0.9, pose: withArms(standing, armsOut), ease: "out" },
  ], { tags: ["touchdown", "fast"], note: "After a hand down: straight back up and skating, never stopped." }),
];
export const RECOVERIES: readonly Clip[] = [
  ...RECOVERIES_LEFT,
  ...RECOVERIES_LEFT.filter(c => c.tags.includes("kneel") || c.tags.includes("left")).map(c => mirrorClip(c, `${c.id}.mirror`, `${c.name} (other side)`)),
];

// ── the choice ────────────────────────────────────────────────────────────────

export interface FallFacts {
  /** sim/types.ts FALL. */
  reason: number;
  /** Which way she went: the sign of the lean at the fall (+1 her right, -1 her left, 0 neither). */
  side: number;
  /** m/s over the ice at the fall. */
  speed: number;
  /** Whether it came out of a jump's landing or a spin. */
  jump?: boolean;
  spin?: boolean;
  /** Anything that varies by fall (the tick), so the same kind of fall is not always the same clip. */
  seed: number;
}

/** The impacts that fit a fall, most fitting first. AUTHORED mapping from the sim's reasons. */
function impactsFor(f: FallFacts): string[] {
  if (f.spin) return ["spin-out", "turn-collapse", "hip-slide"];
  switch (f.reason) {
    case FALL.Landing: return f.jump ? ["landing-under", "hip-slide", "two-foot-sit", "sit-back"] : ["sit-back", "two-foot-sit"];
    case FALL.LeanExceeded: return f.speed > 6 ? ["shoulder-roll", "hip-slide", "edge-washout"] : ["hip-slide", "edge-washout", "touchdown"];
    case FALL.BalanceTimeout: return ["sit-back", "knee-drop", "split-out", "turn-collapse"];
    case FALL.ToePickTrip: return f.speed > 5 ? ["belly-slide", "toe-pitch", "hands-knees"] : ["hands-knees", "knee-drop", "knee-slide"];
    case FALL.Collision: return ["boards"];
    case FALL.Pitched: return f.side >= 0 ? ["heel-pitch", "back-slide"] : ["toe-pitch", "hands-knees"];
    default: return ["hip-slide"];
  }
}
/** The clip for a fall the sim reports, and the getting-up that suits it. Deterministic in its facts. */
export function chooseFall(f: FallFacts): { fall: Clip; recover: Clip } {
  const options = impactsFor(f);
  const pick = (n: number, salt: number) => Math.abs(Math.imul(f.seed + salt, 2654435761) >>> 0) % n;
  const impact = options[pick(Math.min(options.length, 2), 7)];
  const react = ARMS[pick(ARMS.length, 13)];
  const side = f.side < 0 ? "left" : "right";
  const fall = FALLS.find(c => c.id === `fall.${impact}.${react}.${side}`)
    ?? FALLS.find(c => c.id === `fall.${impact}.${react}${f.side < 0 ? "" : ".mirror"}`)
    ?? FALLS.find(c => c.id.startsWith(`fall.${impact}.`))!;
  const tags = fall.tags;
  const recover = RECOVERIES.find(r => tags.includes("touchdown") ? r.id === "recover.skate-out"
    : tags.includes("prone") || tags.includes("hands") || tags.includes("knees") ? r.id === "recover.push-up"
      : tags.includes("hip") ? r.id === (side === "left" ? "recover.roll-to-knees" : "recover.roll-to-knees.mirror")
        : f.speed > 5 ? r.id === "recover.quick-pop" : r.id === "recover.kneel-up")!;
  return { fall, recover };
}
