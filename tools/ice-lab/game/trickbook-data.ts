// game/trickbook-data.ts — the trick book's table. game/trickbook.ts reads it and keeps the score.
//
// The owner, 2026-12-24: "add all of the national figure skating tricks". This is what a singles programme
// holds at a national championship (jumps, combinations, spins and their variations, turns, sequences and
// field moves), the choreographic jumps, and the compulsory school figures the championships skated until
// about 1990. Pairs and dance elements are game/pair-elements.ts.
//
// base: data/scale-of-values.csv and data/spin-step-values.csv at their lowest level (jumps have one;
//   spins and the step sequence B; the choreographic sequence 0). Null where those files have no row:
//   nothing here is summed, estimated or made up. The files themselves say to check them against the
//   current published values before content lock.
// rung: AUTHORED, the game's own ladder.
// history: one sentence, only where it is well known; "" otherwise. Check before shipping.
// after: ids to learn first. The graph has no cycles.

import type { TrickEntry, TrickFamily } from "./pack-types.ts";
import type { JumpWant, RouteWant } from "./route.ts";

interface More {
  national?: boolean;
  route?: RouteWant | null;
  clip?: string;
  history?: string;
  after?: readonly string[];
}

function trick(
  id: string,
  code: string,
  name: string,
  family: TrickFamily,
  base: number | null,
  rung: number,
  how: string,
  judged: string,
  more: More = {},
): TrickEntry {
  return {
    id,
    code,
    name,
    family,
    base,
    rung,
    national: more.national ?? true,
    route: more.route ?? null,
    clip: more.clip ?? "",
    how,
    judged,
    history: more.history ?? "",
    after: more.after ?? [],
  };
}

// ── jumps ────────────────────────────────────────────────────────────────────

/** route.ts's kind for the Euler between two jumps. */
const EULER_KIND = 6;

interface JumpRow {
  letter: string;
  kind: number;
  name: string;
  clip: string;
  how: string;
  judged: string;
  /** Base value of the single, double, triple and quadruple (data/scale-of-values.csv). */
  base: readonly [number, number, number, number];
  rung: readonly [number, number, number, number];
  history: readonly [string, string, string, string];
  first: readonly string[];
}

const JUMPS: readonly JumpRow[] = [
  {
    letter: "T",
    kind: 0,
    name: "toe loop",
    clip: "jump.toeloop.launch",
    how: "Glide back on your landing edge, reach the other pick in behind you and let it lift you up over that leg.",
    judged:
      "Rotation, the landing edge, and height and distance out of the pick.",
    base: [0.4, 1.3, 4.2, 9.5],
    rung: [1, 3, 6, 9],
    history: [
      "Credited to the American Bruce Mapes, around 1920.",
      "",
      "Thomas Litz of the United States landed it at the 1964 World Championships.",
      "Kurt Browning of Canada landed the first ratified quadruple jump, this one, at the 1988 World Championships.",
    ],
    first: ["waltz-jump"],
  },
  {
    letter: "S",
    kind: 1,
    name: "Salchow",
    clip: "jump.salchow.launch",
    how: "Hold a back inside edge, let the free leg swing wide and round you, and spring as it passes in front.",
    judged:
      "Rotation in the air, not on the ice before it, and a landing that runs out.",
    base: [0.4, 1.3, 4.3, 9.7],
    rung: [1, 3, 6, 9],
    history: [
      "Named for Ulrich Salchow of Sweden, who first did it in competition in 1909.",
      "",
      "Ronnie Robertson of the United States is credited with the first, in 1955.",
      "Timothy Goebel of the United States landed the first ratified one in 1998.",
    ],
    first: ["three-turn"],
  },
  {
    letter: "Lo",
    kind: 2,
    name: "loop",
    clip: "jump.loop.launch",
    how: "Sit into a back outside edge, free foot crossed in front, and rise straight off the edge you will land on.",
    judged:
      "The edge into the takeoff and the rotation: no rocking back onto the heel.",
    base: [0.5, 1.7, 4.9, 10.5],
    rung: [2, 4, 7, 10],
    history: [
      "Credited to Werner Rittberger of Germany around 1910; much of Europe still calls it the Rittberger.",
      "",
      "Dick Button's triple loop at the 1952 Olympics was the first triple jump landed in competition.",
      "Yuzuru Hanyu of Japan landed the first ratified one in 2016.",
    ],
    first: ["waltz-jump", "back-spin"],
  },
  {
    letter: "F",
    kind: 3,
    name: "flip",
    clip: "jump.flip.launch",
    how: "From a back inside edge, tap the other pick in straight behind and vault over it.",
    judged:
      "A clear inside edge at the pick: an outside edge is called e, an unclear one !.",
    base: [0.5, 1.8, 5.3, 11.0],
    rung: [2, 4, 7, 10],
    history: [
      "",
      "",
      "",
      "Shoma Uno of Japan landed the first ratified one in 2016.",
    ],
    first: ["three-turn", "mohawk"],
  },
  {
    letter: "Lz",
    kind: 4,
    name: "Lutz",
    clip: "jump.lutz.launch",
    how: "Ride a long back outside edge into the corner with the shoulders held, pick, and turn against the curve you came on.",
    judged:
      "The outside edge at the pick: rolling over to the inside is an edge call.",
    base: [0.6, 2.1, 5.9, 11.5],
    rung: [2, 4, 7, 10],
    history: [
      "Named for Alois Lutz of Austria, who is said to have first done it in 1913.",
      "",
      "Donald Jackson of Canada landed the first in competition at the 1962 World Championships.",
      "Brandon Mroz of the United States landed the first ratified one in 2011.",
    ],
    first: ["1F"],
  },
  {
    letter: "A",
    kind: 5,
    name: "Axel",
    clip: "jump.axel.launch",
    how: "Step forward onto the outside edge, swing the free leg and both arms up through, and take off facing the way you travel.",
    judged:
      "Every half turn of it, height, and a landing that keeps its speed.",
    base: [1.1, 3.3, 8.0, 12.5],
    rung: [3, 5, 8, 10],
    history: [
      "Named for Axel Paulsen of Norway, who first performed it in Vienna in 1882.",
      "Dick Button landed the first in competition, at the 1948 Olympics.",
      "Vern Taylor of Canada landed the first ratified one at the 1978 World Championships.",
      "Ilia Malinin of the United States landed the first, in 2022.",
    ],
    first: ["waltz-jump"],
  },
];

