import test from "node:test";
import assert from "node:assert/strict";
import {
  LineRecorder,
  analyzeTrace,
  renderLinePoster,
  themeForVenue,
  POSTER_THEMES,
  DEEP_EDGE_RAD,
} from "../game/poster.ts";
import { createState } from "../sim/solver.ts";
import { PRESETS } from "../sim/params.ts";
import { MOVE } from "../sim/types.ts";
import { JUMP, JUMP_PHASE } from "../sim/jump.ts";

function sampleAt(
  tick: number,
  x: number,
  y: number,
  opts: { lean?: number; speed?: number; airborne?: boolean; fallen?: boolean } = {},
) {
  const airborne = Boolean(opts.airborne);
  const fallen = Boolean(opts.fallen);
  return {
    tick,
    x,
    y,
    speed: opts.speed ?? 4.0,
    lean: opts.lean ?? 0.2,
    airborne,
    fallen,
    left: { x: x - 0.08, y, contact: !airborne && !fallen },
    right: { x: x + 0.08, y, contact: !airborne && !fallen },
  };
}

test("analyzeTrace measures distance, deep-edge share, peak speed, and quadrant balance", () => {
  // Trace across NW (-10, 30), NE (10, 30), SE (10, 5), SW (-10, 5) in 4 m steps.
  const samples = [
    sampleAt(0, -10, 30, { lean: 0.1, speed: 3.0 }),
    sampleAt(6, -6, 30, { lean: DEEP_EDGE_RAD + 0.1, speed: 5.0 }), // 4 m deep NW
    sampleAt(12, 10, 30, { lean: 0.1, speed: 6.0 }), // 16 m shallow NE (skipped >6m jump guard? check!)
  ];
  // Use realistic <= 5 m steps so every step counts.
  const smooth = [
    sampleAt(0, -10, 30, { lean: 0.1, speed: 3.0 }),
    sampleAt(6, -6, 30, { lean: DEEP_EDGE_RAD + 0.1, speed: 5.0 }), // 4 m deep (NW)
    sampleAt(12, -2, 30, { lean: 0.1, speed: 4.0 }), // 4 m shallow (NW)
    sampleAt(18, 2, 30, { lean: DEEP_EDGE_RAD + 0.15, speed: 6.0 }), // 4 m deep (NE)
    sampleAt(24, 2, 26, { lean: 0.1, speed: 4.0 }), // 4 m shallow (NE)
  ];
  assert.ok(samples.length === 3);
  const stats = analyzeTrace(smooth, [{ tick: 18, x: 2, y: 30, kind: "jump", label: "2Lo", clean: true }]);
  assert.ok(Math.abs(stats.totalDistanceM - 16) < 1e-6);
  assert.ok(Math.abs(stats.deepEdgeDistanceM - 8) < 1e-6);
  assert.ok(Math.abs(stats.deepEdgeShare - 0.5) < 1e-6);
  assert.ok(Math.abs(stats.peakSpeedKmh - 21.6) < 1e-6);
  const qSum = stats.quadrants.nw + stats.quadrants.ne + stats.quadrants.sw + stats.quadrants.se;
  assert.ok(Math.abs(qSum - 1) < 1e-6);
  assert.equal(stats.jumpCount, 1);

  const overridden = analyzeTrace(smooth, [], 0.42);
  assert.equal(overridden.coverage, 0.42);
});

test("LineRecorder captures strided samples and exact jump, spin, and fall markers", () => {
  const rec = new LineRecorder(6);
  const s = createState(PRESETS.responsive, 4.5);

  // Step through ticks including a jump landing and a spin completion.
  for (let t = 0; t <= 18; t++) {
    s.tick = t;
    s.pos.x = t * 0.2;
    s.pos.y = 10 + t * 0.1;
    s.blade[0].contact = { x: s.pos.x - 0.08, y: s.pos.y };
    s.blade[1].contact = { x: s.pos.x + 0.08, y: s.pos.y };
    if (t === 5) {
      s.landed = { ...s.landed, tick: 5, kind: JUMP.Axel, revolutions: 1, fall: false, stepOut: false, twoFoot: false };
    }
    if (t === 10) s.move = MOVE.Spin;
    if (t === 14) s.move = MOVE.None;
    rec.sample(s, t === 14 ? 3 : null);
  }

  assert.equal(rec.samples.length, 4, "ticks 0, 6, 12, 18 recorded at stride 6");
  assert.ok(rec.markers.some((m) => m.kind === "jump" && m.label === "1A" && m.clean));
  assert.ok(rec.markers.some((m) => m.kind === "spin" && m.label === "Sp3"));
});

