// Exact solver inputs AFTER control-scheme mapping. Recording is separate
// from step(): instrumentation may allocate; physics need not know it exists.
import { DEFAULT_PARAMS, SIM_DT, SIM_HZ } from "./params.ts";
import type { Params } from "./params.ts";
import { createState, step } from "./solver.ts";
import { IceGrid } from "./ice.ts";
import type { Surface } from "./surface.ts";
import { crc32 } from "./math.ts";
import type { SkaterState, SkatingInput, EdgeEvent } from "./types.ts";

export const REPLAY_SCHEMA = "edgework-replay/1";
// Bump when input/state semantics or solver arithmetic change. This exact JS
// regression check does NOT promise float32 C++ or cross-engine parity.
//
//   /1  first contract.
//   /2  SkaterState gained `pushHeld` (standing up after a fall is
//       edge-triggered) and strokes floor the knee at the neutral stance.
//       Every digest moved because the state shape did; the fixture's
//       kinematics were replayed under both and matched exactly.
//   /3  Jumps (sim/jump.ts): SkaterState gained `jump` and `landed`, and
//       SkatingInput gained `carriage` and `toe`. With jumpMode 0 — every
//       preset — nothing kinematic changed; the fixture was replayed through
//       /2 and /3 and matched to the bit.
//   /4  Every transcendental through sim/math.ts's own sin/cos/tan/asin/atan2
//       (ADR-EDGE-007), so a clip verifies in any JS engine, not only the one
//       that recorded it — /3 clips from Firefox diverged in Node. Kinematics
//       moved by ulps, not by physics: replayed through /3 and /4, the
//       fixture's positions agree to 2.2e-16 m and a 4,742-tick play clip's to
//       6.5e-12 m, with the same falls on the same ticks.
//       /3 clips no longer load; verify one against a checkout of 34fecd8.
//   /5  The moves (movesMode): Params gained movesMode and the moves' levers,
//       and SkaterState gained what they carry: crossovers (`crossover`,
//       `crossSide`), turns, twizzles, spins and the Ina Bauer (`move`,
//       `turn`, `spin`, `inaBauer`, `moveDone`, `movesHeld`, `flips`,
//       `spinCarry`; SkatingInput `turn`, `twizzle`, `spin`, `inaBauer`). With movesMode 0 — every preset — nothing
//       moved at all: the fixture and three operator play clips, 22,184 ticks,
//       replayed through /4 and /5 with every /4 state field and event
//       identical on every tick. /4 clips no longer load; verify one against a
//       checkout of 9400137.
//   /6  The stance's rate term and aim (copRateGain, copCommandShare), both 0
//       in `spec` and on in the presets. Replayed through /5 and /6 with the
//       new levers at 0, the fixture and three operator clips matched on every
//       state field and event; the fixture was re-recorded from its own inputs.
//       /5 clips no longer load; verify one against a checkout of 8d89af2.
// Historical game branch (through 23e3e49):
//   /7  The rhythm layer (sim/music.ts, musicMode): Params gained musicMode
//       and its levers, and SkaterState gained `strokeMusicScale` and
//       `musicCredit`. With musicMode 0 — every preset — `strokeMusicScale`
//       never leaves 1 and the accent scan never runs, so nothing kinematic
//       changed: the full existing suite, including the fixture and the
//       tick-for-tick move regressions, passed unchanged with the new fields
//       present but inert; the fixture was re-recorded from its own inputs
//       to carry them. /6 clips no longer load; verify one against a
//       checkout of 23e675b.
//   /8  The bracket (sim/moves.ts's `against`, TURN_KIND): Params gained
//       `againstTurnScrub`, SkatingInput gained `bracket`, and TurnState
//       gained `against`. Existing three-turns and mohawks always enter with
//       `against` false, so `T.dir` and every cost are unchanged from /7 on
//       every path that does not press the new button; the fixture, never
//       pressing it, was re-recorded to carry the field. Tried and rejected:
//       a foot-changing "choctaw" built the same way lands on the same
//       preserved edge a mohawk does (TURN_KIND's own comment), so weight
//       cannot move a bracket to the other foot at all. /7 clips no longer
//       load; verify one against a checkout of 3b93279.
// Historical fidelity branch (through a1b4278):
//   /7  The rink's shape (rinkRelief, rinkHalfLength, rinkHalfWidth): Params
//       gained them, SkaterState did not. rinkRelief is 0 in every preset and
//       the solver skips the rink at 0, so replayed through /6 and /7 the
//       fixture and four operator clips matched on every state field and
//       event on every tick; the fixture's digests are unchanged and it was
//       re-recorded from its own inputs only for the new keys. /6 clips no
//       longer load; verify one against a checkout of c926f39.
//   /8  The wind-up (SkatingInput `windup`) and the jump assist it arms
//       (jumpAssist, windupThreshold, windupWindow; JumpState
//       `windupTick`, `windupPeak`, `armed`, `target`; JumpResult `armed`).
//       With no wind-up nothing arms and the assist never runs, so replayed
//       through /7 and /8 with windup 0 the fixture and four operator clips,
//       jumps included, matched on every /7 state field and event on every
//       tick; the fixture was re-recorded from its own inputs. /7 clips no
//       longer load; verify one against a checkout of c0c6d96.
//   /9  Union of both /8 branches: rhythm, bracket, rink relief and wind-up.
//       Their /8 identities were ambiguous. Both older formats are rejected;
//       use the recorded branch commits to play those clips, not a relabel.
//       The fixture is re-recorded from its original inputs with neutral
//       values for the newly introduced controls and parameters.
//   /10 The ice grid (sim/ice.ts, `iceGridMode`): Params gained it and its
//       four levers. The grid itself is NOT part of the replay format — it
//       is an IceGrid, passed into step() as an explicit argument, never
//       serialized — because it is fully determined by the same recorded
//       inputs that already determine everything else a replay reproduces.
//       `iceGridMode` is 0 in every preset and step()'s own `ice` argument
//       is optional, so a clip recorded with no grid at all reads and writes
//       nothing new; replayed through /9 and /10 the fixture and three
//       operator play clips matched on every /9 state field and event on
//       every tick, and the fixture was re-recorded from its own inputs
//       only to carry the four new keys. /9 clips no longer load; verify one
//       against a checkout of 87bac5f.
//   /11 Stamina (design-bible.md §2.8, `staminaMode`): Params gained it and
//       fourteen levers, and SkaterState gained the two pools, `wind` and
//       `legs`. `staminaMode` is 0 in every preset and step()'s own fatigue
//       blend (`pFatigue`) is identical to `p` whenever it is, so a clip
//       recorded before this contract reads and writes nothing new when
//       replayed under it. Replayed through /10 and /11 with staminaMode 0,
//       the fixture and three operator play clips matched on every /10
//       state field and event on every tick; the fixture was re-recorded
//       from its own inputs only to carry the new keys. A fall now
//       preserves `wind`/`legs` rather than resetting them, found while
//       wiring the two pools through the same get-up path every other
//       per-session field already takes. /10 clips no longer load; verify
//       one against a checkout of 0bb3a53.
//   /12 Hype (the operator's own bridge, `hypeMode`): Params gained it and
//       eight levers, and SkaterState gained `hype` and `hypeStreak`.
//       `hypeMode` is 0 in every preset and step()'s own `pEff` blend is
//       identical to `pFatigue` whenever it is, so a clip recorded before
//       this contract reads and writes nothing new when replayed under it.
//       Found on the way: a landing resolves inside jumpAir, on step()'s
//       0b early-return path, which had always skipped music credit for a
//       landing (only a turn's cusp ever reached it) — real, silent, and
//       pre-existing. Fixed by factoring the event scan into
//       `landingAndTurnCredit` and calling it from both places; musicMode
//       is 0 in every preset, so no recorded measurement moved. Replayed
//       through /11 and /12 with hypeMode 0, the fixture and three
//       operator play clips matched on every /11 state field and event on
//       every tick; the fixture was re-recorded from its own inputs only
//       to carry the new keys. /11 clips no longer load; verify one
//       against a checkout of 68f6088.
//   /13 The flow scalar (bible §2.6, `flowMode`): Params gained it and eight
//       levers, and SkaterState gained `flow`. `flowMode` is 0 in every
//       preset and its own continuous update (§14) and beat bonus
//       (landingAndTurnCredit) are both gated on it, so a clip recorded
//       before this contract reads and writes nothing new when replayed
//       under it. Also gained: flow's own scale on Wind's drain in §12
//       (staminaMode's own section), gated the same way and 1x whenever
//       flowMode is off. Replayed through /12 and /13 with flowMode 0, the
//       fixture and three operator play clips matched on every /12 state
//       field and event on every tick; the fixture was re-recorded from
//       its own inputs only to carry the new keys. /12 clips no longer
//       load; verify one against a checkout of 8686590.
//   /14 Mid-spin direction reversal (data/spin-features.json's
//       both_directions, `sim/moves.ts` spinTick): Params gained four
//       levers, no SkaterState change. Unlike every bump above, this is not
//       guarded by a brand-new Mode flag at 0 — it lives under the existing
//       `movesMode`, which some clips (any live game session) already carry
//       at 1. A clip is only affected if it also drives an actual spin with
//       `input.lean` held opposite `Sp.dir` past `spinReverseStick`
//       (0.6) for long enough to check it — verified false for the
//       committed fixture directly (movesMode 0, and no frame ever presses
//       `spin` at all), so its 240 digests are byte-identical before and
//       after this bump; only `initial.params` grew the four new keys. A
//       clip that DOES do this will diverge under /14 and must be
//       re-recorded; there is no way to detect that case generically, the
//       same as every other kinematic change a version bump ever covers.
//   /15 Flow's "dead air between elements" (bible §2.6, `solver.ts` §14):
//       Params gained flowDeadAirTime/flowDeadAirLoss, no SkaterState
//       change. Lives under the existing `flowMode`, the same situation as
//       /14's `movesMode` — some clips already carry it at 1 — so this was
//       checked directly too: the committed fixture has flowMode 0, so the
//       whole of §14 (this term included) never executes for it, and its
//       240 digests are byte-identical before and after; only
//       `initial.params` grew the two new keys. A clip that has flowMode 1
//       and a completed element followed by an idle stretch will diverge
//       under /15 and must be re-recorded.
//   /20 Flow's "alternating lobes" / "repeated lobes in the same direction"
//       (bible §2.6, `solver.ts` §14's curvature-direction tracker): Params
//       gained flowLobeMinHoldTime/flowLobeAlternateGain/flowLobeRepeatLoss,
//       and SkaterState gained lobeDir/lobeLastDir/lobeCandDir/lobeCandT/
//       lobeAlternations/lobeRepeats. Lives under the existing `flowMode`,
//       the same situation as /14 and /15 — some clips already carry it at
//       1 — so this was checked directly too: the committed fixture has
//       flowMode 0, so the whole of §14 (this term included) never executes
//       for it, and its 240 digests are byte-identical before and after;
//       only `initial.params` grew the three new keys. A clip that has
//       flowMode 1 and holds a real edge will diverge under /20 and must be
//       re-recorded.
//   /21 The choctaw (TURN_KIND.Choctaw, sim/moves.ts's turnPivot): Params
//       gained choctawScrub, no SkaterState field. It changes what an
//       existing input means: `turn` held through the cusp with the stick
//       reversed AND the weight on the other foot was a mohawk under /20 and
//       is a choctaw now. The fixture never does that — re-recorded by
//       replay/rebase-fixture.ts with every digest unchanged; only
//       `initial.params` grew the one key. A clip that made that exact
//       gesture diverges under /21 and must be re-recorded.
//   /22 Rocker/counter exit lobes reverse at the cusp, matching the flipped
//       lean and unchanged travel sense. Previously the second-half lateral
//       load opposed the lean. Clips containing these turns must be
//       re-recorded; the moves-off fixture retains every digest.
//   /23 Stage B1, slip (`slipMode`, solver.ts's slipSolve): Params gained
//       slipMode, 0 by default, no SkaterState field — the slip angle is
//       the velocity against the heading, both already there. At 0 every
//       expression the solver evaluates is the /22 one, so the fixture was
//       re-recorded by replay/rebase-fixture.ts with every digest unchanged;
//       only `initial.params` grew the one key.
//   /24 The scrape follows the edge (`scrapeRefTilt`, solver.ts's
//       scrapeForce): Params gained scrapeRefTilt. Only slipMode 1 reads it,
//       and it changes that mode's arithmetic — a sliding blade scrapes
//       along the grip curve, catches on the wrong edge, and the balance
//       controller picks the scrape's edge. A slipMode 1 clip from /23 must
//       be re-recorded; the fixture (slipMode 0) was rebased with every
//       digest unchanged.
//   /25 The dig (`bladeLength`, slipSolve): Params gained bladeLength. Only
//       slipMode 1 reads it: a scraping blade's force at its heel/toe winds
//       the body into spinCarry, which the takeoff carries. A slipMode 1 clip
//       from /24 must be re-recorded; the fixture was rebased with every
//       digest unchanged.
//   /26 Stage C1, the trunk (`torqueMode`, trunkTorque): Params gained
//       torqueMode, lowerBodyInertia, twistMax, twistTorqueMax,
//       twistStiffness, twistDamping, contactDepth; SkaterState gained
//       optional twist/twistRate/yawDev, written only in torqueMode 1 and
//       otherwise absent, so no digest moves. Fixture rebased, every digest
//       unchanged.
//   /27 Stage C2: with slipMode 1 the carve also fails when the whole body's
//       mass cannot be turned on the grip left (rising off the edge); with
//       torqueMode 1 the legs steer only a weighted foot (yawSteer, optional
//       state, absent otherwise), the trunk's PD is implicit, windup is read
//       clockwise-positive as SkatingInput documents, and the takeoff counts
//       each body's own spin. slipMode/torqueMode 1 clips from /26 must be
//       re-recorded; the fixture was rebased with every digest unchanged.
//   /28 Stage B2, the feet (`footMode`, slipSolveFeet): Params gained
//       footMode, turnout, hipInternal, footTurnRate; SkatingInput gained
//       optional toeOut/toeOutSplit; SkaterState optional footAngle, absent
//       unless footMode 1. Fixture rebased, every digest unchanged.
//   /29 With slipMode 1 a scraping blade no longer steers the carve; with
//       footMode and torqueMode 1 the scraping feet check the body's extra
//       spin (friction at their offsets) and the dig acts on the body rather
//       than spinCarry. slipMode 1 clips from /28 must be re-recorded; the
//       fixture was rebased with every digest unchanged.
//   /30 footMode 1: with the loaded blades scraping toward opposite sides (a
//       snowplow) the balance controller stands the body flat instead of
//       digging one blade and catching the other. footMode 1 clips from /29
//       must be re-recorded; the fixture was rebased, every digest unchanged.
//   /31 SkatingInput gained optional pushFoot/pushPower (a push that names
//       its leg and strength; the same leg's push mid-stroke can only
//       strengthen it) and SkaterState optional strokeScale, absent unless a
//       push gives a power. Absent, a push is exactly /30's. Fixture rebased,
//       every digest unchanged.
//   /32 SkatingInput gained optional pushKnee (the bend a push extends from:
//       its force follows that bend easing to nothing over the stroke) and
//       SkaterState optional strokeKnee. Absent, pushes are /31's. Fixture
//       rebased, every digest unchanged.
//   /33 Params gained speedSpinMode (0 everywhere): the takeoff's block as a
//       torque about the body. Fixture rebased, every digest unchanged.
//   /34 The free leg (freeLegMode, Experimental only) and a load- and
//       edge-dependent contact depth for the pivot grip (rutWidth, rutLoad):
//       Params gained freeLegMode, freeLegMass, freeLegReach, freeLegArc,
//       freeLegStiffness, freeLegDamping, freeLegTorqueMax, rutWidth,
//       rutLoad; SkatingInput optional freeLeg; SkaterState optional
//       freeSwing/freeSwingRate/freeSwingTarget. torqueMode 1 clips from /33
//       must be re-recorded; the fixture was rebased, every digest unchanged.
//   /35 Two fixes found by the merged Phase 17 mapping script: with slipMode
//       1 a blade off the ice points along the body (left where it lifted,
//       it touched down across the travel and skidded); with torqueMode 1
//       the legs' engagement reads the whole load on the ice (on two feet
//       each blade's half had read as rising off it). slip/torque clips from
//       /34 must be re-recorded; the fixture was rebased, digests unchanged.
//   /36 The fore-aft pendulum (pitchMode, 0 everywhere): Params gained
//       pitchMode and pitchGain; SkaterState optional pitch/pitchRate/
//       pitchContact/pitchOffTime, absent unless pitchMode is 1; FALL gained
//       Pitched (6). Fixture rebased, every digest unchanged.
//   /37 The toe pick (toePickMode, 0 everywhere): Params gained toePickMode,
//       toePickEngage and toePickTripSpeed; with toePickMode and pitchMode 1
//       FALL.ToePickTrip is raised, with an EVENT.ToePickCatch. Fixture
//       rebased, every digest unchanged.
//   /38 The dig's observability under the pendulum: SkaterState optional
//       contactAsked and digL, present only with pitchMode 1; Params gained
//       digOracle (a test oracle, 0 everywhere). Fixture rebased, every
//       digest unchanged; pitchMode 1 clips from /37 must be re-recorded.
//   /39 The arms in the fore-aft pendulum (pitchInternalMode, on in
//       Simulation, Experimental and Dig Gate): Params gained
//       pitchInternalMode and pitchAnkleTau; SkaterState optional
//       pitchAnkle and pitchIntAccel, present only with both modes on.
//       Fixture rebased, every digest unchanged; clips from those setups
//       at /38 must be re-recorded.
//       Still unfinished at /39: the 17 levers added since (armsWhipMode, the
//       push-off, the landing-chain modes and others) were not bumped, so that
//       one /40 can follow the operator's canonicalisation. The fixture was
//       rebased onto them on 2026-11-02, every digest unchanged: replayed
//       through 9f622f7 and today's build, all 240 ticks matched on every state
//       field and event. /39 clips recorded before those levers do not load.
//       2026-11-09, also unbumped for the same /40: jumpDirMode (0 by
//       default, 1 in every setup), JumpState optional loadSense/windupSign/
//       rotDir and JumpResult optional direction, present only at 1. The
//       fixture was rebased, every digest unchanged.
//       Also unbumped: Params flexibility and staminaLegsPerLegHold;
//       SkatingInput optional freeLegRaise; SkaterState optional freeRaise/
//       freeRaiseRate/freeKnee, SpinState optional variation/varRevs/
//       variationsHeld, SpiralState optional peakRaise/aboveHip, MoveResult
//       optional variations/peakRaise/aboveHip — present only once the raise
//       is asked. Fixture rebased, every digest unchanged.
//       2026-11-14, also unbumped: Params weightTransferMode (0 everywhere)
//       and weightTransferTime; SkaterState optional loadBias/loadRate/
//       loadAsked, present only at 1. Fixture rebased, every digest unchanged.
//       2026-11-18, also unbumped: Params beatCrossoverHoldSuppress (0 by
//       default), a mapping-only guard (game/full-controls.ts) — the solver
//       never reads it. Fixture rebased, every digest unchanged.
//       2026-11-27, also unbumped: SkatingInput optional pushBack (a push
//       from a stop that drives backward) and SkaterState optional
//       strokeBack, present only on such a stroke; Params boardsAssistMode
//       and boardsUnstickMode (0 by default; game/rink.ts reads them, the
//       solver never does), and the standing start startPushMode (0 by
//       default, 1 in GAME_PARAMS) with startPushBeta/Gain/Speed. A clip
//       recorded before them lacks them and loads with them off
//       (LATE_PARAMS), so it plays back exactly; every digest unchanged.
//       2026-11-19, also unbumped: Params crossPlaceMode (0 everywhere);
//       SkaterState optional crossed, present only at 1. Fixture rebased, every
//       digest unchanged.
//       2026-11-20, also unbumped: crossPlaceMode 1 is judged every tick (a
//       live inside-foot under-push with the outside foot carrying most of the
//       load), and ships on in Simulation, Experimental and Dig Gate. No
//       replay recorded before it ran mode 1 (it was off in every setup); the
//       fixture runs mode 0, every digest unchanged.
//       2026-11-20, also unbumped: Params comSwayMode (0 everywhere) and
//       comSwayTransferTime; SkaterState optional loadPlan and swayVel,
//       present only at 1. Fixture rebased, every digest unchanged.
//       2026-12-17, also unbumped: Params twistConserveMode (0 everywhere,
//       LATE_PARAMS); SkaterState optional twistIu, present only at 1. Every
//       digest unchanged.
//   /40 2026-12-21: surface-frame gravity (owner decision D2, sim/surface.ts):
//       step() takes an optional Surface. Over one, gravity's normal part
//       replaces g and its in-plane part acts along and across the travel.
//       No surface (every figure mode, the fixture) is arithmetic unchanged:
//       fixture rebased, every digest unchanged. Bumped anyway, by the
//       owner's word, so a clip from before the change is refused by name and
//       never replayed over a surface it was not recorded on.
//   /41 2026-12-21: curved ice (owner decision D2b, sim/surface.ts): a Surface
//       must state its normal curvature; while a blade is on the ice the
//       curvature along the travel adds v² κn to the normal load, and where
//       the load would reach zero contact is lost (FALL.ContactLost, new).
//       The air feels gravity's in-plane part; a pivot its along-travel part.
//       SkaterState optional bodyCarveNeed, present only over a surface. No
//       surface (every figure mode, the fixture): arithmetic unchanged,
//       fixture rebased, every digest unchanged; /39 and /40 clips refused.
//   /42 2026-12-21: owner review closure C2: the tick contact is lost over
//       curved ice carries no load, so no blade bites, holds or scrubs on
//       it; gravity's in-plane pull alone moves the body. (First made as an
//       amendment inside /41; the owner ruled two behaviours under one tag
//       unacceptable, so it is its own tag.) Closure C3 (one let-go radius
//       function) changed no bit. No surface, or no contact loss: arithmetic
//       unchanged, fixture rebased, every digest unchanged; /39, /40 and /41
//       clips refused.
export const REPLAY_SOLVER = "ice-lab-f64/42";
export const MAX_REPLAY_TICKS = SIM_HZ * 300;
export const MAX_REPLAY_BYTES = 64 * 1024 * 1024;

