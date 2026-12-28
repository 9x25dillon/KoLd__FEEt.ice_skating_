import { strict as assert } from "node:assert";
import { test } from "node:test";
import { AURORA_GATES, AURORA_REFERENCE_LIBRARY, AuroraCourse, parseAuroraReference, referenceForVideoName } from "../game/aurora.ts";
import type { SkaterState } from "../sim/types.ts";

function skater(x: number, y: number): SkaterState {
  return { fallen: false, pos: { x, y }, vel: { x: 1, y: 0 }, heading: { x: 1, y: 0 }, jump: { z: 0 } } as unknown as SkaterState;
}

test("Aurora Drift stays in the playable rink and has a full star route", () => {
  assert.equal(AURORA_GATES.length, 8);
  for (const gate of AURORA_GATES) {
    assert.ok(gate.x > -28 && gate.x < 28);
    assert.ok(gate.y > -10 && gate.y < 46);
  }
});

test("Aurora reference JSON parses normalized performance keyframes", () => {
  const reference = parseAuroraReference(JSON.stringify({ keyframes: [
    { t: 0, x: 2.5, y: 0, z: 0, heading: 0, lean: .1, arms: .4 },
    { t: 1, x: 3.2, y: .3, z: .8, heading: .4, lean: .6, arms: 1 },
  ] }), "Historic champion");
  assert.equal(reference.name, "Historic champion");
  assert.equal(reference.keyframes.length, 2);
  assert.equal(reference.keyframes[1].z, .8);
});

test("Aurora reference library maps the supplied clips to honest pose passes", () => {
  assert.equal(AURORA_REFERENCE_LIBRARY.length, 2);
  const amber = referenceForVideoName("ref_amber-glenn-triple-loop_CC-BY-4.0.webm");
  const nina = referenceForVideoName("ref_nina-pinzarrone-spins_CC-BY-4.0.webm");
  assert.equal(amber, AURORA_REFERENCE_LIBRARY[0]);
  assert.equal(nina, AURORA_REFERENCE_LIBRARY[1]);
  assert.match(amber?.sourceNote ?? "", /Hand-authored/);
  assert.ok((nina?.keyframes.length ?? 0) >= 4);
  assert.equal(referenceForVideoName("unknown-performance.webm"), null);
});

test("Aurora hologram follows beside the skater and clears star gates", () => {
  const course = new AuroraCourse();
  const first = course.target;
  course.sample(skater(first.x, first.y), 1 / 60);
  assert.equal(course.index, 1);
  assert.equal(course.cleared, 1);
  assert.notEqual(course.companion.x, -3);
  assert.match(course.message, /STAR GATE/);
});
