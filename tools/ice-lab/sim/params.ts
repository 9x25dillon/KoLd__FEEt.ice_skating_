// tools/ice-lab/sim/params.ts — every number the rig can be tuned by.
//
// WHERE THE DEFAULTS COME FROM, AND WHY IT MATTERS WHICH.
//
// The engineering package (big_reffg.txt) and the design bible do not agree on
// several of these, because the package was written without repository access
// and marked its own numbers ASSUMPTION. The bible and src/reference/SkateSolver.cpp
// are the project's own, so they win:
//
//   quantity        bible / SkateSolver.cpp   package        taken
//   rocker radius   2.05 m                    2.2 / 2.4 m    2.05
//   mu_skid         0.35                      0.03           0.35
//   max lean        1.13 rad (65 deg)         1.05 / 0.96    1.13
//   air drag        rho 1.29, CdA 0.495       1.2, 0.45      bible
//
// The bite model (c0 + c1 sin|theta|) has no counterpart in the bible, which
// says only that the edge "lets go", so those two constants are the package's
// and are the first thing this rig exists to tune.
//
// EVERY VALUE HERE IS A LEVER, NOT A MEASUREMENT. The point of the rig is that
// they move.

export interface Params {
  /** Game-only prototype: absent/0 = legacy boards, 1 = snap inward hits.
   * Deliberately absent from DEFAULT_PARAMS: /39 requires its exact key set.
   * Pass explicitly to resolveRinkCollision; no shipped caller opts in. */
  boardsSnapInbound?: number;
  // ── blade geometry ────────────────────────────────────────────────────────
  /** Longitudinal rocker radius, m. Bible: 1.8-2.4, tighter toward the front. */
  rocker: number;
  /** Effective rocker at the toe, as a fraction of `rocker`. SkateSolver: 0.55. */
  rockerToeFraction: number;
  /** Where along the blade the tighter front rocker starts to come in. */
  rockerToeOnset: number;
  sharpness: number;

  // ── ice ───────────────────────────────────────────────────────────────────
  iceHardness: number;
  /** Longitudinal glide friction, steel on fresh ice. */
  muGlide: number;
  /** Extra longitudinal mu per (1 - cos theta): a deep edge costs speed. */
  muEdgeGain: number;
  /** Longitudinal mu once the edge has let go and the blade is shaving. */
  muSkid: number;
  airDensity: number;
  cdA: number;

  // ── bite: the lateral holding capacity of an edge ─────────────────────────
  /** Flat-blade lateral mu. F_bite = N (c0 + c1 sin|theta|) * sharpness * hardness. */
  biteC0: number;
  /** Per sin|theta|. Above ~1 this is mechanical interlock, not Coulomb friction:
   *  the edge is cutting a groove and pushing against its wall. */
  biteC1: number;
  /** demand/capacity above which a held edge is reported as a Carve. */
  carveDemand: number;

  // ── edge classification ───────────────────────────────────────────────────
  flatThreshold: number;
  flatHysteresis: number;
  depthShallow: number;
  depthDeep: number;
  /** Seconds on an edge before it counts as established. Scoring reads this
   *  timestamp, not the first tick the tilt crossed a threshold. */
  minDwell: number;
  /** m/s dead-band below which forward/backward holds its previous answer. */
  dirSpeedEps: number;

  // ── balance ───────────────────────────────────────────────────────────────
  maxLean: number;
  maxTilt: number;
  /** MUST exceed g or the lean loop is unstable. Validated below. */
  balanceKp: number;
  balanceKd: number;
  /** How far the blade may be tilted away from the body's own lean. This is
   *  ankle, knee and hip, and it is most of what "edge quality" means. */
  angulationLimit: number;
  /** First-order lag on the tilt command, s. Assist tiers shrink this. */
  controlLatency: number;
  /** Arms and free leg: bounded lateral authority with no edge involved. */
  internalGain: number;
  /**
   * Rate term on that same authority, per rad/s of lean rate.
   *
   * The engineering package has no such term, and that omission is why raising
   * `internalMax` makes balance WORSE rather than easier: a proportional gain
   * with no damping is an oscillator, so a bigger ceiling is a bigger
   * oscillation. Arms and a free leg do not work that way — they are swung,
   * and what they are swung against is lean RATE.
   *
   * Zero in `spec`, so the defect stays measurable. Every preset that raises
   * `internalMax` must raise this first.
   */
  internalRateGain: number;
  /**
   * Seconds over which a SUSTAINED internal authority washes out. 0 disables it.
   *
   * Arms and a free leg have finite travel. You can throw them out to catch a
   * wobble; you cannot hold them out to hold a lean, and a model that lets you
   * is a model where the ice is optional. Without this the skater reaches a
   * stable, wrong equilibrium — body held at a shallow lean by the arms, blade
   * steering the other way forever, neither tracking the command nor falling.
   *
   * So the term is high-passed: transients pass through at full strength and
   * anything held decays toward zero, which puts the load back on the edge
   * where it belongs. 0 in `spec`, because that is what the package specifies
   * and every recorded measurement was taken against it.
   */
  internalWashout: number;
  internalMax: number;
  /** Shifting the centre of pressure within the stance, two-footed only. */
  copGain: number;
  /**
   * Rate term on that same stance authority, per rad/s of lean rate: the half
   * of the stance's PD the package never had, as `internalRateGain` is the
   * arms'. Pressure is shifted between the feet against a lean that is moving,
   * not only one that is off.
   *
   * 0 in `spec`, so the defect stays measurable.
   */
  copRateGain: number;
  /**
   * Where the stance corrects the body toward, 0..1: at 0 the lean the edge
   * alone balances, which is the package's; at 1 the lean the skater
   * commands, as far as the edge could carry the stance's load at this speed.
   *
   * At 0 the stance and the lean controller pull against each other: the
   * controller eases the edge to let the body lean in, the stance holds the
   * body up off the edge it has eased, and two-footed they settle short of the
   * command with the stance at its cap — or, entering from upright, the
   * stance's push runs the lean past what the edge can hold and the blade
   * pins at maxTilt. At a standstill the edge can carry nothing, so the stance
   * aims where it always did, and standing still is unchanged.
   *
   * 0 in `spec`, so the defect stays measurable.
   */
  copCommandShare: number;
  /** Guards kappa = a / v^2 at a standstill. */
  minSpeedForCurv: number;
  /**
   * Full deflection of `leanSplit`, in radians of tilt per blade.
   *
   * Inert unless something drives that axis, so `spec` is unaffected and every
   * recorded measurement still measures the same thing.
   */
  splitTiltMax: number;

  // ── stroke ────────────────────────────────────────────────────────────────
  /**
   * Peak push acceleration at a full knee bend, m/s^2.
   *
   * The design bible's stroke is a lateral impulse along the pushing blade's
   * normal, J = m k knee stamina dt, in a two-beat alternation. Stamina is a
   * later system; knee is here.
   */
  strokePower: number;
  /** How far the pushing blade is splayed out of the line of travel, rad. The
   *  propulsive component is F sin(beta) — a blade offers nothing along its
   *  own length, which is why this angle exists at all. */
  strokeBeta: number;
  /** Seconds a single push lasts. */
  strokeDuration: number;
  /** The inside edge the pushing blade rolls onto, rad. A push is made against
   *  an edge, not a flat: the capacity term below would otherwise clamp a
   *  stroke to almost nothing, which is the correct answer to the wrong
   *  question — a skater pushing off a flat blade genuinely goes nowhere. */
  strokeEdge: number;

  // ── legs ──────────────────────────────────────────────────────────────────
  /** How fast the knee command itself can move, 1/s. A leg is not a step
   *  function: without this a knee slammed from straight to deep asks the
   *  spring for more than g of downward acceleration, the normal load goes to
   *  zero, and the solver reports a skater who has jumped. */
  kneeRate: number;
  kneeSpring: number;
  kneeDamping: number;
  maxKneeCompression: number;

  // ── fall ──────────────────────────────────────────────────────────────────
  fallLean: number;
  fallError: number;
  fallErrorTime: number;
  /**
   * How much of the internal authority counts as support when deciding whether
   * the skater is going down, 0..1.
   *
   * The balance-timeout test asks whether the lean is far from the lean the
   * EDGE would balance, and for how long. A skater using their arms and free
   * leg is deliberately away from that lean — so at 0, which is what the
   * package specifies, using the recovery authority is itself scored as
   * falling, and the harder the assist tier the sooner the skater goes down.
   *
   * 0 in `spec`, so that stays measurable. 1 credits it in full.
   */
  fallAuthorityCredit: number;

  // ── jumps ─────────────────────────────────────────────────────────────────
  // sim/jump.ts, after src/reference/JumpResolver.cpp. Every one of these is
  // inert while jumpMode is 0, which it is in every preset: pre-production-
  // plan.md §1 keeps jumps out of what the kill gate evaluates, and the lab
  // additionally forces them off under ?playtest=1.
  /** 0 off, 1 the plan's load-release hop (no rotation, no element), 2 full jumps. */
  jumpMode: number;
  /** Knee input at or above which a compression counts as a load. */
  jumpLoadKnee: number;
  /** Knee input below which a load is released: the release IS the takeoff. */
  jumpReleaseKnee: number;
  /** s. A deep knee held longer than this was a carve, not a load. */
  jumpLoadMax: number;
  /** m/s of vertical velocity at a perfect takeoff. Bible: 2.94 for a clean triple. */
  jumpImpulse: number;
  /** rad/s of spin a full carriage whip puts into an open body at takeoff. */
  jumpWhip: number;
  /** How much of the entry curve's yaw rate becomes rotation. */
  jumpRotBias: number;
  /** kg m^2 about the vertical, arms open and drawn in. Bible: 4.0 and 0.95. */
  inertiaOpen: number;
  inertiaTucked: number;
  /**
   * kg m^2. The tightest a jump draws in to in the air — arms crossed, legs
   * wrapped — which ω = L / I turns into revolutions. inertiaTucked is the
   * arms drawn in on the ice (the trunk's upper body, a spin's floor); the
   * air's tuck is tighter. The bible's 0.95 in every preset. 0.5 in the
   * trunk setups (2026-09-25, with armsWhipMode): what the angular momentum
   * a skater measurably takes off with, ~19-21 kg m^2/s scaled to this
   * skater (Frontiers in Sports and Active Living 2025), needs at the
   * ~30 rad/s doubles turn at. docs/open-constants.md.
   */
  jumpInertiaTucked: number;
  /** kg m^2 / s the arms can be drawn in or opened at. */
  inertiaPullRate: number;
  /** s either side of the release a toe strike counts as the pick. Bible: 90 ms. */
  toeWindow: number;
  /** rad/s of lean rate a zero-quality landing kicks into the body. */
  landingShock: number;
  /** Revolutions short that draw q, < and <<; data/calls-and-deductions.csv. */
  callQuarter: number;
  callUnder: number;
  callDowngrade: number;
  /**
   * 0: a jump is called from what it turned in the air alone. 1: at first
   * touchdown, from the turn the takeoff edge's own curve carried the body
   * through on the ice (from where it faced as the load began) — credited
   * up to callTakeoffCredit — plus the air's; the feet pivoting or skidding
   * off the edge is never credited, and past a q's worth (callQuarter) is a
   * cheated takeoff. The takeoff's, air's and landing's rotation are
   * reported apart (JumpResult).
   */
  rotationCallMode: number;
  /**
   * Which way a jump turns (issue #74). 0: every jump turns counter-clockwise,
   * the direction data/jump-definitions.csv is written for, and a takeoff that
   * would turn the other way leaves with no rotation at all. 1: a jump turns
   * the way its takeoff turns it. The entry edge's turn, read as the load
   * begins, is what "with the jump" and "against it" mean to the arms and the
   * wind-up; the spin the ice and the arms built decides the direction at the
   * release; a clockwise jump is identified, landed (LBO) and linked in
   * combination off the mirrored table. And on two feet at exactly equal
   * weight the support foot stays the one it was, instead of always the
   * right: without that a clockwise skater's two-foot glides were not the
   * counter-clockwise one's mirror, and the mirrored double loop fell in its
   * load (JPSE, 2026-11-09). Nothing is chosen in a
   * menu: a skater can turn a clockwise quad and a counter-clockwise triple if
   * they can skate both entrances.
   */
  jumpDirMode: number;
  /**
   * rev. The most of a takeoff edge's turn on the ice the call credits.
   * Authored: half, the operator's choice (2026-09-25). A measured double
   * loop turns 470 deg in the air (Frontiers in Sports and Active Living
   * 2025), so a clean one is carried the rest of the way by its takeoff
   * edge; a quarter would downgrade it.
   */
  callTakeoffCredit: number;
  /** Takeoff-edge error that draws ! and e; the same file. */
  callEdgeUnclear: number;
  callEdgeWrong: number;
  /**
   * 0..1: how much of the arms a WOUND-UP jump flies for the skater.
   *
   * The operator's direction (2026-09-13): the arms and body positioning are
   * partly automated from the jump's own geometry, more the more assisted the
   * preset, and only after an initiating action — a flick of the wind-up
   * (SkatingInput.windup) against the rotation before the release. Without the
   * flick nothing here runs and the jump is the manual one, bit for bit.
   *
   * With it: the whip at takeoff is at least jumpAssist x the flick, and in the
   * air the carriage is blended jumpAssist of the way toward what the geometry
   * asks — the arms that land the nearest whole revolution (half, for an axel)
   * the takeoff can really reach, opening early to check out when there is
   * rotation to spare (sim/jump.ts `assistedCarriage`).
   * It moves only the moment of inertia, at the arms' own rate: angular
   * momentum is still set at takeoff and conserved, so a takeoff that cannot
   * reach the revolution still comes down short. L3, chosen.
   *
   * spec 0.25, responsive 0.5, assisted 0.8.
   */
  jumpAssist: number;
  /** Wind-up past which a flick counts, 0..1 of the stick. */
  windupThreshold: number;
  /** s before the release inside which the flick still arms the jump. */
  windupWindow: number;

