import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parseRouter } from "../app/router.ts";
import type { Attempt } from "../app/router.ts";
import { tierOffer, tierName, loadPlayed, savePlayed, PLAYED_KEY } from "../game/tieroffer.ts";
import { signedDeviation } from "../game/carvefeel-drill.ts";
import { CARVE_CENTRES, CARVE_RADIUS, figureEightDeviation } from "../game/carvefeel.ts";

const text = readFileSync(new URL("../../../data/assist-tiers.json", import.meta.url), "utf8");
const cfg = parseRouter(text);
const fig = (rms: number, edgeShare = 0.9, drift = 0): Attempt => ({ rms, edgeShare, drift });
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };

test("tier offer: too few clean figures is a count, not a reading or a choice", () => {
  const o = tierOffer(cfg, [fig(0.2), fig(0.2)], null);
  assert.equal(o.kind, "reading");
  assert.equal(o.kind === "reading" && o.toGo, cfg.window - 2);
  assert.match(o.text, /more finished figure eights without a fall/);
});

test("tier offer: a reading recommends, says why in the data's shape, and lists every routed tier, recommended first", () => {
  // Best 3 of the last 5 decide it: two fumbles do not drag a clean skater down.
  const o = tierOffer(cfg, [fig(2), fig(0.2), fig(1.8), fig(0.25), fig(0.3)], null);
  assert.equal(o.kind, "offer");
  if (o.kind !== "offer") return;
  assert.equal(o.recommended, "senior");
  assert.deepEqual([...o.choices].sort(), ["club", "novice", "senior"]);
  assert.equal(o.choices[0], "senior");
  assert.match(o.text, /^Edges held clean but line wandered ±0\.25 m\. Senior looks like the right place to start — you can change this whenever you like\.$/);
});

test("tier offer: a player who never chose is still asked, even when the reading is Novice (today's game)", () => {
  const novice = Array.from({ length: 5 }, () => fig(0.6, 0.9, 0.5));
  const o = tierOffer(cfg, novice, null);
  assert.equal(o.kind, "offer");
  assert.match(o.text, /lobes drifted wide \+0\.50 m\. Novice looks like/);
});

test("tier offer: a reading that matches the chosen tier is said, not asked", () => {
  const o = tierOffer(cfg, Array.from({ length: 5 }, () => fig(1.4, 0.4)), "club");
  assert.equal(o.kind, "agrees");
  assert.match(o.text, /^Edges kept slipping.*Club still suits you\.$/);
  assert.equal(tierName(cfg, "club"), "Club");
});

test("played seconds: summed per machine, and bad storage never breaks the game", () => {
  const s = store();
  assert.equal(loadPlayed(s), 0);
  savePlayed(s, 125.4);
  assert.equal(s.m.get(PLAYED_KEY), "125");
  assert.equal(loadPlayed(s), 125);
  s.setItem(PLAYED_KEY, "nonsense");
  assert.equal(loadPlayed(s), 0);
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
  assert.equal(loadPlayed(broken), 0);
  savePlayed(broken, 10);
  assert.equal(loadPlayed(undefined), 0);
});

test("drill drift: signed from the nearer circle, and its size is the RMS's distance", () => {
  const c = CARVE_CENTRES[1];
  assert.ok(Math.abs(signedDeviation(c.x + CARVE_RADIUS + 0.4, c.y) - 0.4) < 1e-12);
  assert.ok(Math.abs(signedDeviation(c.x + CARVE_RADIUS - 0.3, c.y) + 0.3) < 1e-12);
  for (const [x, y] of [[1, 2], [-4, 11], [3, 19], [0, 12], [7, 6]]) {
    assert.ok(Math.abs(Math.abs(signedDeviation(x, y)) - figureEightDeviation(x, y)) < 1e-12, `${x},${y}`);
  }
});
