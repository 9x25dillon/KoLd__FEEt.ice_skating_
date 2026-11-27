// game/rink.ts — the boards, matching the rounded rectangle scene.ts already
// draws (bible §3.5: collision and environment interaction). Live gameplay
// only, applied to the object the frame renders, never inside sim/'s own
// step(). The recorder captures BEFORE collision, but the changed state feeds
// the NEXT solver tick. Playback must apply the same collision policy between
// ticks; changing it can change future digests. It is not a pose-only overlay.

import type { SkaterState } from "../sim/types.ts";
import { FALL, EVENT } from "../sim/types.ts";
import type { EdgeEvent } from "../sim/types.ts";
import type { Params } from "../sim/params.ts";

/** The rounded rectangle scene.ts's `ctx.roundRect(-28, -10, 56, 56, 9)` draws. */
export interface RinkBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  corner: number;
}
export const RINK: RinkBounds = { minX: -28, maxX: 28, minY: -10, maxY: 46, corner: 9 };

/** m/s of perpendicular impact speed past which a hit is a fall, not a bounce. */
export const CRASH_SPEED = 3.5;
/** Share of the perpendicular impact speed kept, reversed, on a bounce. */
export const RESTITUTION = 0.35;

// ── beginner / tutorial wall repulsion assist tuning (Task 9) ───────────────
/** m: extra inward clearance beyond geometric penetration when pushing an assisted skater off the boards. AUTHORED: 1 mm prevents floating-point re-contact chatter without visibly snapping the skater. */
export const WALL_PUSH_EPS = 1e-3;
/** m/s (velocity impulse per unit mass): tangential slide impulse added along the open wall in assist modes. AUTHORED: 0.25 m/s keeps a perpendicular beginner gliding along the boards instead of stopping dead. */
export const WALL_SLIDE_IMPULSE = 0.25;
/** Dimensionless (0..1): tangential speed retention factor per wall-assist contact. AUTHORED: 0.85 gently damps board-scraping speed and bounds sustained wall-grinding at `0.25 / (1 - 0.85) = 1.67 m/s`. */
export const WALL_DAMPING = 0.85;
/** Maximum iterative Gauss-Seidel contact passes in assist mode for multi-wall corners/seams. AUTHORED: 2 passes resolve orthogonal two-wall seams and 4 adds headroom for curved/acute corner transitions. */
export const WALL_MAX_ITERS = 4;
/** m: corner proximity band within which an adjacent board blocks sliding into the seam, preventing odd/even-tick corner ping-pong. AUTHORED: 0.5 m (~2 s of base slide travel) directs corner slides toward open ice. */
export const WALL_CORNER_PROXIMITY = 0.5;

/** Gameplay mode tags recognized by `resolveRinkCollision`; only `beginner` and `tutorial` enable wall assist. */
export type RinkCollisionMode =
  | "beginner"
  | "tutorial"
  | "arcade"
  | "sim"
  | "simulation"
  | "career"
  | "competitive"
  | "exhibition";

export interface RinkCollisionOptions extends Pick<Params, "boardsSnapInbound"> {
  mode?: RinkCollisionMode;
  rink?: RinkBounds;
}

export function isWallAssistMode(mode: RinkCollisionMode | undefined): boolean {
  return mode === "beginner" || mode === "tutorial";
}

export interface RinkHit { nx: number; ny: number; penetration: number }

/**
 * Outward unit normal and how far past the boundary `x,y` is, or null while
 * still on the ice. The rounded rect is the flat sides' rectangle, inset by
 * the corner radius, read as a signed distance field: clamp the point onto
 * that inset rectangle, and the distance to it minus the radius is the same
 * number whether the nearest boundary is a flat side or a rounded corner.
 */
export function rinkHit(x: number, y: number, rink: RinkBounds = RINK): RinkHit | null {
  const { minX, maxX, minY, maxY, corner } = rink;
  const cx = Math.max(minX + corner, Math.min(maxX - corner, x));
  const cy = Math.max(minY + corner, Math.min(maxY - corner, y));
  const dx = x - cx, dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d <= corner) return null;
  return { nx: dx / d, ny: dy / d, penetration: d - corner };
}

/**
 * Reusable contact query over `rink` (Task 9): returns individual axis-aligned
 * wall contacts on sharp-cornered sheets (`corner <= 0`, exposing simultaneous
 * two-wall corner contacts) and delegates to `rinkHit` on rounded rinks.
 */
export function rinkContacts(x: number, y: number, rink: RinkBounds = RINK): RinkHit[] {
  if (rink.corner <= 0) {
    const out: RinkHit[] = [];
    if (x < rink.minX) out.push({ nx: -1, ny: 0, penetration: rink.minX - x });
    else if (x > rink.maxX) out.push({ nx: 1, ny: 0, penetration: x - rink.maxX });
    if (y < rink.minY) out.push({ nx: 0, ny: -1, penetration: rink.minY - y });
    else if (y > rink.maxY) out.push({ nx: 0, ny: 1, penetration: y - rink.maxY });
    return out;
  }
  const hit = rinkHit(x, y, rink);
  return hit ? [hit] : [];
}

/**
 * Push the skater back inside the boards and answer their velocity into the
 * wall: in `beginner` / `tutorial` modes, cancel inward velocity, push inward
 * by `penetration + WALL_PUSH_EPS`, apply damped tangential slide along the
 * open wall, and resolve multi-wall corners iteratively without falling; in
 * all other modes (`arcade`, `sim`/`simulation`, `career`, or omitted), keep
 * the exact legacy bounce below `CRASH_SPEED` and board-crash fall above it.
 */
