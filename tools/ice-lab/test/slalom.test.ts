// The plain slalom (app/slalom.ts): §7's Slalom ×5, the edge course's weave
// with no edge names (owner's call, 2026-12-16, Porter Q5).

import { strict as assert } from "node:assert";
import { test } from "node:test";

import { SlalomCourse, slalomLines, PAR_SECONDS, START_SPEED } from "../app/slalom.ts";
import { GATES, GATE_WIDTH, START_SPEED as EDGES_START, EDGE_SEQUENCE, guideY } from "../app/edges.ts";
import { parsePlaytest, BLOCKS } from "../app/playtest.ts";
import { clean } from "../app/card.ts";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { createState } from "../sim/solver.ts";
import { makeCode, FOOT, DIR, EDGE } from "../sim/types.ts";
import type { SkaterState, Foot, Edge } from "../sim/types.ts";

const p = PRESETS.responsive;

function place(s: SkaterState, x: number, y: number, foot: Foot, edge: Edge): void {
  s.pos = { x, y };
  s.supportFoot = foot;
  const b = s.blade[foot];
  b.inContact = true;
  b.contact = { x, y };
  b.code = makeCode(foot, DIR.Forward, edge);
}

/** Skate the course along `yAt` at `speed`, on whatever edge: the slalom does not ask. */
function skate(course: SlalomCourse, s: SkaterState, yAt: (x: number) => number, speed = 5): void {
  const dx = speed * SIM_DT;
  let i = 0;
  for (let x = dx; course.state === "running" && x < GATES[GATES.length - 1].x + 5; x += dx, i++) {
    // Flip foot and edge every few ticks: any edge, either foot, must count.
    const foot = (i % 7 < 3 ? FOOT.Right : FOOT.Left) as Foot;
    place(s, x, yAt(x), foot, i % 5 < 2 ? EDGE.Inside : EDGE.Outside);
    course.sample(s, SIM_DT);
  }
}

test("the slalom is the edge course's weave and start, so it stays the task the steering bot measured", () => {
  assert.equal(START_SPEED, EDGES_START);
  assert.equal(GATES.length, 8);
  assert.ok(PAR_SECONDS > 0);
});

test("weaving the line puts every gate through, on any edge, and scores", () => {
  const s = createState(p, 5), course = new SlalomCourse(s);
  skate(course, s, guideY);
  const r = course.result();
  assert.equal(r.state, "done");
  assert.equal(r.through, GATES.length);
  assert.equal(r.missed, 0);
  assert.equal(r.clean, r.through, "the lab's best record reads `clean`");
  assert.ok(r.score > 60, `score ${r.score}`);
  assert.ok(r.rms < 0.01, `rms ${r.rms}`);
});

test("skating straight down the middle misses the gates the weave puts off-centre", () => {
  const s = createState(p, 5), course = new SlalomCourse(s);
  // Every gate sits WEAVE = 1.5 m off centre with a 2.6 m opening: y = 0 is outside each.
  assert.ok(Math.abs(GATES[0].y) > GATE_WIDTH / 2);
  skate(course, s, () => 0);
  const r = course.result();
  assert.equal(r.state, "done");
  assert.equal(r.through, 0);
  assert.equal(r.missed, GATES.length);
});

test("slower than par costs pace, and the score says so", () => {
  const fast = createState(p, 5), a = new SlalomCourse(fast);
  skate(a, fast, guideY, 5);
  const slow = createState(p, 5), b = new SlalomCourse(slow);
  skate(b, slow, guideY, 2.5);
  assert.ok(a.result().pace > b.result().pace);
  assert.ok(a.result().score > b.result().score);
});

test("a fall ends the run with no score", () => {
  const s = createState(p, 5), course = new SlalomCourse(s);
  place(s, 1, guideY(1), FOOT.Right as Foot, EDGE.Outside);
  course.sample(s, SIM_DT);
  s.fallen = true;
  course.sample(s, SIM_DT);
  assert.equal(course.state, "fell");
  assert.equal(course.result().score, 0);
});

test("the panel never names an edge: a gate is through or missed, nothing more", () => {
  const s = createState(p, 5), course = new SlalomCourse(s);
  const text = (): string => slalomLines(course, null, false).map(([t]) => t).join("\n");
  const names = new Set<string>([...EDGE_SEQUENCE, "inside", "outside"]);
  for (let x = 0.1; course.state === "running" && x < GATES[GATES.length - 1].x + 5; x += 0.1) {
    place(s, x, guideY(x), FOOT.Right as Foot, EDGE.Inside);
    course.sample(s, SIM_DT);
    for (const n of names) assert.ok(!text().includes(n), `panel names "${n}": ${text()}`);
  }
  assert.match(text(), /SCORE/);
});

test("?playtest=1&block=slalom picks the Slalom block", () => {
  assert.ok((BLOCKS as readonly string[]).includes("slalom"));
  assert.equal(parsePlaytest("?playtest=1&block=slalom&tester=t07&session=2").block, "slalom");
  assert.equal(parsePlaytest("?playtest=1&block=edges").block, "free", "the edge course is not a block");
});

test("a /3 card keeps finished slaloms and drops rows with no time", () => {
  const card = clean({
    schema: "edgework-session/3", block: "slalom", metrics: { ticks: 7200 },
    slaloms: [
      { second: 61.2, seconds: 24.9, through: 7, rms: 0.4123456, score: 71, name: "x" },
      { second: 90, through: 3 },
      "nope",
    ],
  }, new Date(0));
  assert.ok(card);
  assert.equal(card!.block, "slalom");
  assert.deepEqual(card!.slaloms, [{ second: 61.2, seconds: 24.9, through: 7, rms: 0.4123, score: 71 }]);
});