const TURNS_NAMED = ["Single", "Double", "Triple", "Quadruple"] as const;

function jumpEntries(): TrickEntry[] {
  const out: TrickEntry[] = [];
  for (const j of JUMPS)
    for (let i = 0; i < 4; i++) {
      const revolutions = i + 1,
        id = `${revolutions}${j.letter}`;
      out.push(
        trick(
          id,
          id,
          `${TURNS_NAMED[i]} ${j.name}`,
          "jump",
          j.base[i],
          j.rung[i],
          j.how,
          j.judged,
          {
            // Singles are learned, not programmed; no quadruple Axel is claimed for a national championship.
            national: i > 0 && id !== "4A",
            route: { do: "jump", jumps: [{ kind: j.kind, revolutions }] },
            clip: j.clip,
            history: j.history[i],
            after: i === 0 ? j.first : [`${i}${j.letter}`],
          },
        ),
      );
    }
  return out;
}

// ── combinations ─────────────────────────────────────────────────────────────

const rungOf = new Map<string, number>(
  jumpEntries().map((t) => [t.id, t.rung]),
);
const kindOf = new Map<string, number>(JUMPS.map((j) => [j.letter, j.kind]));

/** "3Lz" -> { kind: 4, revolutions: 3 }; "1Eu" is the Euler. */
function wantOf(code: string): JumpWant {
  if (code === "1Eu") return { kind: EULER_KIND, revolutions: 1 };
  return { kind: kindOf.get(code.slice(1)) ?? 0, revolutions: Number(code[0]) };
}

function sayOne(code: string): string {
  if (code === "1Eu") return "Euler";
  const jump = JUMPS.find((j) => j.letter === code.slice(1));
  return `${TURNS_NAMED[Number(code[0]) - 1]?.toLowerCase() ?? ""} ${jump?.name ?? "jump"}`.trim();
}

function combo(id: string, national: boolean = true): TrickEntry {
  const parts = id.split("+");
  const name = parts.map(sayOne).join(", ");
  const euler = parts.includes("1Eu"),
    toe = parts[parts.length - 1].endsWith("T");
  const how = euler
    ? "Land the first, turn once onto the other foot with no pick, and take the Salchow straight off that edge."
    : toe
      ? "Land with the knee still soft, reach the pick back and go up again at once: no step, no turn."
      : "Land deep in the knee and rise straight off the same edge: the second jump has no pick.";
  const hardest = Math.max(...parts.map((p) => rungOf.get(p) ?? 1));
  return trick(
    id,
    id,
    name.charAt(0).toUpperCase() + name.slice(1),
    "combination",
    null,
    Math.min(10, hardest + (parts.length > 2 ? 1 : 0)),
    how,
    "Each jump's rotation and the link between them: a step or a turn makes it a sequence.",
    {
      national,
      route: { do: "jump", jumps: parts.map(wantOf) },
      clip: JUMPS.find((j) => j.letter === parts[0].slice(1))?.clip ?? "",
      after: [...new Set(parts)],
    },
  );
}

const COMBINATIONS: readonly TrickEntry[] = [
  combo("1T+1T", false),
  combo("1S+1T", false),
  combo("1A+1T", false),
  combo("2S+2T", false),
  combo("2T+2T", false),
  combo("2A+2T"),
  combo("2A+3T"),
  combo("3T+2T"),
  combo("3S+2T"),
  combo("3Lo+2T"),
  combo("3F+2T"),
  combo("3Lz+2T"),
  combo("3T+3T"),
  combo("3S+3T"),
  combo("3Lo+3T"),
  combo("3F+3T"),
  combo("3Lz+3T"),
  combo("3Lo+3Lo"),
  combo("3F+3Lo"),
  combo("3Lz+3Lo"),
  combo("3A+2T"),
  combo("3A+3T"),
  combo("4T+2T"),
  combo("4T+3T"),
  combo("4S+3T"),
  combo("4F+3T"),
  combo("4Lz+3T"),
  combo("2A+2T+2Lo"),
  combo("3F+2T+2Lo"),
  combo("3Lz+2T+2Lo"),
  combo("3Lz+3T+2T"),
  combo("2A+1Eu+3S"),
  combo("3F+1Eu+3S"),
  combo("3Lz+1Eu+3S"),
  combo("3A+1Eu+3S"),
  combo("4T+1Eu+3S"),
];

// ── spins ────────────────────────────────────────────────────────────────────