  // ── moves ─────────────────────────────────────────────────────────────────
  // The skating vocabulary beyond the carve: crossovers first. Added on the
  // operator's direction (2026-09-13), over pre-production-plan.md §1 the way
  // jumps were, and contained the way jumps are: 0 in every preset, forced to
  // 0 under ?playtest=1, and every lever below is inert at 0 — so no measured
  // block contains a move, and every number recorded so far still measures
  // the same thing.
  /** 0 the carve-only rig, 1 the moves: crossovers on a curve. */
  movesMode: number;
  /**
   * |blade tilt command| at or above which a push is a crossover rather than a
   * stroke, rad. The bible's A is "a straight stroke on a flat, a crossover on
   * a curve", and data/motion-primitives.json says the solver rejects a
   * crossover "below a minimum heading change, which is physically why you
   * cannot crossover in a straight line". This is that minimum, as a lean.
   */
  crossoverLean: number;
  /**
   * A push made skating backward, as a fraction of the same push forward.
   * data/motion-primitives.json has a back crossover gaining 1.05 m/s where a
   * forward one gains 1.15, and a back stroke 0.60 where a forward one gains
   * 0.75: pushing backward is slightly WEAKER, not stronger. The crossover
   * ratio is taken, since back crossovers are how skaters approach jumps.
   */
  backPushScale: number;
  /**
   * Seconds a turn's pivot takes on the middle of the blade. The blade turns
   * half a revolution about its contact; on the front of the rocker, where it
   * is tighter, it turns faster in proportion — "turns are executed on the
   * rocker" (bible §3.2) — and scrapes for less time.
   */
  turnTime: number;
  /**
   * Friction of a blade scraping across its own path while it pivots: the
   * speed a turn costs is muTurn g |sin a| integrated over the pivot, a the
   * angle between blade and path. Calibrated to data/motion-primitives.json's
   * three-turn, -0.45 m/s at 6 m/s.
   */
  muTurn: number;
  /**
   * A mohawk's second half, on the new foot, as a fraction of a three-turn's.
   * The data has a mohawk at -0.40 m/s against the three-turn's -0.45: the
   * placed foot scrapes less than the pivoting one.
   */
  mohawkScrub: number;
  /**
   * A choctaw's second half, on the new foot, as a fraction of a three-turn's.
   * The data has a choctaw at -0.55 m/s: the placed foot lands on the other
   * edge character and the arc reverses under it, so it scrapes more than a
   * mohawk's landing does, and more than the pivot itself.
   */
  choctawScrub: number;
  /**
   * A bracket's whole pivot, against a three-turn's, at the same entry speed
   * and rate. No motion-capture entry exists for it (data/motion-primitives.json
   * has only three-turn and mohawk) — authored from the bible's own difficulty
   * ordering (★★★ against ★), not measured. Above 1: fighting the curve
   * costs more, never less.
   */
  againstTurnScrub: number;
  /** m/s below which there is no edge to turn on. */
  turnMinSpeed: number;
  /**
   * The share of a turn's pivot rate left in the body as rotation a jump can
   * take off with (`spinCarry`). A skater who checks the turn keeps none of
   * it; one who takes off out of it, as a salchow does, keeps some.
   */
  turnCarry: number;
  /** Seconds that carried rotation takes to drain away. */
  turnCarryTime: number;
  /** 0..1, the held-stick threshold (raw axis, not radians, tracked as a running max over the whole
   *  pre-cusp half — TurnState's own `reverseHeld`) that asks a held Loop-candidate cusp to reverse
   *  the lobe instead — a Rocker from `turn`, a Counter from `bracket` (TURN_KIND's own comment).
   *  Deliberately well under game/controls.ts's own 0.35 digital-lean scale-down for schemes other
   *  than B ("a manageable shallow edge") — a threshold above what a keyboard press can even reach
   *  there would make the move unreachable outside scheme B, not merely hard. */
  rockerCounterStick: number;
  /**
   * rad/s a twizzle spins at with the arms in. data/motion-primitives.json's
   * twizzle is two revolutions over 4.5 m at 6 m/s: 16.8 rad/s.
   */
  twizzleRate: number;
  /** The share of that rate lost with the arms held all the way out (carriage 1). */
  twizzleArmsOut: number;
  /**
   * A twizzle's scrape as a share of a turn's (muTurn): it is made on the ball
   * of the foot, a smaller contact than a turn's rocker. Calibrated to the
   * data's -1.0 m/s for two revolutions at 6 m/s.
   */
  twizzleScrub: number;
  /** m/s below which a twizzle cannot start, and half of which ends one. */
  twizzleMinSpeed: number;
  /** Seconds for the stick's steer to bend a twizzle's path. */
  twizzleSteerTime: number;
  /** m/s a spin needs at entry. data/spin-positions.json's basic entries: 3.0. */
  spinMinSpeed: number;
  /**
   * Metres: the lever arm of the entry. A skater hooking into a spin at speed v
   * turns m v arm of travel into rotation about their own axis; the check of
   * the upper body (carriage at the press) is what makes the transfer clean.
   * 0.15 puts a 4 m/s upright entry, arms drawn in, at about 5 revolutions a
   * second and a camel at 2.5.
   */
  spinArm: number;
  /** 1/s: the angular momentum a centred spin loses to blade friction. */
  spinDecay: number;
  /** Extra 1/s of that loss per m/s of drift: "a wobbling spin dies fast". */
  spinTravelDecay: number;
  /** Share of the entry velocity left as drift once the hook has taken the rest. */
  spinTravelKeep: number;
  /** Seconds that drift takes to die away. */
  spinTravelTime: number;
  /** rad/s below which a spin cannot be held and checks out by itself. */
  spinMinOmega: number;
  /** m/s the check-out pushes the skater away onto the back edge. */
  spinExitSpeed: number;
  /** Knee at or above which a spin is a sit, and stick forward at or above which a camel. */
  spinSitKnee: number;
  spinCamelPitch: number;
  // ── mid-spin direction reversal ──────────────────────────────────────────
  // data/spin-features.json's spin.both_directions, "rare and spectacular...
  // physically this requires killing all angular momentum and regenerating it
  // in the opposite sense, so the simulation gets this almost for free: the
  // sign of L flips." Held lean opposite Sp.dir, past spinReverseStick, drains
  // angMomentum on top of the ordinary decay; once it is checked to near zero
  // the direction flips and regenerates, scaled by how hard the stick is held.
  /** 0..1, the held-stick threshold (raw axis, not radians) that starts a check. */
  spinReverseStick: number;
  /** Extra 1/s of angMomentum decay at full opposition (spinReverseStick's own scale, 0..1). */
  spinReverseRate: number;
  /** angMomentum at or below which a sustained check flips Sp.dir. Near zero: spinMinOmega's own too-slow exit is held off while against is past spinReverseStick, so this does not have to compete with it. */
  spinReverseFloor: number;
  /** angMomentum the flip regenerates, at full opposition — comparable to a fresh entry's own. */
  spinReverseRegen: number;
  // ── the foot change (a combination spin) ─────────────────────────────────
  // data/spin-features.json's change_foot_by_jump, difficult_change_of_foot
  // and all_three_positions_second_foot all need a real second foot to change
  // to — sim/moves.ts's spinTick triggers this on a fresh toe press (input.toe,
  // unused during a spin otherwise), briefly airborne on the same body, the
  // ordinary way a change-foot spin actually works: the blade leaves the ice
  // just long enough to land on the other one, spinning throughout.
  /** Seconds the change stays airborne — comfortably over the data's own 0.12 s floor and under
   *  its 0.4 s resume window, so a completed change always qualifies on both counts by construction. */
  spinFootChangeAirTime: number;
  /** Fraction of angMomentum the transfer costs, applied once at the moment the change triggers. */
  spinFootChangeLoss: number;
  /** m/s an Ina Bauer needs: it is a glide, and a slow one falls over. */
  inaBauerMinSpeed: number;
  /**
   * The body side-on to the travel, arms spread and arched back: its drag area
   * as a multiple of `cdA`.
   */
  inaBauerDrag: number;
  /**
   * Friction on the trailing blade, whose foot no one turns out a perfect
   * 180 degrees. With the drag, calibrated to data/motion-primitives.json's
   * Ina Bauer: -1.1 m/s over 6 m at 6 m/s.
   */
  inaBauerScrub: number;
  // ── the Spiral (one blade, free leg extended, any direction) ─────────────
  // data/motion-primitives.json's "spiral": pre.forward "any", unlike the Ina
  // Bauer's forward-only — the same button (solver.ts's HELD.InaBauer) reaches
  // either, chosen by weightR at the press: shared near evenly is the Ina
  // Bauer, on one foot is this.
  /** m/s a Spiral needs: it is a glide, and a slow one falls over. */
  spiralMinSpeed: number;
  /** The free leg extended, body held long: its drag area as a multiple of `cdA`.
   *  Measured: 1.6 loses about 0.9 m/s in one second at 6.4 m/s — data/motion-
   *  primitives.json's own -0.9 m/s over 7 m, no scrub term needed (one blade,
   *  no trailing-foot friction the way the Ina Bauer's own drag pairs with). */
  spiralDrag: number;
  /** Half-width of the "shared weight" zone around weightR 0.5 that still reaches an Ina Bauer
   *  instead — outside [spiralWeightBand, 1 - spiralWeightBand], the press is a Spiral. */
  spiralWeightBand: number;
  /**
   * The share of a jump's lift that comes from its approach speed, with the
   * moves on. A takeoff is not a leg pushing up from rest: the skater's travel
   * is blocked by the edge — or, for a toe jump, vaulted over the pick — and
   * part of it turns upward. Anchored per jump to data/entry-templates.json's
   * min_entry_speed_ms for a triple: at that speed a jump rises exactly as
   * `jumpImpulse` says, faster rises higher, slower lower. A toe jump without a
   * clean pick has nothing to vault over and gets none of it. A balance lever,
   * labelled as one.
   */
  jumpSpeedShare: number;

