// tools/ice-lab/game/poster.ts — Design Bible §09 B v3 ("The Line"):
// end-of-program stylised SVG ice-tracing poster & ice-coverage analytics.
//
// PRESENTATION ONLY. Records blade tracings and element locations during a run and
// renders a deterministic, shareable 1200x1600 SVG poster of the skating line inside
// the exact physical rounded-square rink (game/rink.ts RINK). Never modifies solver
// state, scores, career progression, or replay streams.
//
// Erasable-syntax TypeScript only (Node 24 stripTypeScriptTypes clean, zero dependencies).

import { MOVE } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";
import { JUMP_PHASE, JUMP_CODE } from "../sim/jump.ts";
import { RINK } from "./rink.ts";
import type { Stone } from "./venues.ts";

export type PosterThemeId = "northlight" | "championship" | "gala" | "blueprint" | "tarn" | "pcb" | "aurora" | "caldera" | "circus" | "ai-special";

export interface PosterTheme {
  readonly id: PosterThemeId;
  readonly name: string;
  readonly bg: string;
  readonly sheet: string;
  readonly sheetStroke: string;
  readonly guide: string;
  readonly textPrimary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly leftBlade: string;
  readonly rightBlade: string;
  readonly deepEdge: string;
  readonly airArc: string;
  readonly fallMark: string;
}

