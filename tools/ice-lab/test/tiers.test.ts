// Router tiers as an assist layer (game/tiers.ts): owner's calls 2026-12-16,
// Porter Q6 and "scale existing assists".

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

import {
  parseTierAssists, assistsFor, decide, loadDecisions, pushDecision, ROUTED_TIERS, DEFAULT_TIER,
  FIRST_HOUR_SECONDS, MAX_DECISIONS, DECISIONS_KEY,
} from "../game/tiers.ts";
import { steadyDefault } from "../game/steady.ts";
import { SETUPS } from "../game/setups.ts";
import { parseRouter, routerAccuracy } from "../app/router.ts";

const JSON_TEXT = readFileSync(new URL("../../../data/assist-tiers.json", import.meta.url), "utf8");
const tiers = parseTierAssists(JSON_TEXT);

test("every routed tier has its game assists, and the router still parses the file", () => {
  for (const id of ROUTED_TIERS) assert.ok(tiers[id], id);
  assert.doesNotThrow(() => parseRouter(JSON_TEXT));
});

test("Novice, the default, is the game exactly as it is today: nobody who never chooses sees a change", () => {
  assert.equal(DEFAULT_TIER, "novice");
  for (const s of SETUPS) {
    const got = assistsFor(s.id, tiers.novice);
    // main.ts / the bridge: assistance .75 by default, the hand per steadyDefault, no boards assist outside lessons.
    assert.equal(got.balanceAssist, 0.75, s.id);
    assert.equal(got.steadyingHand, steadyDefault(s.id), s.id);
    assert.equal(got.boardsAssist, 0, s.id);
  }
});

test("Club gives more of every assist than Novice, Senior less: the tiers scale, they never swap", () => {
  const rank = { off: 0, light: 1, firm: 2 } as Record<string, number>;
  const { club, novice, senior } = tiers;
  assert.ok(club.balanceAssist >= novice.balanceAssist && novice.balanceAssist >= senior.balanceAssist);
  assert.ok(rank[club.steadyingHand] >= rank[novice.steadyingHand] && rank[novice.steadyingHand] >= rank[senior.steadyingHand]);
  assert.ok(club.boardsAssist >= novice.boardsAssist && novice.boardsAssist >= senior.boardsAssist);
  assert.ok(club.balanceAssist > senior.balanceAssist, "the ends differ, or the choice would mean nothing");
});

test("a setup that promises minimal assistance keeps the hand and boards assist off, whatever the tier", () => {
  for (const setup of ["simulation", "experimental", "diggate"] as const) {
    assert.equal(steadyDefault(setup), "off");
    const got = assistsFor(setup, tiers.club);
    assert.equal(got.steadyingHand, "off", setup);
    assert.equal(got.boardsAssist, 0, setup);
  }
  const explorer = assistsFor("explorer", tiers.club);
  assert.equal(explorer.balanceAssist, 1);
  assert.equal(explorer.boardsAssist, 1);
});

test("decisions feed routerAccuracy: overrides inside the first hour count, later ones do not", () => {
  const ds = [
    decide("novice", "novice", 600),
    decide("novice", "club", 1200),                       // override, first hour
    decide("senior", "senior", 1800),
    decide("club", "novice", FIRST_HOUR_SECONDS + 1),     // override, too late to count
  ];
  assert.equal(ds[1].withinFirstHour, true);
  assert.equal(ds[3].withinFirstHour, false);
  const r = routerAccuracy(ds, 0.75);
  assert.equal(r.overrides, 1);
  assert.equal(r.accuracy, 0.75);
});

test("decisions persist through the store the caller hands in, bounded and tolerant of junk", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
  let list = loadDecisions(store);
  assert.deepEqual(list, []);
  for (let i = 0; i < MAX_DECISIONS + 5; i++) list = pushDecision(store, list, decide("novice", "senior", i));
  assert.equal(list.length, MAX_DECISIONS);
  assert.equal(loadDecisions(store).length, MAX_DECISIONS);
  mem.set(DECISIONS_KEY, JSON.stringify([{ recommended: "show", chosen: "novice", withinFirstHour: true }, { recommended: "club", chosen: "club", withinFirstHour: false }, 7]));
  assert.deepEqual(loadDecisions(store), [{ recommended: "club", chosen: "club", withinFirstHour: false }], "Show is never a routed tier");
  mem.set(DECISIONS_KEY, "{not json");
  assert.deepEqual(loadDecisions(store), []);
  assert.doesNotThrow(() => pushDecision({ getItem: () => null, setItem: () => { throw new Error("full"); } }, [], decide("club", "club", 1)));
});

test("a broken game_assists block is refused, not guessed at", () => {
  const bad = (patch: (d: { tiers: Array<Record<string, unknown>> }) => void) => {
    const d = JSON.parse(JSON_TEXT);
    patch(d);
    return () => parseTierAssists(JSON.stringify(d));
  };
  assert.throws(bad(d => { delete d.tiers.find(t => t.id === "club")!.game_assists; }), /club has no game_assists/);
  assert.throws(bad(d => { (d.tiers.find(t => t.id === "senior")!.game_assists as Record<string, unknown>).balance_assist = 0.2; }), /balance_assist/);
  assert.throws(bad(d => { (d.tiers.find(t => t.id === "novice")!.game_assists as Record<string, unknown>).steadying_hand = "max"; }), /steadying_hand/);
  assert.throws(bad(d => { (d.tiers.find(t => t.id === "club")!.game_assists as Record<string, unknown>).boards_assist = 2; }), /boards_assist/);
});
