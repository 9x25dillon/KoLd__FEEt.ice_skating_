// game/motion/heritage.ts — lines from figure skating's own history, for the arms, head, back and free leg.
//
// The owner, 2026-12-25: expressive, artistic poses taken from skating's historical record, begun by
// her own momentum. Each one here says which way the arms are TRAVELLING as they come into it (`lead`),
// so game/carriage.ts can pick the pose that carries on what her body is already doing: a push sends the
// arms through to the front, a curve sweeps them across, a landing opens them.
//
// They are named for a period and a kind of skating, never for a skater. The shapes are AUTHORED (L3)
// from how those periods are described and photographed, judged by eye; none was traced or measured from
// a picture. The dates say when a line was current, not when it was invented.
//
// THE FORMAT is game/motion/types.ts's. Every pose is written for skating on the RIGHT foot with the
// left leg free; `heritageFor` mirrors it for the other foot. The skating leg and the pelvis are left
// out, as they are the solver's. Three keys mostly: the gather, the arrival, and a slow growth after it,
// because a held line that stops moving looks like a photograph of one.

import { clip, dir, mirrorClip } from "./types.ts";
import type { Clip, Ease, Key, Pose, Segment, Vec3 } from "./types.ts";

/** What has just happened to her, that a pose can answer. */
export type Moment = "push" | "glide" | "edge" | "turn" | "landing" | "exit" | "spiral" | "bauer" | "eagle" | "stop" | "finish";
export type StyleName = "classical" | "contemporary" | "athletic" | "showman";

export interface Heritage {
  id: string;
  name: string;
  /** "1930s", for people. */
  era: string;
  /** The way the arms are travelling as they arrive, body frame: x her right, y up, z behind. Unit. */
  lead: Vec3;
  /** The way she is turning when it belongs: 1 to her left, -1 to her right, 0 either. */
  turn: -1 | 0 | 1;
  on: readonly Moment[];
  /** 0..1, how readily each style reaches for it. */
  style: Readonly<Record<StyleName, number>>;
  /** Seconds in at which it has arrived, and how long after that it can be held. */
  arrive: number;
  hold: number;
  clip: Clip;
}

// The words a line is written in. Exported: a character's own gestures (game/characters.ts) are lines too.
export type Pair = readonly [number, number];
export type Arms = Partial<Record<Segment, Vec3>>;
/** Upper arm then forearm, left then right, each [bearing, elevation]. */
export const arms = (uL: Pair, fL: Pair, uR: Pair, fR: Pair): Arms =>
  ({ upperArmL: dir(...uL), forearmL: dir(...fL), upperArmR: dir(...uR), forearmR: dir(...fR) });
/** The same on both sides, written for the right. */
export const even = (u: Pair, f: Pair): Arms => arms([-u[0], u[1]], [-f[0], f[1]], u, f);
/** The free (left) leg. */
export const leg = (thigh: Pair, shin: Pair, foot: Pair): Arms => ({ thighL: dir(...thigh), shinL: dir(...shin), footL: dir(...foot) });
export const LOW = leg([-172, -66], [-176, -56], [-170, -48]);
export const LONG = leg([-172, -44], [-176, -38], [-172, -34]);
export const HIGH = leg([-175, -12], [-178, -4], [-176, 6]);

export const pose = (trunk: Pair, head: Pair, a: Arms, twist = 0, free: Arms = {}): Pose =>
  ({ seg: { trunk: dir(...trunk), head: dir(...head), ...a, ...free }, ...(twist ? { twist } : {}) });
export const at = (t: number, p: Pose, ease: Ease = "inOut"): Key => ({ t, pose: p, ease });

export interface Entry { id: string; name: string; era: string; lead: Vec3; turn?: -1 | 0 | 1; on: Moment[]; style: [number, number, number, number]; hold: number; note: string; keys: Key[] }
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** `style` is classical, contemporary, athletic, showman. The second key is the arrival. `kind` names the shelf its clip goes on. */
export function line(e: Entry, kind = "heritage"): Heritage {
  return {
    id: e.id, name: e.name, era: e.era, lead: unit(e.lead), turn: e.turn ?? 0, on: e.on,
    style: { classical: e.style[0], contemporary: e.style[1], athletic: e.style[2], showman: e.style[3] },
    arrive: e.keys[1].t, hold: e.hold,
    clip: clip(`${kind}.${e.id}`, e.name, "expression", e.keys, { tags: [kind, e.era, ...e.on], note: e.note }),
  };
}