  // ── stamina ───────────────────────────────────────────────────────────────
  // design-bible.md §2.8: two pools, Wind (aerobic) and Legs (anaerobic),
  // draining and recovering at different rates and feeding back into jump
  // height, how tight a spin or jump air position can pull in, how deep an
  // edge still holds, and balance noise. src/reference/SkateSolver.cpp calls
  // UpdateStamina/StaminaGain but never defines either — only one number
  // survives from it (`staminaLegsPerPush`, its own S.LegPool -= 0.011f *
  // Knee) — so the rest is authored from the bible's own table, L2/L3, and 0
  // in every preset the way jumps, moves, music and the ice grid are.
  /** 0 the pools never move and every effect below is inert; 1 they drain and feed back. */
  staminaMode: number;
  /** 1/s: Wind's floor drain just from being on the ice. Bible: "elapsed time... continuously". */
  staminaWindTimeDrain: number;
  /** 1/s per (m/s)^2 of speed: the bulk of Wind's drain at pace. */
  staminaWindSpeedDrain: number;
  /** 1/s recovered while genuinely low-effort. Competes with the drain above; net positive only
   *  once speed and tilt are both low, which is the point. */
  staminaWindRecover: number;
  /** |tiltCmd| at or below which the skater counts as "low-effort", for both pools' recovery. */
  staminaLowEffortTilt: number;
  /** Legs lost per push, scaled by knee depth. Source: SkateSolver.cpp, S.LegPool -= 0.011f * Knee. */
  staminaLegsPerPush: number;
  /** 1/s per radian |tiltCmd| runs past depthShallow: Legs drain from holding
   *  a genuinely DEEP edge, not from ordinary cruising. */
  staminaLegsPerDeepEdge: number;
  /** Legs lost on one jump takeoff, flat, regardless of the jump's size. */
  staminaLegsPerJump: number;
  /**
   * 0: a jump costs its flat takeoff price, however it lands. 1: the takeoff still
   * pays it in full, so the flight is untouched, and touchdown settles up: half comes
   * back, and the landing is charged for the energy the ice took, per unit mass: the
   * fall, and whatever speed the blade could not keep. An
   * aligned landing keeps its speed and costs less than a crossways one; a bent
   * knee takes some of it in the muscle's stride. Off in every preset; on in the
   * Experimental setup (game/setups.ts), by the operator's choice.
   */
  staminaLandingMode: number;
  /** Legs per J/kg the landing gives up, at no knee absorption. AUTHORED, NOT MEASURED: set so a clean 3.8 m/s landing with a good knee costs about what it gave back from the takeoff. */
  staminaLandingCost: number;
  /** 1/s while spinning with the knee at or past a sit position (`spinSitKnee`). */
  staminaLegsPerSitSpin: number;
  /** 1/s recovered while low-effort — but only when Wind clears the floor below. */
  staminaLegsRecover: number;
  /** Wind must be at least this high for Legs to recover at all: "gated by Wind". */
  staminaLegsRecoverWindFloor: number;
  /** jumpImpulse multiplier at Legs 0. Bible: "Jump height falls... 1.00 -> 0.82". */
  staminaJumpImpulseMin: number;
  /** kg m^2: the tightest inertiaTucked can reach at Legs 0. Bible: "0.95 -> 1.55". */
  staminaInertiaFloorMax: number;
  /** rad subtracted from maxLean and maxTilt at Legs 0. Bible: "maximum sustainable lean -8 deg". */
  staminaMaxLeanLoss: number;
  /** m/s^2: baseline balance-loop noise amplitude, present only while staminaMode is on — 0 in
   *  every preset means the balance loop has no noise at all until this system is turned on. */
  staminaBalanceNoiseBase: number;
  /** Multiplier on that noise at Legs 0. Bible: "Balance noise grows... x1.0 -> x2.4". */
  staminaBalanceNoiseMax: number;

  // ── music ─────────────────────────────────────────────────────────────────
  // sim/music.ts, design-bible.md §2.1, §2.6, §5.2. Off in every preset the
  // way jumps and moves were: 0 here leaves every lever below inert, so
  // nothing measured so far changes.
  /** 0 off, 1 the rhythm layer: beat-timed crossover pushes and accent credit. */
  musicMode: number;
  /** Beats per minute of the assumed track — a game-layer track manifest can override this. */
  musicBpm: number;
  /**
   * s from the tick clock's zero to the track's first beat — the lead-in a
   * real recording almost always has. 0 for the rig's placeholder grid; a
   * track manifest supplies its own, itself an aubiotrack estimate pending
   * hand correction (bible §5.2: "let the player correct the grid by hand").
   */
  musicOffset: number;
  /** Beats to a bar — also this rig's placeholder accent spacing; see sim/music.ts. */
  musicBeatsPerBar: number;
  /** Bars to a phrase; the last downbeat of one is its climax, worth 3x credit. */
  musicBarsPerPhrase: number;
  /**
   * s either side of a beat a crossover's push still counts as on tempo.
   * Authored here, not measured: the bible specifies the mechanic ("each push
   * has a beat window") but not this tolerance. Playtest it (bible §2.6).
   */
  musicBeatWindow: number;
  /** s either side of an accent a turn or landing still earns credit. Bible: 80 ms. */
  musicAccentWindow: number;
  /** A crossover push that misses its beat window, as a fraction of a hit. Bible: 45%. */
  musicMissedPushScale: number;

  // ── hype ──────────────────────────────────────────────────────────────────
  // The operator's own bridge (2026-09-1x): "the stamina, strength, flow
  // state and hype from successive trick landing has to be the bridge
  // between the musical and career parts of the game... engaging more and
  // more assist engines with performance increases." Not in the design
  // bible under this name — authored from that brief, L3 throughout — and
  // deliberately does not wait for flow (bible §2.6), a separate,
  // still-unbuilt system. 0 in every preset, the same convention as
  // everything else here; reads `musicMode`'s own accent events when both
  // are on, but needs neither music nor stamina to function on its own.
  /** 0 off, 1 successive clean landings build hype and it feeds a small assist. */
  hypeMode: number;
  /** Hype added per clean landing (no fall, step-out or two-foot), scaled by landingQuality. */
  hypeLandingGain: number;
  /** Extra share of that gain per consecutive clean landing already in the streak. */
  hypeStreakBonus: number;
  /** Flat bonus when the same landing also earned a musicMode accent (sim/music.ts). */
  hypeMusicBonus: number;
  /** 1/s: hype fades on its own, so a bare meter is not a permanent buff. */
  hypeDecayPerSecond: number;
  /** Share of banked hype a fall costs, on top of resetting the streak. */
  hypeFallLoss: number;
  /** controlLatency multiplier at hype 1: the neuromuscular lag shrinks. */
  hypeControlLatencyMin: number;
  /** internalMax multiplier at hype 1: more recovery authority to spend. */
  hypeInternalMaxGain: number;
  /** angulationLimit multiplier at hype 1: the blade may run a little deeper than the body leans. */
  hypeAngulationGain: number;

  // ── flow ──────────────────────────────────────────────────────────────────
  // design-bible.md §2.6: "a single value in [0,1], integrated continuously".
  // "Turns on the beat grid" beyond a flat bonus is not modelled; README.md
  // says so. "Dead air between elements" is flowDeadAirTime/-Loss;
  // "alternating lobes" / "repeated lobes in the same direction" (one
  // signal, not two — solver.ts §14's curvature-direction tracker) is
  // flowLobeMinHoldTime/-AlternateGain/-RepeatLoss. Feeds "stamina
  // efficiency" (bible: "high flow means... cheaper to skate well") while
  // both flowMode and staminaMode are on. 0 in every preset.
  /** 0 off, 1 flow is integrated and feeds stamina efficiency. */
  flowMode: number;
  /** Flow gained per second on a real, unskidded, held edge (REGIME.Carve or .Edge) while moving. */
  flowCarveGain: number;
  /** Flow lost per second on a flat blade while moving: "skating on flat feet". */
  flowFlatLoss: number;
  /** Flow lost per second while skidding: "skids and chops". */
  flowSkidLoss: number;
  /** Flow lost per second under MOVING speed: "stopping or coasting straight". */
  flowStopLoss: number;
  /** Flat bonus when a turn's cusp or a jump's landing lands within musicMode's own accent window. */
  flowBeatGain: number;
  /** Local ice condition (sim/ice.ts) at or past this counts as "damaged" for flow. */
  flowDamagedIceThreshold: number;
  /** Flow lost per second on damaged ice past the threshold above, while iceGridMode is on. */
  flowDamagedIceLoss: number;
  /** Seconds after an element (a turn/twizzle/spin/Ina Bauer or a jump) finishes before "dead air" starts costing. */
  flowDeadAirTime: number;
  /** Flow lost per second past flowDeadAirTime with no new element under way: "dead air between elements". */
  flowDeadAirLoss: number;
  /** s a curve's sign must hold, unbroken, before it counts as an established lobe rather than noise. */
  flowLobeMinHoldTime: number;
  /** Flat flow bonus when a newly established lobe opposes the one before it: "alternating lobes". */
  flowLobeAlternateGain: number;
  /** Flat flow loss when a newly established lobe matches the one before it: "repeated lobes in the same direction". */
  flowLobeRepeatLoss: number;
  /** Wind drain multiplier at flow 1: "cheaper to skate well". */
  flowStaminaEfficiencyMin: number;

  // ── rink ──────────────────────────────────────────────────────────────────
  /**
   * m: the ice at centre ice minus the ice at the side and end boards. Positive
   * is a crown (convex), negative a bowl (concave), 0 a flat sheet — which it
   * is in every preset, and the solver then skips the rink entirely.
   *
   * The shape is h = relief (1 - (x/a)^2 - (y/b)^2) inside the boards and flat
   * beyond them, a and b the half-length and half-width, centred on the origin;
   * the corners sit twice as far from centre height as the board midpoints.
   * Gravity along the ice is -g grad h (sim/blade.ts `rinkSlopeAccel`).
   *
   * It is here because a rink is not a plane, and a glide measured on a shaped
   * one measures the slope as much as the friction (data/validation/README.md,
   * the venue record). Named shapes are in RINKS below. Every value is L3.
   */
  rinkRelief: number;
  /** m, half the rink's length (along x) and width (along y). */
  rinkHalfLength: number;
  rinkHalfWidth: number;
  /**
   * rad: a floating rink's tilt (the owner, 2026-12-16: "a floating ice rink
   * that slowly shifts and sways beneath the skater like a spinning top").
   * The sheet is a plane tipped by this angle whose low side goes round the
   * compass once every `rinkTiltPeriod` (a top's precession), the angle itself
   * swelling and easing by `rinkTiltNod` of itself every `rinkTiltNodPeriod`
   * (its nutation). Gravity along the ice is g sin(tilt) toward the low side
   * (sim/blade.ts `rinkTiltAccel`), applied like the relief: along the travel
   * only, and only with speed. 0 in every preset, and the solver then skips
   * it. Set by game/floating.ts; every value there is AUTHORED (L3).
   */
  rinkTilt: number;
  /** s: one turn of the low side round the compass. */
  rinkTiltPeriod: number;
  /** Share of rinkTilt the angle swells and eases by, 0..<1. */
  rinkTiltNod: number;
  /** s: one swell-and-ease of the angle. */
  rinkTiltNodPeriod: number;

  // ── ice wear ──────────────────────────────────────────────────────────────
  // sim/ice.ts, design-bible.md §3.2: a grid over the rink storing damage and
  // snow, written by every blade pass and read back into friction and bite.
  // The grid itself lives outside Params — an IceGrid, passed into step()
  // explicitly, never a hidden global — so at `iceGridMode` 0, or with no
  // grid passed at all, nothing below is ever read and nothing kinematic
  // changes. 0 in every preset, the way jumps, moves and music are.
  /** 0 the sheet never wears; 1 every blade pass writes it and reads it back. */
  iceGridMode: number;

  // ── slip ──────────────────────────────────────────────────────────────────
  /**
   * 0: the travel is carried round with the blades every tick, so a blade
   * can never point across its path (every measurement before stage B).
   * 1: the travel and the blades are separate. The rocker still steers the
   * blades along their arc, at the along-blade speed over the arc's radius;
   * the travel follows only as far as the edges can hold (biteCapacity),
   * and past that the blades scrape sideways at muSkid · N — bible §2.2's
   * "the edge lets go... speed bleeds off through μ_skid". A flat blade
   * scrapes at no more than its own small bite. No new state: the slip angle
   * is the velocity against the heading, both already there.
   */
  slipMode: number;
  /**
   * rad. The edge at which a scrape runs at exactly muSkid · N. A scrape
   * follows the grip curve (biteCapacity): an edge dug in toward the travel
   * scrapes harder the deeper it goes, a flat blade barely at all, so a skater
   * controls a stop with the edge the way they control a carve. Authored —
   * see docs/open-constants.md; fixed by the stopping distance of a hockey
   * stop from a known speed and edge.
   */
  scrapeRefTilt: number;
  /**
   * m. A figure blade's length, 270-300 mm by boot size. The heel/toe contact
   * (contactS) sits (contactS - 0.5) of it ahead of the boot's centre, and a
   * scrape pushing there twists the body: THE DIG. With slipMode 1 that
   * angular impulse is carried into the takeoff (spinCarry), so a dig on the
   * toe and a dig on the heel wind the body opposite ways.
   */
  bladeLength: number;