export const POSTER_THEMES: Readonly<Record<PosterThemeId, PosterTheme>> = {
  northlight: {
    id: "northlight",
    name: "Northlight Arena",
    bg: "#0b121e",
    sheet: "#111e30",
    sheetStroke: "#4f6d82",
    guide: "#23374d",
    textPrimary: "#e8eff4",
    textMuted: "#8ea8ba",
    accent: "#d9bc84",
    leftBlade: "#7cc5d8",
    rightBlade: "#d8e5ee",
    deepEdge: "#e5c17d",
    airArc: "#f2d699",
    fallMark: "#e0635a",
  },
  championship: {
    id: "championship",
    name: "Nationals Coliseum",
    bg: "#070c18",
    sheet: "#0e192d",
    sheetStroke: "#6384a6",
    guide: "#1d3150",
    textPrimary: "#f0f5fa",
    textMuted: "#9ab3cc",
    accent: "#e2c785",
    leftBlade: "#88c8ff",
    rightBlade: "#e2edf7",
    deepEdge: "#f0c975",
    airArc: "#ffe2a6",
    fallMark: "#e66760",
  },
  gala: {
    id: "gala",
    name: "Exhibition Gala",
    bg: "#08060f",
    sheet: "#131022",
    sheetStroke: "#6d5f94",
    guide: "#271f42",
    textPrimary: "#f3eefc",
    textMuted: "#a89dc4",
    accent: "#f0c77a",
    leftBlade: "#52d8ff",
    rightBlade: "#ff7ab6",
    deepEdge: "#ffd382",
    airArc: "#fff0bf",
    fallMark: "#ff6b6b",
  },
  blueprint: {
    id: "blueprint",
    name: "Archival Print",
    bg: "#f4f0e6",
    sheet: "#fbf9f3",
    sheetStroke: "#243b53",
    guide: "#d9e0e6",
    textPrimary: "#132234",
    textMuted: "#546b80",
    accent: "#a96b2b",
    leftBlade: "#2a6f97",
    rightBlade: "#415a77",
    deepEdge: "#b85d28",
    airArc: "#c47d32",
    fallMark: "#c44536",
  },
  tarn: {
    id: "tarn",
    name: "The Glacial Tarn",
    bg: "#07101c",
    sheet: "#0a1c2a",
    sheetStroke: "#c79a6b",
    guide: "#173447",
    textPrimary: "#f2ece1",
    textMuted: "#98b0be",
    accent: "#e5b67c",
    leftBlade: "#c9e6f0",
    rightBlade: "#f3f7fa",
    deepEdge: "#f5c478",
    airArc: "#ffe2b0",
    fallMark: "#e66f5c",
  },
  pcb: {
    id: "pcb",
    name: "The Silicon Bus",
    bg: "#04110d",
    sheet: "#072017",
    sheetStroke: "#e6b84c",
    guide: "#0e3b2b",
    textPrimary: "#eefcf7",
    textMuted: "#74b8a1",
    accent: "#f2c45a",
    leftBlade: "#3ef2ff",
    rightBlade: "#ffd97d",
    deepEdge: "#6efaff",
    airArc: "#ffe89e",
    fallMark: "#ff5c77",
  },
  aurora: {
    id: "aurora",
    name: "Alaskan Aurora Night",
    bg: "#040a17",
    sheet: "#09182c",
    sheetStroke: "#5bf2c8",
    guide: "#133050",
    textPrimary: "#eef8ff",
    textMuted: "#86b4cc",
    accent: "#5bf2c8",
    leftBlade: "#4affc8",
    rightBlade: "#b49cff",
    deepEdge: "#a8fff0",
    airArc: "#d6c8ff",
    fallMark: "#ff6b8b",
  },
  caldera: {
    id: "caldera",
    name: "The Obsidian Caldera",
    bg: "#0b0a10",
    sheet: "#14121b",
    sheetStroke: "#e07840",
    guide: "#2b2434",
    textPrimary: "#f4eee9",
    textMuted: "#a89994",
    accent: "#ff7a36",
    leftBlade: "#d8ebff",
    rightBlade: "#ff9d5c",
    deepEdge: "#ffc066",
    airArc: "#ff6b3d",
    fallMark: "#ff425e",
  },
  circus: {
    id: "circus",
    name: "The Big Top Circus",
    bg: "#1c090e",
    sheet: "#291018",
    sheetStroke: "#f4c553",
    guide: "#4c1d28",
    textPrimary: "#fdf4e3",
    textMuted: "#d4b092",
    accent: "#f4c553",
    leftBlade: "#ffe7a8",
    rightBlade: "#ff5964",
    deepEdge: "#ffd452",
    airArc: "#4fe0f5",
    fallMark: "#ff3b5c",
  },
  "ai-special": {
    id: "ai-special",
    name: "AI on Ice Special",
    bg: "#06081a",
    sheet: "#0c112b",
    sheetStroke: "#38f0ff",
    guide: "#1c2654",
    textPrimary: "#eef8ff",
    textMuted: "#8ea8e0",
    accent: "#b45cff",
    leftBlade: "#38f0ff",
    rightBlade: "#d284ff",
    deepEdge: "#ffd166",
    airArc: "#6efaff",
    fallMark: "#ff4d7d",
  },
};

export interface BladePoint {
  x: number;
  y: number;
  contact: boolean;
}

export interface LineSample {
  tick: number;
  x: number;
  y: number;
  speed: number;
  lean: number;
  airborne: boolean;
  fallen: boolean;
  left: BladePoint;
  right: BladePoint;
}

export type PosterMarkerKind = "jump" | "spin" | "fall";

export interface PosterMarker {
  tick: number;
  x: number;
  y: number;
  kind: PosterMarkerKind;
  label: string;
  clean: boolean;
}

export interface LineCoverage {
  totalDistanceM: number;
  deepEdgeDistanceM: number;
  deepEdgeShare: number;
  peakSpeedKmh: number;
  /** Share of rink cells visited (0..1). */
  coverage: number;
  /** Fractional share of travel across the four rink quadrants (sums to 1 when distance > 0). */
  quadrants: { nw: number; ne: number; sw: number; se: number };
  jumpCount: number;
  spinCount: number;
  fallCount: number;
}

