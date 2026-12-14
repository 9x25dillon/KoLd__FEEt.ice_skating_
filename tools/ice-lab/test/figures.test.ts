import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SCHOOL_FIGURES, FigureTracker, circleRadialError, figureById } from "../game/figures.ts";
import { RINK } from "../game/rink.ts";
import { createState } from "../sim/solver.ts";
import { PRESETS } from "../sim/params.ts";

test("all compulsory school figures sit cleanly inside RINK with positive radii and valid loop proportions", () => {
  assert.equal(SCHOOL_FIGURES.length, 3);
  assert.equal(new Set(SCHOOL_FIGURES.map(f => f.id)).size, SCHOOL_FIGURES.length);
  for (const fig of SCHOOL_FIGURES) {
    assert.ok(fig.circles.length >= 2, fig.id);
    for (const c of fig.circles) {
      assert.ok(c.r > 1, `${fig.id} circle radius`);
      assert.ok(c.x - c.r > RINK.minX + 4 && c.x + c.r < RINK.maxX - 4, `${fig.id} x inside boards`);
      assert.ok(c.y - c.r > RINK.minY + 4 && c.y + c.r < RINK.maxY - 4, `${fig.id} y inside boards`);
    }
  }
  const loopFig = figureById("loop-circle")!;
  const [outer, inner] = loopFig.circles;
  assert.equal(outer.kind, "lobe");
  assert.equal(inner.kind, "loop");
  // Classic school-figure loop ratio: inner loop diameter ~ 1/3 of primary circle diameter.
  assert.ok(inner.r / outer.r > 0.25 && inner.r / outer.r < 0.42);
});

test("FigureTracker rewards accurate alternating-edge figure-8 tracing and completes at high score", () => {
  const fig = figureById("figure8")!;
  const tracker = new FigureTracker(fig);
  const s = createState(PRESETS.responsive, 3.5);

  // Trace first circle CCW around (-6, 18), r = 6.
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    s.pos = { x: -6 + Math.cos(a) * 6, y: 18 + Math.sin(a) * 6 };
    s.vel = { x: -Math.sin(a) * 3.5, y: Math.cos(a) * 3.5 };
    tracker.sample(s);
    if (tracker.circleIndex === 1) break; // closed: the rest of the lap belongs to no lobe
  }
  assert.equal(tracker.circleIndex, 1, "completed first lobe");

  // Trace second circle CW (opposite edge!) around (+6, 18), r = 6.
  for (let i = 0; i <= 120; i++) {
    const a = Math.PI - (i / 120) * Math.PI * 2;
    s.pos = { x: 6 + Math.cos(a) * 6, y: 18 + Math.sin(a) * 6 };
    s.vel = { x: Math.sin(a) * 3.5, y: -Math.cos(a) * 3.5 };
    tracker.sample(s);
  }
  const m = tracker.metrics();
  assert.equal(m.completed, true);
  assert.ok(m.meanErrorM < 0.05, `mean error ${m.meanErrorM}`);
  assert.ok(m.score >= 95, `expected high tracing score, got ${m.score}`);
  assert.equal(circleRadialError(0, 18, fig.circles[0]), 0);
});