export const HERITAGE: readonly Heritage[] = [
  // ── before the first championships ─────────────────────────────────────────
  line({
    id: "english-figure", name: "English figure", era: "1880s", lead: [0, -1, 0.2], on: ["glide", "edge", "turn"], style: [0.3, 0.1, 0.8, 0.05], hold: 3.2,
    note: "The upright club style: straight back, arms quiet and low, nothing given away. The plainest line here, and the steadiest.",
    keys: [
      at(0, pose([0, 88], [0, 88], even([70, -48], [60, -54]))),
      at(0.5, pose([0, 90], [0, 90], even([112, -72], [30, -66]), 0, LOW)),
      at(2.4, pose([180, 89], [0, 91], even([116, -70], [34, -62]), 0, LOW)),
    ],
  }),
  line({
    id: "viennese-frame", name: "Viennese frame", era: "1870s", lead: [-0.8, 0.5, 0], turn: 1, on: ["turn", "push", "glide"], style: [0.95, 0.35, 0.15, 0.6], hold: 2.4,
    note: "A waltz frame with nobody in it: the left arm carried out long, the right rounded before the ribs, the back lifted and a little away.",
    keys: [
      at(0, pose([0, 86], [-10, 84], arms([-30, -40], [30, -28], [50, -40], [-30, -28]))),
      at(0.55, pose([170, 86], [-38, 86], arms([-82, 2], [-66, 14], [58, -6], [-58, -4]), -12, LOW)),
      at(2.2, pose([165, 83], [-52, 84], arms([-86, 8], [-70, 20], [62, -2], [-54, 2]), -20, LOW)),
    ],
  }),
  // ── the first championships and the ice ballets ────────────────────────────
  line({
    id: "compass", name: "The compass", era: "1900s", lead: [0, -0.6, 0.8], on: ["edge", "glide"], style: [0.7, 0.3, 0.7, 0.1], hold: 3,
    note: "Tracing a figure: hands spread low and wide like the arms of a compass, the eyes down on the line being drawn.",
    keys: [
      at(0, pose([0, 88], [0, 84], even([80, -30], [80, -34]))),
      at(0.6, pose([0, 87], [-14, 62], even([98, -34], [84, -24]), 6, LOW)),
      at(2.6, pose([0, 86], [-22, 58], even([102, -30], [88, -20]), 12, LOW)),
    ],
  }),
  line({
    id: "ice-ballet-wing", name: "Ice ballet wings", era: "1910s", lead: [0, 0.35, 0.95], on: ["spiral", "glide", "finish"], style: [0.9, 0.6, 0.1, 0.55], hold: 2.6,
    note: "From the great ice ballets: chest forward over the edge, both arms streaming behind like wings, the throat long.",
    keys: [
      at(0, pose([0, 80], [0, 82], even([20, -24], [-10, -20]))),
      at(0.7, pose([0, 66], [0, 78], even([146, 4], [156, 12]), 0, HIGH)),
      at(2.4, pose([0, 62], [0, 84], even([150, 14], [162, 24]), 0, HIGH)),
    ],
  }),
  line({
    id: "poster-star", name: "Poster star", era: "1920s", lead: [0.3, 1, -0.2], on: ["landing", "finish", "stop"], style: [0.3, 0.25, 0.3, 1], hold: 1.5,
    note: "The winter-sports poster: arms up and open in one stroke, the chin over the shoulder, all diagonal.",
    keys: [
      at(0, pose([0, 84], [0, 82], even([24, -40], [-30, -20]))),
      at(0.42, pose([172, 84], [42, 84], arms([-58, 52], [-52, 62], [66, 34], [70, 44]), 14, LONG), "out"),
      at(1.4, pose([172, 81], [52, 88], arms([-60, 58], [-54, 70], [70, 38], [76, 50]), 20, LONG)),
    ],
  }),
  // ── the ballet comes to the ice ────────────────────────────────────────────
  line({
    id: "short-skirt-ballet", name: "Toe-dance arms", era: "1930s", lead: [0, 0.2, -0.6], on: ["push", "turn", "glide"], style: [0.85, 0.15, 0.05, 0.8], hold: 1.8,
    note: "Bright and neat: elbows soft and low to the sides, the hands lifting at the wrist as if along the edge of a short skirt, the head tipped.",
    keys: [
      at(0, pose([0, 88], [0, 88], even([60, -64], [20, -50]))),
      at(0.4, pose([178, 87], [24, 82], even([92, -46], [92, -8]), 0, LOW)),
      at(1.7, pose([178, 86], [-24, 82], even([94, -40], [94, 0]), 0, LOW)),
    ],
  }),
  line({
    id: "swan", name: "Swan arms", era: "1930s", lead: [0, 0.8, 0.6], on: ["glide", "spiral", "finish", "exit"], style: [1, 0.55, 0, 0.45], hold: 3.4,
    note: "The dying swan, carried onto the ice: the elbows rise first, the wrists last, and fall the same way.",
    keys: [
      at(0, pose([0, 86], [0, 80], even([120, -44], [130, -58]))),
      at(0.65, pose([172, 85], [0, 90], even([108, 26], [116, -22]), 0, LONG)),
      at(1.35, pose([0, 86], [-20, 82], even([112, -8], [118, 26]), 0, LONG)),
      at(2.1, pose([172, 84], [16, 90], even([108, 30], [118, -14]), 0, LONG)),
      at(3.2, pose([0, 82], [0, 74], even([126, -20], [134, -40]), 0, LONG)),
    ],
  }),
  line({
    id: "parallel-line", name: "Parallel line", era: "1930s", lead: [0, 0.1, 1], on: ["spiral"], style: [0.7, 0.5, 0.7, 0.4], hold: 2.8,
    note: "The line that became the camel: back flat, arms laid back beside the hips, one level from crown to heel.",
    keys: [
      at(0, pose([0, 78], [0, 80], even([90, -30], [90, -30]))),
      at(0.6, pose([0, 28], [0, 40], even([164, -8], [170, -2]), 0, HIGH)),
      at(2.6, pose([0, 22], [0, 48], even([162, -2], [168, 6]), 0, HIGH)),
    ],
  }),
  // ── the athletes ───────────────────────────────────────────────────────────
  line({
    id: "open-check", name: "Open check", era: "1940s", lead: [0.5, 0.2, -0.8], on: ["landing", "turn"], style: [0.55, 0.3, 1, 0.5], hold: 1.4,
    note: "The first great jumpers' landing: one arm to the front, one to the side, both level and stopped dead. Nothing swings on.",
    keys: [
      at(0, pose([0, 84], [0, 84], even([24, -28], [-50, -10]))),
      at(0.26, pose([0, 84], [-10, 86], arms([-14, -4], [-8, 0], [96, -4], [100, -2]), 10, LONG), "out"),
      at(1.3, pose([0, 87], [-16, 88], arms([-16, 0], [-10, 4], [100, 0], [104, 2]), 14, LONG)),
    ],
  }),
  line({
    id: "speed-carry", name: "Speed carry", era: "1950s", lead: [0, 0.1, -1], on: ["push", "glide"], style: [0.2, 0.3, 1, 0.3], hold: 1.6,
    note: "Crossing the ice with intent: chest over the knee, one arm driven through to the front, the other left behind.",
    keys: [
      at(0, pose([0, 80], [0, 86], arms([-168, -40], [-172, -30], [10, -34], [2, -14]), -14)),
      at(0.45, pose([0, 74], [0, 88], arms([-8, -18], [6, 4], [168, -28], [174, -18]), 16, LONG)),
      at(1.5, pose([0, 77], [0, 90], arms([-14, -10], [0, 8], [152, -22], [160, -16]), 12, LONG)),
    ],
  }),
  line({
    id: "bauer-arch", name: "The arch", era: "1950s", lead: [0, 0.5, 0.85], on: ["bauer"], style: [0.85, 0.7, 0.45, 0.8], hold: 4,
    note: "For the move with one foot turned back behind the other: hips forward, both arms opened back, the breastbone the highest thing about her.",
    keys: [
      at(0, pose([0, 86], [0, 86], even([40, -40], [10, -30]))),
      at(0.8, pose([180, 72], [180, 70], even([120, 0], [128, 8]))),
      at(3.4, pose([180, 62], [180, 54], even([132, 12], [142, 22]))),
    ],
  }),
  // ── lyric skating ──────────────────────────────────────────────────────────
  line({
    id: "eagle-span", name: "Eagle span", era: "1960s", lead: [0.7, 0.3, 0.2], on: ["eagle", "edge"], style: [0.7, 0.4, 0.8, 0.8], hold: 4,
    note: "Heels together and leaning on nothing: the arms a level span, the chest given to the inside of the circle.",
    keys: [
      at(0, pose([0, 86], [0, 86], even([40, -34], [20, -28]))),
      at(0.7, pose([178, 82], [-30, 86], even([92, 2], [94, 4]))),
      at(3.4, pose([178, 78], [-46, 88], arms([-94, 12], [-96, 18], [92, -6], [94, -8]), -10)),
    ],
  }),
  line({
    id: "romantic-crown", name: "Romantic crown", era: "1960s", lead: [0, 1, -0.15], on: ["glide", "exit", "push"], style: [1, 0.4, 0.05, 0.4], hold: 2.4,
    note: "Both arms rise rounded through the front to the crown and open without hurry, the hands the last to leave.",
    keys: [
      at(0, pose([0, 87], [0, 80], even([28, -48], [-46, -36]))),
      at(0.75, pose([180, 87], [0, 92], even([28, 60], [-46, 66]), 0, LONG)),
      at(1.5, pose([180, 85], [18, 90], even([62, 44], [22, 66]), 0, LONG)),
      at(2.4, pose([180, 88], [26, 88], even([92, 0], [92, -10]), 0, LONG)),
    ],
  }),
  // ── two ways of making it art ──────────────────────────────────────────────
  line({
    id: "ballet-arabesque", name: "Ballet arabesque", era: "1970s", lead: [0.1, 0.35, -0.95], on: ["spiral", "glide", "landing", "push"], style: [1, 0.55, 0.45, 0.45], hold: 3,
    note: "Taken whole from the studio: the front arm goes on past the fingertips, the back arm answers it, the hips stay square.",
    keys: [
      at(0, pose([0, 86], [0, 84], arms([-30, -44], [40, -34], [40, -44], [-30, -34]))),
      at(0.7, pose([0, 76], [0, 86], arms([-8, 12], [-4, 16], [118, -4], [126, -6]), 10, HIGH)),
      at(2.6, pose([0, 72], [0, 90], arms([-6, 18], [-2, 24], [124, 0], [132, 2]), 14, HIGH)),
    ],
  }),
  line({
    id: "expressionist-angle", name: "Expressionist angle", era: "1970s", lead: [0.85, 0.4, 0.3], turn: -1, on: ["edge", "turn", "stop"], style: [0.1, 1, 0.1, 0.6], hold: 1.6,
    note: "All corners: one elbow high with the hand fallen from it, the other arm thrust down, the head dropped away from both.",
    keys: [
      at(0, pose([0, 82], [0, 74], even([30, -44], [-70, -20]))),
      at(0.38, pose([-70, 76], [-80, 56], arms([-128, -52], [-120, -66], [84, 44], [30, -46]), -26, leg([-140, -40], [160, -30], [150, -20])), "out"),
      at(1.5, pose([-74, 70], [-86, 46], arms([-134, -44], [-128, -60], [90, 52], [24, -34]), -34, leg([-136, -34], [156, -22], [146, -12]))),
    ],
  }),
  line({
    id: "contraction", name: "Contraction", era: "1970s", lead: [0, -0.35, -0.6], on: ["edge", "exit", "turn", "glide"], style: [0.25, 1, 0.1, 0.25], hold: 1.7,
    note: "From modern dance: the middle hollows, the back rounds over it and the arms close round what is left; then it opens.",
    keys: [
      at(0, pose([180, 86], [180, 84], even([90, -10], [90, -14]))),
      at(0.5, pose([0, 64], [0, 34], even([26, -20], [-66, -6]), 0, LOW)),
      at(1.15, pose([0, 60], [0, 26], even([30, -14], [-72, 4]), 0, LOW)),
      at(1.8, pose([176, 80], [180, 78], even([100, 8], [106, 14]), 0, LONG)),
    ],
  }),
  line({
    id: "open-heart", name: "Open heart", era: "1970s", lead: [0, 0.9, 0.4], on: ["landing", "finish", "push"], style: [0.5, 0.6, 0.35, 0.95], hold: 1.8,
    note: "Joy, simply: both arms flung up and apart from the breastbone and the face lifted after them.",
    keys: [
      at(0, pose([0, 82], [0, 74], even([20, -30], [-80, 10]))),
      at(0.45, pose([180, 80], [180, 78], even([64, 34], [70, 46]), 0, LONG), "out"),
      at(1.7, pose([180, 77], [180, 72], even([72, 30], [80, 38]), 0, LONG)),
    ],
  }),
  // ── programmes that told a story ───────────────────────────────────────────
  line({
    id: "long-sway", name: "The long sway", era: "1980s", lead: [-0.9, 0.45, 0], turn: 1, on: ["edge", "glide", "push"], style: [0.7, 0.95, 0.1, 0.45], hold: 3.2,
    note: "One body moving as a wave: from low on one side to high on the other, hips first and hands last, and back again.",
    keys: [
      at(0, pose([70, 80], [70, 72], arms([20, -40], [60, -40], [84, -36], [88, -44]), 14)),
      at(0.8, pose([-64, 78], [-60, 66], arms([-72, 30], [-62, 44], [-20, 14], [-44, 30]), -20, LONG)),
      at(2.0, pose([64, 80], [62, 70], arms([30, 2], [50, 16], [80, 22], [74, 36]), 18, LONG)),
      at(3.2, pose([-58, 80], [-54, 70], arms([-76, 24], [-68, 36], [-14, 6], [-36, 20]), -16, LONG)),
    ],
  }),
  line({
    id: "matador", name: "Matador", era: "1980s", lead: [0.4, 0.8, 0.3], turn: -1, on: ["stop", "turn", "finish", "landing"], style: [0.35, 0.3, 0.35, 1], hold: 1.7,
    note: "One arm curved over the head, the other cutting low behind the waist, hips through and the eyes down the shoulder.",
    keys: [
      at(0, pose([0, 86], [0, 84], arms([-60, -40], [40, -30], [120, -30], [140, -36]))),
      at(0.36, pose([176, 80], [-54, 74], arms([-150, -46], [118, -30], [44, 62], [-34, 66]), 24), "out"),
      at(1.6, pose([176, 78], [-62, 70], arms([-152, -42], [114, -26], [40, 68], [-40, 70]), 30)),
    ],
  }),
  line({
    id: "braceo", name: "Braceo", era: "1980s", lead: [0.2, 1, 0], on: ["glide", "turn", "exit"], style: [0.45, 0.55, 0.1, 0.9], hold: 2.6,
    note: "Flamenco arms: they climb by the elbows, close over the head and break outward at the wrist.",
    keys: [
      at(0, pose([0, 88], [30, 80], even([110, -60], [60, -50]))),
      at(0.7, pose([176, 85], [-30, 80], even([52, 58], [-30, 72]), 12, LOW)),
      at(1.5, pose([176, 83], [30, 80], arms([-70, 30], [-20, 56], [48, 62], [-36, 74]), -14, LOW)),
      at(2.5, pose([176, 85], [-24, 82], arms([-48, 62], [36, 74], [92, 8], [60, 30]), 14, LOW)),
    ],
  }),
  line({
    id: "gala-present", name: "Gala presentation", era: "1980s", lead: [0.6, 0.3, -0.7], on: ["finish", "landing", "stop", "push"], style: [0.35, 0.2, 0.4, 1], hold: 1.5,
    note: "Given to the far seats: one arm offered out and up with the palm open, the other low, a look along it.",
    keys: [
      at(0, pose([0, 86], [0, 84], arms([-40, -50], [50, -30], [30, -30], [-60, 0]))),
      at(0.38, pose([174, 84], [48, 88], arms([-104, -40], [-112, -34], [54, 14], [58, 30]), 10, LONG), "out"),
      at(1.4, pose([174, 82], [56, 90], arms([-108, -34], [-116, -26], [58, 20], [62, 38]), 14, LONG)),
    ],
  }),
  // ── the long edges ─────────────────────────────────────────────────────────
  line({
    id: "change-of-edge", name: "Change of edge", era: "1990s", lead: [-0.8, 0.2, -0.5], on: ["spiral", "edge"], style: [0.85, 0.7, 0.5, 0.7], hold: 4,
    note: "The spiral that crosses from one edge to the other: the arms part, the near one sweeps through low as the blade rolls over, and they open wider than before.",
    keys: [
      at(0, pose([0, 74], [0, 82], even([84, 0], [88, 2]), 0, HIGH)),
      at(0.8, pose([0, 52], [0, 72], arms([-96, 12], [-100, 16], [88, 8], [92, 12]), 0, HIGH)),
      at(1.8, pose([0, 50], [-20, 62], arms([-40, -24], [-20, -20], [104, 18], [110, 24]), -16, HIGH)),
      at(3.0, pose([0, 54], [0, 80], even([100, 16], [106, 24]), 0, HIGH)),
    ],
  }),
  line({
    id: "storm-reach", name: "Storm reach", era: "1990s", lead: [0, 0.85, -0.55], on: ["push", "landing", "glide"], style: [0.45, 0.8, 0.6, 0.85], hold: 1.8,
    note: "One hand torn upward and forward against the music, the other dragged down behind; the ribs open along the diagonal between them.",
    keys: [
      at(0, pose([0, 74], [0, 66], arms([30, -30], [-60, -10], [150, -40], [156, -44]))),
      at(0.42, pose([0, 82], [-14, 98], arms([-16, 58], [-10, 72], [150, -46], [156, -40]), 18, LONG), "out"),
      at(1.6, pose([176, 86], [-20, 100], arms([-20, 64], [-14, 78], [144, -40], [150, -32]), 24, LONG)),
    ],
  }),
  // ── the arch, all the way ──────────────────────────────────────────────────
  line({
    id: "layback-arch", name: "Layback arch", era: "2000s", lead: [0, 0.2, 1], on: ["bauer", "exit"], style: [0.95, 0.85, 0.3, 0.8], hold: 3.6,
    note: "The arch let go of entirely: the head falls back, the arms after it, until she is looking at the ice upside down.",
    keys: [
      at(0, pose([180, 82], [180, 80], even([60, -20], [50, -16]))),
      at(0.9, pose([180, 52], [180, 22], even([140, 14], [152, 8]))),
      at(3.0, pose([180, 44], [180, 4], even([156, 10], [168, -4]))),
    ],
  }),
  line({
    id: "held-turnout", name: "Held turnout", era: "2000s", lead: [0.6, 0.5, 0], on: ["eagle", "edge", "glide"], style: [0.65, 0.65, 0.5, 0.55], hold: 3,
    note: "Low, open and unhurried on both knees: one arm rounded over the head, the other laid along the curve.",
    keys: [
      at(0, pose([0, 84], [0, 84], even([60, -40], [40, -30]))),
      at(0.65, pose([0, 80], [-36, 82], arms([-90, -2], [-84, 2], [40, 60], [-30, 70]), -8)),
      at(2.6, pose([0, 82], [-48, 84], arms([-94, 4], [-90, 8], [46, 66], [-24, 76]), -14)),
    ],
  }),
  // ── now ────────────────────────────────────────────────────────────────────
  line({
    id: "low-sweep", name: "Low sweep", era: "2010s", lead: [-0.8, -0.55, -0.3], turn: 1, on: ["edge"], style: [0.35, 1, 0.75, 0.65], hold: 2.2,
    note: "Lying on the edge: the inside hand goes down and skims the ice, the outside arm lifts away to pay for it. The deepest cut she has.",
    keys: [
      at(0, pose([0, 80], [0, 82], even([80, -30], [80, -34]))),
      at(0.55, pose([-78, 58], [-60, 60], arms([-72, -56], [-60, -64], [98, 34], [104, 42]), -14, leg([-168, -26], [-174, -18], [-170, -10]))),
      at(2.0, pose([-80, 50], [-66, 56], arms([-76, -52], [-66, -60], [104, 42], [112, 52]), -18, leg([-166, -20], [-172, -12], [-168, -4]))),
    ],
  }),
  line({
    id: "release", name: "Release", era: "2010s", lead: [0.5, 0.2, 0.8], turn: -1, on: ["turn", "exit", "push", "edge"], style: [0.25, 1, 0.3, 0.45], hold: 1.8,
    note: "The weight is thrown and then allowed: arms go first, the ribs follow, the head is left till last and arrives late.",
    keys: [
      at(0, pose([0, 78], [0, 68], arms([20, -20], [60, -10], [30, -30], [-40, -20]), 30)),
      at(0.4, pose([120, 74], [30, 74], arms([-110, 6], [-126, 14], [120, 10], [140, 18]), -30, LONG), "out"),
      at(1.0, pose([150, 78], [150, 58], arms([-120, -14], [-136, -10], [130, -6], [148, 0]), -18, LONG)),
      at(1.8, pose([0, 88], [0, 84], arms([-96, -34], [-100, -40], [98, -30], [104, -36]), -6, LOW)),
    ],
  }),
  line({
    id: "pulled-fist", name: "Pulled fist", era: "2010s", lead: [0, -0.6, 0.5], on: ["landing", "finish"], style: [0.05, 0.1, 1, 0.55], hold: 0.8,
    note: "The one that got landed: the elbow snapped back to the ribs. Short, private, and gone.",
    keys: [
      at(0, pose([0, 82], [0, 84], arms([-14, -6], [-8, 0], [96, -6], [100, -4]))),
      at(0.24, pose([0, 80], [0, 78], arms([-92, -30], [-88, -30], [160, -48], [14, 34]), 8, LONG), "out"),
      at(0.8, pose([0, 84], [0, 88], arms([-94, -26], [-90, -26], [150, -52], [18, 20]), 4, LONG)),
    ],
  }),
  line({
    id: "street-hit", name: "Street hit", era: "2010s", lead: [0.7, -0.1, -0.7], on: ["stop", "push", "turn"], style: [0, 0.65, 0.2, 0.95], hold: 1.1,
    note: "Stopped on the beat: one arm locked across, the other cut out flat, a shoulder up, and the next count already in the knees.",
    keys: [
      at(0, pose([0, 80], [0, 78], even([70, -60], [40, -40]))),
      at(0.2, pose([-20, 80], [30, 80], arms([-84, -4], [12, 4], [92, -2], [96, 0]), -20), "out"),
      at(0.55, pose([20, 80], [-30, 80], arms([-88, 0], [-90, 60], [88, -4], [90, -66]), 20), "out"),
      at(1.1, pose([0, 82], [0, 84], arms([-90, -6], [-88, 50], [90, -10], [92, -60]), 10)),
    ],
  }),
  line({
    id: "breath-line", name: "Breath line", era: "2020s", lead: [0, 0.6, 0.1], on: ["glide", "exit", "push"], style: [0.75, 0.9, 0.4, 0.4], hold: 3.6,
    note: "Nothing but air: the ribs fill, the arms float up on it and settle as it goes. What she does when she is getting her breath back.",
    keys: [
      at(0, pose([0, 87], [0, 84], even([98, -56], [92, -60]))),
      at(0.9, pose([178, 86], [0, 92], even([94, -18], [96, -30]), 0, LONG)),
      at(1.9, pose([0, 87], [0, 84], even([96, -44], [92, -52]), 0, LOW)),
      at(2.9, pose([178, 86], [0, 92], even([94, -14], [96, -26]), 0, LONG)),
    ],
  }),
];

const MIRRORS = new WeakMap<Heritage, Clip>();
/** A line's clip and its mirror, for a clip library. */
export const bothWays = (h: Heritage): Clip[] => [h.clip, onLeft(h)];
/** Every line as clips, both ways round: for game/motion/library.ts. */
export const HERITAGE_CLIPS: readonly Clip[] = HERITAGE.flatMap(bothWays);

/** The clip for the foot she is skating on: 0 left, 1 right. */
export function heritageFor(h: Heritage, supportFoot: number): Clip {
  return supportFoot === 0 ? onLeft(h) : h.clip;
}

function onLeft(h: Heritage): Clip {
  let c = MIRRORS.get(h);
  if (!c) MIRRORS.set(h, c = mirrorClip(h.clip, `${h.clip.id}.left`, `${h.clip.name} (left foot)`));
  return c;
}
