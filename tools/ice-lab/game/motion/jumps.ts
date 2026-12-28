// game/motion/jumps.ts — what every jump looks like, from the entry to the running edge out.
//
// The library had every spin, turn and field move, and no jump: the sim flies them all and the
// clients drew one tuck for the lot. A judge names a jump from its last second on the ice, and a
// crowd from its shape in the air, so each jump here has three parts:
//
//   entry   the setup's carriage, held until she loads:  "jump.lutz.entry"
//   launch  the load and the snap, over about 0.35 s:    "jump.lutz.launch"
//   air     the flight, t = 0..1 of it:                  "jump.air.tuck", ".tano", ".rippon" ...
//
// The landings stay game/choreo.ts's, which already differ by jump and by how well it was landed.
//
// WHO OWNS WHAT. The sim owns the skating leg, the hips, the height, the turns and when each part
// begins; the entry and the launch leave the skating leg out for that reason. In the air the arms'
// reach is the sim's inertia: "tuck", "tano" and "rippon" hold the same distance from the axis (an
// arm overhead is ON it), so they are free to choose. "delayed" and "open" are wider and only for a
// flight the sim is flying wide.
//
// Written for a counter-clockwise jumper (she lands on her right foot, back outside); a clockwise
// one plays the mirror. AUTHORED shapes and timings, from what a technical caller looks for.

import { clip, dir, mirrorClip, DOWN, UP } from "./types.ts";
import type { Clip, Key, Pose, Segment, Vec3 } from "./types.ts";

type Segs = Partial<Record<Segment, Vec3>>;
const pose = (seg: Segs, extra: Partial<Pose> = {}): Pose => ({
  ...extra,
  seg,
});
const jump = (
  id: string,
  name: string,
  keys: Key[],
  tags: string[],
  note: string,
  o: { loop?: boolean; duration?: number } = {},
): Clip =>
  clip(id, name, "transition", keys, { ...o, tags: ["jump", ...tags], note });
const held = (
  id: string,
  name: string,
  p: Pose,
  tags: string[],
  note: string,
): Clip =>
  jump(id, name, [{ t: 0, pose: p }], tags, note, { loop: true, duration: 1 });

// ── arms ─────────────────────────────────────────────────────────────────────

/** Square across the line she travels on, the free side a little lower. */
const OPEN: Segs = {
  upperArmL: dir(-85, -14),
  forearmL: dir(-78, -10),
  upperArmR: dir(85, -14),
  forearmR: dir(78, -10),
};
/** The back entries' check: left arm along the line in front of her, right arm behind. */
const CHECK: Segs = {
  upperArmL: dir(-24, -10),
  forearmL: dir(-10, -4),
  upperArmR: dir(140, -14),
  forearmR: dir(152, -8),
};
/** Both drawn back past the hips: the Axel's gather. */
const DRAWN_BACK: Segs = {
  upperArmL: dir(-158, -30),
  forearmL: dir(-165, -18),
  upperArmR: dir(158, -30),
  forearmR: dir(165, -18),
};
/** Driving through, chest high, on the way in. */
const THROUGH: Segs = {
  upperArmL: dir(-22, 6),
  forearmL: dir(18, 22),
  upperArmR: dir(22, 6),
  forearmR: dir(-18, 22),
};
/** Crossed on the chest, elbows down: the tuck every multi-turn jump closes to. */
const CROSSED: Segs = {
  upperArmL: dir(-22, -58),
  forearmL: dir(64, 14),
  upperArmR: dir(22, -58),
  forearmR: dir(-64, 14),
};
const LEFT_HIGH: Segs = { upperArmL: dir(-24, 82), forearmL: dir(30, 86) };
const RIGHT_HIGH: Segs = { upperArmR: dir(24, 82), forearmR: dir(-30, 86) };

// ── legs in the air, counter-clockwise: over the right leg, the left crossed in front ─────────

const CROSSED_LEGS: Segs = {
  thighR: dir(180, -88),
  shinR: DOWN,
  footR: dir(8, -68),
  thighL: dir(34, -74),
  shinL: dir(64, -84),
  footL: dir(30, -66),
};
const LOOSE_LEGS: Segs = {
  thighR: dir(180, -84),
  shinR: dir(180, -86),
  footR: dir(0, -60),
  thighL: dir(-20, -62),
  shinL: dir(170, -74),
  footL: dir(-10, -62),
};
/** The check-out: the free leg leaving, the landing leg reaching for the ice. */
const OPENING_LEGS: Segs = {
  thighR: dir(0, -80),
  shinR: dir(180, -80),
  footR: dir(0, -46),
  thighL: dir(-20, -46),
  shinL: dir(-30, -66),
  footL: dir(-20, -52),
};

// ── entries ──────────────────────────────────────────────────────────────────

const entries: Clip[] = [
  held(
    "jump.toeloop.entry",
    "Toe loop entry",
    pose(
      {
        trunk: dir(-6, 84),
        head: dir(-40, 84),
        ...CHECK,
        thighL: dir(176, -46),
        shinL: dir(178, -40),
        footL: dir(180, -58),
      },
      { twist: 14 },
    ),
    ["toeloop", "entry", "toe"],
    "Off the three-turn onto the right back outside edge, the left leg reaching straight behind for the pick.",
  ),
  held(
    "jump.salchow.entry",
    "Salchow entry",
    pose(
      {
        trunk: dir(-14, 85),
        head: dir(-30, 86),
        ...CHECK,
        thighR: dir(168, -42),
        shinR: dir(172, -46),
        footR: dir(176, -40),
      },
      { twist: 26 },
    ),
    ["salchow", "entry", "edge"],
    "Left back inside, the right leg held long behind while the edge deepens; the shoulders wait.",
  ),
  held(
    "jump.loop.entry",
    "Loop entry",
    pose(
      {
        trunk: dir(0, 80),
        head: dir(-44, 84),
        ...CHECK,
        thighL: dir(14, -52),
        shinL: dir(28, -70),
        footL: dir(10, -46),
      },
      { twist: 30 },
    ),
    ["loop", "entry", "edge"],
    "Sitting back on the right outside edge as if on a stool, the left foot carried across in front.",
  ),
  held(
    "jump.flip.entry",
    "Flip entry",
    pose(
      {
        trunk: dir(-4, 80),
        head: dir(-34, 84),
        ...CHECK,
        thighR: dir(182, -40),
        shinR: dir(182, -34),
        footR: dir(180, -56),
      },
      { twist: 18 },
    ),
    ["flip", "entry", "toe"],
    "Straight out of the three-turn on the left back inside edge, the right leg reaching back quickly.",
  ),
  held(
    "jump.lutz.entry",
    "Lutz entry",
    pose(
      {
        trunk: dir(8, 70),
        head: dir(58, 74),
        upperArmL: dir(8, -16),
        forearmL: dir(24, -8),
        upperArmR: dir(152, -4),
        forearmR: dir(160, 4),
        thighR: dir(172, -26),
        shinR: dir(176, -20),
        footR: dir(180, -44),
      },
      { twist: -24 },
    ),
    ["lutz", "entry", "toe", "counter-rotated"],
    "The long left back outside edge into the corner, turned AGAINST the jump: looking over the right shoulder, the right leg high behind.",
  ),
  held(
    "jump.axel.entry",
    "Axel entry",
    pose({
      trunk: dir(0, 76),
      head: dir(0, 86),
      ...DRAWN_BACK,
      thighR: dir(180, -44),
      shinR: dir(180, -30),
      footR: dir(180, -20),
    }),
    ["axel", "entry", "edge", "forward"],
    "Stepped forward onto the left outside edge, deep in the knee, both arms and the right leg drawn back together.",
  ),
];

