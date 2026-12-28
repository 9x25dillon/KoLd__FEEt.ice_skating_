import { strict as assert } from "node:assert";
import { test } from "node:test";
import { GLACIER_GATES, GLACIER_HAZARDS, GLACIER_ZONES, glacierZoneAt, GlacierCourse } from "../game/glacier.ts";
import type { SkaterState } from "../sim/types.ts";

function skater(x: number, y: number, z = 0): SkaterState {
  return { fallen: false, pos: { x, y }, jump: { z } } as unknown as SkaterState;
}

test("glacier route stays inside the rink and has jump shelves", () => {
  assert.equal(GLACIER_GATES.length, 10);
  assert.ok(GLACIER_GATES.some(gate => gate.jump));
  assert.ok(GLACIER_GATES.filter(gate => gate.jump).length >= 3);
  for (const gate of GLACIER_GATES) {
    assert.ok(gate.x > -28 && gate.x < 28);
    assert.ok(gate.y > -10 && gate.y < 46);
  }
  assert.notDeepEqual(GLACIER_GATES[0], GLACIER_GATES.at(-1));
});

test("glacier course clears normal and airborne gates in order", () => {
  const course = new GlacierCourse();
  const first = course.target;
  course.sample(skater(first.x, first.y), 1 / 60);
  assert.equal(course.index, 1);
  assert.equal(course.cleared, 1);

  while (!course.done) {
    const gate = course.target;
    course.sample(skater(gate.x, gate.y, gate.jump ? 0.5 : 0), 1 / 60);
  }
  assert.equal(course.index, GLACIER_GATES.length);
  assert.equal(course.cleared, GLACIER_GATES.length);
  assert.equal(course.results.length, GLACIER_GATES.length);
  assert.match(course.title, /Glacier complete/);
});

test("missing an ice shelf advances without awarding its jump bonus", () => {
  const course = new GlacierCourse();
  while (!course.target.jump) course.sample(skater(course.target.x, course.target.y), 1 / 60);
  const before = course.score;
  const gate = course.target;
  course.sample(skater(gate.x, gate.y), 1 / 60);
  assert.equal(course.index, GLACIER_GATES.findIndex(candidate => candidate === gate) + 1);
  assert.equal(course.cleared, course.index - 1);
  assert.equal(course.score, before);
});

test("glacier teaches three surface types with readable hazards", () => {
  assert.deepEqual(GLACIER_ZONES.map(zone => zone.kind), ["hard", "soft", "electric", "hard"]);
  assert.ok(GLACIER_HAZARDS.some(hazard => hazard.kind === "crack"));
  assert.ok(GLACIER_HAZARDS.some(hazard => hazard.kind === "crevasse" && hazard.requiresJump));
  assert.ok(GLACIER_HAZARDS.some(hazard => hazard.kind === "ledge"));
  assert.ok(GLACIER_HAZARDS.some(hazard => hazard.kind === "boulder"));
  assert.equal(glacierZoneAt(6, 16)?.label, "SOFT ICE");
  assert.equal(glacierZoneAt(11, 28)?.label, "ELECTRIC BLUE ICE");
});

test("crevasses coach a jump and award a clean airborne clear", () => {
  const missed = new GlacierCourse();
  const crevasse = GLACIER_HAZARDS.find(hazard => hazard.kind === "crevasse")!;
  missed.sample(skater(crevasse.x, crevasse.y), 1 / 60);
  assert.equal(missed.hazardsEncountered, 1);
  assert.match(missed.message, /clipped/);
  assert.equal(missed.score, 0);

  const cleared = new GlacierCourse();
  cleared.sample(skater(crevasse.x, crevasse.y, 0.5), 1 / 60);
  assert.equal(cleared.hazardsEncountered, 1);
  assert.match(cleared.message, /CLEARED/);
  assert.equal(cleared.score, 100);
});