  // ── torque (stage C) ──────────────────────────────────────────────────────
  /**
   * 0: the body turns only as the edges carve it (every measurement before
   * stage C). 1, with slipMode 1: the body is two — the upper body (torso and
   * arms) and the lower (hips, legs, blades) — and the arms' wind-up is a
   * muscle torque between them. While the edges can hold the lower body on
   * its carve the twist only winds the shoulders; past what the blades can
   * resist (pivot capacity: grip x contact length / 4) the feet pivot, and
   * the slip solve makes what they pivot into a skid.
   */
  torqueMode: number;
  /** kg m². Hips, legs and skates about the long axis. Authored. */
  lowerBodyInertia: number;
  /** rad. Shoulders against hips at full wind-up. Authored (~45°). */
  twistMax: number;
  /** N m. The most the trunk's rotators give. Authored for a small skater. */
  twistTorqueMax: number;
  /** N m / rad and N m s / rad: the trunk's PD toward the wind-up asked for. Authored. */
  twistStiffness: number;
  twistDamping: number;
  /**
   * m. How deep a gliding blade sits in the ice, which with the rocker sets
   * how much of it is in contact: chord = 2 sqrt(2 rho depth). 0.18 mm is the
   * measured rut depth of a hockey blade (docs/ice-literature.md, LEVER 2022).
   */
  contactDepth: number;
  /**
   * The same rut's width, m, and the load that made it, N (LEVER 2022: 4.16 mm
   * under a 77 kg hockey skater). The rut's cross-section, depth x width, is
   * taken to scale with load (constant indentation pressure — a
   * simplification the paper itself cautions on, p. 340). A flat blade
   * spreads it across the rut's width; an edge at tilt t cuts a wedge, so the
   * same area goes sqrt(2 area tan t) deep. A loaded deep edge therefore has
   * far more blade in the ice, and resists twisting far more, than a glide.
   */
  rutWidth: number;
  rutLoad: number;

  // ── feet (stage B2) ───────────────────────────────────────────────────────
  /**
   * 0: both blades point along the body. 1, with slipMode 1: each foot turns
   * in its hip (SkatingInput.toeOut, toeOutSplit) — out as far as `turnout`
   * allows, in as far as `hipInternal` — and each blade grips or scrapes
   * against its own sideways travel. Snowplow, T-stop, spread eagle and a
   * hockey stop's feet come out of that and the edges.
   */
  footMode: number;
  /**
   * 0..1. The skater's external hip rotation, as a fraction of 90° per foot:
   * 1 is a flat 180° line between the feet. design-bible.md §4.3 puts turnout
   * on the body; data/motion-primitives.json's spread eagle asks 0.75. 0.5
   * (45° a foot) is the reference skater, authored.
   */
  turnout: number;
  /** rad. How far a foot turns in (internal hip rotation). Authored (~35°). */
  hipInternal: number;
  /** rad/s. How fast the legs turn a foot in its hip. Authored. */
  footTurnRate: number;

  // ── speed into spin ───────────────────────────────────────────────────────
  /**
   * 0: the takeoff's block turns approach speed into height only. 1: the
   * block is an impulse where the blade meets the ice, and a leaning skater's
   * blade is not under the centre of mass — it is leg length x sin(lean) to
   * the side — so the block also turns the body: dL = r x dp, carried into
   * the takeoff's angular momentum. Faster entries and deeper edges, more
   * spin; the geometry sets its direction. No new constant.
   */
  speedSpinMode: number;

  // ── the free leg (torqueMode) ─────────────────────────────────────────────
  /**
   * 0: no free leg. 1, with torqueMode: the unweighted leg is a third body,
   * swung round the body's axis by the hip toward SkatingInput.freeLeg (0
   * behind, 1 forward and round). Its reaction lands on the lower body, so —
   * like the shoulders — it makes net spin only while the edge holds the foot,
   * and the takeoff carries its swing. A right free leg swinging forward turns
   * counter-clockwise, a left one clockwise. With both feet down there is no
   * free leg.
   */
  freeLegMode: number;
  /** Share of body mass in one leg: thigh 0.100 + shank 0.0465 + foot 0.0145 (Dempster, via Winter's tables). */
  freeLegMass: number;
  /** m. The free leg's centre from the body's axis, swung out. Authored. */
  freeLegReach: number;
  /** rad. Half the free leg's arc round the body, behind to in front. Authored (~70°). */
  freeLegArc: number;
  /** The hip's PD toward the asked swing (N m/rad, N m s/rad) and its ceiling (N m). Authored; the ceiling is unvalidated (docs/open-constants.md) — do not tune it to a jump. */
  freeLegStiffness: number;
  freeLegDamping: number;
  freeLegTorqueMax: number;
  /**
   * 0..1, the highest the free leg can be raised (0.5 hip height, 1 straight
   * up), the hip's range. data/spin-positions.json gates positions on the
   * same scale (requires_flexibility: catch-foot 0.6, haircutter 0.75,
   * Biellmann 0.85; the standing split 0.9). Authored: 0.6, a trained
   * skater's arabesque a little above the hip.
   */
  flexibility: number;
  /** Legs drained per second holding the free leg up at the hip's full torque (staminaMode). Authored. */
  staminaLegsPerLegHold: number;
  /**
   * The hip through a jump's push-off (pushOffMode). 0: the hip's PD tracks
   * the asked swing as everywhere — so as the leg nears a pose that has
   * stopped moving, its damping brakes it on the ice, and the gripping blade
   * takes that momentum back before blade-off (test/free-leg-timing.ts). 1:
   * swing-through — while the push is on the ice, the hip does not brake a
   * leg swinging the way it is asked until the leg is past its own arc
   * (freeLegArc, the joint's range): the PD's damper pulling it back toward
   * the asked speed (none, once a pose is asked and held) and its spring past
   * an overshot pose are dropped; what drives the swing, and braking past the
   * arc, are as before, within freeLegTorqueMax. The leg leaves the ice
   * still moving and the air inherits it. Nothing authored.
   */
  freeLegSwingThroughMode: number;

  // ── the arms' whip through the edge (torqueMode) ──────────────────────────
  /**
   * 0: the arms' whip is put into the jump at takeoff — inertiaOpen x
   * jumpWhip x the carriage (JumpResolver.cpp), whichever way the arms are
   * swung, and it passes through nothing. 1, with torqueMode: the arms swing
   * round the body while the knee loads, driven toward that same angular
   * momentum at up to armsWhipTorque, and the swing's reaction lands on the
   * lower body like the trunk's and the free leg's. The ice answers it only
   * as far as the edge's pivot grip can (pivotCapacity), shared with the
   * trunk: over a deep held edge the swing becomes spin, over a flat or
   * skidding blade it pivots the feet the other way and nets almost nothing.
   * Arms wound against the jump (SkatingInput.windup clockwise) swing the
   * other way and take spin away. Takeoff angular momentum is generated on
   * the ice through the approach and the takeoff (Frontiers in Sports and
   * Active Living 2025, "Comparisons of angular momentum at takeoff in six
   * types of jumps in women's figure skating": 0.133-0.152 m h^2 for
   * doubles, about 15-17 kg m^2/s for 47 kg at 1.55 m).
   */
  armsWhipMode: number;
  /**
   * 0: a jump leaves the ice the tick the knee is released, and its upward
   * speed is simply given it. 1: the release starts the push-off — the
   * blade stays on the ice for pushOffTime, and the upward speed the legs
   * give the takeoff comes through it, m v / pushOffTime on top of the
   * body's weight — so the edge's grip, which scales with its load, is
   * highest while the swing finishes. The ballistics are unchanged.
   */
  pushOffMode: number;
  /**
   * The push's mechanics (with pushOffMode 1). 0: the legs' upward speed is
   * given — jumpImpulse, scaled by the load's timing and depth — and the
   * leg itself barely extends through the push (the knee's rate limit):
   * 2.44 m/s from ~2.5 cm of travel, which would take ~12 body weights, not
   * the ~3 the blade carries. 1: the push drives the leg, at a constant
   * force, from its loaded length to straight in the push's time (whole
   * ticks of pushOffTime); the blade carries m (g + a) through the leg's
   * own acceleration, and the takeoff leaves at the leg's speed as it
   * straightens, 2 x travel / time from rest — plus the approach's vault
   * as before. A deeper load is more travel, so more lift. Nothing authored:
   * the travel is the leg's (comHeight, maxKneeCompression), the time the push's.
   */
  pushMechanicsMode: number;
  /**
   * 0: once the trunk's torque is more than the edges can hold
   * (pivotCapacity), the feet pivot resisted only by the scrape's share of
   * it at once. 1: a pivoting blade still bears on the walls of the groove
   * it cut until it has turned out of it — rutWidth over half its chord in
   * the ice, a few degrees — and its grip falls to the scrape's share across
   * that angle. Nothing authored: the groove is the rut's own geometry.
   */
  pivotGrooveMode: number;
  /**
   * The normal force is not the weight. 0: the mass a blade carries round a
   * curve is its load over g, so a knee's bend took force off the curve and
   * a jump's push put three times as much on, throwing the lean upright. 1:
   * a blade carries its share of the body's mass (sim/solver.ts bladeMass):
   * a bend or a push changes the grip, not the force the curve needs. The
   * lean tips under g either way — the leg pushes along itself, through the
   * centre of mass.
   */
  normalLoadMode: number;
  /**
   * s. How long a push-off (pushOffMode 1) stays on the ice. Authored: a
   * jump's takeoff is a push of about 0.1-0.15 s; 0.12 s puts ~3 body
   * weights through the blade for this skater's ~2.6 m/s from the legs.
   * docs/open-constants.md.
   */
  pushOffTime: number;
  /** N m. The most the shoulders swing the arms round the body with. Authored: the trunk's own ceiling (twistTorqueMax). */
  armsWhipTorque: number;

  // ── the fore-aft pendulum ─────────────────────────────────────────────────
  /**
   * 0: SkatingInput.pitch puts the contact on the rocker directly, and the
   * body has no fore-aft lean. 1: the body is a second inverted pendulum
   * along the support blade (big_reffg.txt §3.5, the lateral one's mirror).
   * The pitch input asks for a lean toward toe or heel; the ankle moves the
   * contact along the blade to hold it, and the blade's own length is its
   * whole authority. Braking pitches the body forward, speeding up pitches it
   * back; past what the blade can catch, the skater goes down. With no
   * acceleration the contact settles where pitch 0 used to put it directly.
   */
  pitchMode: number;
  /** How hard the ankle draws the capture point to the asked lean: 1 closes
   *  the gap at the pendulum's own rate, sqrt(g / L). Authored. */
  pitchGain: number;

  /**
   * 0: the ankle is the fore-aft pendulum's only authority. 1 (with
   * pitchMode 1): the arms and trunk too — counter-rotation (Hof 2007),
   * which turns the body over the blade without moving the contact and
   * without any force from the ice. The contact demand is split by speed, as
   * a standing human splits it (Horak & Nashner 1986: ankle for slow, hip for
   * fast): the ankle follows it over pitchAnkleTau, the arms take the rest
   * within what of internalMax the lateral balance leaves them (one pair of
   * arms, one vector).
   */
  pitchInternalMode: number;
  /**
   * s. pitchInternalMode: how quickly the ankle takes over the contact demand
   * from the arms — the crossover of the split, 1/(2 pi 1 Hz): ankle below
   * about 1 Hz, hips and arms above (Horak & Nashner 1986's ankle/hip
   * strategies; the crossover frequency itself authored). Swept 2026-09-24
   * (test/pitch-gain-sweep.ts notes): 0.16 takes the counter-movement from
   * 10.4 to 3.4 cm and brings the contact to a toe lean in 1.30 s (1.08
   * ankle alone); the lateral washout's 1.5 s left the arms holding the lean
   * for ~5 s and halved the early dig.
   */
  pitchAnkleTau: number;

