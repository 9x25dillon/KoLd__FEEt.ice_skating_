import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  SERAC_EDGE_RESET_BEHIND_M,
  SERAC_EDGE_RESET_PENALTY_S,
  SERAC_EDGE_RESET_SPEED_MPS,
  SERAC_FINISH_DISTANCE_M,
  SERAC_PUSH_SPEED_LIMIT_MPS,
  SeracRace,
  pointAtS,
  projectTrack,
  seracTrack,
} from "../game/serac-race.ts";

const track = seracTrack();

function syntheticTrack() {
  return {
    lut: [
      { s: 0, x: 0, y: 0, hx: 1, hy: 0, widthLeft: 2, widthRight: 2 },
      { s: 250, x: 250, y: 0, hx: 1, hy: 0, widthLeft: 2, widthRight: 2 },
    ],
  };
}

test("Serac reads progress from the locked LUT s values and has a 250 m finish", () => {
  assert.equal(track.lut.at(-1)?.s, SERAC_FINISH_DISTANCE_M);
  for (const distance of [0, 31.73, 125, 237.47, 250]) {
    const point = pointAtS(track, distance);
    const projection = projectTrack(track, point.position);
    assert.ok(
      Math.abs(projection.s - distance) < 0.01,
      `projection at ${distance} m was ${projection.s}`,
    );
  }
});

test("finish time is interpolated between the two samples", () => {
  const race = new SeracRace(syntheticTrack());
  race.start({ pos: { x: 249, y: 0 }, vel: { x: 0, y: 0 } });
  const result = race.step({ pos: { x: 251, y: 0 }, vel: { x: 10, y: 0 } }, 1);
  assert.equal(result.finished, true);
  assert.equal(race.distance, SERAC_FINISH_DISTANCE_M);
  assert.equal(race.finishTime, 0.5);
  assert.equal(race.time, 0.5);
});

test("leaving the corridor resets four metres behind, adds the penalty, and disables ghosts", () => {
  const point = pointAtS(track, 30);
  const race = new SeracRace(track);
  race.start({ pos: point.position, vel: { x: 0, y: 0 } });
  const result = race.step(
    {
      pos: { x: point.position.x, y: point.position.y + 30 },
      vel: { x: 4, y: 0 },
    },
    1,
  );

  assert.ok(result.reset);
  assert.equal(race.resetCount, 1);
  assert.equal(race.ghostable, false);
  assert.equal(race.time, 1 + SERAC_EDGE_RESET_PENALTY_S);
  assert.equal(result.reset?.s, 26);
  assert.ok(
    Math.abs(
      Math.hypot(result.reset!.velocity.x, result.reset!.velocity.y) -
        SERAC_EDGE_RESET_SPEED_MPS,
    ) < 1e-12,
  );
  assert.equal(race.snapshot(4).pushingWorks, true);
  assert.equal(race.snapshot(5).pushingWorks, false);
  assert.equal(SERAC_EDGE_RESET_BEHIND_M, 4);
});

test("a clean finish stays ghostable and the push rule is strict", () => {
  const race = new SeracRace(syntheticTrack());
  race.start({ pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } });
  const before = race.snapshot(0);
  assert.equal(before.pushingWorks, true);
  assert.equal(SERAC_PUSH_SPEED_LIMIT_MPS, 5);
  const result = race.step({ pos: { x: 251, y: 0 }, vel: { x: 5, y: 0 } }, 1);
  assert.equal(result.finished, true);
  assert.equal(race.ghostable, true);
  assert.equal(race.snapshot(5).pushingWorks, false);
});
