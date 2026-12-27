import { strict as assert } from "node:assert";
import { test } from "node:test";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { EVENT, MOVE, NEUTRAL_INPUT, TURN_KIND, codeToString } from "../sim/types.ts";
import type { EdgeEvent, SkaterState } from "../sim/types.ts";
import { REPLAY_SOLVER, ReplayPlayer, ReplayRecorder, parseReplay, verifyReplay } from "../sim/replay.ts";

// MEASURED on ice-lab-f64/22 and unchanged through /42 (2026-12-27): immediately
// before/at/after the cusp, pivot completion, and the subsequent glide. These exercise turns the moves-off v1 fixture
// cannot detect. Keep the values fixed: a generated round trip alone would
// accept the same accidental solver change in both recorder and player.
const CHECKPOINTS = [258, 259, 260, 277, 720] as const;
type Kind = "rocker" | "counter" | "choctaw";
interface Case {
  kind: Kind;
  weight: number;
  lean: number;
  edge: string;
  digests: number[];
}
const CASES: Case[] = [
  { kind: "rocker", weight: 0, lean: -0.3, edge: "LFI>LFO", digests: [843468970, 3797888353, 2632833544, 1036421821, 2044321490] },
  { kind: "rocker", weight: 0, lean: 0.3, edge: "LFO>LFI", digests: [4052883712, 392061355, 305496563, 2185150637, 3557283915] },
  { kind: "rocker", weight: 1, lean: -0.3, edge: "RFO>RFI", digests: [3826484078, 3889131363, 923091292, 3730917853, 2130563585] },
  { kind: "rocker", weight: 1, lean: 0.3, edge: "RFI>RFO", digests: [3527558668, 2817933352, 3092362454, 1895581648, 3931339105] },
  { kind: "counter", weight: 0, lean: -0.3, edge: "LFI>LFO", digests: [3903187104, 3361186495, 2258196924, 3242324974, 2364993433] },
  { kind: "counter", weight: 0, lean: 0.3, edge: "LFO>LFI", digests: [969777662, 661256846, 1147654476, 307813337, 803651425] },
  { kind: "counter", weight: 1, lean: -0.3, edge: "RFO>RFI", digests: [2706218083, 4096898620, 3653398338, 1536992556, 98489150] },
  { kind: "counter", weight: 1, lean: 0.3, edge: "RFI>RFO", digests: [2328821734, 812285003, 3728430985, 2346538643, 332195223] },
  { kind: "choctaw", weight: 0, lean: -0.3, edge: "LFI>RBO", digests: [843468970, 2182227743, 2497308441, 4281996572, 128570216] },
  { kind: "choctaw", weight: 0, lean: 0.3, edge: "LFO>RBI", digests: [4052883712, 2846514572, 3224496391, 2332454380, 342540602] },
  { kind: "choctaw", weight: 1, lean: -0.3, edge: "RFO>LBI", digests: [3826484078, 963178402, 3126590814, 658470932, 3227613107] },
  { kind: "choctaw", weight: 1, lean: 0.3, edge: "RFI>LBO", digests: [3527558668, 2519647624, 3056605177, 3266530868, 2799108016] },
];
const KINDS = { rocker: TURN_KIND.Rocker, counter: TURN_KIND.Counter, choctaw: TURN_KIND.Choctaw };

function recordTurn(c: Case) {
  const p = { ...PRESETS.responsive, movesMode: 1 };
  const s = createState(p, 6.8), recorder = new ReplayRecorder(p, 6.8);
  const checkpoints = new Map<number, { state: SkaterState; events: EdgeEvent[] }>();
  const turnEvents: EdgeEvent[] = [];
  let flips = 0, sign = 1;
  for (let i = 0; i < 720; i++) {
    // Inputs are recorded AFTER the same held-stick mirroring used by the
    // existing turn driver; replay does not run controller mapping again.
    if (s.flips !== flips) { flips = s.flips; sign = -sign; }
    const held = i >= 240 && i < 280;
    const input = { ...NEUTRAL_INPUT, knee: 0.45,
      weight: c.kind === "choctaw" && i >= 244 ? 1 - c.weight : c.weight,
      lean: held ? -2 * c.lean : sign * c.lean,
      turn: held && c.kind !== "counter", bracket: held && c.kind === "counter" };
    const events: EdgeEvent[] = [];
    step(s, input, p, SIM_DT, events);
    recorder.capture(input, p, s, events, "D");
    turnEvents.push(...events.filter(e => e.type === EVENT.Turn));
    if (CHECKPOINTS.some(tick => tick === s.tick)) {
      checkpoints.set(s.tick, { state: structuredClone(s), events: structuredClone(events) });
    }
  }
  return { clip: parseReplay(recorder.toJson()), checkpoints, turnEvents };
}

for (const c of CASES) {
  test(`${c.kind} ${c.edge}: fixed digests and replay survive the cusp and exit`, () => {
    const { clip, checkpoints, turnEvents } = recordTurn(c);
    assert.equal(clip.solver, REPLAY_SOLVER);
    assert.deepEqual(CHECKPOINTS.map(tick => clip.frames[tick - 1].digest), c.digests);
    assert.equal(turnEvents.length, 1);
    assert.equal(turnEvents[0].tick, 259);
    assert.equal(turnEvents[0].value, KINDS[c.kind]);
    assert.equal(checkpoints.get(258)!.state.turn.cusps, 0);
    assert.equal(checkpoints.get(259)!.state.turn.cusps, 1);
    assert.equal(checkpoints.get(260)!.state.move, MOVE.Turn);
    const end = checkpoints.get(277)!.state;
    assert.equal(end.move, MOVE.None);
    assert.equal(end.moveDone.tick, 277);
    assert.equal(`${codeToString(end.moveDone.fromCode)}>${codeToString(end.moveDone.toCode)}`, c.edge);
    assert.equal(checkpoints.get(720)!.state.fallen, false);

    const player = new ReplayPlayer(clip);
    while (!player.done) {
      player.advance();
      assert.equal(player.divergence, null, `first divergence at tick ${player.index}`);
      const checkpoint = checkpoints.get(player.index);
      if (checkpoint) {
        assert.deepEqual(player.state, checkpoint.state);
        assert.deepEqual(player.events, checkpoint.events);
      }
    }
    assert.equal(player.index, 720);
    assert.equal(player.scheme, "D");
  });
}

test("a clip from an earlier solver is rejected even when its shape matches", () => {
  const { clip } = recordTurn(CASES[0]);
  const legacy = { ...clip, solver: "ice-lab-f64/41" };
  assert.throws(() => parseReplay(JSON.stringify(legacy)), /solver version does not match/);
});

test("a changed choctaw foot transfer diverges at the cusp and stops playback", () => {
  const c = CASES[11], { clip } = recordTurn(c);
  // Weight is sampled at the cusp; undo only that tick's transfer. The
  // same held reversal now classifies as a rocker instead of a choctaw.
  clip.frames[258].input.weight = c.weight;
  assert.equal(verifyReplay(clip).divergence?.tick, 259);
  const player = new ReplayPlayer(clip);
  while (!player.done) player.advance();
  assert.equal(player.divergence?.tick, 259);
  assert.equal(player.state.turn.kind, TURN_KIND.Rocker);
  const stopped = structuredClone(player.state), events = structuredClone(player.events);
  player.advance();
  assert.equal(player.index, 259);
  assert.deepEqual(player.state, stopped);
  assert.deepEqual(player.events, events);
});