function spin(
  id: string,
  name: string,
  base: number | null,
  rung: number,
  how: string,
  more: More = {},
): TrickEntry {
  return trick(
    id,
    id,
    name,
    "spin",
    base,
    rung,
    how,
    "Two turns held in each position, centred on one spot, and the turns kept up to the end.",
    {
      route: { do: "spin", flying: id.startsWith("F") },
      ...more,
    },
  );
}

const SPINS: readonly TrickEntry[] = [
  spin(
    "USp",
    "Upright spin",
    0.8,
    2,
    "From a forward inside curve draw the free leg round and in, and spin on the ball of the blade standing tall.",
    { clip: "SP_Upright_Basic" },
  ),
  spin(
    "SSp",
    "Sit spin",
    0.9,
    3,
    "Drop until the skating thigh is level with the ice, free leg straight out in front.",
    { clip: "SP_Sit_Basic", after: ["USp"] },
  ),
  spin(
    "CSp",
    "Camel spin",
    0.9,
    3,
    "Spin in an arabesque line: free leg back at hip height, the back held long.",
    {
      clip: "SP_Camel_Basic",
      history: "Credited to Britain's Cecilia Colledge in the 1930s.",
      after: ["USp"],
    },
  ),
  spin(
    "CoSp",
    "Combination spin",
    1.3,
    5,
    "Change position without stopping the turn: camel, sit, upright, two turns at least in each.",
    { clip: "SP_Sit_Basic", after: ["SSp", "CSp"] },
  ),
  spin(
    "FUSp",
    "Flying upright spin",
    null,
    4,
    "Hop into the spin and come down already turning, standing tall.",
    { clip: "SP_Upright_Basic", national: false, after: ["USp", "waltz-jump"] },
  ),
  spin(
    "FSSp",
    "Flying sit spin",
    1.5,
    6,
    "Jump high, find the sit in the air and land in it, turning.",
    { clip: "spin.entry.flying-sit", after: ["SSp", "waltz-jump"] },
  ),
  spin(
    "FCSp",
    "Flying camel spin",
    1.4,
    6,
    "Swing up and round into the camel so both feet leave the ice before the spin starts.",
    {
      clip: "spin.entry.flying-camel",
      history: "Dick Button is credited with it, in the 1940s.",
      after: ["CSp", "waltz-jump"],
    },
  ),
  spin(
    "FCoSp",
    "Flying combination spin",
    null,
    7,
    "Fly in, then change position without losing the centre.",
    { clip: "spin.entry.flying-camel", after: ["FSSp", "CoSp"] },
  ),
  spin(
    "CUSp",
    "Change-foot upright spin",
    null,
    3,
    "Step to the other foot in the upright spin and keep three turns on each.",
    { clip: "spin.change-foot", after: ["USp", "back-spin"] },
  ),
  spin(
    "CSSp",
    "Change-foot sit spin",
    null,
    4,
    "Rise, change feet and sink again, three turns at least on each.",
    { clip: "spin.change-foot", after: ["SSp", "back-spin"] },
  ),
  spin(
    "CCSp",
    "Change-foot camel spin",
    null,
    5,
    "Change feet through a low step and find the camel line again.",
    { clip: "spin.change-foot", after: ["CSp", "back-spin"] },
  ),
  spin(
    "CCoSp",
    "Change-foot combination spin",
    1.5,
    7,
    "Positions and a change of foot in one spin: the free programme's staple.",
    { clip: "spin.change-foot", after: ["CoSp", "spin-change-foot"] },
  ),
  spin(
    "FCUSp",
    "Flying change-foot upright spin",
    null,
    6,
    "Fly in, stand, and change feet.",
    { clip: "spin.change-foot", national: false, after: ["FUSp", "CUSp"] },
  ),
  spin(
    "FCSSp",
    "Flying change-foot sit spin",
    null,
    8,
    "Fly into the sit, then change feet low.",
    { clip: "spin.entry.flying-sit", after: ["FSSp", "CSSp"] },
  ),
  spin(
    "FCCSp",
    "Flying change-foot camel spin",
    null,
    8,
    "Fly into the camel, then change feet and keep the line.",
    { clip: "spin.entry.flying-camel", after: ["FCSp", "CCSp"] },
  ),
  spin(
    "FCCoSp",
    "Flying change-foot combination spin",
    null,
    9,
    "Fly in, change foot and positions, and finish centred.",
    { clip: "spin.entry.flying-camel", after: ["FCSp", "CCoSp"] },
  ),
];

/** Told apart by the ledger, with no protocol code of its own. */
function feature(
  id: string,
  name: string,
  rung: number,
  how: string,
  judged: string,
  more: More = {},
): TrickEntry {
  return trick(id, "", name, "spin", null, rung, how, judged, {
    route: { do: "spin", flying: id.startsWith("flying") },
    ...more,
  });
}