export interface ReplayFrame {
  input: SkatingInput;
  // D is game-only Full repertoire. Mapping metadata does not change solver arithmetic.
  scheme: "A" | "B" | "C" | "D";
  /** Full tuning snapshot on changes, applied BEFORE this tick. */
  params?: Params;
  digest: number;
}

export interface Replay {
  schema: typeof REPLAY_SCHEMA;
  solver: typeof REPLAY_SOLVER;
  hz: typeof SIM_HZ;
  initial: { speed: number; lean: number; params: Params };
  frames: ReplayFrame[];
}

/**
 * CRC32 of canonical JSON: sorted object keys, ordered arrays, all state and
 * this tick's events. Infinity is the legitimate straight-blade radius; NaN
 * is a broken simulation, never a successful verification. The older HUD
 * checksum ignores fields this must cover: knee, leg spring, washout, dwell,
 * stroke phase, fall latch, and events. Not a cryptographic signature.
 */
export function replayDigest(state: SkaterState, events: EdgeEvent[]): number {
  const json = JSON.stringify([state, events], (key, value: unknown) => {
    if (typeof value === "number" && !Number.isFinite(value)) {
      if (value === Infinity && key === "turnRadius") return "+Infinity";
      throw new Error("Replay state contains a non-finite number");
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const obj = value as Record<string, unknown>;
      return Object.fromEntries(Object.keys(obj).sort().map((key) => [key, obj[key]]));
    }
    return value;
  });
  return crc32(new TextEncoder().encode(json));
}

