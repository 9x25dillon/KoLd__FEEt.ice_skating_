import { strict as assert } from "node:assert";
import { test } from "node:test";
import { GLACIER_GATES, GLACIER_HAZARDS, GLACIER_VENUE, GLACIER_ZONES, glacierZoneAt, GlacierCourse } from "../game/glacier.ts";
import { collisionAhead, rinkHit, STONE_BODY } from "../game/rink.ts";
import { venueById, venueFor } from "../game/venues.ts";
import type { SkaterState } from "../sim/types.ts";

const DT = 1 / 120;
const STONES = venueById(GLACIER_VENUE)!.stones!;

function skater(x: number, y: number, z = 0, vx = 0, vy = 0): SkaterState {
  return { fallen: false, pos: { x, y }, vel: { x: vx, y: vy }, jump: { z } } as unknown as SkaterState;
}

test("the route, its snow markers and its features are on the ice and clear of the icebergs", () => {
  assert.equal(GLACIER_GATES.length, 10);
  assert.equal(GLACIER_GATES.filter(gate => gate.jump).length, 3);
  for (const gate of GLACIER_GATES) {
    for (const side of [-1, 0, 1]) {
      const x = gate.x - Math.sin(gate.angle) * 2.4 * side, y = gate.y + Math.cos(gate.angle) * 2.4 * side;
      assert.equal(rinkHit(x, y), null, `gate at ${gate.x},${gate.y} is off the ice`);
      for (const stone of STONES) {
        assert.ok(Math.hypot(x - stone.x, y - stone.y) > stone.r + STONE_BODY, `gate at ${gate.x},${gate.y} is in an iceberg`);
      }
    }
  }
  // The straight line between gates, which both clients draw, never runs through a berg either.
  GLACIER_GATES.slice(1).forEach((b, i) => {
    const a = GLACIER_GATES[i];
    for (let t = 0; t <= 1; t += 0.05) for (const stone of STONES) {
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      assert.ok(Math.hypot(x - stone.x, y - stone.y) > stone.r + STONE_BODY + 1, `leg ${i + 1} runs at an iceberg`);
    }
  });
});

test("the solid thing on the route is the venue's own iceberg, and every jump gate has something to jump", () => {
  assert.equal(venueFor("glacier").id, GLACIER_VENUE);
  const bergs = GLACIER_HAZARDS.filter(hazard => hazard.kind === "boulder");
  assert.equal(bergs.length, 1);
  assert.ok(STONES.some(stone => stone.x === bergs[0].x && stone.y === bergs[0].y && stone.r === bergs[0].radius));
  for (const gate of GLACIER_GATES.filter(g => g.jump)) {
    assert.ok(GLACIER_HAZARDS.some(h => h.requiresJump && h.x === gate.x && h.y === gate.y), `nothing under the jump at ${gate.x}`);
  }
});

test("normal and airborne gates clear in order", () => {
  const course = new GlacierCourse();
  while (!course.done) {
    const gate = course.target;
    course.sample(skater(gate.x, gate.y, gate.jump ? 0.5 : 0), DT);
  }
  assert.equal(course.cleared, GLACIER_GATES.length);
  assert.equal(course.results.length, GLACIER_GATES.length);
  assert.match(course.title, /Glacier complete/);
});

test("skating through a jump gate moves on without its bonus", () => {
  const course = new GlacierCourse();
  while (!course.target.jump) course.sample(skater(course.target.x, course.target.y), DT);
  const before = course.score, gate = course.target;
  course.sample(skater(gate.x, gate.y), DT);
  assert.equal(course.index, GLACIER_GATES.indexOf(gate) + 1);
  assert.equal(course.cleared, course.index - 1);
  assert.ok(course.score <= before);
});

test("a crevasse is judged where it is crossed: the run-up costs nothing, and a jump from the lip clears it", () => {
  const crevasse = GLACIER_HAZARDS.find(hazard => hazard.kind === "crevasse")!;
  const lip = crevasse.width / 2;
  const jumped = new GlacierCourse();
  // She comes from +x, on the ice until just short of the lip. The draft judged her 1.6 m early.
  for (let x = 4; x > lip + 0.05; x -= 0.05) jumped.sample(skater(crevasse.x + x, crevasse.y), DT);
  assert.equal(jumped.hazardsEncountered, 0);
  for (let x = lip; x > -lip; x -= 0.05) jumped.sample(skater(crevasse.x + x, crevasse.y, 0.1), DT);
  assert.equal(jumped.hazardsEncountered, 1);
  assert.equal(jumped.score, 100);

  const skated = new GlacierCourse();
  skated.sample(skater(crevasse.x, crevasse.y), DT);
  assert.match(skated.message, /clipped/);
  assert.equal(skated.score, 0);
});

test("each surface patch is found where it is drawn, and plain ice is hard", () => {
  assert.deepEqual(GLACIER_ZONES.map(zone => zone.kind), ["hard", "soft", "electric", "hard"]);
  for (const zone of GLACIER_ZONES) assert.equal(glacierZoneAt(zone.x, zone.y), zone);
  assert.equal(glacierZoneAt(0, 0), null);
});

test("the course only watches: a frozen skater can be sampled", () => {
  const s = skater(9, 0.3);
  Object.freeze(s); Object.freeze(s.pos); Object.freeze(s.vel); Object.freeze(s.jump);
  assert.doesNotThrow(() => new GlacierCourse().sample(s, DT));
});

test("the warning looks where she is going, not at what she is beside", () => {
  assert.equal(collisionAhead(skater(24, 18, 0, 5, 0)), "boards");
  assert.equal(collisionAhead(skater(20, 18, 0, 5, 0)), null, "still 1.6 s away");
  assert.equal(collisionAhead(skater(27.8, 10, 0, 0, 5)), null, "along the boards is not into them");
  assert.equal(collisionAhead(skater(24, 18, 0, -5, 0)), null, "leaving them");
  assert.equal(collisionAhead(skater(27.5, 18, 0, 1, 0)), null, "slow enough to step off");
  assert.equal(collisionAhead(skater(24, 18, 0.3, 5, 0)), null, "in the air");
  assert.equal(collisionAhead({ ...skater(24, 18, 0, 5, 0), fallen: true }), null);
  const berg = STONES[2];
  assert.equal(collisionAhead(skater(berg.x - 5, berg.y, 0, 5, 0), STONES), "stone");
  assert.equal(collisionAhead(skater(berg.x - 5, berg.y, 0, 5, 0)), null, "no stones in this venue");
});