const SPIN_FEATURES: readonly TrickEntry[] = [
  feature(
    "back-spin",
    "Back spin",
    2,
    "Spin on the foot you land jumps on, the free leg wrapped in front.",
    "A centred spin on the landing foot: the shape of every jump in the air.",
    { clip: "SP_Upright_Basic", after: ["USp"] },
  ),
  feature(
    "spin-change-foot",
    "Change of foot in a spin",
    4,
    "Step from one foot to the other without leaving the centre, three turns on each.",
    "Three turns on each foot and no drift.",
    { clip: "spin.change-foot", after: ["back-spin"] },
  ),
  feature(
    "attitude",
    "Attitude position",
    5,
    "Lift the free leg behind with the knee bent and let the arms finish the line.",
    "The free knee at hip height or above, held two turns.",
    { clip: "SP_Upright_Attitude", after: ["CSp"] },
  ),
  feature(
    "i-position",
    "I position",
    8,
    "Take the free leg straight up beside your head and hold it there while you spin.",
    "Legs close to a full split, held two turns.",
    { clip: "SP_Upright_IPosition", after: ["USp"] },
  ),
  feature(
    "flying-camel-entry",
    "Flying camel entry",
    6,
    "Step, swing the free leg up and round, and arrive in the camel from the air.",
    "A clear flight and the position reached at once.",
    { clip: "spin.entry.flying-camel", after: ["CSp", "waltz-jump"] },
  ),
  feature(
    "flying-sit-entry",
    "Flying sit entry",
    6,
    "Jump from a forward edge and take the sit before you land.",
    "Height, and the sit already there on landing.",
    { clip: "spin.entry.flying-sit", after: ["SSp", "waltz-jump"] },
  ),
];

/** To read and to try: the solver cannot tell these apart, so the ledger never scores them. */
function shape(
  id: string,
  name: string,
  rung: number,
  how: string,
  more: More = {},
  code: string = "",
  base: number | null = null,
): TrickEntry {
  return trick(
    id,
    code,
    name,
    "spin",
    base,
    rung,
    how,
    "Held long enough to be seen, centred, and left without a lurch.",
    { route: { do: "spin", flying: false }, ...more },
  );
}

const SPIN_SHAPES: readonly TrickEntry[] = [
  shape(
    "LSp",
    "Layback spin",
    5,
    "Arch the back and let the head follow, the free leg bent out behind.",
    {
      clip: "SP_Upright_Layback",
      history: "Credited to Britain's Cecilia Colledge in the 1930s.",
      after: ["USp"],
    },
    "LSp",
    1.0,
  ),
  shape(
    "scratch-spin",
    "Scratch spin",
    2,
    "Press the free leg down in front and bring the arms up and in: the classic blur.",
    { clip: "spin.scratch-arms-up", after: ["back-spin"] },
  ),
  shape(
    "cannonball",
    "Cannonball",
    4,
    "In the sit, fold the body down over a free leg held out in front.",
    { clip: "SP_Sit_Cannonball", after: ["SSp"] },
  ),
  shape(
    "pancake",
    "Pancake spin",
    5,
    "Sit low with the free leg folded across and lie your chest on it.",
    { clip: "SP_Sit_Pancake", after: ["SSp"] },
  ),
  shape(
    "broken-leg",
    "Broken-leg sit",
    6,
    "In the sit, turn the free leg out to the side as if it did not belong to you.",
    { clip: "SP_Sit_BrokenLeg", after: ["SSp"] },
  ),
  shape(
    "sit-behind",
    "Sit behind",
    6,
    "Sit with the free leg tucked behind the skating leg.",
    { clip: "SP_Sit_TuckBehind", after: ["SSp"] },
  ),
  shape(
    "crossfoot-spin",
    "Crossfoot spin",
    5,
    "Spin on both blades with the ankles crossed and the legs together.",
    { clip: "SP_Upright_Crossfoot", after: ["back-spin"] },
  ),
  shape(
    "catch-foot-camel",
    "Catch-foot camel",
    6,
    "From the camel, take the free blade in your hand and draw it up.",
    { clip: "SP_Camel_CatchFoot", after: ["CSp"] },
  ),
  shape(
    "y-spin",
    "Y spin",
    6,
    "Catch the free blade out to the side and straighten both legs into a Y.",
    { clip: "spin.y-spin", after: ["USp"] },
  ),
  shape(
    "donut",
    "Doughnut spin",
    7,
    "In the camel, catch the free blade behind and close the circle with your back.",
    { clip: "SP_Camel_Donut", after: ["catch-foot-camel"] },
  ),
  shape(
    "layover-camel",
    "Layover camel",
    7,
    "Roll the camel open until your chest faces up.",
    { clip: "SP_Camel_Layover", after: ["CSp"] },
  ),
  shape(
    "illusion",
    "Illusion spin",
    7,
    "Dip the body and throw the free leg up behind once a turn, like a wheel.",
    { clip: "spin.illusion", after: ["CSp"] },
  ),
  shape(
    "death-drop",
    "Death drop",
    7,
    "Fly from a forward edge, kick the legs wide and drop into a back sit spin.",
    { clip: "spin.entry.death-drop", after: ["flying-sit-entry"] },
  ),
  shape(
    "butterfly-entry",
    "Butterfly entry",
    7,
    "Skim flat through the air, legs behind, and come down into the spin.",
    { clip: "spin.entry.butterfly", after: ["CSp", "waltz-jump"] },
  ),
  shape(
    "haircutter",
    "Haircutter",
    8,
    "In the layback, bring the free blade up behind your head with one hand.",
    { clip: "SP_Upright_Haircutter", after: ["LSp"] },
  ),
  shape(
    "pearl",
    "Pearl spin",
    8,
    "Catch the free blade behind in both hands and close into a tight ring.",
    { clip: "spin.pearl", after: ["y-spin", "LSp"] },
  ),
  shape(
    "biellmann",
    "Biellmann spin",
    10,
    "Catch the free blade behind and draw it up over your head into a teardrop.",
    {
      clip: "SP_Upright_Biellmann",
      history:
        "Named for Denise Biellmann of Switzerland, the 1981 world champion, who made it famous.",
      after: ["i-position", "LSp"],
    },
  ),
  shape(
    "fan-spin",
    "Fan spin",
    7,
    "Sweep the free leg high across the front-side diagonal with the chest leaned gently back.",
    { clip: "spin.fan", after: ["USp", "attitude"] },
  ),
  shape(
    "scorpion-spin",
    "Scorpion spin",
    9,
    "Curve the free leg sharply behind toward the crown of your head while spinning upright.",
    { clip: "spin.scorpion", after: ["haircutter", "LSp"] },
  ),
  shape(
    "sideways-sit",
    "Sideways sit (A-frame)",
    6,
    "Fold sideways over the skating knee in a deep sit spin with the top arm raised to frame it.",
    { clip: "spin.sit.sideways", after: ["SSp"] },
  ),
  shape(
    "catch-foot-sit",
    "Catch-foot sit",
    7,
    "In a deep sit spin, take the raised free blade out to the front-side and hold it steady.",
    { clip: "spin.sit.catch-foot", after: ["SSp", "pancake"] },
  ),
  shape(
    "high-line-camel",
    "High-line camel",
    6,
    "Lift the camel's free leg well above horizontal with soaring wide arms.",
    { clip: "spin.camel.arabesque-high", after: ["CSp"] },
  ),
  shape(
    "candle-spin",
    "Candle spin",
    4,
    "Spin upright in one straight line with both arms pressed tall overhead.",
    { clip: "spin.candle", after: ["USp"] },
  ),
  shape(
    "teardrop-spin",
    "Teardrop spin",
    9,
    "Arch deep behind the shoulder to draw the free blade straight up into a tight teardrop.",
    { clip: "spin.teardrop", after: ["haircutter", "biellmann"] },
  ),
  shape(
    "arabesque-layback",
    "Arabesque layback",
    6,
    "Arch into a classic layback with the free leg stretched straight back instead of bent.",
    { clip: "spin.upright.back-layback", after: ["LSp"] },
  ),
  shape(
    "side-catch-camel",
    "Side catch-foot camel",
    8,
    "Roll open from the camel and catch the free blade straight out to the side.",
    {
      clip: "spin.camel.catch-side",
      after: ["catch-foot-camel", "layover-camel"],
    },
  ),
  shape(
    "corkscrew-spin",
    "Corkscrew spin",
    5,
    "Drop from high overhead arms into a tight chest-cross over crossed ankles.",
    { clip: "spin.corkscrew", after: ["crossfoot-spin"] },
  ),
  shape(
    "windmill-spin",
    "Windmill spin",
    8,
    "Sweep from an upright camel straight down toward the ice like spinning blades.",
    { clip: "spin.windmill", after: ["illusion"] },
  ),
  shape(
    "jump-change-sit",
    "Jump-change sit spin",
    7,
    "Pop straight out of a deep sit, swap feet in midair and drop straight back into the opposite sit.",
    { clip: "spin.sit.jump-change", after: ["CSSp"] },
  ),
];