export class ReplayRecorder {
  private clip: Replay;
  private lastParams: Params;

  constructor(params: Params, speed = 0, lean = 0) {
    this.lastParams = { ...params };
    this.clip = {
      schema: REPLAY_SCHEMA, solver: REPLAY_SOLVER, hz: SIM_HZ,
      initial: { speed, lean, params: { ...params } }, frames: [],
    };
  }

  get ticks(): number { return this.clip.frames.length; }
  get full(): boolean { return this.ticks >= MAX_REPLAY_TICKS; }
  /** The last captured tick's digest, which names the clip; -1 before the first. */
  get lastDigest(): number {
    const f = this.clip.frames;
    return f.length > 0 ? f[f.length - 1].digest : -1;
  }

  /** Immediately after step, with ONLY that step's events. */
  capture(input: SkatingInput, params: Params, state: SkaterState,
    events: EdgeEvent[], scheme: ReplayFrame["scheme"] = "A"): void {
    if (this.full) return;
    if (state.tick !== this.ticks + 1) throw new Error("Reset the replay recorder with the skater");
    const frame: ReplayFrame = { input: { ...input }, scheme, digest: replayDigest(state, events) };
    if ((Object.keys(DEFAULT_PARAMS) as Array<keyof Params>)
      .some((key) => params[key] !== this.lastParams[key])) {
      this.lastParams = { ...params };
      frame.params = { ...params };
    }
    this.clip.frames.push(frame);
  }