export interface PosterMetadata {
  title?: string;
  skaterName?: string;
  venueName?: string;
  mode?: string;
  durationSeconds?: number;
  /** Optional score lines; omitted automatically in Free Skate per practice-ice rule. */
  tes?: number | null;
  pcs?: number | null;
  totalScore?: number | null;
  medalLabel?: string;
  /** Optional IceGrid.coverage() override (0..1) if already computed by the host. */
  iceCoverage?: number | null;
  theme?: PosterThemeId;
  /** Optional physical obstacles/boulders/components (Venue.stones) plotted onto the sheet. */
  stones?: readonly Stone[];
}

/** 20 deg in radians: threshold above which a carved edge shines as a deep edge on the poster. */
export const DEEP_EDGE_RAD = 0.35;

/** Default rink theme mapping so each venue gets a harmonious print palette. */
export function themeForVenue(venueId: string): PosterThemeId {
  if (venueId === "championship") return "championship";
  if (venueId === "gala") return "gala";
  if (venueId === "dawn-practice") return "blueprint";
  if (venueId === "alpine-tarn" || venueId === "frozen-river" || venueId === "glacier-fjord") return "tarn";
  if (venueId === "aurora-lake") return "aurora";
  if (venueId === "silicon-bus") return "pcb";
  if (venueId === "obsidian-caldera") return "caldera";
  if (venueId === "big-top-circus") return "circus";
  if (venueId === "ai-on-ice") return "ai-special";
  return "northlight";
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(1) : "0.0";
}

/**
 * Lightweight per-run blade-line & element recorder for "The Line" poster.
 * Samples at every `stride` ticks (default 6 ticks = 20 Hz at 120 Hz sim) and caps total
 * samples so even a 4-minute senior free skate stays compact (< 5000 points).
 */
export class LineRecorder {
  readonly samples: LineSample[] = [];
  readonly markers: PosterMarker[] = [];
  private readonly stride: number;
  private readonly maxSamples: number;
  private lastLandingTick: number;
  private wasSpinning = false;
  private wasFallen = false;

  constructor(stride = 6, maxSamples = 6000, startLandingTick = -1) {
    this.stride = Math.max(1, stride);
    this.maxSamples = Math.max(64, maxSamples);
    this.lastLandingTick = startLandingTick;
  }

  sample(
    s: Pick<SkaterState, "tick" | "pos" | "vel" | "lean" | "blade" | "jump" | "move" | "fallen" | "landed">,
    spinLevel?: number | null,
  ): void {
    const airborne = s.jump.phase === JUMP_PHASE.Air;
    const speed = Math.hypot(s.vel.x, s.vel.y);

    // Record key element pins at exact ticks regardless of sampling stride.
    if (s.landed.tick > this.lastLandingTick) {
      this.lastLandingTick = s.landed.tick;
      const code = JUMP_CODE[s.landed.kind] ?? "J";
      const revs = s.landed.revolutions > 0 ? `${s.landed.revolutions}${code}` : code;
      this.markers.push({
        tick: s.landed.tick,
        x: s.pos.x,
        y: s.pos.y,
        kind: "jump",
        label: revs,
        clean: !s.landed.fall && !s.landed.stepOut && !s.landed.twoFoot,
      });
    }

    if (s.fallen && !this.wasFallen) {
      this.markers.push({
        tick: s.tick,
        x: s.pos.x,
        y: s.pos.y,
        kind: "fall",
        label: "Fall",
        clean: false,
      });
    }
    this.wasFallen = s.fallen;

    const spinning = s.move === MOVE.Spin;
    if (!spinning && this.wasSpinning) {
      const lvl = typeof spinLevel === "number" && spinLevel >= 0 ? (spinLevel === 0 ? "SpB" : `Sp${spinLevel}`) : "Sp";
      this.markers.push({
        tick: s.tick,
        x: s.pos.x,
        y: s.pos.y,
        kind: "spin",
        label: lvl,
        clean: true,
      });
    }
    this.wasSpinning = spinning;

    if (s.tick % this.stride !== 0 && this.samples.length > 0) return;
    if (this.samples.length >= this.maxSamples) return;

    const b0 = s.blade[0];
    const b1 = s.blade[1];
    this.samples.push({
      tick: s.tick,
      x: s.pos.x,
      y: s.pos.y,
      speed,
      lean: s.lean,
      airborne,
      fallen: s.fallen,
      left: { x: b0.contact.x, y: b0.contact.y, contact: Boolean(b0.inContact && !airborne && !s.fallen) },
      right: { x: b1.contact.x, y: b1.contact.y, contact: Boolean(b1.inContact && !airborne && !s.fallen) },
    });
  }
}