// ── turns and sequences ──────────────────────────────────────────────────────

function turn(
  id: string,
  name: string,
  rung: number,
  how: string,
  judged: string,
  more: More = {},
): TrickEntry {
  return trick(id, "", name, "turn", null, rung, how, judged, more);
}

const TURNS: readonly TrickEntry[] = [
  turn(
    "three-turn",
    "Three turn",
    1,
    "Turn from one edge to the other on one foot, shoulders leading, so the trace draws a 3.",
    "Clean edges both sides of the point, and no scrape.",
    {
      clip: "move.three-turn",
      history: "Named for the figure 3 it draws on the ice.",
    },
  ),
  turn(
    "mohawk",
    "Mohawk",
    2,
    "Step from foot to foot, changing direction on the same kind of edge, heel toward instep.",
    "The edges match and nothing changes edge in the step.",
    { clip: "move.mohawk", after: ["three-turn"] },
  ),
  turn(
    "bracket",
    "Bracket",
    3,
    "Turn on one foot against the curve, so the point faces out of the circle.",
    "Quiet shoulders and no push off the toe.",
    { clip: "move.bracket", after: ["three-turn"] },
  ),
  turn(
    "twizzle",
    "Twizzle",
    4,
    "Turn along the ice on one foot, at least a full turn, still travelling.",
    "Rotation without stopping into a three.",
    {
      clip: "move.twizzle",
      history: "Synchronised twizzles are a set element of ice dance.",
      after: ["three-turn"],
    },
  ),
  turn(
    "choctaw",
    "Choctaw",
    4,
    "Step to the other foot changing both direction and edge, outside to inside.",
    "Both edges clean through the step.",
    { clip: "move.choctaw", after: ["mohawk"] },
  ),
  turn(
    "rocker",
    "Rocker",
    5,
    "Turn on one foot as for a three and leave on a new circle, on the same kind of edge.",
    "A true change of circle, the point inside the first curve.",
    { clip: "move.rocker", after: ["three-turn"] },
  ),
  turn(
    "counter",
    "Counter",
    6,
    "Turn against the curve as for a bracket and leave on a new circle, on the same kind of edge.",
    "A true change of circle, the point outside the first curve.",
    { clip: "move.counter", after: ["bracket"] },
  ),
  turn(
    "loop-turn",
    "Loop turn",
    6,
    "Draw a small round loop inside your curve without leaving the edge.",
    "A round loop, not a teardrop, and speed kept through it.",
    { clip: "move.loop", after: ["three-turn", "bracket"] },
  ),
  trick(
    "StSq",
    "StSq",
    "Step sequence",
    "step",
    1.5,
    6,
    "Cover the ice in turns and steps of many kinds, both ways round, without stopping.",
    "Variety, clean edges and the whole body used, in time with the music.",
    {
      route: { do: "steps" },
      clip: "step.cross-roll",
      after: ["three-turn", "mohawk", "bracket"],
    },
  ),
  trick(
    "ChSq",
    "ChSq",
    "Choreographic sequence",
    "choreography",
    3.0,
    5,
    "String the big held moves together: a spiral, an Ina Bauer, an eagle, whatever shows the music.",
    "Two held moves close enough to read as one phrase, and the music in them.",
    {
      route: { do: "field", move: "spiral" },
      clip: "move.spiral.forward",
      after: ["spiral", "ina-bauer"],
    },
  ),
];