// ── launches: the load and the snap ──────────────────────────────────────────

const launches: Clip[] = [
  jump(
    "jump.toeloop.launch",
    "Toe loop launch",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(-6, 80),
            head: dir(-46, 84),
            ...CHECK,
            thighL: dir(178, -40),
            shinL: dir(180, -36),
            footL: dir(180, -70),
          },
          { twist: 20 },
        ),
      },
      {
        t: 0.16,
        pose: pose(
          {
            trunk: dir(-10, 86),
            head: dir(-52, 85),
            upperArmL: dir(-50, -2),
            forearmL: dir(-20, 6),
            upperArmR: dir(96, -6),
            forearmR: dir(60, 2),
            thighL: dir(180, -62),
            shinL: dir(180, -66),
            footL: dir(180, -84),
          },
          { twist: 4 },
        ),
        ease: "in",
      },
      {
        t: 0.34,
        pose: pose(
          { trunk: dir(0, 88), head: dir(-34, 86), ...THROUGH, ...LOOSE_LEGS },
          { twist: -14 },
        ),
        ease: "out",
      },
    ],
    ["toeloop", "launch"],
    "The pick goes in behind and she draws back over it; the turn starts under the pick.",
  ),
  jump(
    "jump.salchow.launch",
    "Salchow launch",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(-14, 80),
            head: dir(-34, 85),
            ...OPEN,
            thighR: dir(158, -40),
            shinR: dir(164, -48),
            footR: dir(170, -40),
          },
          { twist: 28 },
        ),
      },
      {
        t: 0.18,
        pose: pose(
          {
            trunk: dir(-10, 85),
            head: dir(-40, 86),
            upperArmL: dir(-70, -8),
            forearmL: dir(-50, 2),
            upperArmR: dir(66, -8),
            forearmR: dir(46, 2),
            thighR: dir(84, -30),
            shinR: dir(92, -52),
            footR: dir(80, -40),
          },
          { twist: 6 },
        ),
        ease: "in",
      },
      {
        t: 0.36,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-32, 86),
            ...THROUGH,
            thighR: dir(8, -12),
            shinR: dir(6, -62),
            footR: dir(0, -50),
            thighL: dir(180, -80),
            shinL: dir(180, -84),
            footL: dir(0, -66),
          },
          { twist: -12 },
        ),
        ease: "out",
      },
    ],
    ["salchow", "launch"],
    "The free leg swings round in a wide low scoop and lifts through: the whole jump comes off that swing.",
  ),
  jump(
    "jump.loop.launch",
    "Loop launch",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(0, 74),
            head: dir(-48, 82),
            ...CHECK,
            thighL: dir(16, -50),
            shinL: dir(34, -72),
            footL: dir(12, -46),
          },
          { twist: 32 },
        ),
      },
      {
        t: 0.2,
        pose: pose(
          {
            trunk: dir(-4, 82),
            head: dir(-50, 85),
            upperArmL: dir(-52, 0),
            forearmL: dir(-20, 8),
            upperArmR: dir(80, 0),
            forearmR: dir(48, 8),
            thighL: dir(24, -58),
            shinL: dir(48, -78),
            footL: dir(20, -58),
          },
          { twist: 8 },
        ),
        ease: "in",
      },
      {
        t: 0.36,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-34, 86),
            ...THROUGH,
            ...CROSSED_LEGS,
          },
          { twist: -10 },
        ),
        ease: "out",
      },
    ],
    ["loop", "launch"],
    "No swing and no pick: straight up out of the sit, the legs already crossed as she leaves.",
  ),
  jump(
    "jump.flip.launch",
    "Flip launch",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(-4, 74),
            head: dir(-40, 82),
            ...CHECK,
            thighR: dir(182, -34),
            shinR: dir(182, -30),
            footR: dir(180, -66),
          },
          { twist: 22 },
        ),
      },
      {
        t: 0.16,
        pose: pose(
          {
            trunk: dir(-8, 84),
            head: dir(-46, 85),
            upperArmL: dir(-58, -2),
            forearmL: dir(-24, 8),
            upperArmR: dir(100, -4),
            forearmR: dir(64, 4),
            thighR: dir(182, -58),
            shinR: dir(182, -62),
            footR: dir(180, -84),
          },
          { twist: 4 },
        ),
        ease: "in",
      },
      {
        t: 0.34,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-34, 86),
            ...THROUGH,
            thighL: dir(-10, -60),
            shinL: dir(172, -76),
            footL: dir(-6, -60),
            thighR: dir(180, -84),
            shinR: dir(180, -86),
            footR: dir(0, -70),
          },
          { twist: -14 },
        ),
        ease: "out",
      },
    ],
    ["flip", "launch"],
    "The right pick stabs straight behind, the left leg draws back past it and she vaults.",
  ),
  jump(
    "jump.lutz.launch",
    "Lutz launch",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(8, 62),
            head: dir(50, 72),
            upperArmL: dir(6, -8),
            forearmL: dir(20, 0),
            upperArmR: dir(156, 4),
            forearmR: dir(164, 12),
            thighR: dir(174, -22),
            shinR: dir(178, -22),
            footR: dir(180, -58),
          },
          { twist: -28 },
        ),
      },
      {
        t: 0.2,
        pose: pose(
          {
            trunk: dir(-4, 80),
            head: dir(-20, 84),
            upperArmL: dir(-44, 2),
            forearmL: dir(-14, 10),
            upperArmR: dir(104, 0),
            forearmR: dir(66, 8),
            thighR: dir(182, -54),
            shinR: dir(182, -60),
            footR: dir(180, -84),
          },
          { twist: 2 },
        ),
        ease: "in",
      },
      {
        t: 0.38,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-36, 86),
            ...THROUGH,
            thighL: dir(-14, -58),
            shinL: dir(172, -74),
            footL: dir(-6, -60),
            thighR: dir(180, -84),
            shinR: dir(180, -86),
            footR: dir(0, -70),
          },
          { twist: -16 },
        ),
        ease: "out",
      },
    ],
    ["lutz", "launch", "counter-rotated"],
    "She holds the wrong way until the pick is in, then the whole body turns back through itself.",
  ),
  jump(
    "jump.axel.launch",
    "Axel launch",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 68),
          head: dir(0, 84),
          ...DRAWN_BACK,
          thighR: dir(180, -38),
          shinR: dir(180, -28),
          footR: dir(180, -20),
        }),
      },
      {
        t: 0.18,
        pose: pose({
          trunk: dir(0, 80),
          head: dir(0, 87),
          upperArmL: dir(-70, -26),
          forearmL: dir(-30, -8),
          upperArmR: dir(70, -26),
          forearmR: dir(30, -8),
          thighR: dir(20, -52),
          shinR: dir(180, -58),
          footR: dir(0, -40),
        }),
        ease: "in",
      },
      {
        t: 0.36,
        pose: pose(
          {
            trunk: dir(0, 90),
            head: dir(-10, 88),
            ...THROUGH,
            thighR: dir(0, 6),
            shinR: dir(2, -58),
            footR: dir(0, -34),
            thighL: dir(180, -76),
            shinL: dir(180, -70),
            footL: dir(180, -80),
          },
          { twist: -6 },
        ),
        ease: "out",
      },
    ],
    ["axel", "launch", "forward"],
    "Arms and knee come through together and up, as if climbing a stair that is not there.",
  ),
];