  // ── the weight transfer ───────────────────────────────────────────────────
  /**
   * 0: each blade's share of the body's load is the weight input's, from one
   * tick to the next — a pad's 0 / 0.5 / 1 moves the whole body from one
   * blade to the other in 1/120 s, and the stance jumps under it (measured
   * 2026-11-14: 100/0 to 50/50 in one tick, the left contact 12 cm sideways
   * in the same tick). 1: the legs move the load between the blades over
   * time. The share follows the asked one as a critically damped second-order
   * response (no overshoot, its rate continuous), and the stance moves with
   * it: the blade taking the load comes under the pendulum's base, the one
   * giving it up goes out a stance's width, and it leaves the ice when its
   * share reaches zero, not when the input changes. A pivot, a spin and an Ina
   * Bauer still own their foot outright, and a landing comes down on the
   * foot it lands on — those set the share at once.
   */
  weightTransferMode: number;
  /**
   * s. weightTransferMode: how long the legs take to move the whole body from
   * one blade to the other (to within 0.5 %). AUTHORED, not measured: chosen
   * inside the double-support times of a stride; to be measured against
   * reference skating.
   */
  weightTransferTime: number;
  /**
   * 0: the beat's automatic crossovers (game/full-controls.ts autoCrossover)
   * run whenever the skater is backward on a deep enough curve, except once a
   * jump is loading (the standing knee at jumpLoadKnee, or the Load phase).
   * 1: the standing trigger held toward a load also stops them — on one foot,
   * not mid-push, pulled past the snap window (GESTURE_TICKS), so a hold is
   * not a pump. The owner's option for Hand_off.md open question 2 (2026-11-18,
   * measured in docs/beatcross-2026-11.md): a crossover puts the weight on both
   * feet, and with weightTransferMode 1 the return takes up to
   * weightTransferTime, so a load just after a beat can begin on two feet.
   * Mapping only: the solver never reads it.
   */
  beatCrossoverHoldSuppress: number;
  /**
   * The boards assist (game/rink.ts; the owner, 2026-11-27: Beginner mode and
   * the tutorial lessons only, so a learner cannot get hung up on the walls).
   * 0: the boards as they are, a bounce or a crash. 1: no bounce and no crash;
   * she is put back on the ice, keeps her speed along the boards, and slow
   * against them she pushes off with her hands (BOARDS_PUSH_OFF). Game-only:
   * the solver never reads it; it rides in Params so a replay plays it back.
   */
  boardsAssistMode: number;
  /**
   * Getting unstuck from the boards, every mode (game/rink.ts; the owner, 2026-11-27: "she doesn't
   * get stuck on the walls anymore"). 0: as before. 1: slow against the boards (under
   * BOARDS_PUSH_OFF), she pushes off with her hands along her blade, away from them; the bounce and
   * the crash are unchanged (boardsAssistMode removes those, for learners only). Game-only.
   */
  boardsUnstickMode: number;
  /**
   * THE STANDING START (the owner, 2026-11-27: "so it doesn't take 3 seconds to get the skater up
   * to momentum"). 0: a push from rest is the cruising stroke. 1: from rest a push is a running
   * start, blending back into the cruising stroke by startPushSpeed:
   *  - the pushing blade turns out to startPushBeta (90°, the T-start: the push straight back, all of
   *    it forward), where the cruising stroke's strokeBeta (37°) sends only sin 37° = 0.6 forward;
   *  - the leg pushes startPushGain times harder (a muscle is strongest slowest).
   * Measured (docs/stroke-start-2026-11-27.md): a tap reaches 2 m/s in 1.31 s (was 3.48), RT full
   * 3 m/s in 1.71 s (was 3.52); cruising is untouched above startPushSpeed.
   */
  startPushMode: number;
  /** rad, the pushing blade's turn-out at rest. AUTHORED: 90°, the geometric limit (a push straight back). */
  startPushBeta: number;
  /**
   * The push's force at rest over the cruising stroke's. AUTHORED: 2, the most the pushing blade's
   * grip carries (biteCapacity, ~400 N): at 2 it clips 12 of 910 stroke ticks, at 5 it clips 43,
   * so more buys almost nothing (docs/stroke-start-2026-11-27.md).
   */
  startPushGain: number;
  /** m/s by which the start has blended back into the cruising stroke. AUTHORED: 3 m/s, an easy glide. */
  startPushSpeed: number;
  /**
   * Crossed placement on a crossover (owner's choice, 2026-11-19). 0: contacts
   * stay on their own sides of the body (unchanged from main). 1: during a
   * crossover's under-push the outside blade is placed past the skating blade's
   * line on the far side (with authored crossing clearance, no interpenetration),
   * and the stance, centre of pressure and support signal follow it.
   */
  crossPlaceMode: number;
  /**
   * The body sways over a planted blade (2026-11-20). With weightTransferMode
   * 1 the stance moves with the load, so at 0 a weight shift slides both
   * blades sideways under a centre of mass that keeps its path. At 1, each
   * tick the legs move the load, the centre of mass moves by the same amount
   * the other way, so the blades stay where they were planted and the body
   * goes over them. The load then follows a minimum-jerk curve over
   * comSwayTransferTime (its acceleration starts and ends at zero, where
   * weightTransferMode's critically damped response starts at its peak), and
   * the push that moves the body goes into the blades: the stance takes the
   * opposite impulse, which their bite holds or doesn't (a skid). Only with
   * weightTransferMode 1; a share set outright (a move that owns its foot, a
   * landing) does not sway. 0 leaves weightTransferMode exactly as it was.
   */
  comSwayMode: number;
  /** s for a load change under comSwayMode 1, start to finish (minimum jerk). AUTHORED, 2026-11-20. */
  comSwayTransferTime: number;
  /**
   * 1: the arms opening or closing on the ice change the upper body's inertia,
   * not its angular momentum — the trunk's twist rate scales by old over new
   * upper inertia when the carriage moves, as a spinner's does. 0: the twist
   * rate carries across the change, so the upper body's spin (inertia x rate)
   * jumps with it: the grip search's free L (2026-11-01), where the arms
   * stepped open on the release tick read L 41.43 for a takeoff worth 14.97.
   * Changes nothing while the carriage holds still. 2026-12-17, 0 everywhere
   * until the owner picks.
   */
  twistConserveMode: number;

  // ── the toe pick ──────────────────────────────────────────────────────────
  /**
   * 0: nothing raises FALL.ToePickTrip. 1: a loaded blade whose contact sits
   * at the pick's root, travelling toward its toe, catches the pick and trips
   * the skater (big_reffg.txt §3.5 and EDGE-005: s >= s_toe with v > v_trip).
   * Backward, the pick trails and only strikes — what the toe jumps plant.
   * Only with pitchMode 1: the trip is the fore-aft pendulum's to throw.
   */
  toePickMode: number;
  /** m from the blade's centre toward the toe past which the pick bites.
   *  big_reffg.txt's ToePickEngagePos, authored there. */
  toePickEngage: number;
  /** m/s toward the toe above which a biting pick trips the skater rather
   *  than stopping them. big_reffg.txt's ToePickTripSpeed, authored there. */
  toePickTripSpeed: number;
  /**
   * TEST / DEBUG ORACLE — never on in a setup. 0: the dig pushes where the
   * blade meets the ice, blade[i].contactS. 1 (with pitchMode 1): where the
   * input asked for the contact (SkaterState.contactAsked) — the pre-pendulum
   * dig, reproduced beside the real one to show why its numbers were wrong:
   * under the pendulum it pushes where the blade is not meeting the ice.
   */
  digOracle: number;
  /**
   * TEST-ONLY diagnostic, never in a setup (test/takeoff-budget.ts): what the
   * balance loop does to a jump's takeoff. While a jump loads (and through a
   * push-off): 0, as always; 1, the loop's counter-steer — its lean-error and
   * lean-rate terms — is taken out, the lean's own feed-forward left; 2, the
   * blade's edge command is held where it stands, the loop not asked at all;
   * 3, the counter-steer out only through the push-off (pushOffMode); 4,
   * only its lean-error term out; 5, only its lean-rate term out.
   */
  diagTakeoffBalance: number;
  /**
   * 0: through a jump's load the balance loop trims the edge to the lean it
   * holds, as on any edge — and so counter-steers against the takeoff edge
   * deepening and curling on the rocker (test/takeoff-budget.ts 'ab'). 1:
   * edge commitment — once the load begins the loop's feedback fades out
   * over edgeCommitTime and the skater rides the curve the asked lean
   * carves (its feed-forward), uncorrected, until the blade leaves.
   */
  edgeCommitMode: number;
  /** s of the load over which edge commitment (edgeCommitMode) fades the balance loop's feedback out. Authored; measured over a range. */
  edgeCommitTime: number;
  /**
   * 0: the lean and the fore-aft pitch stop at blade-off — the lean's rate
   * is zeroed at takeoff, both are frozen through the air — and the landing
   * scores the balance error the takeoff edge left. 1: torque-free flight.
   * Gravity acts through the centre of mass, so nothing in the air turns
   * the body about it: the roll and pitch the takeoff launched keep their
   * angular momentum. The model has no roll or pitch inertia that posture
   * changes (the tuck moves the yaw inertia alone), so here that is their
   * rates, carried unchanged; the yaw is L / I, as always. Blade-off ends
   * the ground's balance state (its timers, the arms' held share); the
   * takeoff's balance error is kept for diagnostics only; touchdown starts
   * a fresh contact, and whether the landing holds is the ice's to decide
   * from the landing's own state. No righting, no damping, no snap.
   */
  airPostureMode: number;
  /** Local wear a single pass adds, saturating at 1. No data file gives a
   *  rate for this — authored to visibly dull a sheet over a session's worth
   *  of laps, not a single stroke. */
  iceDamagePerPass: number;
  /** Snow per (m/s^2 of skid scrub) x dt: the same excess acceleration
   *  step 5 already scrubs off as speed ("mu_skid * excess * dt is a speed
   *  decrement, which is where the snow comes from"), deposited here instead
   *  of only being spent as a loss. */
  iceSnowPerScrub: number;
  /** Longitudinal glide friction at full wear, blended with muGlide by local
   *  condition. Bible: "rising toward 0.015 on soft or chewed ice." */
  iceMuChewed: number;
  /** Share of bite capacity full wear removes, 0..1: "damage... lowers bite." */
  iceBiteLossMax: number;

  // ── skater ────────────────────────────────────────────────────────────────
  mass: number;
  comHeight: number;
  stanceHalfWidth: number;
  gravity: number;
}

