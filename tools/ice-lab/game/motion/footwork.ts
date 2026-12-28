// game/motion/footwork.ts — the step sequence's own vocabulary: toe steps, chassés, rolls,
// accents. The library's turns (move.three-turn, .mohawk, .choctaw, .bracket, .rocker, .counter,
// .loop, .twizzle) already live in transitions.ts; these are the steps between them that a step
// sequence and a choreographic sequence are made of.
//
// The sim scores a step sequence from its own turns and edges (sim/stepLevel.ts); nothing here
// counts toward a level. A client plays these as presentation over a step sequence's skating, as
// it plays the turns. Written leading with the left foot where a side matters, each with its
// mirror. AUTHORED shapes and timings, judged by eye (2026-11-14).

import { clip, dir, mirrorClip, UP } from "./types.ts";
import type { Clip, Key, Pose, Segment, Vec3 } from "./types.ts";

type Segs = Partial<Record<Segment, Vec3>>;
const L_KNEE = (b: number): Segs => ({
  thighL: dir(0, -90 + b),
  shinL: dir(180, -90 + b * 0.8),
  footL: dir(0, -20),
});
const R_KNEE = (b: number): Segs => ({
  thighR: dir(0, -90 + b),
  shinR: dir(180, -90 + b * 0.8),
  footR: dir(0, -20),
});
const armsOpen: Segs = {
  upperArmL: dir(-90, -15),
  forearmL: dir(-90, -20),
  upperArmR: dir(90, -15),
  forearmR: dir(90, -20),
};
const armsLow: Segs = {
  upperArmL: dir(-110, -50),
  forearmL: dir(-100, -45),
  upperArmR: dir(110, -50),
  forearmR: dir(100, -45),
};
const p = (pelvis: number, seg: Segs, extra: Partial<Pose> = {}): Pose => ({
  pelvis,
  ...extra,
  seg: { trunk: UP, head: UP, ...seg },
});
const step = (
  id: string,
  name: string,
  keys: Key[],
  tags: string[],
  note: string,
  o: { loop?: boolean; duration?: number } = {},
): Clip =>
  clip(id, name, "step", keys, { ...o, tags: ["step", ...tags], note });

/** A knee driven up in front, the shin hanging: a toe step's or a march's lifted leg. */
const liftL: Segs = {
  thighL: dir(0, -25),
  shinL: dir(0, -85),
  footL: dir(0, -60),
};
const liftR: Segs = {
  thighR: dir(0, -25),
  shinR: dir(0, -85),
  footR: dir(0, -60),
};
/** On the toe pick: the foot pointed down under a soft knee. */
const pickL: Segs = {
  thighL: dir(0, -80),
  shinL: dir(180, -82),
  footL: dir(0, -75),
};
const pickR: Segs = {
  thighR: dir(0, -80),
  shinR: dir(180, -82),
  footR: dir(0, -75),
};