export function resolveRinkCollision(s: SkaterState, events: EdgeEvent[],
  options: RinkCollisionOptions = { boardsSnapInbound: 0 }): void {
  if (s.fallen) return;
  const rink = options.rink ?? RINK;

  if (isWallAssistMode(options.mode)) {
    const firstContacts = rinkContacts(s.pos.x, s.pos.y, rink);
    if (firstContacts.length === 0) return;

    const seenNormals: Array<{ nx: number; ny: number }> = [];
    for (let iter = 0; iter < WALL_MAX_ITERS; iter++) {
      const contacts = rinkContacts(s.pos.x, s.pos.y, rink);
      if (contacts.length === 0) break;
      for (const c of contacts) {
        s.pos.x -= c.nx * (c.penetration + WALL_PUSH_EPS);
        s.pos.y -= c.ny * (c.penetration + WALL_PUSH_EPS);
        if (!seenNormals.some(n => Math.abs(n.nx - c.nx) < 1e-6 && Math.abs(n.ny - c.ny) < 1e-6)) {
          seenNormals.push({ nx: c.nx, ny: c.ny });
        }
      }
    }

    const vPre = { x: s.vel.x, y: s.vel.y };
    for (let iter = 0; iter < WALL_MAX_ITERS; iter++) {
      for (const n of seenNormals) {
        const intoWall = s.vel.x * n.nx + s.vel.y * n.ny;
        if (intoWall > 0) {
          s.vel.x -= n.nx * intoWall;
          s.vel.y -= n.ny * intoWall;
        }
      }
    }

    // Include adjacent boards within WALL_CORNER_PROXIMITY when checking whether a slide
    // tangent points into a corner seam, preventing odd/even-tick corner ping-pong.
    const blockingNormals = [...seenNormals];
    const addBlocking = (nx: number, ny: number) => {
      if (!blockingNormals.some(m => Math.abs(m.nx - nx) < 1e-6 && Math.abs(m.ny - ny) < 1e-6)) {
        blockingNormals.push({ nx, ny });
      }
    };
    if (s.pos.x <= rink.minX + WALL_CORNER_PROXIMITY) addBlocking(-1, 0);
    if (s.pos.x >= rink.maxX - WALL_CORNER_PROXIMITY) addBlocking(1, 0);
    if (s.pos.y <= rink.minY + WALL_CORNER_PROXIMITY) addBlocking(0, -1);
    if (s.pos.y >= rink.maxY - WALL_CORNER_PROXIMITY) addBlocking(0, 1);

    if (seenNormals.length === 1 && blockingNormals.length === 1) {
      const n = seenNormals[0];
      const tx = -n.ny, ty = n.nx;
      const vt = vPre.x * tx + vPre.y * ty;
      const ht = s.heading.x * tx + s.heading.y * ty;
      const dirSign = Math.abs(vt) > 1e-6 ? Math.sign(vt) : (Math.abs(ht) > 1e-6 ? Math.sign(ht) : 1);
      const vSlide = vt * WALL_DAMPING + dirSign * WALL_SLIDE_IMPULSE;
      s.vel.x = tx * vSlide;
      s.vel.y = ty * vSlide;
    } else if (seenNormals.length >= 1) {
      let bestTx = 0, bestTy = 0, bestScore = -Infinity;
      for (const n of seenNormals) {
        for (const sgn of [1, -1] as const) {
          const tx = -n.ny * sgn, ty = n.nx * sgn;
          const blocked = blockingNormals.some(m =>
            (Math.abs(m.nx - n.nx) > 1e-6 || Math.abs(m.ny - n.ny) > 1e-6) && tx * m.nx + ty * m.ny > 0.2);
          if (blocked) continue;
          const score = (vPre.x * tx + vPre.y * ty) + 0.01 * (s.heading.x * tx + s.heading.y * ty);
          if (score > bestScore) {
            bestScore = score;
            bestTx = tx;
            bestTy = ty;
          }
        }
      }
      if (bestScore > -Infinity) {
        const vtPos = Math.max(0, vPre.x * bestTx + vPre.y * bestTy);
        const vSlide = vtPos * WALL_DAMPING + WALL_SLIDE_IMPULSE;
        s.vel.x = bestTx * vSlide;
        s.vel.y = bestTy * vSlide;
      }
      for (const n of seenNormals) {
        const intoWall = s.vel.x * n.nx + s.vel.y * n.ny;
        if (intoWall > 0) {
          s.vel.x -= n.nx * intoWall;
          s.vel.y -= n.ny * intoWall;
        }
      }
    }
    return;
  }

  const hit = rinkHit(s.pos.x, s.pos.y, rink);
  if (!hit) return;
  // Positive: still heading further out, along the outward normal.
  const into = s.vel.x * hit.nx + s.vel.y * hit.ny;
  if (into <= 0) {
    // Opt-in prototype: recover position without reflecting inward velocity,
    // adding an event, or changing the existing fallen-skater policy.
    if (options.boardsSnapInbound === 1) {
      s.pos.x -= hit.nx * hit.penetration;
      s.pos.y -= hit.ny * hit.penetration;
    }
    return;
  }
  s.pos.x -= hit.nx * hit.penetration;
  s.pos.y -= hit.ny * hit.penetration;
  s.vel.x -= hit.nx * into * (1 + RESTITUTION);
  s.vel.y -= hit.ny * into * (1 + RESTITUTION);
  if (into > CRASH_SPEED) {
    s.fallReason = FALL.Collision;
    s.fallen = true;
    s.strokeTime = 0;
    events.push({
      tick: s.tick, type: EVENT.Fall, foot: s.supportFoot,
      prevCode: s.blade[s.supportFoot].code, newCode: FALL.Collision, prevDwell: 0, value: into,
    });
  }
}