export const DEFAULT_PARAMS: Params = {
  rocker: 2.05,
  rockerToeFraction: 0.55,
  rockerToeOnset: 0.55,
  sharpness: 1.0,

  iceHardness: 1.0,
  muGlide: 0.006,
  muEdgeGain: 0.6,
  muSkid: 0.35,
  airDensity: 1.29,
  cdA: 0.495,

  biteC0: 0.08,
  biteC1: 3.5,
  carveDemand: 0.5,

  flatThreshold: 0.070,     // 4 deg
  flatHysteresis: 0.026,    // 1.5 deg
  depthShallow: 0.21,       // 12 deg
  depthDeep: 0.44,          // 25 deg
  minDwell: 0.12,
  dirSpeedEps: 0.15,

  maxLean: 1.13,            // ~65 deg, where the bible says the blade washes out
  maxTilt: 1.13,
  balanceKp: 39.0,
  balanceKd: 8.0,
  angulationLimit: 0.35,    // 20 deg
  controlLatency: 0.12,
  internalGain: 6.0,
  internalRateGain: 0.0,    // the package has no rate term; see the field comment
  internalWashout: 0.0,     // nor any limit on holding it out; see the field comment
  internalMax: 1.5,
  copGain: 12.0,
  copRateGain: 0.0,         // the package has no rate term here either; see the field comment
  copCommandShare: 0.0,     // nor any aim but the edge's balance; see the field comment
  minSpeedForCurv: 0.5,
  splitTiltMax: 0.35,       // 20 deg apart at full deflection

  strokePower: 3.2,
  strokeBeta: 0.65,          // 37 deg
  strokeDuration: 0.30,
  strokeEdge: 0.35,          // 20 deg

  kneeRate: 3.5,
  kneeSpring: 120.0,
  kneeDamping: 18.0,
  maxKneeCompression: 0.25,

  fallLean: 1.13,
  fallError: 0.35,
  fallErrorTime: 0.35,
  fallAuthorityCredit: 0.0,   // the package credits none of it; see the field comment

  jumpMode: 0,
  jumpLoadKnee: 0.7,
  jumpReleaseKnee: 0.45,
  jumpLoadMax: 1.0,
  jumpImpulse: 2.94,
  jumpWhip: 9.5,             // JumpResolver.cpp
  jumpRotBias: 1.0,
  inertiaOpen: 4.0,
  inertiaTucked: 0.95,
  jumpInertiaTucked: 0.95,
  inertiaPullRate: 11.0,     // JumpResolver.cpp
  toeWindow: 0.09,
  landingShock: 1.5,
  callQuarter: 0.125,
  callUnder: 0.25,
  callDowngrade: 0.5,
  rotationCallMode: 0,
  jumpDirMode: 0,
  callTakeoffCredit: 0.5,
  callEdgeUnclear: 0.25,
  callEdgeWrong: 0.55,
  jumpAssist: 0.25,          // the operator's override of spec, like jumps themselves; 0 is the package
  windupThreshold: 0.6,
  windupWindow: 0.6,

  movesMode: 0,
  crossoverLean: 0.21,       // 12 deg: the shallow-edge boundary
  backPushScale: 0.91,       // 1.05 / 1.15, data/motion-primitives.json
  turnTime: 0.30,
  muTurn: 0.20,              // three-turn -0.45 m/s at 6 m/s with glide and drag, data/motion-primitives.json
  mohawkScrub: 0.78,         // mohawk -0.40 m/s, the same file
  choctawScrub: 1.65,        // choctaw -0.55 m/s at 6 m/s, the same file (measured 0.548)
  againstTurnScrub: 1.35,    // authored, not measured; see the field comment
  turnMinSpeed: 1.0,
  turnCarry: 0.11,           // a three-turn entry worth about a third of a revolution at a full whip
  turnCarryTime: 0.5,
  rockerCounterStick: 0.2,
  twizzleRate: 16.0,
  twizzleArmsOut: 0.5,
  twizzleScrub: 0.75,
  twizzleMinSpeed: 2.0,
  twizzleSteerTime: 0.3,
  spinMinSpeed: 3.0,         // data/spin-positions.json entries
  spinArm: 0.15,
  spinDecay: 0.12,
  spinTravelDecay: 0.5,
  spinTravelKeep: 0.12,
  spinTravelTime: 0.6,
  spinMinOmega: 3.0,
  spinExitSpeed: 2.0,
  spinSitKnee: 0.6,
  spinCamelPitch: 0.5,
  spinReverseStick: 0.6,
  spinReverseRate: 1.5,      // measured: kills a typical entry L in under 2 s of held opposition
  spinReverseFloor: 0.5,     // near-zero: the too-slow exit is held off while a check is in progress
  spinReverseRegen: 25.0,    // a fresh spin's own entry L is roughly 17-40 across spinMinSpeed..5 m/s
  spinFootChangeAirTime: 0.18, // over data's min_air_time_s 0.12, under its resumes_spin_within_s 0.4
  spinFootChangeLoss: 0.15,
  inaBauerMinSpeed: 2.0,
  inaBauerDrag: 2.0,
  inaBauerScrub: 0.13,
  spiralMinSpeed: 2.0,
  spiralDrag: 1.6,
  spiralWeightBand: 0.35,
  jumpSpeedShare: 0.2,

  staminaMode: 0,
  staminaWindTimeDrain: 0.0002,
  staminaWindSpeedDrain: 0.00004,
  staminaWindRecover: 0.0006,
  staminaLowEffortTilt: 0.10,
  staminaLegsPerPush: 0.011,      // SkateSolver.cpp, taken directly
  staminaLegsPerDeepEdge: 0.015,
  staminaLegsPerJump: 0.05,
  staminaLandingMode: 0,
  staminaLandingCost: 0.0052,
  staminaLegsPerSitSpin: 0.03,
  staminaLegsRecover: 0.0008,
  staminaLegsRecoverWindFloor: 0.3,
  staminaJumpImpulseMin: 0.82,     // bible §2.8
  staminaInertiaFloorMax: 1.55,    // bible §2.8
  staminaMaxLeanLoss: 0.1396,      // 8 deg, bible §2.8
  staminaBalanceNoiseBase: 0.15,
  staminaBalanceNoiseMax: 2.4,     // bible §2.8

  musicMode: 0,
  musicBpm: 128,
  musicOffset: 0,
  musicBeatsPerBar: 4,
  musicBarsPerPhrase: 8,
  musicBeatWindow: 0.10,
  musicAccentWindow: 0.08,      // bible §2.1, §2.6
  musicMissedPushScale: 0.45,   // bible §2.6

  hypeMode: 0,
  hypeLandingGain: 0.12,
  hypeStreakBonus: 0.15,
  hypeMusicBonus: 0.05,
  hypeDecayPerSecond: 0.03,
  hypeFallLoss: 0.5,
  hypeControlLatencyMin: 0.7,
  hypeInternalMaxGain: 1.3,
  hypeAngulationGain: 1.15,

  flowMode: 0,
  flowCarveGain: 0.35,
  flowFlatLoss: 0.25,
  flowSkidLoss: 0.9,
  flowStopLoss: 0.4,
  flowBeatGain: 0.05,
  flowDamagedIceThreshold: 0.5,
  flowDamagedIceLoss: 0.2,
  flowDeadAirTime: 1.5,
  flowDeadAirLoss: 0.15,
  flowLobeMinHoldTime: 0.35, // just past strokeDuration, so one push cannot flicker a lobe by itself
  flowLobeAlternateGain: 0.08,
  flowLobeRepeatLoss: 0.06,
  flowStaminaEfficiencyMin: 0.6,

  rinkRelief: 0,
  rinkHalfLength: 30,        // a 60 x 30 m sheet
  rinkHalfWidth: 15,
  rinkTilt: 0,
  rinkTiltPeriod: 60,
  rinkTiltNod: 0,
  rinkTiltNodPeriod: 15,

  iceGridMode: 0,
  iceDamagePerPass: 0.004,   // ~250 passes over one cell to fully chew it
  iceSnowPerScrub: 0.05,
  iceMuChewed: 0.015,        // bible §3.2
  iceBiteLossMax: 0.35,

  slipMode: 0,
  scrapeRefTilt: 0.6,
  bladeLength: 0.28,

  torqueMode: 0,
  lowerBodyInertia: 0.4,
  twistMax: 0.8,
  twistTorqueMax: 60,
  twistStiffness: 600,
  twistDamping: 60,
  contactDepth: 0.00018,
  rutWidth: 0.00416,
  rutLoad: 755.4,            // 77 kg x 9.81

  footMode: 0,
  turnout: 0.5,
  hipInternal: 0.6,
  footTurnRate: 6,

  speedSpinMode: 0,

  freeLegMode: 0,
  freeLegMass: 0.161,
  freeLegReach: 0.4,
  freeLegArc: 1.2,
  freeLegStiffness: 150,
  freeLegDamping: 20,
  freeLegTorqueMax: 100,
  flexibility: 0.6,
  staminaLegsPerLegHold: 0.02,
  freeLegSwingThroughMode: 0,

  armsWhipMode: 0,
  pushOffMode: 0,
  pivotGrooveMode: 0,
  normalLoadMode: 0,
  pushOffTime: 0.12,
  armsWhipTorque: 60,

  pitchMode: 0,
  pitchGain: 1,
  pitchInternalMode: 0,
  pitchAnkleTau: 0.16,
  weightTransferMode: 0,
  weightTransferTime: 0.25,
  beatCrossoverHoldSuppress: 0,
  boardsAssistMode: 0,
  boardsUnstickMode: 0,
  startPushMode: 0,
  startPushBeta: Math.PI / 2,
  startPushGain: 2,
  startPushSpeed: 3,
  crossPlaceMode: 0,
  comSwayMode: 0,
  comSwayTransferTime: 0.35,
  twistConserveMode: 0,

  toePickMode: 0,
  toePickEngage: 0.11,
  toePickTripSpeed: 1.5,
  digOracle: 0,
  diagTakeoffBalance: 0,
  edgeCommitMode: 0,
  edgeCommitTime: 0.2,
  airPostureMode: 0,
  pushMechanicsMode: 0,

  mass: 55.0,
  comHeight: 0.95,
  stanceHalfWidth: 0.12,
  gravity: 9.81,
};

export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;

/**
 * The same validation UEdgeworkTuningAsset::Bake() will have to do in C++.
 * Returns human-readable reasons, empty when the parameter set is usable.
 */