/**
 * Compute Composition-relevant ice coverage, distance, deep-edge share, and quadrant balance
 * directly from recorded blade samples (Design Bible §2.7 & §09 B v3).
 */
export function analyzeTrace(
  samples: readonly LineSample[],
  markers: readonly PosterMarker[] = [],
  iceCoverageOverride?: number | null,
): LineCoverage {
  let totalDistanceM = 0;
  let deepEdgeDistanceM = 0;
  let peakSpeedMs = 0;
  const q = { nw: 0, ne: 0, sw: 0, se: 0 };

  const midX = (RINK.minX + RINK.maxX) * 0.5;
  const midY = (RINK.minY + RINK.maxY) * 0.5;

  // Coarse 2 m x 2 m coverage grid for trace-only coverage fallback when IceGrid isn't passed.
  const cellM = 2.0;
  const cols = Math.ceil((RINK.maxX - RINK.minX) / cellM);
  const rows = Math.ceil((RINK.maxY - RINK.minY) / cellM);
  const visited = new Set<number>();

  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.speed > peakSpeedMs) peakSpeedMs = cur.speed;
    const gx = Math.floor((cur.x - RINK.minX) / cellM);
    const gy = Math.floor((cur.y - RINK.minY) / cellM);
    if (gx >= 0 && gx < cols && gy >= 0 && gy < rows) visited.add(gy * cols + gx);

    if (i === 0) continue;
    const prev = samples[i - 1];
    const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    // Ignore teleport jumps (e.g., lesson reset).
    if (d > 6.0) continue;
    totalDistanceM += d;
    if (!cur.airborne && !cur.fallen && Math.abs(cur.lean) >= DEEP_EDGE_RAD) {
      deepEdgeDistanceM += d;
    }
    const isEast = cur.x >= midX;
    const isNorth = cur.y >= midY;
    if (isNorth && !isEast) q.nw += d;
    else if (isNorth && isEast) q.ne += d;
    else if (!isNorth && !isEast) q.sw += d;
    else q.se += d;
  }

  const qSum = q.nw + q.ne + q.sw + q.se;
  const quadrants =
    qSum > 0
      ? { nw: q.nw / qSum, ne: q.ne / qSum, sw: q.sw / qSum, se: q.se / qSum }
      : { nw: 0, ne: 0, sw: 0, se: 0 };

  const gridTotal = Math.max(1, cols * rows);
  const fallbackCoverage = Math.min(1, visited.size / gridTotal);
  const coverage =
    typeof iceCoverageOverride === "number" && Number.isFinite(iceCoverageOverride)
      ? Math.max(0, Math.min(1, iceCoverageOverride))
      : fallbackCoverage;

  let jumpCount = 0;
  let spinCount = 0;
  let fallCount = 0;
  for (const m of markers) {
    if (m.kind === "jump") jumpCount++;
    else if (m.kind === "spin") spinCount++;
    else if (m.kind === "fall") fallCount++;
  }

  return {
    totalDistanceM,
    deepEdgeDistanceM,
    deepEdgeShare: totalDistanceM > 0 ? deepEdgeDistanceM / totalDistanceM : 0,
    peakSpeedKmh: peakSpeedMs * 3.6,
    coverage,
    quadrants,
    jumpCount,
    spinCount,
    fallCount,
  };
}

