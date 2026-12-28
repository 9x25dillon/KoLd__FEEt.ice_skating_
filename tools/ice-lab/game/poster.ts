export interface LinePoint {
  x: number;
  y: number;
  contact: boolean;
  deep?: boolean;
}

export interface TraceAnalysis {
  coverage: number;
  deepEdge: number;
  points: number;
}

export interface PosterTheme {
  ink: string;
  ice: string;
  accent: string;
  name: string;
}

/** Keeps a lightweight, poster-friendly copy of the blade traces. */
export class LineRecorder {
  lines: LinePoint[][] = [[], []];

  reset(): void {
    this.lines = [[], []];
  }

  capture(lines: readonly (readonly LinePoint[])[]): void {
    this.lines = lines.map(line => line.map(point => ({ ...point })));
  }
}

/** Analyze unique one-metre ice cells and the share of contact points on deep edges. */
export function analyzeTrace(lines: readonly (readonly LinePoint[])[], halfLength: number, halfWidth: number): TraceAnalysis {
  const cells = new Set<string>();
  let points = 0;
  let deepPoints = 0;
  for (const line of lines) {
    for (const point of line) {
      if (!point.contact) continue;
      points++;
      if (point.deep) deepPoints++;
      const cellX = Math.floor(point.x + halfLength);
      const cellY = Math.floor(point.y + halfWidth);
      cells.add(`${cellX}:${cellY}`);
    }
  }
  const rinkCells = Math.max(1, Math.ceil(halfLength * 2) * Math.ceil(halfWidth * 2));
  return {
    coverage: Math.min(100, cells.size / rinkCells * 100),
    deepEdge: points ? deepPoints / points * 100 : 0,
    points,
  };
}

export function themeForVenue(venue: string): PosterTheme {
  const name = venue.toLowerCase();
  if (name.includes("aurora")) return { name: "Aurora Night", ink: "#dffcff", ice: "#10294a", accent: "#8fffe5" };
  if (name.includes("glacier")) return { name: "Glacier", ink: "#12314a", ice: "#e7f7ff", accent: "#168bd0" };
  if (name.includes("career") || name.includes("lesson")) return { name: venue, ink: "#2a2047", ice: "#f3efff", accent: "#9d74d8" };
  return { name: "Quiet Ice", ink: "#25384b", ice: "#f2fbfc", accent: "#5c9fb5" };
}

function pathForLine(line: readonly LinePoint[], halfLength: number, halfWidth: number, size: number): string {
  return line.filter(point => point.contact).map((point, index) => {
    const x = ((point.x + halfLength) / (halfLength * 2) * size).toFixed(1);
    const y = ((halfWidth - point.y) / (halfWidth * 2) * size).toFixed(1);
    return `${index ? "L" : "M"}${x},${y}`;
  }).join(" ");
}

/** Render a self-contained SVG souvenir: no fonts, images, or external URLs. */
export function renderLinePoster(lines: readonly (readonly LinePoint[])[], theme: PosterTheme, halfLength = 28, halfWidth = 18): string {
  const size = 900;
  const paths = lines.map(line => pathForLine(line, halfLength, halfWidth, size)).filter(Boolean);
  const escaped = theme.name.replace(/[&<>\"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;" }[character] ?? character));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escaped} skating line poster"><rect width="${size}" height="${size}" fill="${theme.ice}"/><path d="M0 ${size / 2}H${size}M${size / 2} 0V${size}" stroke="${theme.accent}" stroke-opacity=".12"/><g fill="none" stroke="${theme.accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${paths.map(path => `<path d="${path}"/>`).join("")}</g><text x="48" y="72" fill="${theme.ink}" font-family="system-ui,sans-serif" font-size="30" font-weight="700">${escaped}</text><text x="48" y="108" fill="${theme.ink}" opacity=".65" font-family="system-ui,sans-serif" font-size="15">THE LINE · EDGEWORK</text></svg>`;
}
