// tools/ice-lab/sim/surface.ts — the ground the skater stands on, when it is
// not a level sheet (owner decisions D2 and D2b, 2026-12-21: full
// surface-frame gravity, and the normal load of curved ice, for the Serac
// Descent's banked corridor).
//
// COORDINATES. The sim's plane is the ice's own surface, unrolled: distances
// and curvatures in it are measured along the ice (intrinsic coordinates). A
// Surface describes how that ice sits in the world at each point:
//
//   gradient(pos)            uphill, with |G| = tan θ, θ the local slope.
//   normalCurvature(pos, d)  1/m: how fast the ice curves out of its own plane
//                            along the unit in-plane direction d. Positive
//                            where it curves up toward the skater (a banked
//                            turn's dish, a valley); negative over a crest.
//
// step() takes one as an explicit resource, like the ice grid. With none
// passed, or a level, flat patch of one (zero gradient AND zero curvature),
// step reads exactly what it did before this file existed. With one, at the
// local normal, N = sqrt(1 + |G|²):
//
//   gravity's normal part    g / N  (= g cos θ)  stands in for g for
//                            everything normal to the ice: load, bite, the
//                            lean's pendulum, the balance controller.
//   gravity's in-plane part  -g G / N  (magnitude g sin θ, downhill) acts
//                            along the travel (speed) AND across it (the
//                            edge's arc needs that much less, or more, from
//                            the blade; a flat blade holds it or slides).
//   the ice's curvature      while a blade is on the ice, v² κn (κn along the
//                            travel) adds to the normal load: the ice pushes
//                            the body round its own curve. A banked turn
//                            followed at horizontal curvature κ on bank β has
//                            κn = κ sin β, so N/m = g cos β + v² κ sin β and
//                            the blade's share F/m = v² κ cos β - g sin β
//                            (the sim's in-plane curvature is κ cos β). Where
//                            g/N + v² κn ≤ 0 the ice falls away faster than
//                            gravity follows: contact is lost, a fall
//                            (FALL.ContactLost).
//   in the air               nothing touches the ice: no curvature term, and
//                            the whole of world g acts, g/N along the normal
//                            (the flight's height is measured from the ice)
//                            and g sin θ in the plane.
//
// There is NO default curvature. A surface must say what its curvature is,
// zero included; step() refuses one that does not, and validateSurface()
// rejects one whose curvature disagrees with its own gradient field (a banked
// turn claiming zero, a sign flipped).
//
// The floating rink's tilt (rinkTilt) and the venue relief (rinkRelief) are
// NOT routed through here. They keep their along-travel pull exactly as
// before (legacy surface debt; moving them is a separate figure-side change),
// so no figure mode moves.

import type { Vec2 } from "./math.ts";
import { sin, cos, tan } from "./math.ts";

// Every transcendental through sim/math.ts (test/boundary.test.ts): a surface is read every tick,
// so it has to be bit-identical in every engine, like the rest of sim/.
const norm = (x: number, y: number): number => Math.sqrt(x * x + y * y);

export interface Surface {
  /** Uphill, |G| = tan of the local slope, dimensionless. */
  gradient(pos: Vec2): Vec2;
  /** 1/m, signed: the ice's curvature out of its plane along unit direction `dir`. Required; zero is a claim, not a default. */
  normalCurvature(pos: Vec2, dir: Vec2): number;
}

/** A uniform plane: it rises tan-slope gx per metre of x and gy per metre of y, and does not curve. */
export function planeSurface(gx: number, gy: number): Surface {
  return { gradient: () => ({ x: gx, y: gy }), normalCurvature: () => 0 };
}

/** The closest a banked turn may be read to its centre, m: no race turn comes within metres of it. */
export const CONE_MIN_RADIUS = 1e-3;

/**
 * A banked turn of constant bank `bank` (rad, positive = the high side
 * outward, leaning into the turn; negative = off-camber) round `center`:
 * a cone, unrolled. At intrinsic radius R the contour is followed at in-plane
 * curvature 1/R, horizontal curvature 1/(R cos β), so along it
 * κn = sin β / (R cos β) = tan β / R (Meusnier); straight up the bank (a
 * straight generator) κn = 0; between, Euler: κn = (tan β / R) (d·t)², t the
 * contour's direction.
 */
export function bankedTurnSurface(center: Vec2, bank: number): Surface {
  const tb = tan(bank);
  // The cone's apex has no direction to slope in: refuse it rather than divide by zero.
  const radius = (q: Vec2): number => {
    const r = norm(q.x - center.x, q.y - center.y);
    if (!(r >= CONE_MIN_RADIUS)) throw new SurfaceRejected(`a banked turn read ${r} m from its centre (under ${CONE_MIN_RADIUS} m)`);
    return r;
  };
  return {
    gradient: q => {
      const dx = q.x - center.x, dy = q.y - center.y, r = radius(q);
      return { x: tb * dx / r, y: tb * dy / r };
    },
    normalCurvature: (q, d) => {
      const dx = q.x - center.x, dy = q.y - center.y, r = radius(q);
      const along = (-dy * d.x + dx * d.y) / r;   // d · (the contour's direction)
      return tb / r * along * along;
    },
  };
}

/** A surface validateSurface() refused; the message says where and by how much. */
export class SurfaceRejected extends Error {
  constructor(message: string) { super(`Surface refused: ${message}`); this.name = "SurfaceRejected"; }
}

/**
 * Checks, at each sample point and four directions, that the surface's stated
 * curvature agrees with its own gradient field: κn(d) against d · ∂G/∂d by a
 * central difference over ±h. That is the curvature to leading order in the
 * slope (within a few per cent at the ≤ 10° the race allows), so it is a guard
 * against a missing, zeroed or sign-flipped curvature, not its definition.
 * Throws SurfaceRejected on the first disagreement.
 */
export function validateSurface(
  surface: Surface, samples: readonly Vec2[], opts: { h?: number; rel?: number; abs?: number } = {},
): void {
  const h = opts.h ?? 0.05, rel = opts.rel ?? 0.05, abs = opts.abs ?? 1e-4;
  if (typeof surface.normalCurvature !== "function") throw new SurfaceRejected("it states no normalCurvature");
  for (const q of samples) {
    for (const a of [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4]) {
      const d = { x: cos(a), y: sin(a) };
      const gp = surface.gradient({ x: q.x + h * d.x, y: q.y + h * d.y });
      const gm = surface.gradient({ x: q.x - h * d.x, y: q.y - h * d.y });
      const fd = (d.x * (gp.x - gm.x) + d.y * (gp.y - gm.y)) / (2 * h);
      const kn = surface.normalCurvature(q, d);
      if (!Number.isFinite(kn)) throw new SurfaceRejected(`curvature ${kn} at (${q.x}, ${q.y})`);
      if (Math.abs(kn - fd) > abs + rel * Math.abs(fd))
        throw new SurfaceRejected(`at (${q.x}, ${q.y}) along ${(a * 180 / Math.PI).toFixed(0)}°: states κn ${kn}, its gradient field gives ${fd}`);
    }
  }
}