/**
 * Render a 1200x1600 stylised vector SVG poster of the skating line ("The Line").
 * Pure, deterministic, XML-safe, zero external dependencies.
 */
export function renderLinePoster(
  samples: readonly LineSample[],
  markers: readonly PosterMarker[] = [],
  meta: PosterMetadata = {},
): string {
  const themeId: PosterThemeId = meta.theme ?? "northlight";
  const t = POSTER_THEMES[themeId] ?? POSTER_THEMES.northlight;
  const stats = analyzeTrace(samples, markers, meta.iceCoverage);

  const W = 1200;
  const H = 1600;

  // Map physical RINK (-28..28, -10..46) cleanly into a centred 980x980 frame.
  const rinkSpanX = RINK.maxX - RINK.minX;
  const rinkSpanY = RINK.maxY - RINK.minY;
  const frameSize = 980;
  const scale = frameSize / Math.max(rinkSpanX, rinkSpanY);
  const originX = (W - rinkSpanX * scale) * 0.5;
  const originY = 170;

  const sx = (x: number) => originX + (x - RINK.minX) * scale;
  // Flip Y so +Y (north end of the sheet) sits at the top of the poster, matching broadcast.gd.
  const sy = (y: number) => originY + (RINK.maxY - y) * scale;

  // Build SVG path polylines for left blade, right blade, deep carved edges, and airborne jump arcs.
  const leftPaths: string[] = [];
  const rightPaths: string[] = [];
  const deepPaths: string[] = [];
  const airPaths: string[] = [];

  const pushSeg = (target: string[], x0: number, y0: number, x1: number, y1: number) => {
    target.push(`M${fmt(sx(x0))},${fmt(sy(y0))}L${fmt(sx(x1))},${fmt(sy(y1))}`);
  };

  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 6.0) continue;

    if (a.airborne && b.airborne) {
      pushSeg(airPaths, a.x, a.y, b.x, b.y);
      continue;
    }

    const deep = Math.abs(b.lean) >= DEEP_EDGE_RAD && !b.fallen;
    if (a.left.contact && b.left.contact) {
      pushSeg(deep ? deepPaths : leftPaths, a.left.x, a.left.y, b.left.x, b.left.y);
    }
    if (a.right.contact && b.right.contact) {
      pushSeg(deep ? deepPaths : rightPaths, a.right.x, a.right.y, b.right.x, b.right.y);
    }
  }

  // Subtle resurfacer lanes across indoor sheets; omitted on natural tarn/river ice.
  const lanes: string[] = [];
  if (themeId !== "tarn") {
    for (let lx = RINK.minX + 7; lx < RINK.maxX; lx += 7) {
      lanes.push(
        `<line x1="${fmt(sx(lx))}" y1="${fmt(originY + 24)}" x2="${fmt(sx(lx))}" y2="${fmt(originY + rinkSpanY * scale - 24)}" stroke="${t.guide}" stroke-width="1" opacity="0.45"/>`,
      );
    }
  }

  // Optional venue stones (granite erratics on natural ice, IC pads on PCB).
  const stoneSvg: string[] = [];
  if (meta.stones?.length) {
    for (const stone of meta.stones) {
      const cx = fmt(sx(stone.x));
      const cy = fmt(sy(stone.y));
      const rPx = stone.r * scale;
      if (themeId === "pcb") {
        const half = fmt(rPx);
        const full = fmt(rPx * 2);
        stoneSvg.push(
          `<g data-component="true" transform="translate(${cx},${cy})">` +
            `<rect x="-${half}" y="-${half}" width="${full}" height="${full}" rx="4" fill="${t.bg}" stroke="${t.accent}" stroke-width="2.2"/>` +
            `<circle cx="-${fmt(rPx * 0.55)}" cy="-${fmt(rPx * 0.55)}" r="3.5" fill="${t.leftBlade}"/>` +
            `</g>`,
        );
      } else {
        const haloPx = fmt(rPx * 1.45);
        const bodyPx = fmt(rPx);
        const innerPx = fmt(rPx * 0.72);
        stoneSvg.push(
          `<g data-stone="true" transform="translate(${cx},${cy})">` +
            `<circle r="${haloPx}" fill="none" stroke="${t.leftBlade}" stroke-width="1.1" stroke-dasharray="3 4" opacity="0.4"/>` +
            `<circle r="${bodyPx}" fill="${t.bg}" stroke="${t.sheetStroke}" stroke-width="2" opacity="0.92"/>` +
            `<circle r="${innerPx}" fill="${t.guide}" opacity="0.65"/>` +
            `</g>`,
        );
      }
    }
  }

  // Element markers (jumps, spins, falls) — cap visual labels to 20 so the print stays uncluttered.
  const markerSvg: string[] = [];
  const shownMarkers = markers.slice(0, 20);
  for (const m of shownMarkers) {
    const mx = fmt(sx(m.x));
    const my = fmt(sy(m.y));
    const label = escapeXml(m.label);
    if (m.kind === "fall") {
      markerSvg.push(
        `<g transform="translate(${mx},${my})">` +
          `<circle r="9" fill="${t.sheet}" stroke="${t.fallMark}" stroke-width="2.2"/>` +
          `<path d="M-4,-4L4,4M4,-4L-4,4" stroke="${t.fallMark}" stroke-width="2"/>` +
          `</g>`,
      );
    } else if (m.kind === "jump") {
      const col = m.clean ? t.accent : t.textMuted;
      markerSvg.push(
        `<g transform="translate(${mx},${my})">` +
          `<circle r="11" fill="${t.sheet}" stroke="${col}" stroke-width="2.2"/>` +
          `<circle r="3.5" fill="${col}"/>` +
          `<text x="15" y="4" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="${col}">${label}</text>` +
          `</g>`,
      );
    } else {
      markerSvg.push(
        `<g transform="translate(${mx},${my})">` +
          `<circle r="10" fill="none" stroke="${t.leftBlade}" stroke-width="1.8" stroke-dasharray="3 2"/>` +
          `<circle r="2.8" fill="${t.leftBlade}"/>` +
          `<text x="14" y="4" font-family="system-ui, sans-serif" font-size="12" fill="${t.leftBlade}">${label}</text>` +
          `</g>`,
      );
    }
  }

  const title = escapeXml((meta.title ?? "The Line").trim() || "The Line");
  const skater = escapeXml((meta.skaterName ?? "Edgework Skater").trim() || "Edgework Skater");
  const venue = escapeXml((meta.venueName ?? t.name).trim() || t.name);
  const isFreeSkate = (meta.mode ?? "").toLowerCase() === "free";

  const showScore =
    !isFreeSkate &&
    typeof meta.totalScore === "number" &&
    Number.isFinite(meta.totalScore);

  const scoreLine = showScore
    ? `TOTAL ${(meta.totalScore as number).toFixed(2)}` +
      (typeof meta.tes === "number" ? `   ·   TES ${meta.tes.toFixed(2)}` : "") +
      (typeof meta.pcs === "number" ? `   ·   PCS ${meta.pcs.toFixed(2)}` : "") +
      (meta.medalLabel ? `   ·   ${escapeXml(meta.medalLabel.toUpperCase())}` : "")
    : isFreeSkate
      ? "FREE SKATE   ·   PRACTICE ICE"
      : `${escapeXml((meta.mode ?? "SESSION").toUpperCase())}   ·   ${stats.jumpCount} JUMPS   ·   ${stats.spinCount} SPINS`;

  const coveragePct = Math.round(stats.coverage * 100);
  const deepPct = Math.round(stats.deepEdgeShare * 100);
  const distText = `${stats.totalDistanceM.toFixed(0)} m`;
  const peakText = `${stats.peakSpeedKmh.toFixed(1)} km/h`;

  const midX = fmt(sx((RINK.minX + RINK.maxX) * 0.5));
  const midY = fmt(sy((RINK.minY + RINK.maxY) * 0.5));
  const cornerPx = fmt(RINK.corner * scale);
  const sheetW = fmt(rinkSpanX * scale);
  const sheetH = fmt(rinkSpanY * scale);

  // Quadrant balance mini-bars (NW / NE / SW / SE).
  const qRows = [
    { name: "NW", val: stats.quadrants.nw, x: 110 },
    { name: "NE", val: stats.quadrants.ne, x: 250 },
    { name: "SW", val: stats.quadrants.sw, x: 390 },
    { name: "SE", val: stats.quadrants.se, x: 530 },
  ];
  const quadSvg = qRows
    .map((q) => {
      const pct = Math.round(q.val * 100);
      const barW = Math.max(2, Math.round(q.val * 100));
      return (
        `<text x="${q.x}" y="1430" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1.5" fill="${t.textMuted}">${q.name} ${pct}%</text>` +
        `<rect x="${q.x}" y="1440" width="100" height="4" rx="2" fill="${t.guide}"/>` +
        `<rect x="${q.x}" y="1440" width="${barW}" height="4" rx="2" fill="${t.accent}"/>`
      );
    })
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${title} — ${skater}">`,
    `<rect width="${W}" height="${H}" fill="${t.bg}"/>`,
    // Header typography
    `<text x="110" y="84" font-family="system-ui, sans-serif" font-size="14" font-weight="600" letter-spacing="4" fill="${t.accent}">EDGEWORK   ·   THE LINE</text>`,
    `<text x="110" y="128" font-family="Georgia, serif" font-size="36" fill="${t.textPrimary}">${title}</text>`,
    `<text x="1090" y="84" text-anchor="end" font-family="system-ui, sans-serif" font-size="14" letter-spacing="2" fill="${t.textMuted}">${venue.toUpperCase()}</text>`,
    `<text x="1090" y="124" text-anchor="end" font-family="system-ui, sans-serif" font-size="20" fill="${t.textPrimary}">${skater}</text>`,
    // Physical rounded-square sheet
    `<rect x="${fmt(originX)}" y="${fmt(originY)}" width="${sheetW}" height="${sheetH}" rx="${cornerPx}" ry="${cornerPx}" fill="${t.sheet}" stroke="${t.sheetStroke}" stroke-width="2.5"/>`,
    ...lanes,
    // Centre ice crosshairs
    `<line x1="${fmt(originX + 40)}" y1="${midY}" x2="${fmt(originX + rinkSpanX * scale - 40)}" y2="${midY}" stroke="${t.guide}" stroke-width="1.2" stroke-dasharray="6 6"/>`,
    `<line x1="${midX}" y1="${fmt(originY + 40)}" x2="${midX}" y2="${fmt(originY + rinkSpanY * scale - 40)}" stroke="${t.guide}" stroke-width="1.2" stroke-dasharray="6 6"/>`,
    `<circle cx="${midX}" cy="${midY}" r="74" fill="none" stroke="${t.guide}" stroke-width="1.2"/>`,
    ...stoneSvg,
    // Blade tracings (left, right, deep edges, airborne jump arcs)
    leftPaths.length ? `<path d="${leftPaths.join("")}" fill="none" stroke="${t.leftBlade}" stroke-width="1.6" stroke-linecap="round" opacity="0.72"/>` : "",
    rightPaths.length ? `<path d="${rightPaths.join("")}" fill="none" stroke="${t.rightBlade}" stroke-width="1.6" stroke-linecap="round" opacity="0.72"/>` : "",
    deepPaths.length ? `<path d="${deepPaths.join("")}" fill="none" stroke="${t.deepEdge}" stroke-width="2.8" stroke-linecap="round" opacity="0.95"/>` : "",
    airPaths.length ? `<path d="${airPaths.join("")}" fill="none" stroke="${t.airArc}" stroke-width="2.0" stroke-dasharray="5 5" opacity="0.85"/>` : "",
    // Element pins
    ...markerSvg,
    // Legend & stats footer
    `<line x1="110" y1="1204" x2="1090" y2="1204" stroke="${t.guide}" stroke-width="1.5"/>`,
    `<text x="110" y="1244" font-family="system-ui, sans-serif" font-size="14" font-weight="600" letter-spacing="2" fill="${t.accent}">${scoreLine}</text>`,
    // Metric cards
    `<text x="110" y="1302" font-family="system-ui, sans-serif" font-size="12" letter-spacing="2" fill="${t.textMuted}">DISTANCE</text>`,
    `<text x="110" y="1340" font-family="Georgia, serif" font-size="30" fill="${t.textPrimary}">${distText}</text>`,
    `<text x="360" y="1302" font-family="system-ui, sans-serif" font-size="12" letter-spacing="2" fill="${t.textMuted}">DEEP EDGE</text>`,
    `<text x="360" y="1340" font-family="Georgia, serif" font-size="30" fill="${t.deepEdge}">${deepPct}%</text>`,
    `<text x="610" y="1302" font-family="system-ui, sans-serif" font-size="12" letter-spacing="2" fill="${t.textMuted}">ICE COVERAGE</text>`,
    `<text x="610" y="1340" font-family="Georgia, serif" font-size="30" fill="${t.textPrimary}">${coveragePct}%</text>`,
    `<text x="860" y="1302" font-family="system-ui, sans-serif" font-size="12" letter-spacing="2" fill="${t.textMuted}">PEAK SPEED</text>`,
    `<text x="860" y="1340" font-family="Georgia, serif" font-size="30" fill="${t.textPrimary}">${peakText}</text>`,
    // Quadrant balance & legend
    `<text x="110" y="1402" font-family="system-ui, sans-serif" font-size="11" letter-spacing="2" fill="${t.textMuted}">SHEET BALANCE</text>`,
    quadSvg,
    `<g transform="translate(740,1414)">` +
      `<line x1="0" y1="0" x2="24" y2="0" stroke="${t.leftBlade}" stroke-width="2.2"/>` +
      `<text x="32" y="4" font-family="system-ui, sans-serif" font-size="12" fill="${t.textMuted}">Left blade</text>` +
      `<line x1="130" y1="0" x2="154" y2="0" stroke="${t.rightBlade}" stroke-width="2.2"/>` +
      `<text x="162" y="4" font-family="system-ui, sans-serif" font-size="12" fill="${t.textMuted}">Right blade</text>` +
      `<line x1="0" y1="24" x2="24" y2="24" stroke="${t.deepEdge}" stroke-width="3"/>` +
      `<text x="32" y="28" font-family="system-ui, sans-serif" font-size="12" fill="${t.textMuted}">Deep edge (≥20°)</text>` +
      `<line x1="168" y1="24" x2="192" y2="24" stroke="${t.airArc}" stroke-width="2" stroke-dasharray="4 4"/>` +
      `<text x="200" y="28" font-family="system-ui, sans-serif" font-size="12" fill="${t.textMuted}">Airborne</text>` +
      `</g>`,
    // Closing tagline
    `<line x1="110" y1="1508" x2="1090" y2="1508" stroke="${t.guide}" stroke-width="1"/>`,
    `<text x="110" y="1546" font-family="Georgia, serif" font-style="italic" font-size="16" fill="${t.textMuted}">The ice remembers every line.</text>`,
    `<text x="1090" y="1546" text-anchor="end" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1.5" fill="${t.textMuted}">${samples.length} TRACE SAMPLES</text>`,
    `</svg>`,
  ]
    .filter(Boolean)
    .join("\n");
}