// ── field moves ──────────────────────────────────────────────────────────────

function field(
  id: string,
  name: string,
  rung: number,
  how: string,
  more: More = {},
): TrickEntry {
  return trick(
    id,
    "",
    name,
    "field",
    null,
    rung,
    how,
    "A clear position held on a clean edge, with the speed kept.",
    more,
  );
}

const FIELD: readonly TrickEntry[] = [
  field(
    "spiral",
    "Spiral",
    2,
    "Glide on one edge with the free leg held at hip height or higher.",
    { route: { do: "field", move: "spiral" }, clip: "move.spiral.forward" },
  ),
  field(
    "lunge",
    "Lunge",
    2,
    "Sink over a deeply bent front leg and trail the back boot's side on the ice.",
    { clip: "move.lunge" },
  ),
  field(
    "back-spiral",
    "Back spiral",
    3,
    "The spiral skating backward, looking where you go.",
    {
      route: { do: "field", move: "spiral" },
      clip: "move.spiral.back",
      after: ["spiral"],
    },
  ),
  field(
    "spread-eagle",
    "Spread eagle",
    3,
    "Turn both feet out heel to heel and glide on matching edges with the knees straight.",
    {
      route: { do: "field", move: "spread-eagle" },
      clip: "move.spread-eagle.outside",
    },
  ),
  field(
    "ina-bauer",
    "Ina Bauer",
    4,
    "Front knee bent on one edge and back leg straight on the other, the feet on parallel lines.",
    {
      route: { do: "field", move: "ina-bauer" },
      clip: "move.ina-bauer",
      history: "Named for Ina Bauer, a West German skater of the 1950s.",
    },
  ),
  field(
    "shoot-the-duck",
    "Shoot the duck",
    4,
    "Sit right down on one foot with the other leg straight out ahead, and glide.",
    { clip: "move.shoot-the-duck", after: ["spiral"] },
  ),
  field(
    "y-spiral",
    "Y spiral",
    6,
    "Catch the free blade out to the side and straighten the leg into a Y as you glide.",
    { clip: "move.spiral.y", after: ["spiral"] },
  ),
  field(
    "catch-foot-spiral",
    "Catch-foot spiral",
    6,
    "Take the free blade or leg in your hand and draw it higher than the hip alone allows.",
    { clip: "move.spiral.catch-foot", after: ["spiral"] },
  ),
  field(
    "charlotte",
    "Charlotte spiral",
    7,
    "Fold forward down the skating leg and send the free leg straight up behind.",
    {
      clip: "move.charlotte",
      history:
        "Named for Charlotte Oelschlägel, a German ice show star of the 1910s.",
      after: ["spiral"],
    },
  ),
  field(
    "hydroblade",
    "Hydroblade",
    7,
    "Drop low over a deep edge until a hand can brush the ice, the free leg long behind.",
    {
      route: { do: "field", move: "hydroblade" },
      clip: "move.hydroblade",
      after: ["spread-eagle", "spiral"],
    },
  ),
  field(
    "cantilever",
    "Cantilever",
    8,
    "Bend back from the knees until your back is level with the ice, gliding on both blades.",
    { clip: "move.cantilever", after: ["spread-eagle"] },
  ),
  field(
    "biellmann-spiral",
    "Biellmann spiral",
    9,
    "Glide holding the free blade over your head.",
    { clip: "move.spiral.biellmann", after: ["catch-foot-spiral"] },
  ),
  field(
    "fan-spiral",
    "Fan spiral",
    6,
    "Sweep the free leg high across the front-side diagonal on a long gliding edge.",
    { clip: "move.spiral.fan", after: ["spiral"] },
  ),
  field(
    "penche-spiral",
    "Penché spiral",
    7,
    "Drop the chest below level on one blade as the free leg climbs high behind.",
    { clip: "move.spiral.penche", after: ["spiral"] },
  ),
  field(
    "besti-squat",
    "Besti squat",
    4,
    "Drop low into a wide two-foot spread-eagle squat with knees pressed open and chest proud.",
    { clip: "move.besti-squat", after: ["spread-eagle"] },
  ),
  field(
    "toe-pivot",
    "Toe pivot",
    3,
    "Anchor one toe pick and draw a tight circle around it with the trailing leg.",
    { clip: "move.toe-pivot", after: ["lunge"] },
  ),
  field(
    "outside-pivot",
    "Outside pivot",
    5,
    "Sink deep on an outside edge with the free leg stretched behind to carve a low pivot.",
    { clip: "move.outside-pivot", after: ["toe-pivot"] },
  ),
  field(
    "russian-lunge",
    "Russian lunge",
    5,
    "Sink onto a deeply bent front knee with the back boot flat along the ice and back arched.",
    { clip: "move.russian-lunge", after: ["lunge"] },
  ),
  field(
    "heart-spiral",
    "Heart spiral",
    4,
    "Hold a soaring arabesque spiral with both hands folded softly across the heart.",
    { clip: "move.spiral.arabesque-cross", after: ["spiral"] },
  ),
  field(
    "arched-spread-eagle",
    "Arched spread eagle",
    5,
    "Bend deeply backward across a two-foot outside spread eagle.",
    { clip: "move.eagle.arch", after: ["spread-eagle"] },
  ),
  field(
    "low-bauer-drag",
    "Low Bauer drag",
    6,
    "Drop deep into an Ina Bauer and trail one hand close behind above the ice.",
    { clip: "move.bauer.low", after: ["ina-bauer"] },
  ),
  field(
    "low-sit-pivot",
    "Low sit pivot",
    4,
    "Crouch low on an anchored toe pick while sweeping the free leg flat around the ice.",
    { clip: "move.pivot.sit", after: ["toe-pivot"] },
  ),
];