// ── in the air: t is the share of the flight, 0 the blade leaving, 1 the blade back ──────────

const air = (
  id: string,
  name: string,
  closed: Segs,
  tags: string[],
  note: string,
  close = 0.2,
  open = 0.84,
): Clip =>
  jump(
    id,
    name,
    [
      {
        t: 0,
        pose: pose(
          { trunk: dir(0, 88), head: dir(-34, 86), ...THROUGH, ...LOOSE_LEGS },
          { twist: -14 },
        ),
      },
      {
        t: close,
        pose: pose(
          { trunk: dir(0, 89), head: dir(-42, 85), ...closed, ...CROSSED_LEGS },
          { twist: -8 },
        ),
        ease: "out",
      },
      {
        t: open,
        pose: pose(
          { trunk: dir(0, 88), head: dir(-42, 85), ...closed, ...CROSSED_LEGS },
          { twist: -8 },
        ),
      },
      {
        t: 1,
        pose: pose(
          {
            trunk: dir(0, 84),
            head: dir(-24, 86),
            upperArmL: dir(-60, -8),
            forearmL: dir(-52, -2),
            upperArmR: dir(66, -8),
            forearmR: dir(60, -2),
            ...OPENING_LEGS,
          },
          { twist: 6 },
        ),
        ease: "out",
      },
    ],
    ["air", ...tags],
    note,
    { duration: 1 },
  );

const flights: Clip[] = [
  air(
    "jump.air.tuck",
    "Air position, tucked",
    CROSSED,
    ["tuck"],
    "The back-spin position: weight over the landing leg, ankles crossed, hands at the chest.",
  ),
  air(
    "jump.air.tano",
    "Air position, one arm overhead",
    { ...CROSSED, ...LEFT_HIGH },
    ["tano", "feature"],
    "One arm straight up the axis: harder to balance, and no slower.",
  ),
  air(
    "jump.air.rippon",
    "Air position, both arms overhead",
    { ...LEFT_HIGH, ...RIGHT_HIGH },
    ["rippon", "feature"],
    "Both arms up the axis, the longest line in the air.",
  ),
  jump(
    "jump.air.delayed",
    "Air position, delayed",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 89),
          head: dir(0, 88),
          ...OPEN,
          thighR: dir(0, 0),
          shinR: dir(2, -52),
          footR: dir(0, -30),
          thighL: dir(180, -66),
          shinL: dir(180, -58),
          footL: dir(180, -70),
        }),
      },
      {
        t: 0.42,
        pose: pose({
          trunk: dir(0, 89),
          head: dir(-6, 88),
          upperArmL: dir(-88, 4),
          forearmL: dir(-86, 8),
          upperArmR: dir(88, 4),
          forearmR: dir(86, 8),
          thighR: dir(4, -34),
          shinR: dir(180, -76),
          footR: dir(0, -46),
          thighL: dir(178, -70),
          shinL: dir(180, -66),
          footL: dir(180, -76),
        }),
      },
      {
        t: 0.58,
        pose: pose(
          {
            trunk: dir(0, 89),
            head: dir(-44, 85),
            ...CROSSED,
            ...CROSSED_LEGS,
          },
          { twist: -10 },
        ),
        ease: "in",
      },
      {
        t: 0.84,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-44, 85),
            ...CROSSED,
            ...CROSSED_LEGS,
          },
          { twist: -8 },
        ),
      },
      {
        t: 1,
        pose: pose(
          { trunk: dir(0, 84), head: dir(-24, 86), ...OPEN, ...OPENING_LEGS },
          { twist: 6 },
        ),
        ease: "out",
      },
    ],
    ["air", "delayed", "wide"],
    "She hangs open past the top of the jump and only then turns: a delayed Axel.",
    { duration: 1 },
  ),
  jump(
    "jump.air.open",
    "Air position, open single",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 88),
          head: dir(-24, 87),
          ...THROUGH,
          ...LOOSE_LEGS,
        }),
      },
      {
        t: 0.5,
        pose: pose(
          {
            trunk: dir(0, 89),
            head: dir(-30, 86),
            upperArmL: dir(-52, -20),
            forearmL: dir(20, 4),
            upperArmR: dir(52, -20),
            forearmR: dir(-20, 4),
            ...LOOSE_LEGS,
          },
          { twist: -6 },
        ),
      },
      {
        t: 1,
        pose: pose({
          trunk: dir(0, 85),
          head: dir(-20, 87),
          ...OPEN,
          ...OPENING_LEGS,
        }),
        ease: "out",
      },
    ],
    ["air", "single", "wide"],
    "A single has all day: arms rounded in front, legs not quite crossed.",
    { duration: 1 },
  ),
];