test("renderLinePoster produces valid XML-safe SVG, respects Free Skate score silence, and supports all themes", () => {
  const samples = [
    sampleAt(0, -6, 12, { lean: 0.15, speed: 3.2 }),
    sampleAt(6, -3, 15, { lean: 0.48, speed: 5.1 }),
    sampleAt(12, 0, 18, { lean: 0.48, speed: 5.5, airborne: true }),
    sampleAt(18, 3, 21, { lean: 0.48, speed: 5.4, airborne: true }),
    sampleAt(24, 6, 24, { lean: 0.25, speed: 4.8 }),
  ];
  const markers = [
    { tick: 24, x: 6, y: 24, kind: "jump" as const, label: "2Lz", clean: true },
    { tick: 30, x: 8, y: 20, kind: "spin" as const, label: "Sp4", clean: true },
  ];

  // Free skate must omit numeric scores even if provided.
  const freeSvg = renderLinePoster(samples, markers, {
    title: "Dawn <Session> & Line",
    skaterName: 'A. "Ice" Skater',
    mode: "free",
    totalScore: 88.5,
    tes: 45.2,
    pcs: 43.3,
    theme: "northlight",
  });
  assert.ok(freeSvg.startsWith("<svg "));
  assert.ok(freeSvg.endsWith("</svg>"));
  assert.ok(freeSvg.includes("Dawn &lt;Session&gt; &amp; Line"), "must XML-escape title");
  assert.ok(freeSvg.includes("FREE SKATE"), "free skate banner shown");
  assert.ok(!freeSvg.includes("TOTAL 88.50"), "free skate must stay score-free");

  // Career poster includes full TES/PCS/Total breakdown and medal.
  const careerSvg = renderLinePoster(samples, markers, {
    title: "Nationals Free",
    skaterName: "Elena",
    mode: "career",
    totalScore: 112.45,
    tes: 59.1,
    pcs: 53.35,
    medalLabel: "Gold",
    theme: themeForVenue("championship"),
  });
  assert.ok(careerSvg.includes("TOTAL 112.45"));
  assert.ok(careerSvg.includes("TES 59.10"));
  assert.ok(careerSvg.includes("PCS 53.35"));
  assert.ok(careerSvg.includes("GOLD"));

  // Every theme produces a valid distinct SVG.
  for (const id of Object.keys(POSTER_THEMES) as (keyof typeof POSTER_THEMES)[]) {
    const svg = renderLinePoster(samples, markers, { theme: id });
    assert.ok(svg.includes(POSTER_THEMES[id].bg));
  }
  assert.equal(themeForVenue("gala"), "gala");
  assert.equal(themeForVenue("dawn-practice"), "blueprint");
  assert.equal(themeForVenue("grand-prix"), "northlight");
  assert.equal(themeForVenue("alpine-tarn"), "tarn");
  assert.equal(themeForVenue("frozen-river"), "tarn");
  const tarnSvg = renderLinePoster(samples, markers, {
    venueName: "The Glacial Tarn",
    mode: "free",
    theme: themeForVenue("alpine-tarn"),
    stones: [{ x: -9.5, y: 18, r: 1.5, height: 1.45 }, { x: 9.5, y: 18, r: 1.35, height: 1.2 }],
  });
  assert.ok(tarnSvg.includes(POSTER_THEMES.tarn.sheet));
  assert.equal((tarnSvg.match(/data-stone="true"/g) ?? []).length, 2, "renders each granite erratic on the poster");
  assert.equal(themeForVenue("silicon-bus"), "pcb");
  const pcbSvg = renderLinePoster(samples, markers, {
    venueName: "The Silicon Bus",
    mode: "circuit",
    theme: themeForVenue("silicon-bus"),
    stones: [{ x: -11, y: 18, r: 1.8, height: 1.35 }, { x: 11, y: 18, r: 1.45, height: 2.4 }],
  });
  assert.ok(pcbSvg.includes(POSTER_THEMES.pcb.sheet));
  assert.equal((pcbSvg.match(/data-component="true"/g) ?? []).length, 2, "renders IC pads on PCB poster");
  assert.equal(themeForVenue("obsidian-caldera"), "caldera");
  const calderaSvg = renderLinePoster(samples, markers, {
    venueName: "The Obsidian Caldera",
    mode: "free",
    theme: themeForVenue("obsidian-caldera"),
    stones: [{ x: -10.5, y: 16, r: 1.5, height: 2.4 }, { x: 11.0, y: 20, r: 1.4, height: 2.1 }],
  });
  assert.ok(calderaSvg.includes(POSTER_THEMES.caldera.sheet));
  assert.equal((calderaSvg.match(/data-stone="true"/g) ?? []).length, 2, "renders basalt spires on caldera poster");
  assert.equal(themeForVenue("big-top-circus"), "circus");
  const circusSvg = renderLinePoster(samples, markers, {
    venueName: "The Big Top Circus",
    mode: "free",
    theme: themeForVenue("big-top-circus"),
    stones: [{ x: -11, y: 17, r: 1.45, height: 2.3 }, { x: 11, y: 19, r: 1.45, height: 2.3 }],
  });
  assert.ok(circusSvg.includes(POSTER_THEMES.circus.sheet));
  assert.equal((circusSvg.match(/data-stone="true"/g) ?? []).length, 2, "renders circus pedestals on circus poster");
  assert.equal(themeForVenue("ai-on-ice"), "ai-special");
  const aiSvg = renderLinePoster(samples, markers, {
    venueName: "AI on Ice Special",
    mode: "free",
    theme: themeForVenue("ai-on-ice"),
    stones: [{ x: -10, y: 17, r: 1.4, height: 2.5 }, { x: 10.5, y: 19, r: 1.4, height: 2.5 }],
  });
  assert.ok(aiSvg.includes(POSTER_THEMES["ai-special"].sheet));
  assert.equal((aiSvg.match(/data-stone="true"/g) ?? []).length, 2, "renders AI tensor pylons on AI on Ice poster");
  assert.equal(JUMP_PHASE.Air, 2);
});