// ── choreographic moves and jumps ────────────────────────────────────────────

function flourish(
  id: string,
  name: string,
  rung: number,
  how: string,
  more: More = {},
): TrickEntry {
  return trick(
    id,
    "",
    name,
    "choreography",
    null,
    rung,
    how,
    "Choreography: it counts for the phrase, not as an element.",
    more,
  );
}

const CHOREOGRAPHY: readonly TrickEntry[] = [
  flourish(
    "bunny-hop",
    "Bunny hop",
    1,
    "Skate forward, hop from toe to toe and glide on.",
    { clip: "jump.bunny-hop", national: false },
  ),
  flourish(
    "stag",
    "Stag jump",
    4,
    "Jump from a glide with the front knee folded and the back leg long.",
    { clip: "jump.stag" },
  ),
  flourish(
    "falling-leaf",
    "Falling leaf",
    4,
    "Take off a back outside edge, open the legs and drift round to land on an inside edge.",
    { clip: "jump.falling-leaf", after: ["waltz-jump"] },
  ),
  flourish(
    "split-jump",
    "Split jump",
    5,
    "Vault off the pick and open into a full split before you come down.",
    { clip: "jump.split", after: ["1F"] },
  ),
  flourish(
    "knee-slide",
    "Knee slide",
    5,
    "Drop to the knees and slide, the arms open to the stands.",
    { clip: "move.choreo-slide" },
  ),
  flourish(
    "butterfly",
    "Butterfly",
    6,
    "Throw the body flat and kick the legs high behind, one after the other.",
    { clip: "jump.butterfly", after: ["waltz-jump"] },
  ),
  flourish(
    "walley",
    "Walley",
    6,
    "Jump from a back inside edge with no pick, turning against the entry curve.",
    { clip: "jump.walley", after: ["1S"] },
  ),
  flourish(
    "backflip",
    "Backflip",
    10,
    "A somersault backward off a back glide. Not to be tried without a coach and a harness.",
    {
      clip: "jump.backflip",
      national: false,
      history: "Surya Bonaly landed one on one blade at the 1998 Olympics.",
      after: ["2A", "split-jump"],
    },
  ),
  flourish(
    "mazurka",
    "Mazurka",
    3,
    "A balletic half-turn pick jump crossing the knees in midair before stepping forward.",
    { clip: "jump.mazurka", after: ["bunny-hop"] },
  ),
  flourish(
    "half-flip",
    "Half flip",
    2,
    "A compact half-turn toe-pick jump stepping forward onto the ice with easy flow.",
    { clip: "jump.half-flip", national: false, after: ["bunny-hop"] },
  ),
  flourish(
    "tour-jete",
    "Tour jeté",
    6,
    "Leap upward, switch the legs high past each other through a half turn and glide out in arabesque.",
    { clip: "jump.tour-jete", after: ["split-jump"] },
  ),
  flourish(
    "saut-de-basque",
    "Saut de basque",
    6,
    "Drive one knee sharply up to the side in passé through a travelling turning jump.",
    { clip: "jump.saut-de-basque", after: ["stag"] },
  ),
  flourish(
    "butterfly-twist",
    "Butterfly twist",
    8,
    "Launch flat like a butterfly, pull in tight to twist horizontally, and land back on a blade.",
    { clip: "jump.butterfly-twist", national: false, after: ["butterfly"] },
  ),
  flourish(
    "one-foot-axel",
    "One-foot Axel",
    7,
    "Take off forward like an Axel and land on the same foot's back inside edge.",
    { clip: "jump.one-foot-axel", after: ["1A"] },
  ),
  flourish(
    "superman-slide",
    "Superman slide",
    6,
    "Skim low and long forward along the ice with both arms reaching straight ahead.",
    { clip: "move.superman-slide", after: ["knee-slide"] },
  ),
  flourish(
    "cartwheel",
    "Cartwheel",
    8,
    "Sweep both legs overhead sideways across the ice into a clean gliding exit.",
    { clip: "move.cartwheel", national: false, after: ["knee-slide"] },
  ),
  flourish(
    "split-slide",
    "Split slide",
    7,
    "Slide straight down on the ice in a full side split with arms flung wide.",
    { clip: "move.slide.split", after: ["knee-slide"] },
  ),
  flourish(
    "hip-slide",
    "Hip slide",
    6,
    "Skim low on the trailing hip and forearm while sweeping the top arm skyward.",
    { clip: "move.slide.hip", after: ["knee-slide"] },
  ),
  flourish(
    "figure-four-drag",
    "Figure-four drag",
    5,
    "Sink low onto one bent knee with the free ankle crossed flat over it.",
    { clip: "move.slide.figure-four", after: ["knee-slide"] },
  ),
  flourish(
    "spiral-slide",
    "Spiral slide",
    7,
    "Slide on one bent knee while extending the free leg straight behind above the pelvis.",
    { clip: "move.slide.spiral", after: ["knee-slide", "spiral"] },
  ),
  flourish(
    "knee-spin",
    "Knee spin",
    7,
    "Spin dramatically on one bent knee across the ice with both arms arched overhead.",
    { clip: "move.knee-spin", national: false, after: ["knee-slide"] },
  ),
  flourish(
    "grand-jete",
    "Grand jeté",
    6,
    "Soar into a full forward split leap with the front arm lifted high and back arm sweeping long.",
    { clip: "jump.grand-jete", after: ["split-jump"] },
  ),
  flourish(
    "delayed-stag",
    "Delayed stag leap",
    6,
    "Pause suspended in a wide stag shape at the peak before unfolding into the landing.",
    { clip: "jump.delayed-stag", after: ["stag"] },
  ),
  flourish(
    "spiral-hop",
    "Spiral hop",
    5,
    "Pop cleanly off a gliding arabesque spiral and land straight back into it.",
    { clip: "jump.spiral-hop", after: ["spiral", "bunny-hop"] },
  ),
  flourish(
    "star-jump",
    "Star jump",
    3,
    "Burst wide open into a joyful X-shape at the top of the jump.",
    { clip: "jump.star-jump", national: false, after: ["bunny-hop"] },
  ),
  flourish(
    "arabian",
    "Arabian",
    9,
    "Launch with a half-twist forward flip in midair, landing low and flowing backward.",
    { clip: "jump.arabian", national: false, after: ["backflip"] },
  ),
  flourish(
    "heel-click",
    "Heel click hop",
    4,
    "Click both blades together at the peak of a playful sideways hop before separating to glide.",
    { clip: "jump.heel-click", national: false, after: ["bunny-hop"] },
  ),
];