export function validate(p: Params): string[] {
  const errs: string[] = [];
  if (p.boardsSnapInbound !== undefined && p.boardsSnapInbound !== 0 && p.boardsSnapInbound !== 1) errs.push("boardsSnapInbound must be 0 or 1");
  if (p.flatHysteresis >= p.flatThreshold)
    errs.push("flatHysteresis must be below flatThreshold, or the classifier has no dead band");
  if (p.balanceKp <= p.gravity)
    errs.push(`balanceKp must exceed g (${p.gravity}) or the lean loop is unstable`);
  if (p.minDwell < 2 * SIM_DT)
    errs.push("minDwell is below two sim ticks, so an edge can be established by rounding");
  if (p.depthShallow >= p.depthDeep)
    errs.push("depthShallow must be below depthDeep");
  if (p.rocker <= 0) errs.push("rocker radius must be positive");
  if (p.mass <= 0) errs.push("mass must be positive");
  if (p.comHeight <= 0) errs.push("comHeight must be positive");
  if (p.maxTilt < p.flatThreshold)
    errs.push("maxTilt is below flatThreshold, so no edge can ever be entered");
  if (p.rockerToeFraction <= 0 || p.rockerToeFraction > 1)
    errs.push("rockerToeFraction must be in (0, 1]");
  if (p.strokeBeta <= 0 || p.strokeBeta >= Math.PI / 2)
    errs.push("strokeBeta must be in (0, pi/2): at zero a push is pure sideways, at pi/2 it is along the blade");
  if (p.strokeDuration < 2 * SIM_DT)
    errs.push("strokeDuration is below two sim ticks");
  if (p.kneeRate <= 0) errs.push("kneeRate must be positive");
  if (p.strokeEdge <= p.flatThreshold)
    errs.push("strokeEdge is at or below the flat threshold, so a push has no edge to bite with");
  if (p.internalWashout < 0)
    errs.push("internalWashout is a time constant in seconds, or 0 to disable it");
  if (p.internalRateGain < 0)
    errs.push("internalRateGain must not be negative: a negative rate term is anti-damping");
  if (p.copRateGain < 0)
    errs.push("copRateGain must not be negative: a negative rate term is anti-damping");
  if (p.copCommandShare < 0 || p.copCommandShare > 1)
    errs.push("copCommandShare is a share, 0..1");
  if (p.fallAuthorityCredit < 0 || p.fallAuthorityCredit > 1)
    errs.push("fallAuthorityCredit is a fraction, 0..1");
  // Measured on this rig, not asserted from theory: with no rate term, raising
  // the ceiling past about 2 m/s^2 costs more in oscillation than it buys in
  // authority. This is the check that stops an assist tier being written the
  // obvious wrong way in a UE5 tuning asset.
  if (![0, 1, 2].includes(p.jumpMode)) errs.push("jumpMode is 0 (off), 1 (hop) or 2 (full jumps)");
  if (p.jumpReleaseKnee >= p.jumpLoadKnee)
    errs.push("jumpReleaseKnee must be below jumpLoadKnee, or a load is released the tick it starts");
  if (p.inertiaTucked <= 0 || p.inertiaTucked > p.inertiaOpen)
    errs.push("inertiaTucked must be positive and no more than inertiaOpen");
  if (!(p.callQuarter < p.callUnder && p.callUnder < p.callDowngrade))
    errs.push("rotation call thresholds must rise q < under < downgrade");
  if (!(p.flexibility >= 0 && p.flexibility <= 1)) errs.push("flexibility is the free leg's highest raise, 0..1");
  if (!(p.staminaLegsPerLegHold >= 0)) errs.push("staminaLegsPerLegHold cannot be negative");
  if (![0, 1].includes(p.jumpDirMode)) errs.push("jumpDirMode is 0 (every jump counter-clockwise) or 1 (a jump turns the way its takeoff turns it)");
  if (![0, 1].includes(p.rotationCallMode)) errs.push("rotationCallMode is 0 (the air alone) or 1 (the takeoff's turn and the air's, called at touchdown)");
  if (!(p.callTakeoffCredit >= 0 && p.callTakeoffCredit <= 0.5)) errs.push("callTakeoffCredit is 0-0.5 of a revolution");
  if (p.callEdgeUnclear >= p.callEdgeWrong)
    errs.push("callEdgeUnclear must be below callEdgeWrong");
  if (p.jumpAssist > 1) errs.push("jumpAssist is a share of the arms, 0..1");
  if (p.windupThreshold <= 0 || p.windupThreshold > 1)
    errs.push("windupThreshold must be in (0, 1]: at 0 a resting stick would arm every jump");
  if (p.windupWindow < 2 * SIM_DT) errs.push("windupWindow is under two ticks");
  if (![0, 1].includes(p.movesMode)) errs.push("movesMode is 0 (the carve only) or 1 (the moves)");
  if (p.turnTime < 4 * SIM_DT) errs.push("turnTime is under four ticks: a pivot needs a cusp to flip at");
  if (p.turnCarry > 1) errs.push("turnCarry is a share of the pivot rate, 0..1");
  if (!(p.choctawScrub > 0)) errs.push("choctawScrub must be positive");
  if (p.againstTurnScrub < 1) errs.push("againstTurnScrub is against a three-turn's cost, and fighting the curve cannot be cheaper");
  if (p.turnCarryTime <= 0) errs.push("turnCarryTime must be positive");
  if (p.rockerCounterStick <= 0 || p.rockerCounterStick > 1) errs.push("rockerCounterStick is a stick threshold, in (0, 1]");
  if (p.twizzleRate * SIM_DT >= Math.PI / 2)
    errs.push("twizzleRate turns a quarter revolution in a tick, so a cusp could be skipped");
  if (p.twizzleArmsOut >= 1) errs.push("twizzleArmsOut is a share of the rate, below 1");
  if (p.twizzleSteerTime <= 0) errs.push("twizzleSteerTime must be positive");
  if (p.spinTravelKeep > 1) errs.push("spinTravelKeep is a share of the entry velocity, 0..1");
  if (p.spinTravelTime <= 0) errs.push("spinTravelTime must be positive");
  if (p.spinMinSpeed <= 0) errs.push("spinMinSpeed must be positive: a spin from a standstill has no angular momentum");
  if (p.spinReverseStick <= 0 || p.spinReverseStick > 1) errs.push("spinReverseStick is a stick threshold, in (0, 1]");
  if (p.spinReverseRate <= 0) errs.push("spinReverseRate must be positive: a reversal has to actually check the spin");
  if (p.spinReverseFloor <= 0) errs.push("spinReverseFloor must be positive: angMomentum decays toward it, never past zero");
  if (p.spinReverseRegen <= 0) errs.push("spinReverseRegen must be positive: the flip has to regenerate real momentum");
  if (p.spinFootChangeAirTime < 0.12) errs.push("spinFootChangeAirTime is under data/spin-features.json's own min_air_time_s (0.12)");
  if (p.spinFootChangeAirTime > 0.4) errs.push("spinFootChangeAirTime exceeds data/spin-features.json's own resumes_spin_within_s (0.4)");
  if (p.spinFootChangeLoss < 0 || p.spinFootChangeLoss >= 1) errs.push("spinFootChangeLoss is a fraction of angMomentum lost, [0, 1)");
  if (p.inaBauerDrag < 1) errs.push("inaBauerDrag multiplies the upright drag area: a side-on body has more, not less");
  if (p.spiralMinSpeed <= 0) errs.push("spiralMinSpeed must be positive: a glide from a standstill has nothing to hold");
  if (p.spiralDrag < 1) errs.push("spiralDrag multiplies the upright drag area: an extended free leg has more, not less");
  if (p.spiralWeightBand <= 0 || p.spiralWeightBand >= 0.5) errs.push("spiralWeightBand is a half-width around weightR 0.5, in (0, 0.5)");
  if (p.jumpSpeedShare > 1) errs.push("jumpSpeedShare is a share of the lift, 0..1");
  if (p.backPushScale <= 0 || p.backPushScale > 1)
    errs.push("backPushScale is a fraction of the forward push, in (0, 1]");
  if (p.crossoverLean < p.flatThreshold)
    errs.push("crossoverLean is below flatThreshold, so a push on a flat blade would count as a crossover");
  if (Math.abs(p.rinkRelief) > 0.05)
    errs.push("rinkRelief is over 5 cm: that is not a rink's shape, it is a hill");
  if (!(p.rinkTilt >= 0 && p.rinkTilt <= 0.1))
    errs.push("rinkTilt must be 0..0.1 rad (under 6°): past that the sheet is a ramp");
  if (!(p.rinkTiltPeriod > 0) || !(p.rinkTiltNodPeriod > 0))
    errs.push("rinkTiltPeriod and rinkTiltNodPeriod must be positive seconds");
  if (!(p.rinkTiltNod >= 0 && p.rinkTiltNod < 1))
    errs.push("rinkTiltNod must be 0..<1, a share of rinkTilt");
  if (p.rinkHalfLength <= 0 || p.rinkHalfWidth <= 0)
    errs.push("rinkHalfLength and rinkHalfWidth must be positive");
  if (p.internalMax > 2.0 && p.internalRateGain <= 0)
    errs.push("internalMax above 2 with no internalRateGain: a proportional gain with no damping "
      + "makes balance worse, not easier — raise internalRateGain first");
  if (![0, 1].includes(p.musicMode)) errs.push("musicMode is 0 (off) or 1 (the rhythm layer)");
  if (p.musicBpm <= 0) errs.push("musicBpm must be positive");
  if (p.musicOffset < 0) errs.push("musicOffset is a lead-in, seconds from tick zero, and cannot be negative");
  if (p.musicBeatsPerBar < 1) errs.push("musicBeatsPerBar must be at least 1");
  if (p.musicBarsPerPhrase < 1) errs.push("musicBarsPerPhrase must be at least 1");
  if (p.musicBeatWindow <= 0 || p.musicBeatWindow >= 30 / p.musicBpm)
    errs.push("musicBeatWindow must be positive and below half a beat, or every push is on tempo");
  if (p.musicAccentWindow <= 0 || p.musicAccentWindow >= 30 * p.musicBeatsPerBar / p.musicBpm)
    errs.push("musicAccentWindow must be positive and below half a bar, or every landing is an accent");
  if (p.musicMissedPushScale <= 0 || p.musicMissedPushScale >= 1)
    errs.push("musicMissedPushScale is a fraction of a hit, in (0, 1)");
  if (![0, 1].includes(p.hypeMode)) errs.push("hypeMode is 0 (off) or 1 (hype builds and assists)");
  if (p.hypeLandingGain < 0) errs.push("hypeLandingGain cannot be negative");
  if (p.hypeStreakBonus < 0) errs.push("hypeStreakBonus cannot be negative");
  if (p.hypeMusicBonus < 0) errs.push("hypeMusicBonus cannot be negative");
  if (p.hypeDecayPerSecond < 0) errs.push("hypeDecayPerSecond cannot be negative");
  if (p.hypeFallLoss < 0 || p.hypeFallLoss > 1) errs.push("hypeFallLoss is a share of banked hype, 0..1");
  if (p.hypeControlLatencyMin <= 0 || p.hypeControlLatencyMin > 1)
    errs.push("hypeControlLatencyMin is a multiplier that shrinks the lag, in (0, 1]");
  if (p.hypeInternalMaxGain < 1) errs.push("hypeInternalMaxGain cannot reduce recovery authority below its own base");
  if (p.hypeAngulationGain < 1) errs.push("hypeAngulationGain cannot reduce angulation below its own base");
  if (![0, 1].includes(p.flowMode)) errs.push("flowMode is 0 (off) or 1 (flow is integrated)");
  if (p.flowCarveGain < 0) errs.push("flowCarveGain cannot be negative");
  if (p.flowFlatLoss < 0) errs.push("flowFlatLoss cannot be negative");
  if (p.flowSkidLoss < 0) errs.push("flowSkidLoss cannot be negative");
  if (p.flowStopLoss < 0) errs.push("flowStopLoss cannot be negative");
  if (p.flowBeatGain < 0) errs.push("flowBeatGain cannot be negative");
  if (p.flowDamagedIceThreshold < 0 || p.flowDamagedIceThreshold > 1)
    errs.push("flowDamagedIceThreshold is an ice condition share, 0..1");
  if (p.flowDamagedIceLoss < 0) errs.push("flowDamagedIceLoss cannot be negative");
  if (p.flowDeadAirTime < 0) errs.push("flowDeadAirTime cannot be negative");
  if (p.flowDeadAirLoss < 0) errs.push("flowDeadAirLoss cannot be negative");
  if (p.flowLobeMinHoldTime < 0) errs.push("flowLobeMinHoldTime cannot be negative");
  if (p.flowLobeAlternateGain < 0) errs.push("flowLobeAlternateGain cannot be negative");
  if (p.flowLobeRepeatLoss < 0) errs.push("flowLobeRepeatLoss cannot be negative");
  if (p.flowStaminaEfficiencyMin <= 0 || p.flowStaminaEfficiencyMin > 1)
    errs.push("flowStaminaEfficiencyMin is a multiplier that shrinks Wind's drain, in (0, 1]");
  if (![0, 1].includes(p.staminaMode)) errs.push("staminaMode is 0 (off) or 1 (the pools drain)");
  if (p.staminaWindTimeDrain < 0) errs.push("staminaWindTimeDrain cannot be negative");
  if (p.staminaWindSpeedDrain < 0) errs.push("staminaWindSpeedDrain cannot be negative");
  if (p.staminaWindRecover <= p.staminaWindTimeDrain)
    errs.push("staminaWindRecover must exceed staminaWindTimeDrain, or low-effort gliding never nets a recovery");
  if (p.staminaLowEffortTilt < 0) errs.push("staminaLowEffortTilt cannot be negative");
  if (p.staminaLegsPerPush < 0) errs.push("staminaLegsPerPush cannot be negative");
  if (p.staminaLegsPerDeepEdge < 0) errs.push("staminaLegsPerDeepEdge cannot be negative");
  if (p.staminaLegsPerJump < 0) errs.push("staminaLegsPerJump cannot be negative");
  if (![0, 1].includes(p.staminaLandingMode)) errs.push("staminaLandingMode is 0 (a flat takeoff price) or 1 (the landing pays for the energy it loses)");
  if (p.staminaLandingCost < 0) errs.push("staminaLandingCost cannot be negative");
  if (p.staminaLegsPerSitSpin < 0) errs.push("staminaLegsPerSitSpin cannot be negative");
  if (p.staminaLegsRecover < 0) errs.push("staminaLegsRecover cannot be negative");
  if (p.staminaLegsRecoverWindFloor < 0 || p.staminaLegsRecoverWindFloor > 1)
    errs.push("staminaLegsRecoverWindFloor is a share of Wind, 0..1");
  if (p.staminaJumpImpulseMin <= 0 || p.staminaJumpImpulseMin > 1)
    errs.push("staminaJumpImpulseMin is a multiplier on jumpImpulse, in (0, 1]");
  if (p.staminaInertiaFloorMax < p.inertiaTucked)
    errs.push("staminaInertiaFloorMax must be at least inertiaTucked: fatigue cannot pull in tighter than fresh");
  if (!(p.jumpInertiaTucked > 0 && p.jumpInertiaTucked <= p.inertiaOpen && p.jumpInertiaTucked <= p.staminaInertiaFloorMax))
    errs.push("jumpInertiaTucked must be positive, no more than inertiaOpen, and no looser than a tired skater's floor (staminaInertiaFloorMax)");
  if (p.staminaMaxLeanLoss < 0) errs.push("staminaMaxLeanLoss cannot be negative");
  if (p.staminaMaxLeanLoss > p.maxLean) errs.push("staminaMaxLeanLoss cannot exceed maxLean itself");
  if (p.staminaBalanceNoiseBase < 0) errs.push("staminaBalanceNoiseBase cannot be negative");
  if (p.staminaBalanceNoiseMax < 1) errs.push("staminaBalanceNoiseMax is a multiplier at Legs 0, and fatigue cannot reduce noise");
  if (![0, 1].includes(p.iceGridMode)) errs.push("iceGridMode is 0 (off) or 1 (the sheet wears)");
  if (![0, 1].includes(p.torqueMode)) errs.push("torqueMode is 0 (the edges turn the body) or 1 (the trunk's torque does too)");
  if (p.torqueMode === 1 && p.slipMode !== 1) errs.push("torqueMode 1 needs slipMode 1: a pivoting foot must be able to skid");
  if (!(p.lowerBodyInertia > 0 && p.lowerBodyInertia < p.inertiaTucked)) errs.push("lowerBodyInertia must be positive and below inertiaTucked");
  if (!(p.twistMax > 0 && p.twistMax < 1.6)) errs.push("twistMax must be 0-1.6 rad");
  if (!(p.twistTorqueMax > 0 && p.twistStiffness > 0 && p.twistDamping >= 0)) errs.push("the trunk's torque, stiffness and damping must be positive");
  if (![0, 1].includes(p.freeLegMode)) errs.push("freeLegMode is 0 (none) or 1 (the unweighted leg swings)");
  if (p.freeLegMode === 1 && p.torqueMode !== 1) errs.push("freeLegMode 1 needs torqueMode 1: the leg swings against the lower body");
  if (!(p.freeLegMass > 0 && p.freeLegMass < 0.3 && p.freeLegReach > 0 && p.freeLegReach < 1 && p.freeLegArc > 0 && p.freeLegArc < Math.PI))
    errs.push("free leg mass share 0-0.3, reach 0-1 m, arc 0-π");
  if (!(p.freeLegStiffness > 0 && p.freeLegDamping >= 0 && p.freeLegTorqueMax > 0)) errs.push("the hip's stiffness, damping and torque must be positive");
  if (![0, 1].includes(p.freeLegSwingThroughMode)) errs.push("freeLegSwingThroughMode is 0 (the hip tracks the pose through a push-off) or 1 (it swings through to blade-off)");
  if (![0, 1].includes(p.pushOffMode)) errs.push("pushOffMode is 0 (leave the ice at the release) or 1 (push off through the blade first)");
  if (![0, 1].includes(p.normalLoadMode)) errs.push("normalLoadMode is 0 (a blade's mass is its load over g) or 1 (its share of the body's mass)");
  if (![0, 1].includes(p.pivotGrooveMode)) errs.push("pivotGrooveMode is 0 (the grip falls to the scrape's at once) or 1 (across the groove's angle)");
  if (!(p.pushOffTime > 0 && p.pushOffTime <= 0.3)) errs.push("pushOffTime is a takeoff's push, s: more than 0, at most 0.3");
  if (![0, 1].includes(p.armsWhipMode)) errs.push("armsWhipMode is 0 (the whip put in at takeoff) or 1 (the arms swing through the edge)");
  if (p.armsWhipMode === 1 && p.torqueMode !== 1) errs.push("armsWhipMode 1 needs torqueMode 1: the arms swing against the lower body the edge holds");
  if (!(p.armsWhipTorque > 0)) errs.push("armsWhipTorque must be positive");
  if (![0, 1].includes(p.pitchMode)) errs.push("pitchMode is 0 (the input sets the contact) or 1 (the ankle balances a fore-aft lean)");
  if (!(p.pitchGain > 0)) errs.push("pitchGain must be positive");
  if (![0, 1].includes(p.pitchInternalMode)) errs.push("pitchInternalMode is 0 (the ankle alone) or 1 (the arms and trunk as well)");
  if (!(p.pitchAnkleTau >= 0)) errs.push("pitchAnkleTau is a time constant in seconds, or 0 (the ankle takes the whole demand)");
  if (![0, 1].includes(p.weightTransferMode)) errs.push("weightTransferMode is 0 (the weight input sets each blade's load at once) or 1 (the legs move the load over time)");
  if (!(p.weightTransferTime >= 0.05 && p.weightTransferTime <= 1)) errs.push("weightTransferTime is s for a whole transfer, 0.05 to 1");
  if (![0, 1].includes(p.boardsUnstickMode)) errs.push("boardsUnstickMode is 0 (the boards as they were) or 1 (slow against them, she pushes off)");
  if (![0, 1].includes(p.startPushMode)) errs.push("startPushMode is 0 (a push from rest is the cruising stroke) or 1 (a running start that blends into it)");
  if (!(p.startPushBeta > 0 && p.startPushBeta <= Math.PI / 2)) errs.push("startPushBeta is the push's turn-out at rest, in (0, pi/2]");
  if (!(p.startPushGain >= 1 && p.startPushGain <= 5)) errs.push("startPushGain is 1 to 5 times the cruising push at rest");
  if (!(p.startPushSpeed > 0 && p.startPushSpeed <= 10)) errs.push("startPushSpeed is the m/s by which the start becomes the cruising stroke, (0, 10]");
  if (![0, 1].includes(p.boardsAssistMode)) errs.push("boardsAssistMode is 0 (the boards bounce, or crash above CRASH_SPEED) or 1 (the learner's boards: no crash, back on the ice, a push off when slow)");
  if (![0, 1].includes(p.beatCrossoverHoldSuppress)) errs.push("beatCrossoverHoldSuppress is 0 (the beat's crossovers run until a jump loads) or 1 (the standing trigger held toward a load stops them)");
  if (!(p.comSwayTransferTime >= 0.1 && p.comSwayTransferTime <= 1)) errs.push("comSwayTransferTime is s for a whole load change under comSwayMode, 0.1 to 1");
  if (![0, 1].includes(p.comSwayMode)) errs.push("comSwayMode is 0 (the stance slides under the body in a weight shift) or 1 (the body sways over planted blades)");
  if (![0, 1].includes(p.twistConserveMode)) errs.push("twistConserveMode is 0 (the twist rate carries across an arm change) or 1 (the upper body keeps its angular momentum)");
  if (![0, 1].includes(p.crossPlaceMode)) errs.push("crossPlaceMode is 0 (uncrossed stance) or 1 (crossover places the outside blade past the skating blade's line)");
  if (![0, 1].includes(p.toePickMode)) errs.push("toePickMode is 0 (the pick never trips) or 1 (a pick that bites going forward trips)");
  if (!(p.toePickEngage > 0 && p.toePickEngage < 0.5 * p.bladeLength)) errs.push("toePickEngage must lie between the blade's centre and its toe (0 .. bladeLength / 2)");
  if (!(p.toePickTripSpeed > 0)) errs.push("toePickTripSpeed must be positive");
  if (![0, 1].includes(p.edgeCommitMode)) errs.push("edgeCommitMode is 0 (the loop trims a takeoff's edge) or 1 (the skater rides the committed edge)");
  if (!(p.edgeCommitTime > 0 && p.edgeCommitTime <= 1)) errs.push("edgeCommitTime is s of the load, more than 0 and at most 1");
  if (![0, 1].includes(p.pushMechanicsMode)) errs.push("pushMechanicsMode is 0 (the legs' lift is given) or 1 (the push drives the leg straight)");
  if (p.pushMechanicsMode === 1 && p.pushOffMode !== 1) errs.push("pushMechanicsMode 1 is the push-off's mechanics: it needs pushOffMode 1");
  if (![0, 1].includes(p.airPostureMode)) errs.push("airPostureMode is 0 (the lean frozen at blade-off) or 1 (torque-free flight, a fresh landing)");
  if (![0, 1, 2, 3, 4, 5].includes(p.diagTakeoffBalance)) errs.push("diagTakeoffBalance is a test-only diagnostic: 0, 1 (no counter-steer in a takeoff), 2 (the edge held), 3 (none in the push-off), 4 (no lean-error term) or 5 (no lean-rate term)");
  if (![0, 1].includes(p.digOracle)) errs.push("digOracle is 0 (the dig pushes at the contact) or 1 (test oracle: at the asked contact)");
  if (![0, 1].includes(p.speedSpinMode)) errs.push("speedSpinMode is 0 (the block lifts) or 1 (it also turns the body)");
  if (![0, 1].includes(p.footMode)) errs.push("footMode is 0 (blades along the body) or 1 (each foot turns in its hip)");
  if (p.footMode === 1 && p.slipMode !== 1) errs.push("footMode 1 needs slipMode 1: a turned blade must be able to scrape");
  if (!(p.turnout >= 0 && p.turnout <= 1)) errs.push("turnout is 0..1 of 90° per foot");
  if (!(p.hipInternal >= 0 && p.hipInternal < 1.2)) errs.push("hipInternal must be 0-1.2 rad");
  if (!(p.footTurnRate > 0)) errs.push("footTurnRate must be positive");
  if (!(p.rutWidth > 0 && p.rutWidth < 0.02 && p.rutLoad > 0)) errs.push("rutWidth 0-20 mm and rutLoad positive");
  if (!(p.contactDepth > 0 && p.contactDepth < 0.005)) errs.push("contactDepth must be 0-5 mm");
  if (!(p.bladeLength > 0.15 && p.bladeLength < 0.4)) errs.push("bladeLength is a figure blade, 0.15-0.4 m");
  if (!(p.scrapeRefTilt > 0 && p.scrapeRefTilt < Math.PI / 2)) errs.push("scrapeRefTilt must be an edge between 0 and 90 degrees");
  if (![0, 1].includes(p.slipMode)) errs.push("slipMode is 0 (travel carried with the blades) or 1 (blades can point across their travel)");
  if (p.iceDamagePerPass <= 0 || p.iceDamagePerPass > 1)
    errs.push("iceDamagePerPass is a per-pass saturating share, in (0, 1]");
  if (p.iceSnowPerScrub < 0) errs.push("iceSnowPerScrub cannot be negative");
  if (p.iceMuChewed < p.muGlide)
    errs.push("iceMuChewed must be at least muGlide: chewed ice is not slicker than fresh ice");
  if (p.iceBiteLossMax < 0 || p.iceBiteLossMax > 1)
    errs.push("iceBiteLossMax is a share of bite capacity, 0..1");
  return errs;
}