// ── small jumps, and jumps that are not listed ───────────────────────────────

const SPLIT_LEGS: Segs = {
  thighL: dir(0, 2),
  shinL: dir(0, 4),
  footL: dir(0, -10),
  thighR: dir(180, 0),
  shinR: dir(180, 2),
  footR: dir(180, 6),
};
const small: Clip[] = [
  jump(
    "jump.euler",
    "Euler",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(0, 84),
            head: dir(-34, 86),
            ...CHECK,
            thighL: dir(14, -56),
            shinL: dir(30, -72),
            footL: dir(8, -50),
          },
          { twist: 18 },
        ),
      },
      {
        t: 0.28,
        pose: pose(
          {
            trunk: dir(0, 87),
            head: dir(-30, 87),
            upperArmL: dir(-62, -10),
            forearmL: dir(-40, -2),
            upperArmR: dir(62, -10),
            forearmR: dir(40, -2),
            ...LOOSE_LEGS,
          },
          { twist: 0 },
        ),
        ease: "out",
      },
      {
        t: 0.55,
        pose: pose(
          {
            trunk: dir(-8, 84),
            head: dir(-34, 86),
            ...OPEN,
            thighR: dir(160, -48),
            shinR: dir(166, -56),
            footR: dir(172, -44),
          },
          { twist: 20 },
        ),
        ease: "in",
      },
    ],
    ["euler", "combination", "one turn"],
    "One turn low over the ice, landed on the OTHER foot, left back inside: the step that lets a Salchow or a flip finish a combination.",
    { duration: 0.6 },
  ),
  jump(
    "jump.waltz",
    "Waltz jump",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 80),
          head: UP,
          ...DRAWN_BACK,
          thighR: dir(180, -44),
          shinR: dir(180, -34),
        }),
      },
      {
        t: 0.24,
        pose: pose({
          trunk: dir(0, 89),
          head: UP,
          upperArmL: dir(-50, 6),
          forearmL: dir(-20, 14),
          upperArmR: dir(50, 6),
          forearmR: dir(20, 14),
          thighR: dir(0, 6),
          shinR: dir(0, -40),
          footR: dir(0, -20),
          thighL: dir(180, -56),
          shinL: dir(180, -50),
          footL: dir(180, -60),
        }),
        ease: "out",
      },
      {
        t: 0.5,
        pose: pose({
          trunk: dir(0, 84),
          head: dir(-20, 86),
          ...OPEN,
          thighL: dir(180, -44),
          shinL: dir(180, -50),
          footL: dir(180, -40),
        }),
        ease: "in",
      },
    ],
    ["waltz", "half turn"],
    "Half a turn, forward to backward, the legs scissoring through a stride in the air.",
    { duration: 0.6 },
  ),
  jump(
    "jump.split",
    "Split jump",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 80),
          head: UP,
          ...CHECK,
          thighR: dir(182, -42),
          shinR: dir(182, -40),
          footR: dir(180, -70),
        }),
      },
      {
        t: 0.26,
        pose: pose({
          trunk: dir(0, 84),
          head: dir(0, 88),
          upperArmL: dir(-86, 12),
          forearmL: dir(-84, 18),
          upperArmR: dir(86, 12),
          forearmR: dir(84, 18),
          ...SPLIT_LEGS,
        }),
        ease: "out",
      },
      {
        t: 0.52,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighL: dir(0, -40),
          shinL: dir(0, -46),
          footL: dir(0, -20),
        }),
        ease: "in",
      },
    ],
    ["split", "field", "flexibility", "half turn"],
    "Off the right pick, the legs thrown level front and back, landed forward.",
    { duration: 0.6 },
  ),
  jump(
    "jump.split.side",
    "Russian split jump",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 76),
          head: UP,
          ...CHECK,
          thighR: dir(182, -40),
          shinR: dir(182, -38),
          footR: dir(180, -72),
        }),
      },
      {
        t: 0.27,
        pose: pose({
          trunk: dir(0, 60),
          head: dir(0, 74),
          upperArmL: dir(-70, -18),
          forearmL: dir(-76, -16),
          upperArmR: dir(70, -18),
          forearmR: dir(76, -16),
          thighL: dir(-74, 4),
          shinL: dir(-74, 8),
          footL: dir(-74, 10),
          thighR: dir(74, 4),
          shinR: dir(74, 8),
          footR: dir(74, 10),
        }),
        ease: "out",
      },
      {
        t: 0.54,
        pose: pose({
          trunk: dir(0, 82),
          head: UP,
          ...OPEN,
          thighL: dir(-30, -46),
          shinL: dir(-20, -56),
          footL: dir(-10, -30),
        }),
        ease: "in",
      },
    ],
    ["split", "field", "flexibility", "showman"],
    "Both legs flung to the sides, hands down to the toes.",
    { duration: 0.6 },
  ),
  jump(
    "jump.stag",
    "Stag jump",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 80),
          head: UP,
          ...CHECK,
          thighR: dir(182, -42),
          shinR: dir(182, -40),
          footR: dir(180, -70),
        }),
      },
      {
        t: 0.26,
        pose: pose({
          trunk: dir(180, 84),
          head: dir(180, 86),
          upperArmL: dir(-18, 58),
          forearmL: dir(-10, 72),
          upperArmR: dir(120, 10),
          forearmR: dir(130, 14),
          thighL: dir(0, 4),
          shinL: dir(180, -34),
          footL: dir(180, -60),
          thighR: dir(180, -10),
          shinR: dir(180, -2),
          footR: dir(180, 6),
        }),
        ease: "out",
      },
      {
        t: 0.52,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighL: dir(0, -44),
          shinL: dir(0, -50),
          footL: dir(0, -24),
        }),
        ease: "in",
      },
    ],
    ["stag", "field"],
    "The front knee folded under, the back leg long: a leap frozen at its top.",
    { duration: 0.6 },
  ),
  jump(
    "jump.falling-leaf",
    "Falling leaf",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(0, 80),
            head: dir(-30, 84),
            ...CHECK,
            thighL: dir(12, -54),
            shinL: dir(24, -70),
            footL: dir(8, -48),
          },
          { twist: 16 },
        ),
      },
      {
        t: 0.26,
        pose: pose({
          trunk: dir(-20, 78),
          head: dir(-60, 80),
          upperArmL: dir(-70, 20),
          forearmL: dir(-62, 30),
          upperArmR: dir(100, 10),
          forearmR: dir(110, 16),
          thighL: dir(-64, -14),
          shinL: dir(-68, -10),
          footL: dir(-70, -6),
          thighR: dir(150, -30),
          shinR: dir(160, -40),
          footR: dir(168, -30),
        }),
        ease: "out",
      },
      {
        t: 0.54,
        pose: pose({
          trunk: dir(0, 82),
          head: UP,
          ...OPEN,
          thighR: dir(176, -46),
          shinR: dir(178, -50),
          footR: dir(180, -36),
        }),
        ease: "in",
      },
    ],
    ["falling leaf", "field", "half turn"],
    "A half loop let drift sideways, the legs opening as it falls.",
    { duration: 0.6 },
  ),
  jump(
    "jump.walley",
    "Walley",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(0, 80),
            head: dir(30, 84),
            upperArmL: dir(10, -14),
            forearmL: dir(24, -6),
            upperArmR: dir(140, -10),
            forearmR: dir(150, -4),
            thighL: dir(174, -46),
            shinL: dir(178, -50),
            footL: dir(180, -40),
          },
          { twist: -20 },
        ),
      },
      {
        t: 0.28,
        pose: pose(
          { trunk: dir(0, 88), head: dir(-34, 86), ...THROUGH, ...LOOSE_LEGS },
          { twist: -6 },
        ),
        ease: "out",
      },
      {
        t: 0.56,
        pose: pose({
          trunk: dir(0, 84),
          head: dir(-24, 86),
          ...OPEN,
          thighL: dir(178, -44),
          shinL: dir(180, -48),
          footL: dir(180, -36),
        }),
        ease: "in",
      },
    ],
    ["walley", "counter-rotated", "one turn", "unlisted"],
    "One turn off the right back INSIDE edge, against the curve: no points of its own, and every coach knows how hard it is.",
    { duration: 0.6 },
  ),
  jump(
    "jump.axel.inside",
    "Inside Axel",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 74),
          head: dir(-14, 86),
          ...DRAWN_BACK,
          thighL: dir(180, -44),
          shinL: dir(180, -30),
          footL: dir(180, -20),
        }),
      },
      {
        t: 0.24,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-30, 87),
            ...CROSSED,
            ...CROSSED_LEGS,
          },
          { twist: -10 },
        ),
        ease: "out",
      },
      {
        t: 0.5,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-34, 86),
            ...CROSSED,
            ...CROSSED_LEGS,
          },
          { twist: -8 },
        ),
      },
      {
        t: 0.66,
        pose: pose({
          trunk: dir(0, 84),
          head: dir(-24, 86),
          ...OPEN,
          thighL: dir(178, -42),
          shinL: dir(180, -46),
          footL: dir(180, -34),
        }),
        ease: "out",
      },
    ],
    ["axel", "unlisted", "one and a half turns"],
    "Forward off the right INSIDE edge and landed on the same foot.",
    { duration: 0.7 },
  ),
  jump(
    "jump.butterfly",
    "Butterfly",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(-40, 34),
          head: dir(-40, 50),
          ...OPEN,
          thighR: dir(150, -30),
          shinR: dir(156, -26),
          footR: dir(160, -10),
        }),
      },
      {
        t: 0.3,
        pose: pose({
          trunk: dir(0, 6),
          head: dir(0, 30),
          upperArmL: dir(-90, 6),
          forearmL: dir(-90, 8),
          upperArmR: dir(90, 6),
          forearmR: dir(90, 8),
          thighL: dir(-160, 12),
          shinL: dir(-162, 18),
          footL: dir(-164, 24),
          thighR: dir(156, 20),
          shinR: dir(160, 28),
          footR: dir(164, 34),
        }),
        ease: "out",
      },
      {
        t: 0.62,
        pose: pose({
          trunk: dir(20, 40),
          head: dir(10, 58),
          ...OPEN,
          thighL: dir(172, -20),
          shinL: dir(174, -16),
          footL: dir(176, -6),
        }),
        ease: "in",
      },
    ],
    ["butterfly", "field", "level"],
    "Off both feet and laid out flat, the legs beating past each other: a spin entry or a moment on its own.",
    { duration: 0.7 },
  ),
  jump(
    "jump.backflip",
    "Backflip",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 66),
          head: dir(0, 80),
          upperArmL: dir(-165, -40),
          forearmL: dir(-170, -30),
          upperArmR: dir(165, -40),
          forearmR: dir(170, -30),
        }),
      },
      {
        t: 0.16,
        pose: pose({
          trunk: dir(180, 84),
          head: dir(180, 72),
          upperArmL: dir(-12, 80),
          forearmL: dir(-6, 84),
          upperArmR: dir(12, 80),
          forearmR: dir(6, 84),
          thighL: dir(0, -60),
          shinL: dir(180, -70),
          thighR: dir(0, -60),
          shinR: dir(180, -70),
        }),
        ease: "in",
      },
      {
        t: 0.36,
        pose: pose({
          trunk: dir(180, -76),
          head: dir(180, -66),
          upperArmL: dir(-30, -40),
          forearmL: dir(-10, -10),
          upperArmR: dir(30, -40),
          forearmR: dir(10, -10),
          thighL: dir(180, 50),
          shinL: dir(0, 34),
          footL: dir(0, 60),
          thighR: dir(180, 50),
          shinR: dir(0, 34),
          footR: dir(0, 60),
        }),
      },
      {
        t: 0.6,
        pose: pose({
          trunk: dir(0, 56),
          head: dir(0, 74),
          upperArmL: dir(-70, 10),
          forearmL: dir(-60, 20),
          upperArmR: dir(70, 10),
          forearmR: dir(60, 20),
        }),
        ease: "out",
      },
    ],
    ["backflip", "exhibition", "acrobatic"],
    "Over backward in a tuck, down on both feet or one: allowed again since the 2024-25 season, and worth nothing but the noise.",
    { duration: 0.75 },
  ),
  jump(
    "jump.bunny-hop",
    "Bunny hop",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 82),
          head: UP,
          upperArmL: dir(-10, -20),
          forearmL: dir(0, -10),
          upperArmR: dir(170, -30),
          forearmR: dir(176, -20),
          thighR: dir(180, -50),
          shinR: dir(180, -46),
        }),
      },
      {
        t: 0.2,
        pose: pose({
          trunk: dir(0, 86),
          head: UP,
          upperArmL: dir(-170, -30),
          forearmL: dir(-176, -20),
          upperArmR: dir(10, -16),
          forearmR: dir(0, -6),
          thighR: dir(0, -10),
          shinR: dir(0, -30),
          footR: dir(0, -50),
        }),
        ease: "out",
      },
      {
        t: 0.4,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighL: dir(180, -54),
          shinL: dir(180, -50),
        }),
        ease: "in",
      },
    ],
    ["bunny hop", "learn"],
    "The first jump there is: a stride with air under it.",
    { duration: 0.45 },
  ),
  jump(
    "jump.mazurka",
    "Mazurka",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(0, 80),
            head: dir(-20, 86),
            ...CHECK,
            thighL: dir(178, -42),
            shinL: dir(180, -40),
            footL: dir(180, -70),
          },
          { twist: 14 },
        ),
      },
      {
        t: 0.24,
        pose: pose(
          {
            trunk: dir(10, 84),
            head: dir(0, 88),
            upperArmL: dir(-30, 56),
            forearmL: dir(-14, 72),
            upperArmR: dir(100, 12),
            forearmR: dir(112, 18),
            thighL: dir(28, -12),
            shinL: dir(-62, -64),
            footL: dir(-50, -52),
            thighR: dir(170, -4),
            shinR: dir(174, -8),
            footR: dir(176, -16),
          },
          { twist: -10 },
        ),
        ease: "out",
      },
      {
        t: 0.5,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighR: dir(180, -44),
          shinR: dir(180, -50),
          footR: dir(180, -36),
        }),
        ease: "in",
      },
    ],
    ["mazurka", "half turn", "ballet", "field"],
    "Half-turn toe jump opening sideways with the knees crossed and back leg long, landed forward.",
    { duration: 0.58 },
  ),
  jump(
    "jump.half-flip",
    "Half flip",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(-4, 78),
            head: dir(-32, 84),
            ...CHECK,
            thighR: dir(182, -38),
            shinR: dir(182, -36),
            footR: dir(180, -70),
          },
          { twist: 18 },
        ),
      },
      {
        t: 0.22,
        pose: pose({
          trunk: dir(0, 86),
          head: dir(-16, 87),
          ...THROUGH,
          thighL: dir(0, -18),
          shinL: dir(180, -68),
          footL: dir(0, -46),
          thighR: dir(180, -56),
          shinR: dir(180, -62),
          footR: dir(180, -44),
        }),
        ease: "out",
      },
      {
        t: 0.46,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighR: dir(180, -48),
          shinR: dir(180, -54),
          footR: dir(180, -34),
        }),
        ease: "in",
      },
    ],
    ["flip", "half turn", "learn"],
    "A compact half-turn pick jump landing forward on the toe pick and stepping straight into flow.",
    { duration: 0.52 },
  ),
  jump(
    "jump.tour-jete",
    "Tour jeté",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 80),
          head: UP,
          ...DRAWN_BACK,
          thighR: dir(180, -44),
          shinR: dir(180, -36),
        }),
      },
      {
        t: 0.24,
        pose: pose(
          {
            trunk: dir(180, 84),
            head: dir(0, 88),
            upperArmL: dir(-26, 74),
            forearmL: dir(18, 84),
            upperArmR: dir(26, 74),
            forearmR: dir(-18, 84),
            thighR: dir(0, 26),
            shinR: dir(0, 28),
            footR: dir(0, 20),
            thighL: dir(180, -12),
            shinL: dir(180, -16),
            footL: dir(180, -24),
          },
          { twist: -18 },
        ),
        ease: "out",
      },
      {
        t: 0.56,
        pose: pose({
          trunk: dir(0, 80),
          head: UP,
          ...OPEN,
          thighL: dir(180, 6),
          shinL: dir(180, 8),
          footL: dir(180, 12),
        }),
        ease: "in",
      },
    ],
    ["ballet", "half turn", "field", "flexibility"],
    "A soaring turning leap where the legs switch high past each other, landing backward in arabesque.",
    { duration: 0.64 },
  ),
  jump(
    "jump.saut-de-basque",
    "Saut de basque",
    [
      {
        t: 0,
        pose: pose(
          {
            trunk: dir(-12, 80),
            head: dir(-20, 85),
            ...OPEN,
            thighR: dir(170, -46),
            shinR: dir(174, -52),
          },
          { twist: 20 },
        ),
      },
      {
        t: 0.26,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-34, 86),
            ...CROSSED,
            thighR: dir(68, 4),
            shinR: dir(-120, -68),
            footR: dir(-110, -56),
            thighL: dir(180, -82),
            shinL: dir(180, -84),
            footL: dir(180, -66),
          },
          { twist: -14 },
        ),
        ease: "out",
      },
      {
        t: 0.58,
        pose: pose({
          trunk: dir(0, 84),
          head: dir(-20, 86),
          ...OPEN,
          thighL: dir(180, -42),
          shinL: dir(180, -48),
          footL: dir(180, -34),
        }),
        ease: "in",
      },
    ],
    ["ballet", "turn", "field"],
    "A travelling turning jump with the free knee snapped sharply up to the side in passé.",
    { duration: 0.66 },
  ),
  jump(
    "jump.butterfly-twist",
    "Butterfly twist",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(-42, 32),
          head: dir(-42, 48),
          ...OPEN,
          thighR: dir(150, -30),
          shinR: dir(156, -26),
          footR: dir(160, -10),
        }),
      },
      {
        t: 0.24,
        pose: pose(
          {
            trunk: dir(20, 8),
            head: dir(36, 18),
            ...CROSSED,
            thighL: dir(-162, 16),
            shinL: dir(-164, 20),
            footL: dir(-166, 26),
            thighR: dir(158, 22),
            shinR: dir(162, 28),
            footR: dir(166, 34),
          },
          { twist: -30 },
        ),
        ease: "out",
      },
      {
        t: 0.46,
        pose: pose(
          {
            trunk: dir(-12, 16),
            head: dir(-24, 28),
            ...THROUGH,
            thighL: dir(170, -16),
            shinL: dir(172, -14),
            footL: dir(174, -8),
            thighR: dir(150, -36),
            shinR: dir(156, -34),
          },
          { twist: 18 },
        ),
        ease: "inOut",
      },
      {
        t: 0.72,
        pose: pose({
          trunk: dir(14, 52),
          head: dir(8, 68),
          ...OPEN,
          thighL: dir(172, -24),
          shinL: dir(174, -20),
          footL: dir(176, -8),
        }),
        ease: "in",
      },
    ],
    ["butterfly", "exhibition", "acrobatic", "twist"],
    "Launched flat like a butterfly, pulling the arms tight to drill a horizontal twist before landing.",
    { duration: 0.8 },
  ),
  jump(
    "jump.one-foot-axel",
    "One-foot Axel",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 70),
          head: dir(0, 84),
          ...DRAWN_BACK,
          thighR: dir(180, -40),
          shinR: dir(180, -28),
          footR: dir(180, -18),
        }),
      },
      {
        t: 0.24,
        pose: pose(
          {
            trunk: dir(0, 89),
            head: dir(-32, 86),
            ...CROSSED,
            ...CROSSED_LEGS,
          },
          { twist: -10 },
        ),
        ease: "out",
      },
      {
        t: 0.5,
        pose: pose(
          {
            trunk: dir(0, 88),
            head: dir(-36, 86),
            ...CROSSED,
            ...CROSSED_LEGS,
          },
          { twist: -8 },
        ),
      },
      {
        t: 0.68,
        pose: pose(
          {
            trunk: dir(-6, 84),
            head: dir(-28, 86),
            ...OPEN,
            thighR: dir(168, -46),
            shinR: dir(172, -52),
            footR: dir(176, -38),
          },
          { twist: 18 },
        ),
        ease: "out",
      },
    ],
    ["axel", "unlisted", "one and a half turns"],
    "An Axel that lands on the takeoff foot's back inside edge instead of changing feet, ready to link a Salchow.",
    { duration: 0.74 },
  ),
  jump(
    "jump.grand-jete",
    "Grand jeté",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 78),
          head: UP,
          ...OPEN,
          thighR: dir(180, -46),
          shinR: dir(180, -40),
        }),
      },
      {
        t: 0.28,
        pose: pose({
          trunk: dir(0, 84),
          head: dir(0, 88),
          upperArmL: dir(-18, 46),
          forearmL: dir(-10, 56),
          upperArmR: dir(162, 16),
          forearmR: dir(168, 22),
          ...SPLIT_LEGS,
        }),
        ease: "out",
      },
      {
        t: 0.6,
        pose: pose({
          trunk: dir(0, 82),
          head: UP,
          ...OPEN,
          thighL: dir(180, -34),
          shinL: dir(180, -38),
          footL: dir(180, -24),
        }),
        ease: "in",
      },
    ],
    ["ballet", "split", "field", "flexibility"],
    "A soaring forward leaping split with front arm driving high and back arm sweeping long.",
    { duration: 0.68 },
  ),
  jump(
    "jump.delayed-stag",
    "Delayed stag leap",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 78),
          head: UP,
          ...CHECK,
          thighR: dir(182, -42),
          shinR: dir(182, -40),
          footR: dir(180, -70),
        }),
      },
      {
        t: 0.26,
        pose: pose({
          trunk: dir(180, 82),
          head: dir(180, 86),
          upperArmL: dir(-20, 66),
          forearmL: dir(-10, 78),
          upperArmR: dir(124, 16),
          forearmR: dir(136, 22),
          thighL: dir(0, 10),
          shinL: dir(180, -38),
          footL: dir(180, -64),
          thighR: dir(180, -6),
          shinR: dir(180, 4),
          footR: dir(180, 12),
        }),
        ease: "out",
      },
      {
        t: 0.46,
        pose: pose({
          trunk: dir(180, 84),
          head: dir(180, 86),
          upperArmL: dir(-20, 66),
          forearmL: dir(-10, 78),
          upperArmR: dir(124, 16),
          forearmR: dir(136, 22),
          thighL: dir(0, 6),
          shinL: dir(180, -36),
          footL: dir(180, -60),
          thighR: dir(180, -8),
          shinR: dir(180, 2),
          footR: dir(180, 8),
        }),
      },
      {
        t: 0.68,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighL: dir(0, -44),
          shinL: dir(0, -50),
          footL: dir(0, -24),
        }),
        ease: "in",
      },
    ],
    ["stag", "field", "showman"],
    "Holding the stag shape suspended at the peak before unfolding smoothly into the landing edge.",
    { duration: 0.74 },
  ),
  jump(
    "jump.spiral-hop",
    "Spiral hop",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 20),
          head: dir(0, 36),
          ...OPEN,
          thighR: dir(180, 22),
          shinR: dir(180, 24),
          footR: dir(180, 28),
        }),
      },
      {
        t: 0.24,
        pose: pose({
          trunk: dir(0, 46),
          head: dir(0, 64),
          upperArmL: dir(-86, 26),
          forearmL: dir(-84, 34),
          upperArmR: dir(86, 26),
          forearmR: dir(84, 34),
          thighR: dir(180, 34),
          shinR: dir(180, 38),
          footR: dir(180, 42),
          thighL: dir(180, -62),
          shinL: dir(180, -66),
          footL: dir(180, -50),
        }),
        ease: "out",
      },
      {
        t: 0.52,
        pose: pose({
          trunk: dir(0, 22),
          head: dir(0, 38),
          ...OPEN,
          thighR: dir(180, 20),
          shinR: dir(180, 22),
          footR: dir(180, 26),
        }),
        ease: "in",
      },
    ],
    ["spiral", "hop", "field"],
    "A crisp buoyant hop popped directly out of a high arabesque spiral and landed right back on it.",
    { duration: 0.58 },
  ),
  jump(
    "jump.star-jump",
    "Star jump",
    [
      { t: 0, pose: pose({ trunk: dir(0, 74), head: UP, ...DRAWN_BACK }) },
      {
        t: 0.24,
        pose: pose({
          trunk: dir(0, 86),
          head: dir(0, 92),
          upperArmL: dir(-56, 56),
          forearmL: dir(-48, 64),
          upperArmR: dir(56, 56),
          forearmR: dir(48, 64),
          thighL: dir(-62, -26),
          shinL: dir(-64, -22),
          footL: dir(-66, -18),
          thighR: dir(62, -26),
          shinR: dir(64, -22),
          footR: dir(66, -18),
        }),
        ease: "out",
      },
      {
        t: 0.52,
        pose: pose({
          trunk: dir(0, 80),
          head: UP,
          ...OPEN,
          thighL: dir(0, -68),
          shinL: dir(180, -76),
          thighR: dir(0, -68),
          shinR: dir(180, -76),
        }),
        ease: "in",
      },
    ],
    ["showman", "exhibition", "field"],
    "A joyful wide-armed X-shaped leap bursting open at the peak before absorbing down on soft knees.",
    { duration: 0.58 },
  ),
  jump(
    "jump.arabian",
    "Arabian",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 68),
          head: dir(0, 78),
          ...DRAWN_BACK,
          thighR: dir(180, -40),
          shinR: dir(180, -34),
        }),
      },
      {
        t: 0.2,
        pose: pose(
          {
            trunk: dir(0, 28),
            head: dir(0, 44),
            upperArmL: dir(-26, 40),
            forearmL: dir(-10, 56),
            upperArmR: dir(26, 40),
            forearmR: dir(10, 56),
            thighL: dir(0, -42),
            shinL: dir(180, -70),
            thighR: dir(180, -24),
            shinR: dir(180, -22),
          },
          { twist: -34 },
        ),
        ease: "in",
      },
      {
        t: 0.42,
        pose: pose(
          {
            trunk: dir(180, -62),
            head: dir(180, -52),
            upperArmL: dir(-24, -46),
            forearmL: dir(-8, -14),
            upperArmR: dir(24, -46),
            forearmR: dir(8, -14),
            thighL: dir(180, 32),
            shinL: dir(0, 20),
            thighR: dir(180, 32),
            shinR: dir(0, 20),
          },
          { twist: 14 },
        ),
        ease: "inOut",
      },
      {
        t: 0.68,
        pose: pose({ trunk: dir(0, 64), head: dir(0, 76), ...OPEN }),
        ease: "out",
      },
    ],
    ["arabian", "exhibition", "acrobatic", "twist"],
    "A half-twist leaping flip turning backward to front in midair: strictly an exhibition showstopper.",
    { duration: 0.78 },
  ),
  jump(
    "jump.heel-click",
    "Heel click hop",
    [
      {
        t: 0,
        pose: pose({
          trunk: dir(0, 82),
          head: UP,
          ...OPEN,
          thighR: dir(180, -52),
          shinR: dir(180, -48),
        }),
      },
      {
        t: 0.22,
        pose: pose({
          trunk: dir(-18, 86),
          head: dir(0, 90),
          upperArmL: dir(-76, 36),
          forearmL: dir(-66, 48),
          upperArmR: dir(76, 36),
          forearmR: dir(66, 48),
          thighL: dir(24, -30),
          shinL: dir(-18, -74),
          footL: dir(-24, -48),
          thighR: dir(34, -22),
          shinR: dir(-24, -68),
          footR: dir(-30, -42),
        }),
        ease: "out",
      },
      {
        t: 0.48,
        pose: pose({
          trunk: dir(0, 84),
          head: UP,
          ...OPEN,
          thighR: dir(180, -52),
          shinR: dir(180, -48),
        }),
        ease: "in",
      },
    ],
    ["swing", "showman", "hop"],
    "A playful sideways leap clicking both heels together at the top before separating cleanly to glide.",
    { duration: 0.54 },
  ),
];

