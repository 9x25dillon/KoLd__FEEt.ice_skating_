// Competition tiers in career (owner, 2026-12-16: "comp goes in"): every
// career event names a tier and the competition event it stands for, the
// tier's jump ceiling binds the jump element, and seasons climb the ladder.

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

import {
  CAREER_EVENTS, SEASONS, Choreography, JUMP_TURN,
  eventCompetition, jumpWithinTier, seasonTier, promotionAt,
} from "../game/career.ts";
import type { CareerEvent, ElementId } from "../game/career.ts";
import { loadCompetitionFormats, canAdvanceTier, tierById } from "../game/competition.ts";
import { createState } from "../sim/solver.ts";
import { GAME_PARAMS } from "../game/controls.ts";

const formats = loadCompetitionFormats(
  readFileSync(new URL("../../../data/competition-formats.json", import.meta.url), "utf8"));

test("every career event names a tier, and every competitive one a real track event that runs its segment at that tier", () => {
  for (const e of CAREER_EVENTS) {
    const c = eventCompetition(formats, e);
    assert.ok(c, `${e.id}: tier ${e.tier} is in the data`);
    if (e.exhibition) { assert.equal(c!.trackEvent, null, `${e.id}: an exhibition stands for no competition`); continue; }
    assert.ok(c!.trackEvent, `${e.id}: ${e.trackEvent} is a real track event`);
    assert.ok(c!.trackEvent!.tiers.includes(c!.tier.id), `${e.id}: ${e.trackEvent} runs at ${c!.tier.id}`);
    assert.ok((c!.trackEvent!.segments as readonly string[]).includes(e.segment!), `${e.id}: ${e.trackEvent} has a ${e.segment} segment`);
    assert.ok((c!.trackEvent!.disciplines as readonly string[]).includes(e.discipline!), `${e.id}: ${e.trackEvent} runs ${e.discipline}`);
    if (e.segment === "short") assert.ok(c!.tier.hasShortSegment, `${e.id}: ${c!.tier.id} skates a short program`);
  }
});

test("one tier per season, and a season climbs the ladder or stays at its top (canAdvanceTier)", () => {
  for (const s of SEASONS) {
    const tiers = new Set(CAREER_EVENTS.slice(s.first, s.last + 1).map(e => e.tier));
    assert.equal(tiers.size, 1, `season ${s.season} is skated at one tier`);
  }
  for (let i = 1; i < SEASONS.length; i++) {
    const from = seasonTier(SEASONS[i - 1].season)!, to = seasonTier(SEASONS[i].season)!;
    // Senior is the top rung: season three is skated there too, on the international track.
    assert.ok(canAdvanceTier(formats, from, to) || (from === "senior" && to === "senior"), `season ${SEASONS[i].season}: ${from} -> ${to}`);
  }
});

test("the promotion comes with the first event of a higher season, and nowhere else", () => {
  const promotions = CAREER_EVENTS.map((_, i) => promotionAt(formats, i));
  const at = promotions.map((p, i) => (p ? i : -1)).filter(i => i >= 0);
  assert.deepEqual(at, [SEASONS[1].first]);
  assert.equal(promotions[SEASONS[1].first]!.from.id, "intermediate");
  assert.equal(promotions[SEASONS[1].first]!.to.id, "senior");
});

test("the tier's jump ceiling is the jump's name-number: a triple Axel is a 3, a quad is a 4", () => {
  const intermediate = tierById(formats, "intermediate")!, senior = tierById(formats, "senior")!;
  assert.equal(intermediate.maxJumpRevolutions, 3);
  assert.equal(jumpWithinTier(3, intermediate), true);
  assert.equal(jumpWithinTier(4, intermediate), false);
  assert.equal(jumpWithinTier(4, senior), true);
  assert.equal(jumpWithinTier(9, null), true, "no tier, no ceiling");
});

const state = () => createState(GAME_PARAMS, 4.5);
function jumpProgram(tier: CareerEvent["tier"], withFormats: boolean) {
  const routine: ElementId[] = ["glide", "jump"];
  const event: CareerEvent = { id: "t", title: "T", venue: "T", seconds: 30, routine, tier };
  return new Choreography(event, undefined, undefined, undefined, undefined, undefined, withFormats ? formats : undefined);
}
/** Glide 3 s into the program, then land one clean jump of `revolutions`. */
function landJump(c: Choreography, revolutions: number): void {
  const s = state();
  c.sample(s, false, 3);
  assert.equal(c.index, 1, "the glide counted");
  s.landed.tick = 1; s.landed.height = 0.4; s.landed.turned = revolutions + JUMP_TURN; s.landed.revolutions = revolutions;
  c.sample(s, false, 0.1);
}

test("a quad does not count as the jump element at Intermediate, does at Senior, and nothing binds without the data", () => {
  const inter = jumpProgram("intermediate", true);
  assert.equal(inter.tier?.id, "intermediate");
  landJump(inter, 4);
  assert.equal(inter.complete, false, "above Intermediate's ceiling of 3");

  const triple = jumpProgram("intermediate", true);
  landJump(triple, 3);
  assert.equal(triple.complete, true, "a triple is within it");

  const senior = jumpProgram("senior", true);
  landJump(senior, 4);
  assert.equal(senior.complete, true);

  const noData = jumpProgram("intermediate", false);
  assert.equal(noData.tier, undefined);
  landJump(noData, 4);
  assert.equal(noData.complete, true, "without the formats the old rule holds");
});