/**
 * What the lab boots on — `responsive`, not `spec`.
 *
 * `spec` is the baseline every measurement is taken against and it stays that,
 * but it cannot enter an edge deeper than 11 degrees at stroking pace, so
 * handing it to someone as their first thirty seconds of the model is not a
 * fair test of anything: it reads as a broken skater rather than as a recorded
 * defect. Press the preset button (T, or X on a pad) to cycle to it.
 *
 * It lives here, not in app/lab.ts, because the fidelity gate makes its claims
 * about this preset (docs/fidelity-gate.md §3) and tools/ice-lab/validate.mjs
 * must read the same answer the public build boots on.
 */
export const BOOT_PRESET = "responsive";

/**
 * Named rink shapes, as `rinkRelief` in metres. The lab cycles them (O) over
 * whatever preset is loaded; every preset itself is flat.
 *
 * ALL L3, and chosen, not measured. The shapes are the operator's field
 * observations: a public rink skated in laps near the boards wears its outer
 * ice down and crowns; an old barn on a thin poured slab settles and bowls. The
 * magnitudes are "barely perceivable", made concrete as the slope's pull at
 * the side boards against flat-glide friction (muGlide g, 0.059 m/s^2 in spec):
 *
 *   flat     0        a competition sheet
 *   public   +4.5 mm  a crown: 2 g relief / halfWidth = 10% of that friction
 *   barn     -9 mm    a bowl: 20% of it, since a settling slab is not bounded
 *                     by wear the way a crown is
 *
 * A measured relief (data/validation/README.md, `surface.relief_mm`) replaces
 * any of these for the case it was measured in.
 */
export const RINKS: Readonly<Record<string, number>> = {
  flat: 0,
  public: 0.0045,
  barn: -0.009,
};

/**
 * Damping ratio of the linearized lean loop, for the tuning panel.
 *
 * Linearizing the pendulum about the commanded lean gives
 *   d2phi = ((g - Kp) phi - Kd dphi) / L
 * so the loop is stable iff Kp > g, with w_n = sqrt((Kp - g)/L). The panel
 * shows this live because "it wobbles" and "zeta is 0.3" are the same fact,
 * and only one of them tells you which slider to move.
 */
export function leanLoopResponse(p: Params): { wn: number; zeta: number } {
  const k = p.balanceKp - p.gravity;
  if (k <= 0) return { wn: 0, zeta: 0 };
  const wn = Math.sqrt(k / p.comHeight);
  return { wn, zeta: p.balanceKd / (2 * Math.sqrt(p.comHeight * k)) };
}

/**
 * Named parameter sets.
 *
 * `spec` is DEFAULT_PARAMS: what the engineering package and design bible say,
 * with nothing tuned. It is the baseline every measurement is taken against.
 *
 * `responsive` is the first tuning pass. It widens the angulation limit,
 * roughly doubles lean damping, gives the internal authority the rate term the
 * package never had, credits that authority in the fall test, and gives the
 * two-footed stance its rate term and its aim at the commanded lean. See
 * test/balance.test.ts and test/stance.test.ts for what each of those buys,
 * measured separately — the gains and the rate terms fix different halves of it.
 */
export const PRESETS: Readonly<Record<string, Params>> = {
  spec: DEFAULT_PARAMS,
  responsive: {
    ...DEFAULT_PARAMS, balanceKd: 16.0, angulationLimit: 0.70,
    internalRateGain: 2.0, internalWashout: 1.5, fallAuthorityCredit: 1.0,
    copRateGain: 2.0, copCommandShare: 1.0, jumpAssist: 0.5,
  },
  /**
   * An assist tier, as a parameter overlay and nothing else.
   *
   * It buys down neuromuscular latency, adds damping, and — now that the
   * preconditions exist — actually raises recovery authority, which is the
   * obvious way to write an assist and which used to make things worse. Both
   * preconditions are required and neither is optional:
   *
   *   internalRateGain   the authority is a PD term, so a bigger ceiling is
   *                      more damping rather than a bigger oscillation
   *   fallAuthorityCredit  the fall test counts that authority as support,
   *                      instead of scoring the save itself as a fall
   *
   * Measured at 2.5 m/s^2 of authority: deepest lean from upright 18 / 29 / 48
   * degrees at 3 / 4 / 6 m/s, against 15 / 27 / 46 for the old overlay. The
   * cost is honest and shows on a stopwatch: a 20 degree edge takes 2.9 s to
   * settle rather than 1.7 s, because damping is what is being bought.
   *
   * `internalMax` is not a free knob. 2.5 m/s^2 is about a quarter of g from
   * arms and a free leg, which is already generous; at 5 the skater holds
   * leans the edge cannot support at all and the ice stops mattering.
   */
  assisted: {
    ...DEFAULT_PARAMS, balanceKd: 20.0, angulationLimit: 0.70,
    controlLatency: 0.04,
    internalRateGain: 4.0, internalWashout: 1.5, internalMax: 2.5,
    fallAuthorityCredit: 1.0, copRateGain: 2.0, copCommandShare: 1.0, jumpAssist: 0.8,
  },
};
