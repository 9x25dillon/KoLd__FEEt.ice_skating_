// game/contact.ts — the body at the boards: an opt-in contact layer over game/rink.ts, and the record of
// hits the clients draw.
//
// game/rink.ts treats her as a point, so half of her goes into the boards before anything answers. With a
// run started `contact: "soft"` (free skating and pairs only) her body keeps its own radius, the boards give
// a little, a glancing touch scrubs speed along them instead of stopping her, and two pairs partners cannot
// pass through each other. Without it, the physics is game/rink.ts exactly as before.
//
// A soft-contact run is NOT replay-recorded: playback (bridge/engine.mjs) answers the boards with
// game/rink.ts alone, so its ticks would not reproduce. Whether any of this becomes the default is the
// owner's call. Every number here is AUTHORED, not measured.

import type { SkaterState, EdgeEvent } from "../sim/types.ts";
import { FALL, EVENT } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import type { Params } from "../sim/params.ts";
import { RINK, CRASH_SPEED, rinkHit, stoneHit, pushOffBoards } from "./rink.ts";
import type { RinkHit } from "./rink.ts";
import type { Stone } from "./venues.ts";

/** m her centre keeps from the boards' face: about half her shoulders. */
export const BODY_RADIUS = 0.28;
/** Share of the speed into the boards she comes back with: they flex, so less than rink.ts's 0.35. */
export const SOFT_RESTITUTION = 0.18;
/** Coulomb friction between her and the boards, on the impulse across them. */
export const BOARDS_FRICTION = 0.2;
/** A hit whose normal share of her speed is under this is a glance. */
export const GLANCE_SHARE = 0.45;
/** m a tick she is eased out when only resting against them, so nothing snaps. */
export const EASE_OUT = 0.01;
/** Each partner's radius, and the share of the closing speed two bodies give back. */
export const PARTNER_RADIUS = 0.26;
export const PARTNER_RESTITUTION = 0.1;
/** m/s below which a touch is not worth telling the client about. */
export const REPORT_SPEED = 0.45;

