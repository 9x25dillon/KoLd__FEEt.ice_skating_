// game/padcourse.ts — one short course per controller configuration, and the
// words a career uses for each element on the pad in the player's hands.
//
// game/tutorial.ts teaches skating: balance, edges, stops, the air. These teach
// the instrument. Each setup puts the same body under very different hands, so
// each course walks only what is distinctive about its own mapping, in the same
// order the Tutorial keeps: stability on the ice first, the air last.
//
// The rules are the Tutorial's and it runs them: every pass condition reads only
// solver state, and test/padcourse.test.ts plays every step through the setup's
// real mapping, on every feet layout it depends on. Nothing here touches the
// skater, the input or the physics.

import { MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import type { SkaterState } from "../sim/types.ts";
import { STEPS, LOOP_STEP, armsWay, insideEdges, EDGE_SPEED, settled, speed, backward, onIce, skidding, wrap } from "./tutorial.ts";
import type { HowContext, TutorialStep } from "./tutorial.ts";
import { STONE_BODY } from "./rink.ts";
import { circleRadialError, figureById } from "./figures.ts";
import { BUTTON_NAMES, PADDLE_BUTTONS, PADDLE_POSITIONS, bindingLabel, paddleLayer } from "./full-controls.ts";
import type { ControllerProfile, PaddleAction } from "./full-controls.ts";
import type { Setup } from "./setups.ts";
import type { ElementId } from "./career.ts";
import { jumpTurnFor } from "./career.ts";

/** The words' context for a setup on a controller profile. */
export function howContext(setup: Setup | null, profile: ControllerProfile, screen = false): HowContext {
  const layer = setup === "experimental" || setup === "simulation" ? paddleLayer(profile, setup) : null;
  return {
    setup, push: bindingLabel(profile, "push"), three: bindingLabel(profile, "three"),
    modifier: BUTTON_NAMES[profile.modifier], feet: profile.feet ?? "dpad", screen,
    paddle: (action: PaddleAction) => {
      const b = layer && PADDLE_BUTTONS.find(x => layer[x] === action);
      return b ? `${PADDLE_POSITIONS[b]} paddle` : null;
    },
  };
}

const exp = (c: HowContext) => c.setup === "experimental" || c.setup === "diggate";
const both = (c: HowContext) => c.setup === "simulation" || exp(c);
const from = (id: string, patch: Partial<TutorialStep> = {}): TutorialStep => ({ ...STEPS.find(x => x.id === id)!, ...patch });

// ── measured thresholds ─────────────────────────────────────────────────────

/** rad of trunk twist that is the arms swinging: X / B reach 0.57, a third of a stick about 0.2 (measured). */
export const ARMS_TWIST = 0.15;
/** Share of the load that is standing on a foot. */
const ON_FOOT = 0.9;
/** rad between the blades' tilts when one stick moves alone: 0.09 at 0.6 (measured). */
export const SPLIT_TILT = 0.05;
/** rad of each foot's toe-in that reads as toes in: the three layouts reach 0.40-0.60 (measured). */
export const TOES_IN = 0.3;
/** rad either way that reads as straight again. */
export const FEET_STRAIGHT = 0.1;
/** rad between the feet that is both turned one way: a half-second nudge reaches about 1.0 (measured). */
export const FEET_TURNED = 0.3;
/** rad of the free leg's swing that reads as a lift (freeLegMode). */
export const FREE_SWING = 0.2;

const feet = (s: SkaterState) => s.footAngle ?? [0, 0];

// ── the steps these courses add ─────────────────────────────────────────────

const armsStep: TutorialStep = {
  id: "arms", stage: "balance", title: "Your arms turn your shoulders", hold: 0.75,
  prose: "Arms carry the shoulders, and the shoulders try to carry the rest of you. Feel it gently, gliding straight: a hard twist held too long will take your feet.",
  how: c => exp(c)
    ? "Hold B: the weight goes right and the arms swing right. Let it settle, then let go."
    : c.setup === "simulation"
      ? `Hold ${c.modifier} and ease the right stick a third of the way to one side. Hold it a moment, then let both go.`
      : "Ease the right stick a third of the way to one side. Hold it a moment, then let go.",
  keys: () => "Keyboard: C opens the arms.",
  trust: "That pull is yours to spend. It is where a jump's turn starts.",
  check: s => settled(s) && Math.abs(s.twist ?? 0) >= ARMS_TWIST && speed(s) >= 0.8,
};

const weightStep: TutorialStep = {
  id: "weight", stage: "balance", title: "One foot, then the other", hold: 0.5,
  prose: "Everything in skating is decided by which foot holds you. Stand on one, feel the other go light, then cross over.",
  how: c => exp(c)
    ? "Hold X for a second: the left foot. Then hold B: the right. Each one swings the arms that way too."
    : "Press LB: the left foot, and it stays. Press RB: the right. Press both to share the weight again.",
  keys: () => "Keyboard: Q, then E.",
  trust: "Your weight goes where you send it, and it stays there.",
  check: (s, m) => {
    if (!settled(s) || speed(s) < EDGE_SPEED) return false;
    if (s.blade[0].weight >= ON_FOOT) m.sides |= 1;
    if (s.blade[1].weight >= ON_FOOT) m.sides |= 2;
    return m.sides === 3;
  },
};

const oneBladeStep: TutorialStep = {
  id: "oneblade", stage: "edges", title: "Each stick is one blade", hold: 1.5,
  prose: "You have two blades and they do not have to agree. Tip only one, and feel how little it asks of you.",
  how: () => "Move only the left stick a little past halfway, and leave the right alone: only the left blade tips. Hold it, then let go.",
  keys: () => "Keyboard: hold D alone (the arrows are the other blade).",
  trust: "Two blades, two sticks. Most of what you will ever do comes from here.",
  check: s => settled(s) && Math.abs(s.blade[0].tilt - s.blade[1].tilt) >= SPLIT_TILT,
};

function toesHow(c: HowContext): string {
  const down = exp(c) ? "X + B" : "both bumpers";
  const hold = exp(c) ? "LB" : c.modifier;
  if (c.feet === "stickY") return `Press ${down} for both feet. Your feet are on the sticks' up and down: pull both sticks down for toes in, then let them go and they straighten.`;
  if (c.feet === "modifier") return `Press ${down} for both feet. Hold ${hold} and pull the left stick down for a second: toes in. Then, still holding ${hold}, push it up until they are straight.`;
  return `Press ${down} for both feet. Hold ${hold} + D-pad ← for a second: toes in. Let go, then tap D-pad ↑: they straighten.`;
}
const feetStep: TutorialStep = {
  id: "feet", stage: "scrape", title: "Your feet turn in your hips", hold: 0.5,
  prose: "Your feet do not have to point the way you are going. Turn them in and straighten them, gently, and you have the start of every stop you will make.",
  how: toesHow,
  keys: () => "Keyboard: hold - for toes in, then \\ to straighten.",
  trust: "Toes in, toes straight. Every stop you make starts with that.",
  available: setup => setup === "simulation" || setup === "experimental" || setup === "diggate",
  check: (s, m) => {
    const [l, r] = feet(s);
    if (l <= -TOES_IN && r <= -TOES_IN) m.armed = true;
    return m.armed && !s.fallen && Math.abs(l) < FEET_STRAIGHT && Math.abs(r) < FEET_STRAIGHT;
  },
};

const strokeStep: TutorialStep = {
  id: "stroke", stage: "balance", title: "Your thumb can push too", hold: 1,
  prose: "A push can start in your hand as well as your leg. Sweep the blade's stick from the heel to the toe, and that leg drives. Clean sweeps push hardest.",
  how: () => "Press B for the right foot. Pull the right stick down, then sweep it straight up in one quick move: you push. Then the left stick, for the other foot. Two sweeps, then glide 1 s.",
  trust: "Trigger or thumb: both are the leg. Together they add.",
  check: (s, m) => {
    const stroking = s.strokeTime > 0;
    if (stroking && !m.stroking) m.pushes++;
    m.stroking = stroking;
    return m.pushes >= 2 && !stroking && settled(s) && speed(s) >= EDGE_SPEED;
  },
};

const moveStep = (id: string, title: string, move: number, prose: string, trust: string, how: TutorialStep["how"], hold = 1): TutorialStep => ({
  id, stage: "edges", title, hold, prose, trust, how,
  check: s => !s.fallen && s.move === move,
});
const spiralStep = moveStep("spiral", "A long line on one foot", MOVE.Spiral,
  "Hold your edge and reach. A spiral asks nothing but that you stay over the foot you chose.",
  "Long and quiet. Balance has a look to it.",
  c => exp(c)
    ? "On a gentle curve, hold RB + Y for a second or two. Let go to come out."
    : `On a gentle curve, hold ${c.modifier} + Y for a second or two. Let go to come out.`);
const twizzleStep = moveStep("twizzle", "Turn on the move", MOVE.Twizzle,
  "A twizzle turns you over and over while you keep travelling. The speed it spends is the speed you brought.",
  "Round and still moving. You can always go again.",
  c => exp(c) ? "On a gentle curve, hold LB + Y for a moment." : "On a gentle curve, hold X for a moment.", 0.5);
const spinStep = moveStep("spinhold", "Stay in one place, turning", MOVE.Spin,
  "A spin is your edge wound up into a point. Come in on a curve and let it tighten: speed goes in, turning comes out.",
  "All that speed, and you stayed exactly where you were.",
  () => "On a curve, hold Y and keep holding. Let go to come out.");

// The career's program elements as lessons (2026-11-23): the trust course teaches skating and these
// courses each pad, but nothing walked an event's own elements. The words are elementHow's, so a
// lesson says exactly what the event will, and each check is the career's own (game/career.ts
// Choreography.sample), so passing here is passing there. The closing pose is not one: the career
// reads it from the pad mapping (`cantilever`), and a lesson's check reads only solver state.
const crossoverStep: TutorialStep = {
  id: "crossover", stage: "travel", title: "Cross over on the curve", hold: 0.25,
  prose: "On a curve you don't push straight back: you push under yourself, and the outside foot crosses over. Every program asks for it, and it's how speed is built where the ice bends.",
  how: c => `${elementHow("crossover", c)} Two crossovers.`,
  trust: "Speed out of a curve. That's the engine of every program.",
  check: (s, m) => {
    // Choreography's crossover: on the ice, at 2 m/s or more, a stroke flagged as a crossover. Counted as it starts.
    const crossing = s.jump.phase === JUMP_PHASE.None && speed(s) >= 2 && s.crossover && s.strokeTime > 0;
    if (crossing && !m.stroking) m.pushes++;
    m.stroking = crossing;
    return m.pushes >= 2 && !s.fallen && speed(s) >= 2;
  },
};
const jumpStep: TutorialStep = {
  id: "programjump", stage: "air", title: "Half a turn, landed", hold: 0.1, ghost: "loop",
  prose: "An event's jump counts from half a turn in the air, landed on one clean edge with no fall and no step-out. Take off from a curve, let the arms carry the turn, and catch it on soft knees.",
  how: c => elementHow("jump", c),
  trust: "That's a jump a judge will count.",
  // Choreography's jump: a landing after the step began, clean, at least 5 cm high and jumpTurnFor(legs)
  // turned. (The career adds rust to the bar; a lesson has none.) Unlike the trust course's "Turn in the air",
  // no glide after: the event judges the landing, and its words are what Blade Explorer and Full
  // Repertoire are measured to land (test/padcourse.test.ts ELEMENT_PADS.jump).
  check: (s, m) => {
    if (m.landedBase === null) m.landedBase = s.landed.tick;
    // The legs on the ice before take-off, as the career reads them (Choreography.groundLegs).
    if (s.landed.tick !== m.landedBase) {
      const L = s.landed;
      m.landedBase = L.tick;
      m.landed = !L.fall && !L.stepOut && L.height > 0.05 && Math.abs(L.turned) >= jumpTurnFor(m.legs);
    } else if (s.jump.phase === JUMP_PHASE.None && !s.fallen) m.legs = s.legs ?? 1;
    return m.landed && !s.fallen;
  },
};
const spinFullStep: TutorialStep = {
  id: "spinfull", stage: "edges", title: "One full turn, standing", hold: 0.1,
  prose: "A program's spin is judged from the first full rotation. Come in with speed on an edge, let the curve wind into a point, and stay over the blade until you've gone all the way round.",
  how: c => elementHow("spin", c),
  trust: "Round once, and still standing. Now you can add more.",
  // Choreography's spin: a full rotation (2π) swept inside one spin.
  check: s => !s.fallen && s.move === MOVE.Spin && s.spin.swept >= Math.PI * 2,
};

const paddleName = (c: HowContext, a: PaddleAction) => c.paddle?.(a) ?? "paddle";
const paddleFeet: TutorialStep = {
  id: "paddlefeet", stage: "scrape", title: "Your feet, without your thumbs", hold: 0.5,
  prose: "This is what the paddles are for. Your thumbs stay on the blades, and your feet turn underneath them.",
  how: c => `${exp(c) ? "X + B" : "Both bumpers"} for both feet. Hold the ${paddleName(c, "feetClockwise")} for half a second, D-pad ↑ to straighten; then the same with the ${paddleName(c, "feetAnticlockwise")}. Keep your thumbs where they are.`,
  trust: "Feet on your fingers, edges on your thumbs. Now a stop can do both at once.",
  check: (s, m) => {
    const [l, r] = feet(s);
    if (r - l >= FEET_TURNED) m.sides |= 1;
    if (l - r >= FEET_TURNED) m.sides |= 2;
    return m.sides === 3 && !s.fallen;
  },
};
const paddleFreeLeg: TutorialStep = {
  id: "paddleleg", stage: "edges", title: "Your free leg, at a touch", hold: 0.25,
  prose: "Stand on one foot and the other is free. Its paddle swings it straight away, with no trigger to confuse with a push.",
  how: c => `Hold B to stand on your right foot, then hold the ${paddleName(c, "freeLegLeft")} for a moment: your left leg swings forward. Let go and it rests.`,
  trust: "Your free leg is weight you can throw. It's part of every turn you make.",
  available: setup => setup === "experimental",
  check: s => settled(s) && Math.abs(s.freeSwing ?? 0) >= FREE_SWING,
};
const paddleWeight: TutorialStep = {
  ...weightStep, id: "paddleweight",
  how: c => `Press the ${paddleName(c, "weightLeft")}: the left foot. Press the ${paddleName(c, "weightRight")}: the right. Your thumbs never leave the blades.`,
  available: setup => setup === "simulation",
};

// ── The Glacial Tarn (alpine-tarn) natural-ice training stages ───────────────
// Five pure-observer stages laid out around the three granite erratics in game/venues.ts
// ("alpine-tarn"), guided by frozen methane bubble rings beneath the clear black ice.

const TARN_WEST = { x: -9.5, y: 18, r: 1.5 };
const TARN_EAST = { x: 9.5, y: 18, r: 1.35 };
const TARN_NORTH = { x: 0, y: 36.5, r: 1.2 };
const TARN_WAIST = { x: 0, y: 18, r: 3.0 };
const TARN_CHECK = { x: 0, y: 30.5, r: 3.5 };
const TARN_SPIN = { x: 0, y: 28, r: 3.2 };
const TARN_ORBIT_SWEEP = 1.5 * Math.PI;
const TARN_EIGHT_SWEEP = 1.35 * Math.PI;
const TARN_ORBIT_LEASH = 12;

const steerTarn = (c: HowContext) => both(c) ? "both sticks a little to one side" : "the left stick a little to one side";
const pushTarn = (c: HowContext) => exp(c) ? "snap LT and RT in turn to push" : `tap ${c.push} to push`;
const stopTarn = (c: HowContext) => both(c)
  ? (exp(c) ? `press X + B, turn toes in, and ease both sticks ${insideEdges(c)} to snowplow` : `press both bumpers, turn toes in, and ease both sticks ${insideEdges(c)} to snowplow`)
  : "hold LT to brake";

const tarnGlideStep: TutorialStep = {
  id: "tarn_glide", stage: "balance", title: "Read the Black Ice", hold: 0.25,
  prose: "Black alpine glass over deep water. Stand tall, carry your speed across the clear sheet, and meet the bubble waist between the two granite erratics.",
  how: c => `Carry at least 3 m/s upright into the central methane bubble ring between the stones: ${pushTarn(c)}, and steer gently with ${steerTarn(c)}.`,
  keys: c => both(c) ? "Keyboard: Space pushes; D and → (or A and ←) steer gently to the central bubble ring." : "Keyboard: Space pushes; D or A steers gently to the central bubble ring.",
  trust: "You read the glass. Now let the edge wrap the granite.",
  place: () => [{ x: TARN_WAIST.x, y: TARN_WAIST.y, r: TARN_WAIST.r, kind: "bubble" }],
  check: s => settled(s) && Math.abs(s.lean) < 0.35 && speed(s) >= 3.0
    && Math.hypot(s.pos.x - TARN_WAIST.x, s.pos.y - TARN_WAIST.y) <= TARN_WAIST.r,
};

const tarnOrbitStep: TutorialStep = {
  id: "tarn_orbit", stage: "edges", title: "Orbit the West Stone", hold: 0.25,
  prose: "Keep the West Stone inside your curve and carve three quarters of the way round it on a quiet, skid-free edge.",
  how: c => `Hold ${steerTarn(c)} to carve cleanly 270° around the West Stone without skidding; ${pushTarn(c)} if you slow.`,
  keys: c => both(c) ? "Keyboard: hold D and → (or A and ←) to orbit the West Stone without skidding." : "Keyboard: hold D (or A) to orbit the West Stone without skidding.",
  trust: "Clean glass, one quiet arc. The granite never hurried you.",
  place: () => [{ x: TARN_WEST.x, y: TARN_WEST.y, r: 4.5, kind: "bubble" }],
  check: (s, m) => {
    const dx = s.pos.x - TARN_WEST.x, dy = s.pos.y - TARN_WEST.y;
    if (Math.hypot(dx, dy) > TARN_ORBIT_LEASH) { m.swept = 0; m.bearing = null; return false; }
    const b = Math.atan2(dy, dx);
    if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
    m.bearing = b;
    return Math.abs(m.swept) >= TARN_ORBIT_SWEEP && settled(s) && !skidding(s);
  },
};

const tarnEightStep: TutorialStep = {
  id: "tarn_eight", stage: "travel", title: "The Natural Eight", hold: 0.25,
  prose: "Link both erratics in a figure-eight: carve round the West Stone, roll onto the opposite edge through the waist, and wrap the East Stone.",
  how: c => `Carve round the West Stone, glide through the central waist while flipping ${steerTarn(c)} to the opposite edge, then wrap the East Stone.`,
  keys: c => both(c) ? "Keyboard: carve round the West Stone, cross the waist, and hold the opposite pair round the East Stone." : "Keyboard: carve round the West Stone, cross the waist, and hold the opposite key round the East Stone.",
  trust: "An eight etched white across black glass. Both edges belong to you.",
  place: () => [
    { x: TARN_WEST.x, y: TARN_WEST.y, r: 4.5, kind: "bubble" },
    { x: TARN_EAST.x, y: TARN_EAST.y, r: 4.5, kind: "bubble" },
  ],
  check: (s, m) => {
    if (m.reached === 0) {
      const dx = s.pos.x - TARN_WEST.x, dy = s.pos.y - TARN_WEST.y;
      if (Math.hypot(dx, dy) > TARN_ORBIT_LEASH) { m.swept = 0; m.bearing = null; return false; }
      const b = Math.atan2(dy, dx);
      if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
      m.bearing = b;
      if (Math.abs(m.swept) >= TARN_EIGHT_SWEEP && settled(s)) {
        m.sides = m.swept > 0 ? 1 : 2;
        m.reached = 1;
        m.swept = 0;
        m.bearing = null;
      }
      return false;
    }
    if (Math.abs(s.pos.x) <= 4.5 && Math.abs(s.pos.y - TARN_WAIST.y) <= 9.0) m.armed = true;
    const dx = s.pos.x - TARN_EAST.x, dy = s.pos.y - TARN_EAST.y;
    if (Math.hypot(dx, dy) > TARN_ORBIT_LEASH) { m.swept = 0; m.bearing = null; return false; }
    const b = Math.atan2(dy, dx);
    if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
    m.bearing = b;
    const flipped = (m.sides === 1 && m.swept < 0) || (m.sides === 2 && m.swept > 0);
    return m.armed && flipped && Math.abs(m.swept) >= TARN_EIGHT_SWEEP && settled(s) && !skidding(s);
  },
};

const tarnCheckStep: TutorialStep = {
  id: "tarn_check", stage: "scrape", title: "Check Before the Rock", hold: 0.5,
  prose: "Drive north at speed toward the North Shelter Rock, then spend that speed cleanly inside the bubble ring—either a three-turn into a backward glide or a controlled stop before granite.",
  how: c => `Build at least 3.8 m/s heading north toward the North Shelter Rock, then inside its bubble ring tap ${exp(c) ? "A" : c.three} on a curve to turn backward, or ${stopTarn(c)} under 1.2 m/s without touching the rock.`,
  keys: c => both(c) ? "Keyboard: drive north above 3.8 m/s; inside the bubble ring tap B on a curve to turn backward, or plow under 1.2 m/s." : "Keyboard: drive north above 3.8 m/s; inside the bubble ring tap B on a curve to turn backward, or hold X to brake under 1.2 m/s.",
  trust: "Checked cleanly before the granite. Speed only counts when you can spend it.",
  place: () => [{ x: TARN_CHECK.x, y: TARN_CHECK.y, r: TARN_CHECK.r, kind: "bubble" }],
  check: (s, m) => {
    const clearOfRock = Math.hypot(s.pos.x - TARN_NORTH.x, s.pos.y - TARN_NORTH.y) > TARN_NORTH.r + STONE_BODY + 0.05;
    if (!clearOfRock) { m.armed = false; m.scraped = false; return false; }
    if (speed(s) >= 3.8 && s.vel.y >= 1.5 && onIce(s)) m.armed = true;
    const inZone = Math.hypot(s.pos.x - TARN_CHECK.x, s.pos.y - TARN_CHECK.y) <= TARN_CHECK.r;
    if (m.armed && inZone) m.scraped = true;
    if (!m.armed || !m.scraped || s.fallen) return false;
    const turnedBack = settled(s) && backward(s) && speed(s) >= 1.0;
    const stoppedClean = onIce(s) && s.jump.phase === JUMP_PHASE.None && speed(s) < 1.2 && inZone;
    return turnedBack || stoppedClean;
  },
};

const tarnSpinStep: TutorialStep = {
  id: "tarn_spin", stage: "edges", title: "Still Water Spin", hold: 0.1,
  prose: "Drop into the deep-water bubble ring south of the shelter rock and wind your curve into a centred full rotation without drifting out.",
  how: c => `Carve into the bubble ring with ${steerTarn(c)}, then hold Y to hold a centred 360° spin inside the ring.`,
  keys: () => "Keyboard: curve into the bubble ring and hold R for a full centred spin.",
  trust: "Still water beneath you, turning on one point. The tarn is yours.",
  place: () => [{ x: TARN_SPIN.x, y: TARN_SPIN.y, r: TARN_SPIN.r, kind: "bubble" }],
  check: s => !s.fallen && s.move === MOVE.Spin && s.spin.swept >= Math.PI * 2
    && Math.hypot(s.pos.x - TARN_SPIN.x, s.pos.y - TARN_SPIN.y) <= TARN_SPIN.r,
};

// ── Compulsory School Figures ("Patch Ice", game/figures.ts) ────────────────
// Three classic compulsory-figure drills on quiet dawn practice ice: single circle,
// alternating-edge figure eight, and the classic 1:3 loop circle.

const FIG_EIGHT = figureById("figure8")!;
const FIG_LOOP = figureById("loop-circle")!;
const FIG_BAND = 2.6;

const figCircleStep: TutorialStep = {
  id: "fig_circle", stage: "edges", title: "Patch Ice: First Circle", hold: 0.25,
  prose: "Compulsory figures begin with one true circle. Hold a steady lean along the etched 6 m arc and bring your blade back to where the curve began.",
  how: c => `Hold ${steerTarn(c)} cleanly along the 6 m circle without skidding until you trace a full loop; ${pushTarn(c)} if your speed fades.`,
  keys: c => both(c) ? "Keyboard: hold D and → (or A and ←) steadily around the 6 m etched circle." : "Keyboard: hold D (or A) steadily around the 6 m etched circle.",
  trust: "One clean circle etched true. That is patch ice.",
  place: () => [{ x: FIG_EIGHT.circles[0].x, y: FIG_EIGHT.circles[0].y, r: FIG_EIGHT.circles[0].r, kind: "checkpoint" }],
  check: (s, m) => {
    const c = FIG_EIGHT.circles[0];
    if (circleRadialError(s.pos.x, s.pos.y, c) > FIG_BAND) { m.swept = 0; m.bearing = null; return false; }
    const b = Math.atan2(s.pos.y - c.y, s.pos.x - c.x);
    if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
    m.bearing = b;
    return Math.abs(m.swept) >= Math.PI * 1.5 && settled(s) && !skidding(s);
  },
};

const figEightStep: TutorialStep = {
  id: "fig_eight", stage: "travel", title: "Patch Ice: Figure Eight", hold: 0.25,
  prose: "Two tangent circles meeting at centre ice. Close the first circle cleanly, cross the waist as you change edge, and mirror the curve on the other side.",
  how: c => `Trace the first 6 m circle with ${steerTarn(c)}, cross centre ice flipping onto the opposite edge, and close the second circle.`,
  keys: c => both(c) ? "Keyboard: trace the first circle, cross centre ice, and hold the opposite pair for the second circle." : "Keyboard: trace the first circle, cross centre ice, and hold the opposite key for the second circle.",
  trust: "Symmetric lobes meeting at one centre. Pure edge control.",
  place: () => FIG_EIGHT.circles.map(c => ({ x: c.x, y: c.y, r: c.r, kind: "checkpoint" as const })),
  check: (s, m) => {
    const [c0, c1] = FIG_EIGHT.circles;
    if (m.reached === 0) {
      if (circleRadialError(s.pos.x, s.pos.y, c0) > FIG_BAND) { m.swept = 0; m.bearing = null; return false; }
      const b = Math.atan2(s.pos.y - c0.y, s.pos.x - c0.x);
      if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
      m.bearing = b;
      if (Math.abs(m.swept) >= Math.PI * 1.35 && settled(s)) {
        m.sides = m.swept > 0 ? 1 : 2;
        m.reached = 1;
        m.swept = 0;
        m.bearing = null;
      }
      return false;
    }
    if (Math.hypot(s.pos.x, s.pos.y - 18) <= 3.5) m.armed = true;
    if (circleRadialError(s.pos.x, s.pos.y, c1) > FIG_BAND) { m.swept = 0; m.bearing = null; return false; }
    const b = Math.atan2(s.pos.y - c1.y, s.pos.x - c1.x);
    if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
    m.bearing = b;
    const flipped = (m.sides === 1 && m.swept < 0) || (m.sides === 2 && m.swept > 0);
    return m.armed && flipped && Math.abs(m.swept) >= Math.PI * 1.35 && settled(s) && !skidding(s);
  },
};

const figLoopStep: TutorialStep = {
  id: "fig_loop", stage: "edges", title: "Patch Ice: The Loop Circle", hold: 0.25,
  prose: "Follow the outer 5.5 m circle to its apex, deepen your edge smoothly into the inner loop pocket, and ride back out onto the main circle without scraping.",
  how: c => `Carve along the outer circle with ${steerTarn(c)}, then deepen your curve through the inner loop ring at the top without skidding.`,
  keys: c => both(c) ? "Keyboard: hold D and → (or A and ←) around the outer circle, deepening cleanly through the inner loop ring." : "Keyboard: hold D (or A) around the outer circle, deepening cleanly through the inner loop ring.",
  trust: "Outer circle to inner loop and out again, all on one quiet edge.",
  place: () => FIG_LOOP.circles.map(c => ({ x: c.x, y: c.y, r: c.r, kind: c.kind === "loop" ? "marker" as const : "checkpoint" as const })),
  check: (s, m) => {
    const [outer, inner] = FIG_LOOP.circles;
    if (m.reached === 0) {
      if (circleRadialError(s.pos.x, s.pos.y, outer) > FIG_BAND) { m.swept = 0; m.bearing = null; return false; }
      const b = Math.atan2(s.pos.y - outer.y, s.pos.x - outer.x);
      if (m.bearing !== null && settled(s) && !skidding(s) && speed(s) >= EDGE_SPEED) m.swept += wrap(b - m.bearing);
      m.bearing = b;
      if (Math.abs(m.swept) >= Math.PI * 1.1 && settled(s)) {
        m.reached = 1;
        m.swept = 0;
        m.bearing = null;
      }
      return false;
    }
    const nearLoop = Math.hypot(s.pos.x - inner.x, s.pos.y - inner.y) <= inner.r + 1.2;
    return nearLoop && settled(s) && !skidding(s) && Math.abs(s.lean) >= 0.16 && speed(s) >= EDGE_SPEED;
  },
};

// ── the courses ─────────────────────────────────────────────────────────────

export interface PadCourse { id: string; title: string; blurb: string; setups: readonly Setup[]; steps: readonly TutorialStep[]; venue?: string }

export const COURSES: readonly PadCourse[] = [
  { id: "explorer", title: "Blade Explorer: one stick, one trigger", setups: ["explorer"],
    blurb: "The way in. The left stick is the whole skater, the right stick is your arms, and balance has help.",
    steps: [from("edge"), from("other"), from("push"), armsStep, from("plow"), from("turn"), from("hop")] },
  { id: "simulation", title: "Simulation: a stick per blade", setups: ["simulation"],
    blurb: "One stick per blade, one trigger per knee, the feet in the hips. Almost no help.",
    steps: [from("edge"), oneBladeStep, weightStep, from("knees"), from("push"), armsStep, feetStep, from("hop")] },
  { id: "experimental", title: "Experimental: legs on the triggers", setups: ["experimental"],
    blurb: "Triggers are legs, thumbs are blades, face buttons only ask. The physics decides.",
    steps: [weightStep, from("push"), strokeStep, from("edge"), from("knees"), from("turn"), feetStep, spiralStep, spinStep, from("hop")] },
  { id: "diggate", title: "Dig Gate: a dig on a gate", setups: ["diggate"],
    blurb: "Experimental's body, with the dig timed for you. Learn what it asks of your skating.",
    steps: [weightStep, from("push"), from("edge"), from("turn"), from("dig"), from("hop")] },
  { id: "repertoire", title: "Full Repertoire: a button for every move", setups: ["repertoire"],
    blurb: "Every turn and glide has its own button, with balance help and an optional landing coach.",
    steps: [from("edge"), from("push"), from("turn"), twizzleStep, spiralStep, spinStep, from("hop")] },
  { id: "paddles", title: "Elite paddles: the lower-body layer", setups: ["experimental", "simulation"],
    blurb: "Top paddles turn the feet. The bottom two are the free leg in Experimental, the weight in Simulation. Put the Elite on its default profile, profile LEDs off, with the feet on the D-pad or modifier layout.",
    steps: [paddleFeet, paddleFreeLeg, paddleWeight] },
  // Not the instrument: what an event asks, in its order, in the career's own words (2026-11-23).
  { id: "program", title: "Program elements: what an event asks", setups: ["explorer", "simulation", "experimental", "diggate", "repertoire"],
    blurb: "A career event's elements in the order it asks for them: a glide with pushes, an edge, crossovers, a jump, a spin. The words are the event's own, so passing here is passing there.",
    steps: [from("push"), from("edge"), crossoverStep, jumpStep, spinFullStep] },
  // Natural-ice alpine training mission on "alpine-tarn": three granite erratics, five bubble-ring stages.
  { id: "glacial-tarn", title: "The Glacial Tarn: alpine black-ice training",
    setups: ["explorer", "simulation", "experimental", "diggate", "repertoire"],
    venue: "alpine-tarn",
    blurb: "Golden-hour black ice over deep glacial water, three granite erratics, and five stages guided only by frozen methane bubble rings beneath the glass.",
    steps: [tarnGlideStep, tarnOrbitStep, tarnEightStep, tarnCheckStep, tarnSpinStep] },
  // Compulsory School Figures ("Patch Ice"): classic tangent circles and loop circles on quiet dawn ice.
  { id: "school-figures", title: "Patch Ice: compulsory school figures",
    setups: ["explorer", "simulation", "experimental", "diggate", "repertoire"],
    venue: "dawn-practice",
    blurb: "Classic patch-ice tracing: close a true 6 m circle, link symmetric tangent lobes in a figure eight, and tighten cleanly into a 1:3 loop circle.",
    steps: [figCircleStep, figEightStep, figLoopStep] },
  // Not the instrument but one jump on it (the owner, 2026-11-10). A course of its own, so the Tutorial's
  // fifteen steps and their pinned times stay as they are. Each try starts at the entry (game/tutorial.ts).
  { id: "doubleloop", title: "The double loop: two turns off the edge", setups: ["experimental"],
    blurb: "The hardest thing on this pad, one try after another. You are placed gliding backward; the edge, the load and the landing are yours.",
    steps: [LOOP_STEP] },
];

export const courseById = (id: string) => COURSES.find(c => c.id === id);
/** A course's steps on a setup, without the ones its setup has no use for. */
export const courseSteps = (course: PadCourse, setup: Setup | null) =>
  course.steps.filter(x => !x.available || x.available(setup));

// ── the career's words for an element, on this pad ──────────────────────────

/** How to get up. In Experimental A only asks for turns, so a push is a pump or a thumb stroke. */
export function recoverHow(c: HowContext): string {
  return exp(c) ? "Snap a trigger to get up." : `Tap ${c.push} to get up.`;
}

/** What to do for a career element on this setup's pad; the same words the courses use. */
export function elementHow(id: ElementId, c: HowContext): string {
  const push = exp(c) ? "Snap LT and RT in turn to push" : `Tap ${c.push} to push`;
  const lean = both(c) ? "both sticks a little to one side" : "the left stick a little to one side";
  const one = exp(c) ? "RB + Y" : `${c.modifier} + Y`;
  // Blade Explorer: a push's power is the knee, and the knee is RT. The owner's pick, 2026-11-14, with
  // game/setups.ts EXPLORER_PUSH_KNEE: their first First ice pushed 120 times with RT at zero.
  const knee = c.setup === "explorer" ? " RT bends the knee as you push: the deeper, the stronger the push." : "";
  switch (id) {
    case "glide": return `${push}, then stand tall and glide above 3 m/s for 3 seconds.${knee}`;
    case "edge": return `Skating above 2 m/s, hold ${lean} for 2 seconds.`;
    case "crossover": return exp(c)
      ? `On a curve (${lean}), tap A to turn backward. Then lean a little deeper with soft knees, LT and RT about halfway: the crossovers come by themselves, on the beat.`
      : `Carve with ${lean} above 2 m/s and tap ${c.push} through the curve.${knee}`;
    // Half a turn, landed clean: career's JUMP_TURN since 2026-11-02, so these are the tutorial's
    // measured "Turn in the air" words (game/tutorial.ts), which start on an edge.
    case "jump": return c.setup === "simulation"
      ? `On a curve, both sticks halfway to one side. Hold ${c.modifier} and push the right stick halfway ${armsWay(c)} (the arms), and squeeze LT + RT deep for a third of a second. Let everything go, then squeeze the triggers about halfway for soft knees. Half a turn or more, landed clean.`
      : exp(c) ? "The narrowest jump here: near 4.5 m/s, press B for the right foot and hold both sticks all the way to one side. Hold B + RT for a third of a second, then let go of everything and squeeze RT well past halfway for soft knees. Half a turn or more, landed clean."
      // MEASURED 2026-11-02, 432 scripted takeoffs: both land from 3, 4.5 and 5.5 m/s with soft knees after.
      // The tutorial's older words (no soft knees) had Blade Explorer at 0.03 rev at best.
      : c.setup === "explorer"
      ? `On a curve, left stick halfway to one side. Push the right stick halfway ${armsWay(c)} (the arms) and squeeze RT deep for a quarter of a second. Let go of both, then squeeze RT well past halfway for soft knees. Half a turn or more, landed clean.`
      : `On a gentle curve, left stick a little to one side. Push the right stick all the way ${armsWay(c)} (the arms) and squeeze RT deep for a third of a second. Let go of both, then squeeze RT well past halfway for soft knees. Half a turn or more, landed clean.`;
    case "spin": return `Carve with ${lean} at speed, then hold Y for a new full rotation. Let go to come out.`;
    case "step": return exp(c)
      ? "Chain five different steps, on both feet, inside 12 seconds. A asks for a turn; LB + A a bracket; LB + Y a twizzle."
      : "Chain five different steps, on both feet, inside 12 seconds: turns, twizzles, crossovers, changes of edge.";
    case "spiral": return `Carve on one foot, then hold ${one}. Hold it for 2 seconds.`;
    case "combo": return "Land a jump clean, stay on that back outside edge, and load again straight away: no push, turn or foot change between.";
    case "pose": return exp(c)
      ? "Gliding above 2 m/s, hold RB + A for 2 seconds."
      : `Gliding above 2 m/s, hold ${c.modifier} + A for 2 seconds.`;
  }
}