// ── the hard ways in ─────────────────────────────────────────────────────────

/** Entries that earn their own bullet: held into the launch of whichever jump follows. */
const hardEntries: Clip[] = [
  held(
    "jump.from.spread-eagle",
    "Out of a spread eagle",
    pose(
      {
        trunk: dir(180, 80),
        head: dir(-40, 84),
        upperArmL: dir(-86, 10),
        forearmL: dir(-84, 16),
        upperArmR: dir(86, 10),
        forearmR: dir(84, 16),
      },
      { twist: 10 },
    ),
    ["entry", "feature", "axel"],
    "The outside spread eagle held right up to the step: a double or triple Axel's hardest door.",
  ),
  held(
    "jump.from.ina-bauer",
    "Out of an Ina Bauer",
    pose({
      trunk: dir(180, 66),
      head: dir(180, 58),
      upperArmL: dir(-150, 36),
      forearmL: dir(-158, 46),
      upperArmR: dir(150, 36),
      forearmR: dir(158, 46),
    }),
    ["entry", "feature", "axel", "lutz"],
    "Arched back and travelling sideways until the last beat.",
  ),
  held(
    "jump.from.spiral",
    "Out of a spiral",
    pose({
      trunk: dir(0, 22),
      head: dir(0, 40),
      ...OPEN,
      thighR: dir(180, 20),
      shinR: dir(180, 22),
      footR: dir(180, 28),
    }),
    ["entry", "feature", "salchow", "flip"],
    "The free leg comes down from above the hip straight into the setup.",
  ),
  held(
    "jump.from.knee-slide",
    "Out of a knee slide",
    pose({
      trunk: dir(0, 78),
      head: dir(0, 86),
      upperArmL: dir(-120, 20),
      forearmL: dir(-130, 30),
      upperArmR: dir(120, 20),
      forearmR: dir(130, 30),
    }),
    ["entry", "feature", "low"],
    "Up from the ice into the knee bend: the lowest start to the highest thing in the program.",
  ),
  held(
    "jump.from.steps",
    "Out of steps",
    pose(
      {
        trunk: dir(-10, 82),
        head: dir(-30, 86),
        upperArmL: dir(-60, -6),
        forearmL: dir(-30, 4),
        upperArmR: dir(110, -10),
        forearmR: dir(130, -2),
      },
      { twist: 12 },
    ),
    ["entry", "feature"],
    "Rocker, bracket, jump: no glide to breathe in.",
  ),
];

export const JUMP_CLIPS: readonly Clip[] = [
  ...entries,
  ...launches,
  ...flights,
  ...small,
  ...hardEntries,
];
/** Counter-clockwise as written, and each one's clockwise twin. */
export const JUMPS: readonly Clip[] = [
  ...JUMP_CLIPS,
  ...JUMP_CLIPS.map((c) =>
    mirrorClip(c, `${c.id}.cw`, `${c.name} (clockwise)`),
  ),
];
export const JUMP_CLIP_BY_ID: ReadonlyMap<string, Clip> = new Map(
  JUMPS.map((c) => [c.id, c]),
);

/** sim/jump.ts JUMP order, as this file names them. */
export const JUMP_SLUG = [
  "toeloop",
  "salchow",
  "loop",
  "flip",
  "lutz",
  "axel",
] as const;
export type AirPosition = "tuck" | "tano" | "rippon" | "delayed" | "open";