/** One hit, for the boards to shake and the snow to fly. The solver never reads it. */
export interface ContactHit {
  readonly kind: "boards" | "stone" | "partner";
  /** m, sim frame: where the surface was met. */
  readonly x: number;
  readonly y: number;
  /** Unit, into the surface. */
  readonly nx: number;
  readonly ny: number;
  /** m/s into it. */
  readonly speed: number;
  readonly glance: boolean;
  readonly fall: boolean;
  readonly tick: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** rink.ts's rounded rectangle, shrunk by the body's radius. */
export function bodyHit(x: number, y: number, radius: number = BODY_RADIUS): RinkHit | null {
  const { minX, maxX, minY, maxY, corner } = RINK;
  const cx = clamp(x, minX + corner, maxX - corner), cy = clamp(y, minY + corner, maxY - corner);
  const dx = x - cx, dy = y - cy;
  const d = Math.hypot(dx, dy), reach = corner - radius;
  if (d <= reach) return null;
  return { nx: dx / d, ny: dy / d, penetration: d - reach };
}

function report(kind: ContactHit["kind"], s: SkaterState, hit: RinkHit, out: number, into: number, fall: boolean): ContactHit {
  const speed = Math.hypot(s.vel.x, s.vel.y);
  return { kind, x: s.pos.x + hit.nx * out, y: s.pos.y + hit.ny * out, nx: hit.nx, ny: hit.ny,
    speed: into, glance: speed > 0 && into / speed < GLANCE_SHARE, fall, tick: s.tick };
}

/**
 * The standard boards' hits, read before rink.ts answers them: nothing is changed. Stones too, since
 * rink.ts answers those the same way.
 */
export function boardsImpact(s: SkaterState, stones: readonly Stone[] = []): ContactHit | null {
  if (s.fallen) return null;
  const boards = rinkHit(s.pos.x, s.pos.y);
  if (boards) {
    const into = s.vel.x * boards.nx + s.vel.y * boards.ny;
    if (into >= REPORT_SPEED) return report("boards", s, boards, 0, into, into > CRASH_SPEED);
  }
  for (const stone of stones) {
    const rock = stoneHit(s.pos.x, s.pos.y, stone);
    if (!rock) continue;
    const into = s.vel.x * rock.nx + s.vel.y * rock.ny;
    if (into >= REPORT_SPEED) return report("stone", s, rock, rock.penetration, into, into > CRASH_SPEED);
  }
  return null;
}

/**
 * The soft boards. Call it before game/rink.ts's resolveRinkCollision: it leaves her inside its narrower
 * sheet, so rink.ts finds no boards hit and answers only the venue's stones. The learner's assist keeps
 * its promise here too: no bounce, no fall, her speed along the boards kept.
 */
export function resolveBodyContact(s: SkaterState, events: EdgeEvent[],
  params: Partial<Pick<Params, "boardsAssistMode" | "boardsUnstickMode">> = {},
  radius: number = BODY_RADIUS): ContactHit | null {
  if (s.fallen) return null;
  const hit = bodyHit(s.pos.x, s.pos.y, radius);
  if (!hit) return null;
  const assist = params.boardsAssistMode === 1, unstick = assist || params.boardsUnstickMode === 1;
  const into = s.vel.x * hit.nx + s.vel.y * hit.ny;
  const push = into > 0 ? hit.penetration : Math.min(hit.penetration, EASE_OUT);
  s.pos.x -= hit.nx * push;
  s.pos.y -= hit.ny * push;
  if (into <= 0) {
    if (unstick) pushOffBoards(s, hit);
    return null;
  }
  const touch = into >= REPORT_SPEED ? report("boards", s, hit, radius, into, !assist && into > CRASH_SPEED) : null;
  const tx = s.vel.x - hit.nx * into, ty = s.vel.y - hit.ny * into;
  const along = Math.hypot(tx, ty);
  const back = assist ? 0 : into * SOFT_RESTITUTION;
  const scrub = assist ? 0 : Math.min(along, BOARDS_FRICTION * into * (1 + SOFT_RESTITUTION));
  const keep = along > 1e-6 ? (along - scrub) / along : 0;
  s.vel.x = tx * keep - hit.nx * back;
  s.vel.y = ty * keep - hit.ny * back;
  if (!assist && into > CRASH_SPEED) {
    s.fallReason = FALL.Collision;
    s.fallen = true;
    s.strokeTime = 0;
    events.push({
      tick: s.tick, type: EVENT.Fall, foot: s.supportFoot,
      prevCode: s.blade[s.supportFoot].code, newCode: FALL.Collision, prevDwell: 0, value: into,
    });
  } else if (unstick) pushOffBoards(s, hit);
  return touch;
}

/**
 * Two partners who are not holding cannot stand in the same place: each moves half the overlap out, and
 * what they were closing with is shared, equal weights. Airborne or fallen bodies are left alone, so
 * throws and lifts are never touched.
 */
export function separatePartners(lead: SkaterState, partner: SkaterState): ContactHit | null {
  if (lead.fallen || partner.fallen) return null;
  if (lead.jump.phase === JUMP_PHASE.Air || partner.jump.phase === JUMP_PHASE.Air) return null;
  const dx = partner.pos.x - lead.pos.x, dy = partner.pos.y - lead.pos.y;
  const d = Math.hypot(dx, dy), reach = 2 * PARTNER_RADIUS;
  if (d >= reach) return null;
  const nx = d > 1e-6 ? dx / d : lead.heading.y, ny = d > 1e-6 ? dy / d : -lead.heading.x;
  const half = (reach - d) / 2;
  lead.pos.x -= nx * half; lead.pos.y -= ny * half;
  partner.pos.x += nx * half; partner.pos.y += ny * half;
  const closing = (lead.vel.x - partner.vel.x) * nx + (lead.vel.y - partner.vel.y) * ny;
  if (closing <= 0) return null;
  const give = closing * (1 + PARTNER_RESTITUTION) / 2;
  lead.vel.x -= nx * give; lead.vel.y -= ny * give;
  partner.vel.x += nx * give; partner.vel.y += ny * give;
  if (closing < REPORT_SPEED) return null;
  return { kind: "partner", x: lead.pos.x + nx * PARTNER_RADIUS, y: lead.pos.y + ny * PARTNER_RADIUS, nx, ny,
    speed: closing, glance: false, fall: false, tick: lead.tick };
}