  toJson(): string { return JSON.stringify(this.clip); }
}

function object(value: unknown, path: string, required: string[], optional: string[] = []): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path}: expected an object`);
  const obj = value as Record<string, unknown>;
  for (const key of required) {
    if (!Object.hasOwn(obj, key)) throw new Error(`${path}.${key}: missing field`);
  }
  for (const key of Object.keys(obj)) {
    if (!required.includes(key) && !optional.includes(key)) throw new Error(`${path}.${key}: unknown field`);
  }
  return obj;
}

function number(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
    throw new Error(`${path}: expected a finite number in [${min}, ${max}]`);
  return value;
}

/**
 * Params keys a clip recorded before them may lack, read as the value every such run used. Added
 * without breaking older /39 clips (the earlier additions stopped them loading): a missing key here
 * is exactly how the recorded run behaved.
 */
const LATE_PARAMS: Partial<Record<keyof Params, number>> = {
  boardsAssistMode: 0, boardsUnstickMode: 0,
  startPushMode: 0, startPushBeta: Math.PI / 2, startPushGain: 2, startPushSpeed: 3,
  // A floating rink's tilt (2026-12-16): every clip before it skated a level sheet.
  rinkTilt: 0, rinkTiltPeriod: 60, rinkTiltNod: 0, rinkTiltNodPeriod: 15,
  // The upper body keeping its angular momentum through an arm change (2026-12-17): off in every clip before it.
  twistConserveMode: 0,
};

function params(value: unknown, path: string): Params {
  const late = Object.keys(LATE_PARAMS);
  const obj = object(value, path, Object.keys(DEFAULT_PARAMS).filter((k) => !late.includes(k)), late);
  for (const [key, was] of Object.entries(LATE_PARAMS)) if (!Object.hasOwn(obj, key)) obj[key] = was;
  // Keep tunings the panel warns about: reproducing a BAD tuning is a reason
  // to record it. No substitution of current defaults or assist presets.
  for (const key of Object.keys(DEFAULT_PARAMS)) {
    if (key !== "rinkRelief") number(obj[key], `${path}.${key}`, 0, 1e6);
  }
  // The one signed lever: a bowl is negative. Bounded as validate() bounds it.
  number(obj.rinkRelief, `${path}.rinkRelief`, -0.05, 0.05);
  for (const key of ["mass", "gravity", "comHeight", "rocker", "rockerToeFraction", "minSpeedForCurv"])
    number(obj[key], `${path}.${key}`, 1e-6, 1e6);
  for (const key of ["maxLean", "maxTilt", "fallLean"])
    number(obj[key], `${path}.${key}`, 0, 1.55);
  return obj as unknown as Params;
}

/** Imports are data. No defaults, coercion, dynamic imports, or eval. */
export function parseReplay(json: string): Replay {
  if (json.length > MAX_REPLAY_BYTES || new TextEncoder().encode(json).length > MAX_REPLAY_BYTES)
    throw new Error("Replay exceeds the 64 MiB file limit");
  const root = object(JSON.parse(json), "replay", ["schema", "solver", "hz", "initial", "frames"]);
  if (root.schema !== REPLAY_SCHEMA) throw new Error("Unsupported replay schema");
  if (root.solver !== REPLAY_SOLVER) throw new Error("Replay solver version does not match this build");
  if (root.hz !== SIM_HZ) throw new Error("Replay must run at 120 Hz");
  const initial = object(root.initial, "initial", ["speed", "lean", "params"]);
  number(initial.speed, "initial.speed", -100, 100);
  number(initial.lean, "initial.lean", -1.55, 1.55);
  params(initial.params, "initial.params");
  if (!Array.isArray(root.frames) || root.frames.length === 0 || root.frames.length > MAX_REPLAY_TICKS)
    throw new Error(`Replay must contain 1..${MAX_REPLAY_TICKS} ticks`);
  for (let i = 0; i < root.frames.length; i++) {
    const path = `frames[${i}]`;
    const frame = object(root.frames[i], path, ["input", "scheme", "digest"], ["params"]);
    const input = object(frame.input, `${path}.input`,
      ["lean", "knee", "weight", "pitch", "leanSplit", "push", "brake", "carriage", "windup", "toe", "turn", "bracket", "twizzle", "spin", "inaBauer"],
      ["pitchSplit", "kneeSplit", "toeOut", "toeOutSplit", "pushFoot", "pushPower", "pushKnee", "pushBack", "freeLeg"]);
    if (Object.hasOwn(input, "pushFoot") && input.pushFoot !== 0 && input.pushFoot !== 1)
      throw new Error(`${path}.input.pushFoot: expected 0 or 1`);
    if (Object.hasOwn(input, "pushPower")) number(input.pushPower, `${path}.input.pushPower`, 0, 1);
    if (Object.hasOwn(input, "pushKnee")) number(input.pushKnee, `${path}.input.pushKnee`, 0, 1);
    if (Object.hasOwn(input, "freeLeg")) number(input.freeLeg, `${path}.input.freeLeg`, 0, 1);
    if (Object.hasOwn(input, "pushBack") && typeof input.pushBack !== "boolean")
      throw new Error(`${path}.input.pushBack: expected a boolean`);
    for (const key of ["pitchSplit", "kneeSplit", "toeOut", "toeOutSplit"])
      if (Object.hasOwn(input, key)) number(input[key], `${path}.input.${key}`, -1, 1);
    for (const key of ["lean", "pitch", "leanSplit", "windup"]) number(input[key], `${path}.input.${key}`, -1, 1);
    for (const key of ["knee", "weight", "carriage"]) number(input[key], `${path}.input.${key}`, 0, 1);
    for (const key of ["push", "brake", "toe", "turn", "bracket", "twizzle", "spin", "inaBauer"]) {
      if (typeof input[key] !== "boolean") throw new Error(`${path}.input.${key}: expected a boolean`);
    }
    if (!["A", "B", "C", "D"].includes(frame.scheme as string)) throw new Error(`${path}.scheme: expected A, B, C, or D`);
    if (!Number.isInteger(number(frame.digest, `${path}.digest`, 0, 0xffffffff)))
      throw new Error(`${path}.digest: expected an unsigned 32-bit integer`);
    if (Object.hasOwn(frame, "params")) params(frame.params, `${path}.params`);
  }
  return root as unknown as Replay;
}

export interface ReplayDivergence { tick: number; expected: number; actual: number }

/** Shared by the browser player and the command-line verifier. */
export class ReplayPlayer {
  readonly state: SkaterState;
  params: Params;
  readonly events: EdgeEvent[] = [];
  index = 0;
  scheme: ReplayFrame["scheme"] = "A";
  divergence: ReplayDivergence | null = null;
  private readonly clip: Replay;
  /**
   * Not part of the wire format, for the same reason it is never serialized
   * anywhere else: the grid is fully determined by the same recorded inputs
   * that determine everything else, so replaying them into a fresh sheet
   * reproduces it exactly. Sized from the INITIAL params only — a tuning
   * change mid-clip does not resize a sheet already being skated on.
   * Without this, a clip recorded with `iceGridMode` on (any live game
   * session, once GAME_PARAMS turns it on) would silently diverge on
   * replay: friction fed from an always-fresh sheet instead of the one the
   * original run actually chewed.
   */
  private readonly ice: IceGrid;
  private readonly surface: Surface | undefined;

  /** `surface`: the ground the clip was recorded over (sim/surface.ts), if not a level sheet. */
  constructor(clip: Replay, surface?: Surface) {
    this.clip = clip;
    this.surface = surface;
    this.params = { ...clip.initial.params };
    this.state = createState(this.params, clip.initial.speed, clip.initial.lean);
    this.ice = new IceGrid(clip.initial.params.rinkHalfLength, clip.initial.params.rinkHalfWidth);
  }

  /** For a renderer only — not part of the wire format, same reason as the field above. */
  get grid(): IceGrid { return this.ice; }

  get total(): number { return this.clip.frames.length; }
  get done(): boolean { return this.index >= this.total || this.divergence !== null; }
  /** The input the last advanced frame fed the solver; null before the first. */
  get input(): SkatingInput | null { return this.index > 0 ? this.clip.frames[this.index - 1].input : null; }

  advance(): void {
    if (this.done) return;
    const frame = this.clip.frames[this.index];
    if (frame.params) this.params = { ...frame.params };
    this.scheme = frame.scheme;
    this.events.length = 0;
    step(this.state, frame.input, this.params, SIM_DT, this.events, this.ice, this.surface);
    const actual = replayDigest(this.state, this.events);
    this.index++;
    if (actual !== frame.digest) this.divergence = { tick: this.index, expected: frame.digest, actual };
  }
}

export function verifyReplay(clip: Replay, surface?: Surface): { ticks: number; divergence: ReplayDivergence | null } {
  const player = new ReplayPlayer(clip, surface);
  while (!player.done) player.advance();
  return { ticks: player.index, divergence: player.divergence };
}