// ── the school figures ───────────────────────────────────────────────────────

function figure(
  id: string,
  name: string,
  rung: number,
  how: string,
  after: readonly string[] = [],
): TrickEntry {
  return trick(
    id,
    "",
    name,
    "historic",
    null,
    rung,
    how,
    "Round circles of one size, one clean trace, turns on the long axis and a push from the standstill.",
    {
      clip:
        id === "fig.eight" || id === "fig.serpentine"
          ? "move.edge-change"
          : id === "fig.double-three"
            ? "move.double-three"
            : "move.three-turn",
      after,
      history:
        "Compulsory school figures were part of championships until the ISU dropped them after 1990.",
    },
  );
}

const FIGURES: readonly TrickEntry[] = [
  figure(
    "fig.eight",
    "Figure eight",
    2,
    "Trace two equal circles, one on each foot, pushing from where they meet.",
  ),
  figure(
    "fig.serpentine",
    "Serpentine",
    4,
    "Three circles in a line, changing edge as you cross the middle one.",
    ["fig.eight"],
  ),
  figure(
    "fig.three",
    "Figure three",
    4,
    "An eight with a three turn at the top of each circle.",
    ["fig.eight", "three-turn"],
  ),
  figure(
    "fig.double-three",
    "Double three",
    5,
    "Two threes on each circle, a third and two thirds of the way round.",
    ["fig.three"],
  ),
  figure(
    "fig.loop",
    "Loop figure",
    6,
    "Small circles with a loop drawn at the far end of each.",
    ["fig.eight", "loop-turn"],
  ),
  figure(
    "fig.bracket",
    "Bracket figure",
    6,
    "An eight with a bracket at the top of each circle.",
    ["fig.eight", "bracket"],
  ),
  figure(
    "fig.paragraph",
    "Paragraph double three",
    7,
    "A whole figure on one foot, changing edge through the middle, with two threes on each circle.",
    ["fig.double-three", "fig.serpentine"],
  ),
  figure(
    "fig.rocker",
    "Rocker figure",
    8,
    "A three-circle figure with a rocker where the circles meet.",
    ["fig.serpentine", "rocker"],
  ),
  figure(
    "fig.counter",
    "Counter figure",
    9,
    "A three-circle figure with a counter where the circles meet.",
    ["fig.serpentine", "counter"],
  ),
];

// ── the book ─────────────────────────────────────────────────────────────────

const FIRSTS: readonly TrickEntry[] = [
  trick(
    "waltz-jump",
    "",
    "Waltz jump",
    "jump",
    null,
    1,
    "Step forward, swing the free leg up through half a turn and land going backward on the other foot.",
    "Height, the half turn and a landing held on one foot.",
    { national: false, clip: "jump.waltz" },
  ),
  trick(
    "1Eu",
    "1Eu",
    "Euler",
    "jump",
    null,
    3,
    "From a landing edge, turn once with no pick and come down on the other foot, ready for a Salchow.",
    "A full turn that leads straight into the next jump.",
    {
      clip: "jump.euler",
      history: "Once called the half loop.",
      after: ["1Lo"],
    },
  ),
];

export const TRICKBOOK: readonly TrickEntry[] = [
  ...FIRSTS,
  ...jumpEntries(),
  ...COMBINATIONS,
  ...SPINS,
  ...SPIN_FEATURES,
  ...SPIN_SHAPES,
  ...TURNS,
  ...FIELD,
  ...CHOREOGRAPHY,
  ...FIGURES,
];