const steps: Clip[] = [
  step(
    "step.toe-run",
    "Toe steps",
    [
      {
        t: 0,
        pose: p(0.9, {
          trunk: dir(0, 82),
          ...pickL,
          ...liftR,
          upperArmL: dir(-30, -30),
          forearmL: dir(0, 10),
          upperArmR: dir(150, -40),
          forearmR: dir(170, -30),
        }),
      },
      {
        t: 0.25,
        pose: p(0.9, {
          trunk: dir(0, 82),
          ...liftL,
          ...pickR,
          upperArmL: dir(-150, -40),
          forearmL: dir(-170, -30),
          upperArmR: dir(30, -30),
          forearmR: dir(0, 10),
        }),
        ease: "inOut",
      },
    ],
    ["toe", "run", "accent"],
    "Running on the toe picks, knees driving, the arms pumping against the legs.",
    { loop: true, duration: 0.5 },
  ),
  step(
    "step.chasse",
    "Chassé",
    [
      { t: 0, pose: p(0.86, { ...L_KNEE(25), ...R_KNEE(15), ...armsOpen }) },
      {
        t: 0.35,
        pose: p(0.87, {
          ...L_KNEE(25),
          thighR: dir(5, -78),
          shinR: dir(180, -75),
          footR: dir(0, -35),
          ...armsOpen,
        }),
        ease: "out",
      },
      {
        t: 0.7,
        pose: p(0.86, { ...L_KNEE(25), ...R_KNEE(15), ...armsOpen }),
        ease: "in",
      },
    ],
    ["two-foot", "lift"],
    "The trailing foot lifts beside the skating foot and sets down again: a chassé.",
    { loop: true, duration: 1.0 },
  ),
  step(
    "step.cross-roll",
    "Cross roll",
    [
      {
        t: 0,
        pose: p(
          0.85,
          {
            ...L_KNEE(30),
            thighR: dir(-30, -70),
            shinR: dir(-45, -85),
            footR: dir(-40, -20),
            ...armsOpen,
          },
          { twist: -15 },
        ),
      },
      {
        t: 0.8,
        pose: p(
          0.85,
          {
            ...R_KNEE(30),
            thighL: dir(30, -70),
            shinL: dir(45, -85),
            footL: dir(40, -20),
            ...armsOpen,
          },
          { twist: 15 },
        ),
        ease: "inOut",
      },
    ],
    ["roll", "cross"],
    "Each stroke crossed over in front onto the new outside edge, the body rolling with it.",
    { loop: true, duration: 1.6 },
  ),
  step(
    "step.swing-roll",
    "Swing roll",
    [
      {
        t: 0,
        pose: p(0.86, {
          ...L_KNEE(20),
          thighR: dir(180, -60),
          shinR: dir(180, -65),
          footR: dir(180, -30),
          ...armsOpen,
        }),
      },
      {
        t: 1.0,
        pose: p(0.87, {
          ...L_KNEE(15),
          thighR: dir(0, -50),
          shinR: dir(0, -60),
          footR: dir(0, -30),
          upperArmL: dir(-60, -10),
          forearmL: dir(-40, -10),
          upperArmR: dir(150, -10),
          forearmR: dir(160, -10),
        }),
        ease: "inOut",
      },
      {
        t: 2.0,
        pose: p(0.86, {
          ...L_KNEE(20),
          thighR: dir(180, -60),
          shinR: dir(180, -65),
          footR: dir(180, -30),
          ...armsOpen,
        }),
        ease: "inOut",
      },
    ],
    ["roll", "free leg"],
    "One long outside edge, the free leg swinging slowly from behind to in front, the arms opposing it.",
    { loop: true, duration: 2.0 },
  ),
  step(
    "step.kick",
    "Kick accent",
    [
      { t: 0, pose: p(0.86, { ...L_KNEE(20), ...R_KNEE(15), ...armsLow }) },
      {
        t: 0.25,
        pose: p(0.88, {
          trunk: dir(180, 85),
          ...L_KNEE(10),
          thighR: dir(0, 10),
          shinR: dir(0, 15),
          footR: dir(0, 20),
          upperArmL: dir(-60, 30),
          forearmL: dir(-40, 40),
          upperArmR: dir(100, 20),
          forearmR: dir(110, 30),
        }),
        ease: "out",
      },
      {
        t: 0.7,
        pose: p(0.86, { ...L_KNEE(20), ...R_KNEE(15), ...armsLow }),
        ease: "inOut",
      },
    ],
    ["accent", "kick"],
    "A straight kick of the free leg in front on a hit in the music, the arms flung open.",
    { duration: 0.8 },
  ),
  step(
    "step.stamp",
    "Stamp accent",
    [
      { t: 0, pose: p(0.86, { ...L_KNEE(20), ...R_KNEE(15), ...armsLow }) },
      {
        t: 0.2,
        pose: p(0.87, {
          ...L_KNEE(15),
          ...liftR,
          upperArmL: dir(-100, 20),
          forearmL: dir(-100, 40),
          upperArmR: dir(100, 20),
          forearmR: dir(100, 40),
        }),
        ease: "out",
      },
      {
        t: 0.35,
        pose: p(0.84, {
          ...L_KNEE(30),
          ...R_KNEE(30),
          upperArmL: dir(-100, -40),
          forearmL: dir(-100, -50),
          upperArmR: dir(100, -40),
          forearmR: dir(100, -50),
        }),
        ease: "in",
      },
      {
        t: 0.8,
        pose: p(0.86, { ...L_KNEE(20), ...R_KNEE(15), ...armsLow }),
        ease: "inOut",
      },
    ],
    ["accent", "flamenco"],
    "The knee pulled up and the blade set down hard on the beat, the arms dropping with it.",
    { duration: 0.8 },
  ),
  step(
    "step.knee-drive",
    "Knee drive",
    [
      { t: 0, pose: p(0.87, { ...L_KNEE(15), ...R_KNEE(10), ...armsOpen }) },
      {
        t: 0.3,
        pose: p(0.89, {
          ...L_KNEE(5),
          thighR: dir(0, 0),
          shinR: dir(0, -80),
          footR: dir(0, -50),
          upperArmL: dir(-20, 30),
          forearmL: dir(-10, 70),
          upperArmR: dir(150, -40),
          forearmR: dir(170, -30),
        }),
        ease: "out",
      },
      {
        t: 0.8,
        pose: p(0.87, { ...L_KNEE(15), ...R_KNEE(10), ...armsOpen }),
        ease: "inOut",
      },
    ],
    ["accent", "free leg"],
    "The free knee driven up to the hip, the opposite arm punched up with it.",
    { duration: 0.8 },
  ),
  step(
    "step.hop",
    "Hop",
    [
      { t: 0, pose: p(0.82, { ...L_KNEE(40), ...R_KNEE(40), ...armsLow }) },
      {
        t: 0.2,
        pose: p(1.0, {
          ...L_KNEE(10),
          ...R_KNEE(30),
          upperArmL: dir(-80, 30),
          forearmL: dir(-70, 40),
          upperArmR: dir(80, 30),
          forearmR: dir(70, 40),
        }),
        ease: "out",
      },
      {
        t: 0.45,
        pose: p(0.82, { ...L_KNEE(40), ...R_KNEE(40), ...armsLow }),
        ease: "in",
      },
      {
        t: 0.7,
        pose: p(0.87, { ...L_KNEE(15), ...R_KNEE(15), ...armsOpen }),
        ease: "inOut",
      },
    ],
    ["accent", "air", "small"],
    "A small hop off one foot onto the same: a lift in the music, no rotation.",
    { duration: 0.7 },
  ),
  step(
    "step.toe-tap",
    "Toe tap",
    [
      {
        t: 0,
        pose: p(0.86, {
          ...L_KNEE(20),
          thighR: dir(180, -80),
          shinR: dir(180, -70),
          footR: dir(180, -80),
          ...armsOpen,
        }),
      },
      {
        t: 0.25,
        pose: p(0.86, {
          ...L_KNEE(20),
          thighR: dir(180, -70),
          shinR: dir(180, -55),
          footR: dir(180, -60),
          ...armsOpen,
        }),
        ease: "inOut",
      },
    ],
    ["toe", "accent"],
    "The free toe pick tapping the ice behind, on the beat.",
    { loop: true, duration: 0.5 },
  ),
  step(
    "step.slide",
    "Slide",
    [
      { t: 0, pose: p(0.86, { ...L_KNEE(20), ...R_KNEE(15), ...armsOpen }) },
      {
        t: 0.6,
        pose: p(0.55, {
          trunk: dir(-90, 70),
          head: dir(-80, 80),
          thighL: dir(0, -5),
          shinL: dir(180, -80),
          footL: dir(0, -20),
          thighR: dir(110, -35),
          shinR: dir(110, -10),
          footR: dir(110, 0),
          upperArmL: dir(-120, 30),
          forearmL: dir(-120, 40),
          upperArmR: dir(80, -20),
          forearmR: dir(70, -40),
        }),
        ease: "out",
      },
      {
        t: 1.1,
        pose: p(0.55, {
          trunk: dir(-90, 70),
          head: dir(-80, 80),
          thighL: dir(0, -5),
          shinL: dir(180, -80),
          footL: dir(0, -20),
          thighR: dir(110, -35),
          shinR: dir(110, -10),
          footR: dir(110, 0),
          upperArmL: dir(-120, 30),
          forearmL: dir(-120, 40),
          upperArmR: dir(80, -20),
          forearmR: dir(70, -40),
        }),
      },
      {
        t: 1.6,
        pose: p(0.86, { ...L_KNEE(20), ...R_KNEE(15), ...armsOpen }),
        ease: "inOut",
      },
    ],
    ["low", "accent"],
    "Down onto the skating knee with the free leg sliding out to the side, the body leaning away: a dramatic slide.",
    { duration: 1.6 },
  ),
  step(
    "step.arms-frame",
    "Arms frame",
    [
      {
        t: 0,
        pose: p(
          0.87,
          {
            ...L_KNEE(15),
            ...R_KNEE(10),
            upperArmL: dir(-70, 40),
            forearmL: dir(-20, 60),
            upperArmR: dir(110, 0),
            forearmR: dir(130, -10),
          },
          { twist: -20 },
        ),
      },
      {
        t: 0.5,
        pose: p(
          0.87,
          {
            ...L_KNEE(15),
            ...R_KNEE(10),
            upperArmL: dir(-110, 0),
            forearmL: dir(-130, -10),
            upperArmR: dir(70, 40),
            forearmR: dir(20, 60),
          },
          { twist: 20 },
        ),
        ease: "inOut",
      },
    ],
    ["arms", "accent"],
    "The arms framing the head on one side then the other, the shoulders turning with them.",
    { loop: true, duration: 1.0 },
  ),
  step(
    "step.grapevine",
    "Grapevine",
    [
      {
        t: 0,
        pose: p(
          0.84,
          {
            ...L_KNEE(22),
            thighR: dir(-36, -68),
            shinR: dir(-48, -80),
            footR: dir(-36, -24),
            ...armsOpen,
          },
          { twist: -18 },
        ),
      },
      {
        t: 0.35,
        pose: p(
          0.86,
          {
            ...R_KNEE(18),
            thighL: dir(-84, -68),
            shinL: dir(-86, -80),
            footL: dir(-82, -20),
            ...armsOpen,
          },
          { twist: 0 },
        ),
        ease: "inOut",
      },
      {
        t: 0.7,
        pose: p(
          0.84,
          {
            ...L_KNEE(22),
            thighR: dir(-144, -68),
            shinR: dir(-136, -80),
            footR: dir(-140, -24),
            ...armsOpen,
          },
          { twist: 18 },
        ),
        ease: "inOut",
      },
      {
        t: 1.05,
        pose: p(
          0.86,
          {
            ...R_KNEE(18),
            thighL: dir(-84, -68),
            shinL: dir(-86, -80),
            footL: dir(-82, -20),
            ...armsOpen,
          },
          { twist: 0 },
        ),
        ease: "inOut",
      },
    ],
    ["cross", "rhythm", "groove"],
    "A weaving side-step crossing in front, stepping out, and crossing behind on the beat.",
    { loop: true, duration: 1.4 },
  ),
  step(
    "step.moonwalk",
    "Ice moonwalk",
    [
      {
        t: 0,
        pose: p(0.86, {
          trunk: dir(0, 86),
          ...pickL,
          ...R_KNEE(12),
          upperArmL: dir(-100, -45),
          forearmL: dir(-85, -35),
          upperArmR: dir(100, -45),
          forearmR: dir(85, -35),
        }),
      },
      {
        t: 0.4,
        pose: p(0.85, {
          trunk: dir(0, 86),
          ...L_KNEE(12),
          ...pickR,
          upperArmL: dir(-90, -35),
          forearmL: dir(-70, -25),
          upperArmR: dir(90, -35),
          forearmR: dir(70, -25),
        }),
        ease: "inOut",
      },
      {
        t: 0.8,
        pose: p(0.86, {
          trunk: dir(0, 86),
          ...pickL,
          ...R_KNEE(12),
          upperArmL: dir(-100, -45),
          forearmL: dir(-85, -35),
          upperArmR: dir(100, -45),
          forearmR: dir(85, -35),
        }),
        ease: "inOut",
      },
    ],
    ["illusion", "street", "glide"],
    "Alternating flat glide and popped toe pick to slide effortlessly backward like a moonwalk.",
    { loop: true, duration: 0.8 },
  ),
  step(
    "step.heel-toe-strut",
    "Heel-toe strut",
    [
      {
        t: 0,
        pose: p(
          0.86,
          {
            trunk: dir(180, 84),
            ...L_KNEE(20),
            thighR: dir(0, -56),
            shinR: dir(0, -64),
            footR: dir(0, 24),
            upperArmL: dir(-100, -40),
            forearmL: dir(-110, -20),
            upperArmR: dir(80, -20),
            forearmR: dir(60, 12),
          },
          { twist: -12 },
        ),
      },
      {
        t: 0.4,
        pose: p(
          0.88,
          {
            trunk: dir(0, 84),
            ...L_KNEE(10),
            ...pickR,
            upperArmL: dir(-80, -20),
            forearmL: dir(-60, 12),
            upperArmR: dir(100, -40),
            forearmR: dir(110, -20),
          },
          { twist: 12 },
        ),
        ease: "out",
      },
      {
        t: 0.8,
        pose: p(
          0.86,
          {
            trunk: dir(180, 84),
            ...R_KNEE(20),
            thighL: dir(0, -56),
            shinL: dir(0, -64),
            footL: dir(0, 24),
            upperArmL: dir(-80, -20),
            forearmL: dir(-60, 12),
            upperArmR: dir(100, -40),
            forearmR: dir(110, -20),
          },
          { twist: 12 },
        ),
        ease: "inOut",
      },
    ],
    ["swing", "jazz", "rhythm"],
    "Stepping heel-first into a crisp toe-pick snap with jaunty swinging shoulders.",
    { loop: true, duration: 1.2 },
  ),
  step(
    "step.cossack-drop",
    "Cossack drop",
    [
      {
        t: 0,
        pose: p(0.84, {
          ...L_KNEE(24),
          ...R_KNEE(24),
          upperArmL: dir(-26, -32),
          forearmL: dir(70, -10),
          upperArmR: dir(26, -32),
          forearmR: dir(-70, -10),
        }),
      },
      {
        t: 0.3,
        pose: p(0.42, {
          trunk: dir(0, 74),
          thighL: dir(0, 2),
          shinL: dir(180, -58),
          footL: dir(0, -20),
          thighR: dir(0, -4),
          shinR: dir(0, 0),
          footR: dir(0, 24),
          upperArmL: dir(-26, -30),
          forearmL: dir(72, -8),
          upperArmR: dir(26, -30),
          forearmR: dir(-72, -8),
        }),
        ease: "in",
      },
      {
        t: 0.65,
        pose: p(0.84, { ...L_KNEE(24), ...R_KNEE(24), ...armsOpen }),
        ease: "out",
      },
      {
        t: 0.95,
        pose: p(0.42, {
          trunk: dir(0, 74),
          thighR: dir(0, 2),
          shinR: dir(180, -58),
          footR: dir(0, -20),
          thighL: dir(0, -4),
          shinL: dir(0, 0),
          footL: dir(0, 24),
          upperArmL: dir(-26, -30),
          forearmL: dir(72, -8),
          upperArmR: dir(26, -30),
          forearmR: dir(-72, -8),
        }),
        ease: "in",
      },
    ],
    ["low", "folk", "accent"],
    "Snapping deep down onto one knee while shooting the other heel forward on the beat.",
    { loop: true, duration: 1.2 },
  ),
  step(
    "step.running-edge",
    "Running edge burst",
    [
      {
        t: 0,
        pose: p(0.76, {
          trunk: dir(0, 70),
          ...L_KNEE(44),
          thighR: dir(165, -42),
          shinR: dir(170, -48),
          upperArmL: dir(-22, -26),
          forearmL: dir(6, 12),
          upperArmR: dir(158, -32),
          forearmR: dir(174, -22),
        }),
      },
      {
        t: 0.28,
        pose: p(0.78, {
          trunk: dir(0, 72),
          ...R_KNEE(42),
          thighL: dir(165, -42),
          shinL: dir(170, -48),
          upperArmL: dir(-158, -32),
          forearmL: dir(-174, -22),
          upperArmR: dir(22, -26),
          forearmR: dir(-6, 12),
        }),
        ease: "inOut",
      },
    ],
    ["speed", "run", "power"],
    "Low rapid inside-edge runs driving forward with pumping sprint arms.",
    { loop: true, duration: 0.56 },
  ),
  step(
    "step.edge-flick",
    "Edge flick",
    [
      {
        t: 0,
        pose: p(0.84, {
          ...L_KNEE(22),
          thighR: dir(180, -68),
          shinR: dir(180, -72),
          ...armsOpen,
        }),
      },
      {
        t: 0.18,
        pose: p(0.87, {
          trunk: dir(-12, 84),
          ...L_KNEE(10),
          thighR: dir(75, -24),
          shinR: dir(95, -4),
          footR: dir(105, 16),
          upperArmL: dir(-110, 14),
          forearmL: dir(-120, 22),
          upperArmR: dir(76, 12),
          forearmR: dir(62, 24),
        }),
        ease: "out",
      },
      {
        t: 0.55,
        pose: p(0.84, {
          ...L_KNEE(22),
          thighR: dir(180, -68),
          shinR: dir(180, -72),
          ...armsOpen,
        }),
        ease: "inOut",
      },
    ],
    ["accent", "kick", "groove"],
    "A crisp side whip of the free blade snapped off a gliding outside edge.",
    { duration: 0.65 },
  ),
  step(
    "step.glide-wave",
    "Glide wave",
    [
      {
        t: 0,
        pose: p(0.86, {
          trunk: dir(0, 86),
          ...L_KNEE(18),
          ...R_KNEE(14),
          ...armsLow,
        }),
      },
      {
        t: 0.35,
        pose: p(0.74, {
          trunk: dir(0, 74),
          ...L_KNEE(42),
          ...R_KNEE(36),
          upperArmL: dir(-70, 0),
          forearmL: dir(-50, 18),
          upperArmR: dir(70, 0),
          forearmR: dir(50, 18),
        }),
        ease: "inOut",
      },
      {
        t: 0.75,
        pose: p(0.9, {
          trunk: dir(180, 78),
          ...L_KNEE(6),
          ...R_KNEE(6),
          upperArmL: dir(-50, 48),
          forearmL: dir(-36, 60),
          upperArmR: dir(50, 48),
          forearmR: dir(36, 60),
        }),
        ease: "inOut",
      },
      {
        t: 1.15,
        pose: p(0.86, {
          trunk: dir(0, 86),
          ...L_KNEE(18),
          ...R_KNEE(14),
          ...armsLow,
        }),
        ease: "inOut",
      },
    ],
    ["wave", "fluid", "groove"],
    "A rolling ripple from bent knees through the chest up to soaring wrists while gliding.",
    { loop: true, duration: 1.2 },
  ),
  step(
    "step.shuffle",
    "Ice shuffle",
    [
      {
        t: 0,
        pose: p(
          0.86,
          {
            ...L_KNEE(16),
            thighR: dir(34, -74),
            shinR: dir(28, -82),
            footR: dir(22, -46),
            ...armsLow,
          },
          { twist: -10 },
        ),
      },
      {
        t: 0.22,
        pose: p(
          0.88,
          {
            ...R_KNEE(10),
            thighL: dir(-34, -74),
            shinL: dir(-28, -82),
            footL: dir(-22, -46),
            ...armsOpen,
          },
          { twist: 10 },
        ),
        ease: "out",
      },
      {
        t: 0.44,
        pose: p(
          0.86,
          {
            ...L_KNEE(16),
            thighR: dir(34, -74),
            shinR: dir(28, -82),
            footR: dir(22, -46),
            ...armsLow,
          },
          { twist: -10 },
        ),
        ease: "inOut",
      },
    ],
    ["rhythm", "disco", "groove"],
    "Quick side-to-side toe-heel shuffles gliding effortlessly on the upbeat.",
    { loop: true, duration: 0.5 },
  ),
  step(
    "step.kick-ball-change",
    "Kick-ball-change",
    [
      {
        t: 0,
        pose: p(0.86, {
          ...L_KNEE(18),
          thighR: dir(0, 4),
          shinR: dir(0, 8),
          footR: dir(0, 14),
          upperArmL: dir(-90, 22),
          forearmL: dir(-92, 30),
          upperArmR: dir(90, 22),
          forearmR: dir(92, 30),
        }),
      },
      {
        t: 0.28,
        pose: p(0.88, {
          ...L_KNEE(10),
          ...pickR,
          upperArmL: dir(-100, -34),
          forearmL: dir(-90, -28),
          upperArmR: dir(100, -34),
          forearmR: dir(90, -28),
        }),
        ease: "out",
      },
      {
        t: 0.52,
        pose: p(0.84, { ...R_KNEE(22), ...L_KNEE(16), ...armsOpen }),
        ease: "inOut",
      },
    ],
    ["jazz", "showman", "accent", "kick"],
    "A bright front kick dropped straight back onto the toe pick and transferred cleanly to the front foot.",
    { duration: 0.6 },
  ),
  step(
    "step.disco-point",
    "Disco point",
    [
      {
        t: 0,
        pose: p(
          0.84,
          {
            trunk: dir(-12, 84),
            ...L_KNEE(24),
            ...pickR,
            upperArmL: dir(-110, -56),
            forearmL: dir(110, -14),
            upperArmR: dir(32, 62),
            forearmR: dir(26, 76),
          },
          { twist: -16 },
        ),
      },
      {
        t: 0.45,
        pose: p(
          0.84,
          {
            trunk: dir(12, 84),
            ...R_KNEE(24),
            ...pickL,
            upperArmL: dir(-32, 62),
            forearmL: dir(-26, 76),
            upperArmR: dir(110, -56),
            forearmR: dir(-110, -14),
          },
          { twist: 16 },
        ),
        ease: "hold",
      },
    ],
    ["disco", "accent", "arms"],
    "Classic diagonal overhead point paired with a low hip drop, snapping side to side on the beat.",
    { loop: true, duration: 0.9 },
  ),
  step(
    "step.skater-stride-seq",
    "Power stride sequence",
    [
      {
        t: 0,
        pose: p(0.8, {
          trunk: dir(-14, 78),
          ...L_KNEE(36),
          thighR: dir(156, -42),
          shinR: dir(160, -48),
          footR: dir(162, -32),
          upperArmL: dir(-24, -18),
          forearmL: dir(-8, 4),
          upperArmR: dir(156, -24),
          forearmR: dir(168, -16),
        }),
      },
      {
        t: 0.45,
        pose: p(0.82, {
          trunk: dir(0, 82),
          ...L_KNEE(22),
          thighR: dir(-24, -66),
          shinR: dir(-32, -80),
          footR: dir(-24, -22),
          ...armsOpen,
        }),
        ease: "inOut",
      },
      {
        t: 0.9,
        pose: p(0.8, {
          trunk: dir(14, 78),
          ...R_KNEE(36),
          thighL: dir(-156, -42),
          shinL: dir(-160, -48),
          footL: dir(-162, -32),
          upperArmL: dir(-156, -24),
          forearmL: dir(-168, -16),
          upperArmR: dir(24, -18),
          forearmR: dir(8, 4),
        }),
        ease: "out",
      },
    ],
    ["power", "speed", "cross"],
    "A sweeping three-beat surge linking deep inside-edge power pushes with a crisp crossover.",
    { loop: true, duration: 1.35 },
  ),
  step(
    "step.ribbon-turn",
    "Ribbon half-turn",
    [
      {
        t: 0,
        pose: p(
          0.86,
          {
            trunk: dir(-18, 86),
            ...L_KNEE(18),
            thighR: dir(170, -64),
            shinR: dir(174, -68),
            upperArmL: dir(-64, 52),
            forearmL: dir(-56, 68),
            upperArmR: dir(94, 18),
            forearmR: dir(104, 28),
          },
          { twist: -18 },
        ),
      },
      {
        t: 0.4,
        pose: p(
          0.89,
          {
            trunk: dir(0, 88),
            ...L_KNEE(6),
            thighR: dir(10, -78),
            shinR: dir(14, -84),
            upperArmL: dir(-22, 74),
            forearmL: dir(12, 86),
            upperArmR: dir(22, 74),
            forearmR: dir(-12, 86),
          },
          { twist: 14 },
        ),
        ease: "inOut",
      },
      {
        t: 0.85,
        pose: p(
          0.86,
          {
            trunk: dir(18, 86),
            ...R_KNEE(18),
            thighL: dir(170, -64),
            shinL: dir(174, -68),
            upperArmL: dir(-94, 18),
            forearmL: dir(-104, 28),
            upperArmR: dir(64, 52),
            forearmR: dir(56, 68),
          },
          { twist: 20 },
        ),
        ease: "out",
      },
    ],
    ["turn", "fluid", "folk"],
    "A floating half-turn step while both arms trail gracefully overhead like spinning ribbons.",
    { duration: 0.95 },
  ),
  step(
    "step.heel-spin-tap",
    "Heel-tap sequence",
    [
      {
        t: 0,
        pose: p(0.86, {
          ...L_KNEE(20),
          thighR: dir(0, -56),
          shinR: dir(0, -62),
          footR: dir(0, 26),
          ...armsOpen,
        }),
      },
      {
        t: 0.25,
        pose: p(0.88, { ...L_KNEE(10), ...R_KNEE(10), ...armsLow }),
        ease: "out",
      },
      {
        t: 0.5,
        pose: p(0.86, {
          ...R_KNEE(20),
          thighL: dir(0, -56),
          shinL: dir(0, -62),
          footL: dir(0, 26),
          ...armsOpen,
        }),
        ease: "inOut",
      },
      {
        t: 0.75,
        pose: p(0.88, { ...L_KNEE(10), ...R_KNEE(10), ...armsLow }),
        ease: "out",
      },
    ],
    ["swing", "disco", "rhythm", "accent"],
    "Crisp alternating heel taps out front on the bounce with buoyant open-to-low arm swings.",
    { loop: true, duration: 1.0 },
  ),
  step(
    "step.drop-and-pop",
    "Drop-and-pop",
    [
      {
        t: 0,
        pose: p(0.88, {
          ...L_KNEE(12),
          ...R_KNEE(12),
          upperArmL: dir(-90, 0),
          forearmL: dir(-90, 10),
          upperArmR: dir(90, 0),
          forearmR: dir(90, 10),
        }),
      },
      {
        t: 0.22,
        pose: p(0.58, {
          trunk: dir(0, 74),
          ...L_KNEE(62),
          ...R_KNEE(62),
          upperArmL: dir(-48, -32),
          forearmL: dir(42, -16),
          upperArmR: dir(48, -32),
          forearmR: dir(-42, -16),
        }),
        ease: "in",
      },
      {
        t: 0.44,
        pose: p(0.9, {
          trunk: dir(180, 84),
          ...L_KNEE(4),
          ...R_KNEE(4),
          upperArmL: dir(-48, 56),
          forearmL: dir(-36, 70),
          upperArmR: dir(48, 56),
          forearmR: dir(36, 70),
        }),
        ease: "hold",
      },
      {
        t: 0.74,
        pose: p(0.86, { ...L_KNEE(16), ...R_KNEE(16), ...armsOpen }),
        ease: "out",
      },
    ],
    ["street", "kpop", "accent", "low"],
    "Dropping sharply into a low coiled bend and snapping tall on the snare hit.",
    { duration: 0.8 },
  ),
];

const ONE_SIDED = new Set([
  "step.cross-roll",
  "step.swing-roll",
  "step.kick",
  "step.stamp",
  "step.knee-drive",
  "step.toe-tap",
  "step.slide",
  "step.chasse",
  "step.grapevine",
  "step.heel-toe-strut",
  "step.edge-flick",
  "step.shuffle",
  "step.kick-ball-change",
  "step.skater-stride-seq",
  "step.ribbon-turn",
]);
export const FOOTWORK: readonly Clip[] = [
  ...steps,
  ...steps
    .filter((c) => ONE_SIDED.has(c.id))
    .map((c) => mirrorClip(c, `${c.id}.mirror`, `${c.name} (other foot)`)),
];
