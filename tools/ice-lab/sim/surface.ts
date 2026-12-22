// tools/ice-lab/sim/surface.ts — the ground the skater stands on, when it is
// not a level sheet (owner decision D2, 2026-12-21: full surface-frame
// gravity, for the Serac Descent's banked corridor).
//
// A Surface is the height field's gradient, h(x, y) in metres, read at the
// skater's position. step() takes one as an explicit resource, like the ice
// grid. With none passed, or a zero gradient, step reads exactly what it did
// before this file existed. With one, at the local normal
// n = (-hx, -hy, 1) / N, N = sqrt(1 + hx² + hy²):
//
//   gravity's normal part    g / N  (= g cos θ)  replaces g for everything
//                            normal to the ice: load, bite, the lean's
//                            pendulum, the balance controller, the air.
//   gravity's in-plane part  -g (hx, hy) / N  (magnitude g sin θ, downhill)
//                            acts along the travel (speed) AND across it.
//                            Across it, the edge's arc needs that much less
//                            (or more) from the blade; a flat blade has to hold
//                            it or slide.
//
// The lean stays measured from the surface normal, as it always was on a
// level sheet: on a bank β that is the true lean minus β.
//
// The floating rink's tilt (rinkTilt) and the venue relief (rinkRelief) are
// NOT routed through here. They keep their along-travel pull exactly as
// before, so no figure mode moves.

import type { Vec2 } from "./math.ts";

export interface Surface {
  /** The height field's gradient (dh/dx, dh/dy) at a point, dimensionless. */
  gradient(pos: Vec2): Vec2;
}

/** A uniform plane: height rises by gx per metre of x and gy per metre of y. */
export function planeSurface(gx: number, gy: number): Surface {
  return { gradient: () => ({ x: gx, y: gy }) };
}
