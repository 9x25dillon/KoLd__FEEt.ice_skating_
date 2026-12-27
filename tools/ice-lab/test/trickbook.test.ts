// Unit tests for the trick book and ledger (game/trickbook.ts).
// Uses exact arithmetic only (never libm Math.sin/cos/tan).
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SIM_DT } from "../sim/params.ts";
import { createState } from "../sim/solver.ts";
import { MOVE } from "../sim/types.ts";
import type { JumpResult } from "../sim/types.ts";
import { JUMP, JUMP_NONE, EDGE_CALL, ROTATION_CALL } from "../sim/jump.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import {
  SCORED,
  TRICKBOOK,
  TRICK_BY_ID,
  TrickLedger,
  trickForJump,
} from "../game/trickbook.ts";

const makeJump = (over: Partial<JumpResult> = {}): JumpResult => ({
  tick: 10,
  kind: JUMP.Toeloop,
  revolutions: 1,
  turned: 1,
  shortBy: 0,
  rotationCall: ROTATION_CALL.Clean,
  edgeCall: EDGE_CALL.Clean,
  toe: true,
  takeoffQuality: 0.85,
  landingQuality: 0.85,
  height: 0.42,
  airTime: 0.45,
  peakOmega: 14,
  twoFoot: false,
  stepOut: false,
  fall: false,
  armed: false,
  direction: 1,
  ...over,
});

test("TRICKBOOK ids are unique and TRICK_BY_ID / SCORED match", () => {
  assert.ok(TRICKBOOK.length > 0);
  assert.equal(TRICK_BY_ID.size, TRICKBOOK.length, "no duplicate trick ids");
  assert.ok(SCORED.size > 0 && SCORED.size <= TRICKBOOK.length);
  for (const id of SCORED) assert.ok(TRICK_BY_ID.has(id), `scored id ${id} must exist in TRICKBOOK`);
});

test("trickForJump maps landed jumps to trickbook entries and ignores hops", () => {
  assert.equal(trickForJump(makeJump({ kind: JUMP_NONE, revolutions: 0 })), null);
  assert.equal(trickForJump(makeJump({ kind: JUMP.Toeloop, revolutions: 0 })), null);
  const t1 = trickForJump(makeJump({ kind: JUMP.Toeloop, revolutions: 1 }));
  assert.equal(t1?.id, "1T");
  const a3 = trickForJump(makeJump({ kind: JUMP.Axel, revolutions: 3 }));
  assert.equal(a3?.id, "3A");
});

test("TrickLedger.restore handles invalid data safely and drops unknown ids", () => {
  assert.equal(TrickLedger.restore(null).view().known, 0);
  assert.equal(TrickLedger.restore({ v: 99, tricks: { "1T": { tried: 2, clean: 1, best: 0.5 } } }).view().known, 0);
  const restored = TrickLedger.restore({
    v: 1,
    tricks: {
      "1T": { tried: 3, clean: 5, best: 1.4 },
      "not-a-real-trick": { tried: 1, clean: 1, best: 1 },
      "2T": { tried: 0, clean: 0, best: 0 },
    },
  });
  assert.deepEqual(restored.record("1T"), { tried: 3, clean: 3, best: 1 });
  assert.equal(restored.record("not-a-real-trick"), null);
  assert.equal(restored.record("2T"), null);
});

test("TrickLedger records a clean jump landing, survives serialize/restore, and penalizes falls", () => {
  const s = createState(GAME_PARAMS);
  const ledger = new TrickLedger();

  s.tick = 1;
  ledger.tick(s, SIM_DT);

  // Clean single toe loop landing.
  s.tick = 60;
  s.landed = makeJump({ tick: 60, kind: JUMP.Toeloop, revolutions: 1, takeoffQuality: 0.8, landingQuality: 0.9 });
  ledger.tick(s, SIM_DT);

  const rec = ledger.record("1T");
  assert.ok(rec !== null);
  assert.equal(rec.tried, 1);
  assert.equal(rec.clean, 1);
  assert.ok(rec.best > 0.7 && rec.best <= 1);
  assert.equal(ledger.view().known, 1);

  // Serialize/restore round-trip is identical.
  const saved = ledger.serialize();
  const round = TrickLedger.restore(saved);
  assert.deepEqual(round.serialize(), saved);

  // Fallen attempt increments tried without incrementing clean or improving best.
  s.tick = 180;
  s.landed = makeJump({ tick: 180, kind: JUMP.Salchow, revolutions: 2, fall: true, landingQuality: 0 });
  s.fallen = true;
  ledger.tick(s, SIM_DT);
  const s2 = ledger.record("2S");
  assert.ok(s2 !== null);
  assert.equal(s2.tried, 1);
  assert.equal(s2.clean, 0);
  assert.equal(s2.best, 0);
  assert.equal(s.move, MOVE.None);
});

test("TrickLedger resets run state when clock rewinds while keeping saved records", () => {
  const s = createState(GAME_PARAMS);
  const ledger = new TrickLedger();
  s.tick = 10;
  s.landed = makeJump({ tick: 10, kind: JUMP.Loop, revolutions: 1 });
  ledger.tick(s, SIM_DT);
  assert.equal(ledger.record("1Lo")?.clean, 1);

  s.tick = 1;
  s.landed = makeJump({ tick: -1, kind: JUMP_NONE, revolutions: 0 });
  ledger.tick(s, SIM_DT);
  assert.equal(ledger.record("1Lo")?.clean, 1, "record persists across rewind");
});
