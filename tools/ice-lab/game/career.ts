import { MOVE, TURN_KIND, EVENT, FOOT, codeToString, NEUTRAL_INPUT } from "../sim/types.ts";
import type { SkaterState, EdgeEvent } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { SIM_HZ } from "../sim/params.ts";
import { makeProfile, train, xpToRaise, STAT_NAMES, overall } from "../sim/profile.ts";
import type { SkaterProfile, StatName } from "../sim/profile.ts";
import { ComboTracker } from "../sim/combo.ts";
import { ProtocolSheet, segmentScore } from "../sim/sheet.ts";
import type { ScoreTables } from "../sim/score.ts";
import { SpinLevelTracker, scoreSpinLevel } from "../sim/spinLevel.ts";
import type { SpinFeatureThresholds } from "../sim/spinLevel.ts";
import { StepSequenceTracker, scoreStepLevel, STEP_TYPE } from "../sim/stepLevel.ts";
import type { StepFeatureThresholds } from "../sim/stepLevel.ts";
import { SessionMeter } from "../sim/session.ts";
import { PcsMeter, pcsInputsFrom, scorePcs } from "../sim/pcs.ts";
import type { SegmentRule, PcsScore } from "../sim/pcs.ts";
import type { IceGrid } from "../sim/ice.ts";
import { tierById, trackById } from "./competition.ts";
import type { CompetitionFormats, TierId, TierSpec, TrackId, TrackEventSpec } from "./competition.ts";
import { JUMP_FAMILIES, RUST_PER_STEP, RUST_PER_WEEK, RUST_TURN, landingFamily } from "./training.ts";
import { STYLES, STYLE_PER_WEEK, STYLE_RUST_PER_STEP, customStyle } from "./styles.ts";
import type { Style } from "./styles.ts";
import { RunJournal, addJournal, emptyJournal, leanings, styleShares } from "./journal.ts";
import type { Journal } from "./journal.ts";

/** The custom style's index, after the four (game/styles.ts STYLES). */
export const CUSTOM_STYLE = STYLES.length;
import type { JumpFamily, Rust } from "./training.ts";
import { BODY_REGIONS, HEALED_UNDER, INJURED_AT, REST_PER_WEEK, noInjury, noWear, wornProfile } from "./wear.ts";
import type { BodyRegion, FallHit, Injured, Wear } from "./wear.ts";
import { parseSheet, sheetProfile } from "./creator.ts";
import type { SkaterSheet } from "./creator.ts";
import { ORIGIN_STAT, ORIGIN_STYLE_MASTERY } from "./backstories.ts";
import { addOuting, isOuting, outing, MAX_OUTINGS } from "./history.ts";
import type { Outing } from "./history.ts";
import { checkTimeline, cueResult, parseTimeline, timelineOrder } from "./composer.ts";
import { styleById } from "./motion/dance.ts";
import type { BeatGrid, CueResult, CueTime, Timeline } from "./composer.ts";

export const ELEMENTS = {
  glide: { title: "Opening glide", hint: "Hold Space / A to push. Glide upright above 3 m/s for 3 seconds.", duration: 3 },
  edge: { title: "Carving phrase", hint: "Hold A / D or steer gently with the left stick. Hold a moving edge for 2 seconds.", duration: 2 },
  crossover: { title: "Crossover phrase", hint: "Carve and push with Space / A. Keep the curve through a crossover.", duration: 0.08 },
  jump: { title: "Jump accent", hint: "Build speed on a curve, then J / D-pad up in Beginner. In Simulation, load Shift / RT and release. Turn at least half a revolution in the air (a little less as your legs tire) and land without a fall or step-out.", duration: 0 },
  spin: { title: "Spin phrase", hint: "Carve at speed, then hold Y for one new full rotation. Release to exit.", duration: 0 },
  step: { title: "Step sequence", hint: "Chain different footwork: three-turns, mohawks, brackets, loops and rockers (hold B through the cusp), counters (hold N), twizzles, crossovers, edge changes. Five distinct types, both feet, inside a rolling stretch of skating.", duration: 2 },
  spiral: { title: "Spiral", hint: "Carve with weight fully on one foot, then hold I / LB+RB. The free leg extends; works backward too. Hold for 2 seconds.", duration: 2 },
  combo: { title: "Jump combination", hint: "Land a jump clean, stay on that back outside edge, and load again: a toe loop (tap the toe) or a loop. No push, turn or foot change between.", duration: 0 },
  pose: { title: "Closing pose", hint: "Glide above 2 m/s and hold U / D-pad down for 2 seconds.", duration: 2 },
} as const;
/** Seconds a step sequence's own variety must show up within — a real one spans a stretch of the program, not an instant. */
export const STEP_WINDOW_SECONDS = 12;
export type ElementId = keyof typeof ELEMENTS;
export interface CareerEvent {
  id: string; title: string; venue: string; seconds: number; routine: readonly ElementId[];
  /**
   * data/segment-rules.csv key, added so sim/pcs.ts's `scorePcs` has a
   * `componentFactor` to key off (queue item, Hand_off.md §0). The ISU only
   * defines "women"/"men" x "short"/"free" — this ladder has five rungs with
   * no gender split, so the mapping is an authored content decision, not a
   * transcription: "women" throughout (no discipline switch exists yet), and
   * "short" for every event except the closing "finale", which is explicitly
   * the full "your complete routine" program and reads as this ladder's
   * "free" the way its own longer duration and element count already imply.
   * Optional — an ad-hoc or Composer-authored routine (no fixed slot in
   * CAREER_EVENTS) can leave both unset, and PCS simply stays unscored for
   * it, the same graceful degradation every other score here already has.
   */
  discipline?: string; segment?: string;
  /** The career season this event belongs to, 1 when unset (SEASONS below). */
  season?: number;
  /**
   * An exhibition: skated, scored and paid like any event, but no field is
   * placed against it and it adds nothing to the season's points (design
   * bible § Game modes, Gala / Exhibition: no rules, no required elements).
   */
  exhibition?: boolean;
  /**
   * The competition tier this event is skated at (game/competition.ts,
   * data/competition-formats.json). The owner's call, 2026-12-16: competition
   * tiers go into career. AUTHORED mapping, one tier per season: season one is
   * Intermediate (Juvenile has no short segment, and these are short
   * programs), season two Senior (its venues already say Senior B). The tier
   * sets the jump ceiling (Choreography); it does not change scoring.
   */
  tier?: TierId;
  /** The competition's own event this one stands for, as `<track>/<event id>`; absent for an exhibition. */
  trackEvent?: string;
}
export const CAREER_EVENTS: readonly CareerEvent[] = [
  { id: "first-ice", title: "First ice", venue: "Community rink · foundations", seconds: 75, routine: ["glide", "edge", "pose"], discipline: "women", segment: "short", tier: "intermediate", trackEvent: "developmental/dev-regional-open" },
  { id: "club-debut", title: "Club debut", venue: "Local club · linking moves", seconds: 90, routine: ["glide", "edge", "crossover", "pose"], discipline: "women", segment: "short", tier: "intermediate", trackEvent: "developmental/dev-regional-open" },
  { id: "jump-showcase", title: "Jump showcase", venue: "District exhibition · take flight", seconds: 105, routine: ["edge", "crossover", "jump", "pose"], discipline: "women", segment: "short", tier: "intermediate", trackEvent: "developmental/dev-regional-open" },
  { id: "regional", title: "Regional spotlight", venue: "Regional arena · rotation & control", seconds: 120, routine: ["glide", "edge", "jump", "spin", "pose"], discipline: "women", segment: "short", tier: "intermediate", trackEvent: "developmental/dev-regional-open" },
  { id: "finale", title: "Championship program", venue: "Championship arena · your complete routine", seconds: 150, routine: ["glide", "crossover", "jump", "edge", "spin", "jump", "pose"], discipline: "women", segment: "free", tier: "intermediate", trackEvent: "developmental/dev-regional-open" },
  // Season two, the Nationals season (owner, 2026-11-11; design bible § The Season:
  // club → regionals → nationals). Senior lengths: a short program of 2:40 and a free
  // skate of 4:00, data/segment-rules.csv's women rows. The routines use only the six
  // elements the rival pilot (games/ice-run-godot/tools/rival_baseline.mjs) can skate,
  // so every BASELINE is measured, and each jump follows an edge: on
  // 2026-11-11's engine the pilot falls on a half turn straight out of a crossover; spiral, step and combo wait on measured pads (the
  // owner's call). A player adds them with a plan, up to PLAN_EXTRA.
  { id: "sectionals", title: "Sectional qualifier", venue: "Sectionals · the road to Nationals", seconds: 160, routine: ["glide", "crossover", "edge", "jump", "spin", "pose"], discipline: "women", segment: "short", season: 2, tier: "senior", trackEvent: "national/nat-sectionals" },
  { id: "autumn-trophy", title: "Autumn Trophy", venue: "Senior B · your first international", seconds: 160, routine: ["glide", "edge", "jump", "spin", "crossover", "edge", "jump", "pose"], discipline: "women", segment: "short", season: 2, tier: "senior", trackEvent: "international-isu/isu-challenger" },
  { id: "northern-cup", title: "Northern Cup", venue: "Senior B · the four-minute free", seconds: 240, routine: ["glide", "crossover", "edge", "jump", "spin", "crossover", "edge", "jump", "spin", "pose"], discipline: "women", segment: "free", season: 2, tier: "senior", trackEvent: "international-isu/isu-challenger" },
  // Nationals had three jumps until the owner's decision 3 of 2026-11-23 (docs/reports/career-difficulty-2026-11-23.md):
  // with the fatigue-eased bar (jumpTurnFor) every other event finishes, but the third jump, taken off on legs spent by
  // two jumps and two spins, stopped 12 of the pilot's 21 runs (measured 2026-12-02; 7 finished). Two jumps now, as in
  // the Northern Cup, and 19 of 21 finish, as there. The last phrase keeps its closing crossover. A player can still
  // plan a third (PLAN_EXTRA).
  { id: "nationals", title: "Nationals", venue: "Nationals Coliseum · six thousand seats", seconds: 240, routine: ["glide", "crossover", "edge", "jump", "spin", "crossover", "edge", "jump", "spin", "crossover", "pose"], discipline: "women", segment: "free", season: 2, tier: "senior", trackEvent: "national/nat-championships" },
  { id: "gala", title: "Exhibition gala", venue: "Nationals Coliseum · the medallists' gala", seconds: 180, routine: ["glide", "edge", "spin", "pose"], discipline: "women", segment: "short", season: 2, exhibition: true, tier: "senior" },
  // Season three, the World season: the Grand Prix that season two's endings promise, the continental
  // championships and Worlds, all of data/competition-formats.json's international-isu track. Season
  // two's rules hold: senior lengths, the six elements the pilot can skate, each jump out of an edge,
  // two jumps at most. What it adds is steering between them: more edges and crossovers in the same time.
  { id: "harbour-grand-prix", title: "Harbour Grand Prix", venue: "Grand Prix series · by invitation", seconds: 160, routine: ["glide", "crossover", "edge", "jump", "spin", "edge", "jump", "spin", "pose"], discipline: "women", segment: "short", season: 3, tier: "senior", trackEvent: "international-isu/isu-gp-series" },
  { id: "lantern-grand-prix", title: "Lantern Grand Prix", venue: "Grand Prix series · the free skate", seconds: 240, routine: ["glide", "edge", "crossover", "edge", "jump", "spin", "crossover", "edge", "jump", "spin", "crossover", "pose"], discipline: "women", segment: "free", season: 3, tier: "senior", trackEvent: "international-isu/isu-gp-series" },
  { id: "grand-prix-final", title: "Grand Prix Final", venue: "Grand Prix Final · the season's best", seconds: 160, routine: ["glide", "edge", "jump", "spin", "crossover", "edge", "jump", "spin", "pose"], discipline: "women", segment: "short", season: 3, tier: "senior", trackEvent: "international-isu/isu-gp-final" },
  { id: "continentals", title: "Continental Championships", venue: "Continentals · skating for the team", seconds: 240, routine: ["glide", "crossover", "edge", "jump", "spin", "edge", "crossover", "edge", "jump", "spin", "crossover", "pose"], discipline: "women", segment: "free", season: 3, tier: "senior", trackEvent: "international-isu/isu-continental" },
  { id: "worlds", title: "World Championships", venue: "Worlds · the last group to skate", seconds: 240, routine: ["glide", "edge", "crossover", "edge", "jump", "spin", "crossover", "edge", "jump", "spin", "edge", "crossover", "pose"], discipline: "women", segment: "free", season: 3, tier: "senior", trackEvent: "international-isu/isu-worlds" },
];
/** Each season's events, as CAREER_EVENTS indices, first to last. */
export const SEASONS = [
  { season: 1, first: 0, last: 4 },
  { season: 2, first: 5, last: 9 },
  { season: 3, first: 10, last: 14 },
] as const;
/** The season event `i` belongs to. */
export function seasonOf(i: number): number { return CAREER_EVENTS[i]?.season ?? 1; }

// ── competition tiers (owner, 2026-12-16: "comp goes in") ───────────────────
// Every career event names a competition tier and the competition event it
// stands for (CareerEvent.tier / trackEvent). The data lives in
// data/competition-formats.json, which clients load and pass in, the way they
// pass the spin and step thresholds; without it nothing here binds.

/** An event's place in the competition data: its tier, track and track event (null for an exhibition). */
export interface EventCompetition { tier: TierSpec; track: TrackId | null; trackEvent: TrackEventSpec | null }

/** Resolve `event`'s tier and track event against the formats, or null when it names none or the data lacks it. */
export function eventCompetition(f: CompetitionFormats, event: CareerEvent): EventCompetition | null {
  const tier = event.tier ? tierById(f, event.tier) : undefined;
  if (!tier) return null;
  if (!event.trackEvent) return { tier, track: null, trackEvent: null };
  const [trackId, eventId] = event.trackEvent.split("/") as [TrackId, string];
  const trackEvent = trackById(f, trackId)?.events.find(e => e.id === eventId) ?? null;
  return { tier, track: trackEvent ? trackId : null, trackEvent };
}

/**
 * Whether a landed jump fits the tier's ceiling: its name-number (a triple is
 * 3, a triple Axel is 3 too) at most the tier's `maxJumpRevolutions`, as the
 * ISU rules a jump above the level's ceiling out. No tier, no ceiling.
 */
export function jumpWithinTier(revolutions: number, tier?: TierSpec | null): boolean {
  return !tier || revolutions <= tier.maxJumpRevolutions;
}

/** The competition tier season `season` is skated at: its first event's. */
export function seasonTier(season: number): TierId | undefined {
  const s = SEASONS.find(x => x.season === season);
  return s ? CAREER_EVENTS[s.first].tier : undefined;
}

/**
 * The promotion event `i` brings, if any: the first event of a season whose
 * tier is above the previous season's (game/competition.ts canAdvanceTier
 * decides "above"). A client says it when the event opens; the unlock rules
 * (floors, medals) are unchanged.
 */
export function promotionAt(f: CompetitionFormats, i: number): { from: TierSpec; to: TierSpec } | null {
  const season = SEASONS.find(x => x.first === i);
  if (!season || season.season === 1) return null;
  const from = seasonTier(season.season - 1), to = seasonTier(season.season);
  if (!from || !to) return null;
  const a = tierById(f, from), b = tierById(f, to);
  return a && b && b.order > a.order ? { from: a, to: b } : null;
}
/** Whether event `i` closes its season: its result carries the season's last words. */
export function seasonEnds(i: number): boolean { return SEASONS.some(x => x.last === i); }
/** Season one's championship: its medal forges the custom style (game/journal.ts). */
export const SEASON_ONE_FINALE = SEASONS[0].last;
export const MEDALS = ["Unplayed", "Bronze", "Silver", "Gold"] as const;
/** XP each of hypeMean and flowMean can add at 1.0, on top of a medal's own 150 — the operator's
 *  bridge, made a number: a routine skated with sustained hype and flow can be worth as much again. */
export const HYPE_FLOW_BONUS_MAX = 75;
/** XP per point of real jump TES (sim/score.ts) landed anywhere in the routine — not just a
 *  pass/fail check on the "jump" element, the judged score itself. */
export const TECHNICAL_XP_PER_POINT = 15;
/** XP per ISU level (sim/spinLevel.ts) the best spin performed in the routine actually reached.
 *  That scorer's own honest ceiling is 3, so this XP tops out at SPIN_LEVEL_XP * 3. */
export const SPIN_LEVEL_XP = 40;
/** XP per ISU grade (sim/stepLevel.ts) the best step-sequence variety window actually reached.
 *  That scorer's own honest ceiling is grade 1, so this XP is either 0 or STEP_LEVEL_XP. */
export const STEP_LEVEL_XP = 40;
/** XP per Program Component Score point (sim/pcs.ts), the real judged total (max ~30 at the
 *  richest componentFactor), scaled down hard so it reads as a style bonus alongside the
 *  technical score above rather than dwarfing it. */
export const PCS_XP_PER_POINT = 3;

/**
 * The overall (sim/profile.ts) each event asks of the skater, index for index
 * with CAREER_EVENTS. AUTHORED, TO BE RETUNED FROM PLAY.
 *
 * These were profile.ts's TIERS floors (0, 40, 55, 70, 85), which cannot be
 * reached: 55 costs 2,955 XP spread evenly, 85 costs 33,885, and a season of
 * five gold medals pays 2,250 plus bonuses, so the last two events could never
 * open. The floors below are what a skater can reach on silver medals alone
 * (300 XP an event) trained into edge control, the stat `overall` weights most:
 * test/career.test.ts pins that. Bronze alone falls short, so a clean program
 * still does not skip the training it needs. TIERS still names a skater's level.
 *
 * Re-spaced 2026-11-02 from the owner's season: the old 0, 0, 51, 51.5, 52 were
 * all cleared after two events. Measured, the most overall silver XP buys before
 * each event is 50, 50.56, 51.40, 51.96, 52.52; each floor sits just under it, so
 * every event asks for the XP of the ones before it spent on training. Owner's call.
 *
 * Re-derived 2026-11-23 for the re-weighted OVERALL_WEIGHTS (spring ties edge control at 0.24): what
 * silver XP buys into edge control alone is now 50.48, 51.20, 51.68, 52.16, 52.64, 53.12, 53.36, 53.84,
 * 54.32, and each floor sits just under it (rounded down to 0.05), as before. Splitting the same XP
 * between edge control and spring buys more by the finale (52.40 there, 54.80 by the gala), so training
 * the jump is no longer a cost against the gates. Were 0, 50.5, 51.35, 51.9, 52.5, 53.05, 53.6, 53.9, 54.45, 55.0.
 */
export const EVENT_FLOORS = [0, 50.45, 51.15, 51.65, 52.15, 52.6, 53.1, 53.35, 53.8, 54.3, 54.5, 55, 55.25, 55.5, 55.95] as const;
/** Training weeks a new career starts with, and what each improved medal tier adds. Authored. */
export const START_WEEKS = 4, WEEKS_PER_TIER = 2;
/**
 * Weeks a finished, medalled run earns a career that is stuck: no week in hand and the next event
 * stat-locked. Weeks otherwise come only from improving a medal, so a skater with golds on every
 * open event who had spent their weeks on drills, style or rest could never train again (found
 * 2026-11-23, test/career-weeks-lock.test.ts). One week, one stat point: the way out is earned run by run. Authored.
 */
export const PRACTICE_WEEKS = 1;
/** Elements a planned program may add past its event's own. Authored. */
export const PLAN_EXTRA = 2;
/**
 * Revolutions a career jump element must turn in the air, landed clean: the
 * tutorial's AIR_TURN. The owner's rule of 2026-11-02, after a season of golds
 * on straight hops that scored no jump at all.
 */
export const JUMP_TURN = 0.5;
/**
 * The jump's bar eases as the legs tire (owner, 2026-11-23, docs/reports/career-difficulty-2026-11-23.md):
 * rotation follows SkaterState.legs. The course's own technique turns 0.57–0.64 rev fresh, 0.48–0.54 at
 * legs 0.88 and 0.38–0.43 at 0.7, and legs barely recover inside a program, so every event with a second
 * jump was a wall. The bar is JUMP_TURN scaled by the legs at take-off, never under FATIGUE_JUMP_FLOOR:
 * fresh legs still need the full half turn, and spent ones (under 0.7) still cannot count a hop. Rust adds
 * on top, as before. Setups without stamina keep legs at 1, so their bar is unchanged. AUTHORED.
 */
export const FATIGUE_JUMP_FLOOR = 0.35;
/** The turn a jump element needs from legs `legs` (0..1) at take-off, before rust. */
export function jumpTurnFor(legs: number): number {
  return Math.max(FATIGUE_JUMP_FLOOR, JUMP_TURN * Math.min(1, Math.max(0, Number.isFinite(legs) ? legs : 1)));
}
/**
 * Whether a program can be skated at this event: every element the event asks for,
 * in any order, and up to PLAN_EXTRA more of any kind. Null is the event's own layout.
 */
export function validPlan(event: CareerEvent, plan: unknown): plan is ElementId[] {
  if (!Array.isArray(plan) || plan.length > event.routine.length + PLAN_EXTRA) return false;
  if (!plan.every(id => typeof id === "string" && Object.hasOwn(ELEMENTS, id))) return false;
  const left = [...plan] as ElementId[];
  for (const need of event.routine) {
    const at = left.indexOf(need);
    if (at < 0) return false;
    left.splice(at, 1);
  }
  return true;
}
/** XP for passing a lesson step (game/padcourse.ts) for the first time, by step id. Authored. */
export const LESSON_XP = 25;

/** Ordered choreography reads live solver results; no input press earns a move. */
export class Choreography {
  event: CareerEvent;
  index = 0;
  elapsed = 0;
  held = 0;
  falls = 0;
  private wasFallen = false;
  private lastLanding = -1;
  private spinProgress = 0;
  private lastSpin = 0;
  /**
   * The operator's own bridge, read back into career: hype and flow (both
   * 0..1, sim/solver.ts's staminaMode-adjacent systems) averaged over every
   * sampled tick, including fallen ones — a fall drags both down (flow
   * resets to 0 on one outright), so the mean rewards skating clean AND
   * with hype and flow banked, not just finishing. CareerState.award reads
   * these for a bonus on top of the medal; they do nothing on their own.
   */
  private hypeSum = 0;
  private flowSum = 0;
  private samples = 0;
  private spinThresholds?: SpinFeatureThresholds;
  private spinTracker = new SpinLevelTracker();
  private wasSpinning = false;
  private stepThresholds?: StepFeatureThresholds;
  private stepTracker = new StepSequenceTracker();
  private comboTracker = new ComboTracker();
  /** The program's jump protocol; absent without score tables, as technicalScore always was. */
  readonly sheet?: ProtocolSheet;
  private stepWindowTicks = Math.round(STEP_WINDOW_SECONDS * SIM_HZ);
  private lastMoveDoneTick = -1;
  private wasCrossover = false;
  /**
   * The real judged numbers, not the pass/fail checklist below: every jump's
   * actual TES (sim/score.ts) landed anywhere in the routine, summed, the
   * best ISU level (sim/spinLevel.ts) any spin performed actually reached,
   * and the best ISU grade (sim/stepLevel.ts) any rolling variety window
   * actually reached. All three are 0 if their own tables/thresholds were
   * never supplied — the same graceful-degradation the free-skate HUD
   * already has when the scoring data fails to load — and CareerState.award
   * reads all three for a bonus on top of the medal; they do nothing alone.
   */
  technicalScore = 0;
  bestSpinLevel = 0;
  bestStepLevel = 0;
  /**
   * sim/pcs.ts, computed once when the routine ends (post-hoc, not per-tick —
   * scorePcs's own contract). Null until then, and stays null if `segmentRules`
   * or `ice` was never supplied — the same graceful-degradation the other
   * three scores above already have when their data fails to load.
   */
  pcsScore: PcsScore | null = null;
  /** 0..1, game/armfocus.ts: what the skater chose their arms to do, as the panel sees it. */
  armExpression = 0;
  /** game/journal.ts: what the physics saw this run, for the season's custom style. */
  readonly journal = new RunJournal();
  private segmentRules?: readonly SegmentRule[];
  private ice?: IceGrid;
  private sessionMeter = new SessionMeter();
  private pcsMeter = new PcsMeter();
  private startMusicCredit = -1;
  private startLobeAlternations = -1;
  private startLobeRepeats = -1;
  /** The event's competition tier, when the formats were supplied: its jump ceiling binds the jump element. */
  readonly tier?: TierSpec;
  constructor(
    event: CareerEvent, tables?: ScoreTables, spinThresholds?: SpinFeatureThresholds,
    stepThresholds?: StepFeatureThresholds, segmentRules?: readonly SegmentRule[], ice?: IceGrid,
    formats?: CompetitionFormats,
  ) {
    this.tier = formats && event.tier ? tierById(formats, event.tier) : undefined;
    this.event = event; this.spinThresholds = spinThresholds;
    this.stepThresholds = stepThresholds; this.segmentRules = segmentRules; this.ice = ice;
    this.sheet = tables ? new ProtocolSheet(tables) : undefined;
  }
  /**
   * game/composer.ts: the program on its music, index for index with the
   * routine, or null. With cues the program runs to the end of its time, the
   * owner's choice of 2026-11-02, and each element's timing is recorded in
   * cueResults. Nothing scores that timing.
   */
  cues: CueTime[] | null = null;
  /** Runs the event's whole time even once every element is done: every career program, owner 2026-11-02. */
  fullTime = false;
  /** game/training.ts: the career's rust, which raises how far a jump must turn. Null skates sharp. */
  rust: Rust | null = null;
  /** Revolutions a landing of this call must have turned to count as a jump element. */
  jumpBar(kind: number, legs = 1): number { return jumpTurnFor(legs) + (this.rust ? RUST_TURN * this.rust[landingFamily(kind)] : 0); }
  /** SkaterState.legs on the last grounded tick: the legs a jump took off with (jumpTurnFor). */
  private groundLegs = 1;
  cueResults: (CueResult | null)[] = [];
  /** Lays the program on its music. The cues must name the routine's elements in its order. */
  setCues(cues: readonly CueTime[]): boolean {
    if (cues.length !== this.event.routine.length || cues.some((c, i) => c.id !== this.event.routine[i])) return false;
    this.cues = [...cues];
    this.cueResults = cues.map(() => null);
    return true;
  }
  get complete() { return this.index === this.event.routine.length; }
  get done() { return this.cues || this.fullTime ? this.elapsed >= this.event.seconds : this.complete || this.elapsed >= this.event.seconds; }
  get seconds() { return Math.max(0, this.event.seconds - this.elapsed); }
  get current() { return this.event.routine[this.index]; }
  /** Fall deductions, by data/calls-and-deductions.csv's schedule; 0 without score tables. */
  get deductions() { return this.sheet?.deductions(this.falls) ?? 0; }
  /** TES + PCS - deductions, the protocol's total. PCS counts once finalised, at the end. */
  get segmentScore() { return segmentScore(this.technicalScore, this.pcsScore?.total ?? 0, this.deductions); }
  get medal() { return !this.complete ? 0 : this.falls === 0 ? 3 : this.falls <= 2 ? 2 : 1; }
  get hypeMean() { return this.samples > 0 ? this.hypeSum / this.samples : 0; }
  get flowMean() { return this.samples > 0 ? this.flowSum / this.samples : 0; }
  sample(s: SkaterState, low: boolean, dt: number, events: readonly EdgeEvent[] = []) {
    if (this.done || !Number.isFinite(dt) || dt <= 0) return;
    this.elapsed = Math.min(this.event.seconds, this.elapsed + dt);
    this.hypeSum += s.hype; this.flowSum += s.flow; this.samples++;
    this.journal.sample(s, dt);
    if (this.startMusicCredit < 0) this.startMusicCredit = s.musicCredit;
    if (this.startLobeAlternations < 0) this.startLobeAlternations = s.lobeAlternations;
    if (this.startLobeRepeats < 0) this.startLobeRepeats = s.lobeRepeats;
    // SessionMeter.sample's `input` argument only feeds its own stroke/retry
    // counters (SkatingInput.push) — neither field PCS reads (meanLeanDepth,
    // skidRatio, edgeChangesPerMinute) comes from it, so a routine-wide
    // choreography summary has no real per-tick SkatingInput of its own to
    // give it, and NEUTRAL_INPUT is exact, not a stand-in, for what PCS uses.
    this.sessionMeter.sample(s, NEUTRAL_INPUT, events as EdgeEvent[], dt);
    this.pcsMeter.sample(s);
    const freshLanding = s.landed.tick >= 0 && s.landed.tick !== this.lastLanding;
    // The legs a jump takes off with: the last grounded tick before it, never the landing's own (which
    // has already paid the landing's cost); the landing is judged with the value from before it.
    const takeoffLegs = this.groundLegs;
    if (s.jump.phase === JUMP_PHASE.None && !s.fallen && !freshLanding) this.groundLegs = s.legs ?? 1;
    this.lastLanding = s.landed.tick;
    // The protocol sheet (sim/sheet.ts) scores each landing and applies the
    // repetition rule across the whole program, so a later combination can
    // clear an earlier repeat; technicalScore is its running total.
    if (this.sheet?.sample(s)) this.technicalScore = this.sheet.tes;
    // sim/combo.ts: scoring is untouched (each jump already scored above);
    // this only recognises the element, the tick a landing links to the last.
    const combined = this.comboTracker.sample(s) !== "";
    if (s.fallen && !this.wasFallen) this.falls++;
    this.wasFallen = s.fallen;
    // Every spin in the routine, not only one in the "spin" slot — a program
    // is judged on what was actually skated, and spinProgress below still
    // gates the element checklist on its own.
    const spinningNow = s.move === MOVE.Spin;
    if (spinningNow) this.spinTracker.sample(s.spin);
    else if (this.wasSpinning) {
      const segments = this.spinTracker.finish();
      if (this.spinThresholds) {
        this.bestSpinLevel = Math.max(this.bestSpinLevel,
          scoreSpinLevel(segments, this.spinThresholds, this.spinTracker.footChanges, this.spinTracker.variations).level);
      }
      this.spinTracker.reset();
    }
    this.wasSpinning = spinningNow;
    const swept = spinningNow ? s.spin.swept : 0;
    const spinDelta = Math.max(0, swept - this.lastSpin);
    this.lastSpin = swept;
    // Step-sequence footwork (sim/stepLevel.ts): every genuinely distinct
    // type is recorded the tick it happens, unconditionally, like the spin
    // tracker above — a fall does not erase footwork that already happened,
    // only the element's own progress (below) resets on one.
    if (s.moveDone.tick >= 0 && s.moveDone.tick !== this.lastMoveDoneTick) {
      this.lastMoveDoneTick = s.moveDone.tick;
      const foot = codeToString(s.moveDone.toCode)[0] === "R" ? FOOT.Right : FOOT.Left;
      const stepType = s.moveDone.kind === MOVE.Turn
        ? (s.moveDone.detail === TURN_KIND.ThreeTurn ? STEP_TYPE.ThreeTurn
          : s.moveDone.detail === TURN_KIND.Mohawk ? STEP_TYPE.Mohawk
            : s.moveDone.detail === TURN_KIND.Bracket ? STEP_TYPE.Bracket
              : s.moveDone.detail === TURN_KIND.Loop ? STEP_TYPE.Loop
                : s.moveDone.detail === TURN_KIND.Rocker ? STEP_TYPE.Rocker
                  : s.moveDone.detail === TURN_KIND.Counter ? STEP_TYPE.Counter
                    : s.moveDone.detail === TURN_KIND.Choctaw ? STEP_TYPE.Choctaw : null)
        : s.moveDone.kind === MOVE.Twizzle ? STEP_TYPE.Twizzle : null;
      // s.turn still holds the pivot that just finished — a new one cannot
      // begin until the tick after — so its dir is this turn's rotation sense.
      if (stepType !== null) this.stepTracker.record(stepType, foot, s.moveDone.tick, s.turn.dir);
    }
    // A crossover is not a MOVE — s.crossover is a continuous flag alongside
    // an ordinary stroke — so its own "type" is the tick it starts, the same
    // false-to-true edge session.ts's own stroke counter watches for.
    const crossingOver = s.crossover && s.strokeTime > 0;
    if (crossingOver && !this.wasCrossover) this.stepTracker.record(STEP_TYPE.Crossover, s.strokeFoot, s.tick);
    this.wasCrossover = crossingOver;
    // An ordinary change of edge while gliding — not a push-roll (excluded
    // by strokeTime <= 0) and not part of a formal move (s.move === None).
    for (const e of events) {
      if (e.type === EVENT.EdgeChanged && s.move === MOVE.None && s.strokeTime <= 0)
        this.stepTracker.record(STEP_TYPE.ChangeOfEdge, e.foot, s.tick);
    }
    const stepWindow = this.stepThresholds ? scoreStepLevel(this.stepTracker.recent(s.tick, this.stepWindowTicks), this.stepThresholds) : null;
    if (stepWindow) this.bestStepLevel = Math.max(this.bestStepLevel, stepWindow.level);
    if (this.done) this.finalizePcs(s);
    if (this.done || s.fallen) { this.held = 0; this.spinProgress = 0; return; }
    const speed = Math.hypot(s.vel.x, s.vel.y);
    const grounded = s.jump.phase === JUMP_PHASE.None;
    if (this.current === "spin") this.spinProgress = s.move === MOVE.Spin ? this.spinProgress + spinDelta : 0;
    const active: Record<ElementId, boolean> = {
      glide: grounded && s.move === MOVE.None && speed >= 3,
      edge: grounded && s.move === MOVE.None && speed >= 2 && Math.abs(s.lean) > 0.12,
      crossover: grounded && speed >= 2 && s.crossover && s.strokeTime > 0,
      jump: freshLanding && !s.landed.fall && !s.landed.stepOut && s.landed.height > 0.05 && Math.abs(s.landed.turned) >= this.jumpBar(s.landed.kind, takeoffLegs)
        && jumpWithinTier(s.landed.revolutions, this.tier),
      spin: this.spinProgress >= Math.PI * 2,
      step: (stepWindow?.level ?? 0) >= 1,
      spiral: s.move === MOVE.Spiral,
      combo: combined,
      pose: grounded && s.move === MOVE.None && low && speed >= 2,
    };
    this.held = active[this.current] ? this.held + dt : 0;
    if (active[this.current] && this.held + 1e-9 >= ELEMENTS[this.current].duration) {
      if (this.cues) this.cueResults[this.index] = cueResult(this.cues[this.index], this.elapsed);
      this.index++; this.held = 0; this.spinProgress = 0;
    }
    if (this.done) this.finalizePcs(s);
  }
  /**
   * sim/pcs.ts, once, the tick the routine actually ends — post-hoc over the
   * whole routine, the same stage scoreJump/scoreSpinLevel/scoreStepLevel are
   * already at above. Silently leaves `pcsScore` null if the caller never
   * supplied `segmentRules`/`ice`, or if `event.discipline`/`segment` names no
   * row in data/segment-rules.csv — the same graceful-degradation every other
   * score here already has when its data failed to load.
   */
  private finalizePcs(s: SkaterState): void {
    if (this.pcsScore !== null || !this.segmentRules || !this.ice) return;
    const rule = this.segmentRules.find(r => r.discipline === this.event.discipline && r.segment === this.event.segment);
    if (!rule) return;
    const musicCredit = Math.max(0, s.musicCredit - Math.max(0, this.startMusicCredit));
    const lobeAlternations = Math.max(0, s.lobeAlternations - Math.max(0, this.startLobeAlternations));
    const lobeRepeats = Math.max(0, s.lobeRepeats - Math.max(0, this.startLobeRepeats));
    const inputs = { ...pcsInputsFrom(this.sessionMeter.summary(), this.pcsMeter, musicCredit, lobeAlternations, lobeRepeats), armExpression: this.armExpression };
    this.pcsScore = scorePcs(rule, inputs, this.ice, s.tick);
  }
}

/** Versioned progression; only improved medals award XP, so retries cannot farm it. */
export class CareerState {
  medals = CAREER_EVENTS.map(() => 0);
  profile: SkaterProfile = makeProfile("Career skater");
  /** game/armfocus.ts: the tier chosen, and each tier's best drill score. */
  armFocus = 1;
  armBest = [0, 0, 0];
  /** Lesson step ids passed, each paid once. */
  lessons: string[] = [];
  /** Training weeks in hand. Raising a stat or drilling a jump family costs one. */
  weeks = START_WEEKS;
  /** game/training.ts: 0 sharp .. 1 fully rusty, by jump family. */
  rust: Rust = { toe: 0, edge: 0 };
  /** Families drilled since the last season step; those not drilled rust at the next. */
  drilled: Record<JumpFamily, boolean> = { toe: false, edge: false };
  /** The player's own layout for each event; null skates the event's. */
  plans: (ElementId[] | null)[] = CAREER_EVENTS.map(() => null);
  /** game/composer.ts: each event's program on its music, or null. Its order is plans[i]. */
  timelines: (Timeline | null)[] = CAREER_EVENTS.map(() => null);
  /**
   * game/motion/dance.ts: the dance style that dresses each event's program, by id, or null for
   * the one in Settings. Presentation only: it moves no physics and no score.
   */
  dances: (string | null)[] = CAREER_EVENTS.map(() => null);
  /** Best segment score at each event, for the standings; null until skated. */
  best: (number | null)[] = CAREER_EVENTS.map(() => null);
  /** Per event: the best above was set on Easy mode (game/easy.ts). The owner, 2026-12-18: Easy runs count, tagged. */
  bestEasy: boolean[] = CAREER_EVENTS.map(() => false);
  /** Per arm focus tier: the drill best was set on Easy mode. */
  armBestEasy = [false, false, false];
  /** game/wear.ts: what falling has done to the body, 0 fresh upward, by region. */
  wear: Wear = noWear();
  /** game/styles.ts: the style skated (an index into STYLES, -1 none), and each style's drilled mastery, 0..1. */
  style = -1;
  styleMastery: number[] = [...STYLES.map(() => 0), 0];
  /**
   * game/journal.ts: the first season's journal, filled by every finished
   * career run until the finale is medalled; then the leanings it reads into
   * (STYLES order), from which the custom style (index CUSTOM_STYLE) is
   * forged, and the player's nudge toward one of the four (-1 none).
   */
  journal: Journal = emptyJournal();
  customLeanings: number[] | null = null;
  customNudge = -1;
  /** The custom style as it stands, nudge included; null until the first season is done. */
  get custom(): Style | null { return this.customLeanings ? customStyle(styleShares(this.customLeanings, this.customNudge)) : null; }
  /** The style skated: one of the four, the custom one, or null for none. */
  get activeStyle(): Style | null { return this.style === CUSTOM_STYLE ? this.custom : STYLES[this.style] ?? null; }
  /** Tip the custom style a quarter toward one of the four, or back to none. Free, any time. */
  nudgeCustom(i: number) { if (i === -1 || STYLES[i]) this.customNudge = i; }
  /** Regions injured: set at INJURED_AT, cleared under HEALED_UNDER. */
  injured: Injured = noInjury();
  /** Every finished career run, remembered (game/history.ts): words for the story, never a score. */
  history: Outing[] = [];
  /**
   * game/creator.ts: the created skater this career belongs to, or null for the
   * original "Career skater" (every save from before 2026-11-11). Their body,
   * name and costume; their stats live on `profile` as they train.
   */
  skater: SkaterSheet | null = null;

  /**
   * A new career for a created skater: their origin's (reshaped) stats on their
   * body, and their origin's style taken up, one week drilled
   * (backstories.ts ORIGIN_STYLE_MASTERY), which is also where the custom style
   * leans once it is forged. Everything else is a new career's.
   */
  static fromSheet(sheet: SkaterSheet): CareerState {
    const career = new CareerState();
    career.skater = { ...sheet, stats: { ...sheet.stats } };
    career.profile = sheetProfile(sheet);
    if (STYLES[sheet.style]) {
      career.style = sheet.style;
      career.customNudge = sheet.style;
      career.styleMastery = career.styleMastery.map((m, i) => i === sheet.style ? ORIGIN_STYLE_MASTERY : m);
    }
    return career;
  }

  /** How far medals alone would unlock: the first not-yet-earned event. */
  get medalCap(): number {
    const next = this.medals.findIndex(m => m === 0);
    return next < 0 ? CAREER_EVENTS.length - 1 : next;
  }
  /**
   * How far the skater's own stats permit, independent of any medal: the last
   * event in a row whose EVENT_FLOORS entry `overall()` clears. A neutral
   * profile (`overall` 50) clears the first two, so a new career is not
   * stat-locked out of them; the third is where training stops being optional.
   */
  get statCap(): number {
    const o = overall(this.profile);
    let cap = 0;
    for (let i = 0; i < EVENT_FLOORS.length; i++) if (o >= EVENT_FLOORS[i]) cap = i;
    return cap;
  }
  /** No week to train with while the next medalled event is stat-locked: only a repeat run (PRACTICE_WEEKS) moves it. */
  get outOfWeeks(): boolean { return this.weeks < 1 && this.statCap < this.medalCap; }
  /** The lower of the two: a clean program does not skip the training it needs. */
  get unlocked(): number { return Math.min(this.medalCap, this.statCap); }

  /** `easy`: the run was skated on Easy mode; it counts the same and is tagged on the history and the best. */
  award(routine: Choreography, easy = false): number {
    // By id: a planned program is its own event object, on the same rung.
    const i = CAREER_EVENTS.findIndex(e => e.id === routine.event.id);
    if (i < 0 || i > this.unlocked || !routine.done) return 0;
    const improved = Math.max(0, routine.medal - this.medals[i]);
    const stuck = improved === 0 && routine.medal > 0 && this.outOfWeeks;
    // Every bonus only pays out alongside a genuine medal improvement — the
    // same anti-farming gate the medal XP itself already has, so a repeat of
    // an already-earned medal cannot be replayed purely for the bonus.
    const bonus = improved > 0
      ? Math.round(HYPE_FLOW_BONUS_MAX * routine.hypeMean) + Math.round(HYPE_FLOW_BONUS_MAX * routine.flowMean)
        + Math.round(TECHNICAL_XP_PER_POINT * routine.technicalScore) + SPIN_LEVEL_XP * routine.bestSpinLevel
        + STEP_LEVEL_XP * routine.bestStepLevel + Math.round(PCS_XP_PER_POINT * (routine.pcsScore?.total ?? 0))
      : 0;
    const earned = improved * 150 + bonus;
    if (improved > 0) this.weeks += improved * WEEKS_PER_TIER;
    if (stuck) this.weeks += PRACTICE_WEEKS;
    if (this.medals[i] === 0 && routine.medal > 0) this.seasonStep();
    // The story remembers every finished run, read off the scores already decided above.
    this.history = addOuting(this.history, outing(this.history, i, { complete: routine.complete, score: routine.segmentScore, medal: routine.medal, falls: routine.falls, easy }));
    // The first season's journal: every finished run, until the finale's medal forges the custom style.
    if (!this.customLeanings) {
      this.journal = addJournal(this.journal, routine.journal.finish());
      if (i === SEASON_ONE_FINALE && routine.medal > 0) this.customLeanings = leanings(this.journal);
    }
    if (routine.complete && routine.segmentScore > (this.best[i] ?? -Infinity)) { this.best[i] = routine.segmentScore; this.bestEasy[i] = easy; }
    this.medals[i] = Math.max(this.medals[i], routine.medal);
    this.profile = { ...this.profile, xp: this.profile.xp + earned };
    return earned;
  }
  /** Only an improved drill counts, the same anti-farming rule the medals follow. Returns the points gained. */
  recordDrill(focus: number, score: number, easy = false): number {
    const gained = Math.max(0, score - this.armBest[focus]);
    this.armBest[focus] += gained;
    if (gained > 0) this.armBestEasy[focus] = easy;
    return gained;
  }
  /** A lesson step passed: XP the first time only, so a lesson cannot be farmed. Returns the XP gained. */
  recordLesson(id: string): number {
    if (this.lessons.includes(id)) return 0;
    this.lessons.push(id);
    this.profile = { ...this.profile, xp: this.profile.xp + LESSON_XP };
    return LESSON_XP;
  }
  /** Why event `i` is closed, for the menu; empty when it is open. */
  lockReason(i: number): string {
    if (i <= this.unlocked) return "";
    if (i > this.medalCap) return "Earn a medal at the event before it.";
    const need = EVENT_FLOORS[i], have = overall(this.profile);
    if (this.outOfWeeks)
      return `Needs overall ${need.toFixed(2)}; you are at ${have.toFixed(2)}. No training weeks left: skate any event you have medalled again for a week of practice.`;
    return `Needs overall ${need.toFixed(2)}; you are at ${have.toFixed(2)}. Train below, or better a medal for more XP.`;
  }
  /** Raises a stat by one, for its XP and a week. Does nothing unless both are in hand. */
  train(stat: StatName) {
    if (this.weeks < 1) return;
    const before = this.profile.stats[stat];
    this.profile = train(this.profile, stat, xpToRaise(before));
    if (this.profile.stats[stat] !== before) this.weeks--;
  }
  /** A week on a jump family: rust comes off, and it will hold through the next season step. */
  drill(family: JumpFamily) {
    if (this.weeks < 1) return;
    this.weeks--;
    this.rust = { ...this.rust, [family]: Math.max(0, this.rust[family] - RUST_PER_WEEK) };
    this.drilled = { ...this.drilled, [family]: true };
  }
  /** Take up a style, or -1 for none. Free: its cost comes at once, and a style put down keeps its mastery but rusts. */
  chooseStyle(i: number) { if (i === -1 || STYLES[i] || (i === CUSTOM_STYLE && this.customLeanings)) this.style = i; }
  /** A week of style drills: mastery up, toward the style's full benefit. */
  drillStyle() {
    if (this.weeks < 1 || !this.activeStyle || this.styleMastery[this.style] >= 1) return;
    this.weeks--;
    this.styleMastery = this.styleMastery.map((m, i) => i === this.style ? Math.min(1, m + STYLE_PER_WEEK) : m);
  }
  /** A fall in career. Returns the region if this one made it an injury. */
  takeFall(hit: FallHit): BodyRegion | null {
    this.wear = { ...this.wear, [hit.region]: this.wear[hit.region] + hit.wear };
    if (this.injured[hit.region] || this.wear[hit.region] < INJURED_AT) return null;
    this.injured = { ...this.injured, [hit.region]: true };
    return hit.region;
  }
  /** A week's rest for one region. Does nothing without a week in hand, or with nothing to rest. */
  rest(region: BodyRegion) {
    if (this.weeks < 1 || this.wear[region] <= 0) return;
    this.weeks--;
    this.wear = { ...this.wear, [region]: Math.max(0, this.wear[region] - REST_PER_WEEK) };
    if (this.wear[region] < HEALED_UNDER) this.injured = { ...this.injured, [region]: false };
  }
  /** The skater as they can skate today: trained stats, less what falling has cost. */
  get bodyProfile(): SkaterProfile { return wornProfile(this.profile, this.wear, this.injured); }
  /** A new event medalled: time has passed, and what was not drilled slips. */
  private seasonStep() {
    for (const { id } of JUMP_FAMILIES) if (!this.drilled[id]) this.rust[id] = Math.min(1, this.rust[id] + RUST_PER_STEP);
    this.rust = { ...this.rust };
    this.drilled = { toe: false, edge: false };
    // A style put down rusts; the one skated holds.
    this.styleMastery = this.styleMastery.map((m, i) => i === this.style ? m : Math.max(0, m - STYLE_RUST_PER_STEP));
  }
  /** Sets event `i`'s layout, or null for its own. Returns whether it was allowed. */
  setPlan(i: number, plan: ElementId[] | null): boolean {
    if (!CAREER_EVENTS[i] || (plan !== null && !validPlan(CAREER_EVENTS[i], plan))) return false;
    this.plans[i] = plan && [...plan];
    // A layout edited without its music no longer matches the timeline's bars.
    this.timelines[i] = null;
    return true;
  }
  /** Lays event `i`'s program on its music; its order becomes the plan. Returns whether it was allowed. */
  setTimeline(i: number, timeline: unknown, grid: BeatGrid): boolean {
    const t = parseTimeline(timeline);
    if (!CAREER_EVENTS[i] || !t || !checkTimeline(CAREER_EVENTS[i], grid, t).ok) return false;
    this.timelines[i] = t;
    this.plans[i] = timelineOrder(t);
    return true;
  }
  /** Takes event `i`'s program off its music; the order stays. */
  clearTimeline(i: number) { if (CAREER_EVENTS[i]) this.timelines[i] = null; }
  /** Dresses event `i` in dance style `id`, or null for the Settings one. Returns whether it was allowed. */
  setDance(i: number, id: string | null): boolean {
    if (!CAREER_EVENTS[i] || (id !== null && !styleById(id))) return false;
    this.dances[i] = id;
    return true;
  }
  /** Event `i` as this skater will skate it. */
  planned(i: number): CareerEvent {
    const plan = this.plans[i];
    return plan ? { ...CAREER_EVENTS[i], routine: plan } : CAREER_EVENTS[i];
  }
  serialize() { return JSON.stringify({ version: 1, medals: this.medals, xp: this.profile.xp, stats: this.profile.stats, armFocus: this.armFocus, armBest: this.armBest, lessons: this.lessons, weeks: this.weeks, rust: this.rust, drilled: this.drilled, plans: this.plans, timelines: this.timelines, dances: this.dances, best: this.best, bestEasy: this.bestEasy, armBestEasy: this.armBestEasy, wear: this.wear, injured: this.injured, style: this.style, styleMastery: this.styleMastery, journal: this.journal, customLeanings: this.customLeanings, customNudge: this.customNudge, skater: this.skater, history: this.history }); }
  static restore(json: string | null): CareerState {
    const career = new CareerState();
    try {
      const saved = JSON.parse(json ?? "null");
      // A save from before a later season holds only the events up to an earlier one's end: it gains the rest, unplayed.
      const n = CAREER_EVENTS.length;
      const fit = (a: unknown, fill: unknown): unknown[] | null =>
        Array.isArray(a) && SEASONS.some(s => s.last + 1 === a.length) ? [...a, ...Array(n - a.length).fill(fill)] : null;
      if (saved && typeof saved === "object") {
        saved.medals = fit(saved.medals, 0) ?? saved.medals;
        for (const k of ["plans", "timelines", "dances", "best"]) if (saved[k] !== undefined) saved[k] = fit(saved[k], null) ?? saved[k];
        if (saved.bestEasy !== undefined) saved.bestEasy = fit(saved.bestEasy, false) ?? saved.bestEasy;
      }
      // A created skater (game/creator.ts) may start under 50 in a stat; the original never did.
      const sheet = saved?.skater == null ? null : parseSheet(saved.skater);
      if (saved?.skater != null && !sheet) return career;
      const floor = sheet ? ORIGIN_STAT.min : 50;
      if (saved?.version !== 1 || !Array.isArray(saved.medals) || saved.medals.length !== CAREER_EVENTS.length ||
          !saved.medals.every((m: unknown) => Number.isInteger(m) && Number(m) >= 0 && Number(m) <= 3) ||
          !Number.isSafeInteger(saved.xp) || saved.xp < 0 ||
          !STAT_NAMES.every(n => Number.isInteger(saved.stats?.[n]) && saved.stats[n] >= floor && saved.stats[n] <= 100)) return career;
      // Reject a broken unlock chain instead of silently skipping events.
      const firstEmpty = saved.medals.indexOf(0);
      if (firstEmpty >= 0 && saved.medals.slice(firstEmpty).some((m: number) => m !== 0)) return career;
      career.medals = [...saved.medals];
      career.skater = sheet;
      career.profile = sheet ? { ...sheetProfile(sheet, saved.xp), stats: { ...saved.stats } } : makeProfile("Career skater", { xp: saved.xp, stats: saved.stats });
      // Absent from saves older than the arm drills; a bad value keeps the defaults, not the whole career at risk.
      if ([0, 1, 2].includes(saved.armFocus)) career.armFocus = saved.armFocus;
      if (Array.isArray(saved.armBest) && saved.armBest.length === 3 && saved.armBest.every((b: unknown) => Number.isInteger(b) && Number(b) >= 0 && Number(b) <= 100)) career.armBest = [...saved.armBest];
      // Saves from before training weeks: they keep the start's weeks and no rust. A bad field keeps the default.
      if (Number.isSafeInteger(saved.weeks) && saved.weeks >= 0) career.weeks = saved.weeks;
      const unit = (n: unknown) => typeof n === "number" && n >= 0 && n <= 1;
      if (unit(saved.rust?.toe) && unit(saved.rust?.edge)) career.rust = { toe: saved.rust.toe, edge: saved.rust.edge };
      if (typeof saved.drilled?.toe === "boolean" && typeof saved.drilled?.edge === "boolean") career.drilled = { toe: saved.drilled.toe, edge: saved.drilled.edge };
      if (Array.isArray(saved.plans) && saved.plans.length === CAREER_EVENTS.length) career.plans = saved.plans.map((plan: unknown, i: number) => validPlan(CAREER_EVENTS[i], plan) ? plan : null);
      // Saves from before the Composer have no timelines. One must still match its event's plan.
      if (Array.isArray(saved.timelines) && saved.timelines.length === CAREER_EVENTS.length)
        career.timelines = saved.timelines.map((value: unknown, i: number) => {
          const t = value === null ? null : parseTimeline(value), plan = career.plans[i];
          return t && plan && timelineOrder(t).join() === plan.join() ? t : null;
        });
      // Saves from before per-event dances dress every event in the Settings style. An unknown id does too.
      if (Array.isArray(saved.dances) && saved.dances.length === CAREER_EVENTS.length)
        career.dances = saved.dances.map((d: unknown) => typeof d === "string" && styleById(d) ? d : null);
      if (Array.isArray(saved.best) && saved.best.length === CAREER_EVENTS.length && saved.best.every((b: unknown) => b === null || Number.isFinite(b))) career.best = [...saved.best];
      // Saves from before Easy mode's tags have none: every best was skated without it.
      if (Array.isArray(saved.bestEasy) && saved.bestEasy.length === CAREER_EVENTS.length && saved.bestEasy.every((b: unknown) => typeof b === "boolean")) career.bestEasy = career.best.map((b, i) => b !== null && saved.bestEasy[i]);
      if (Array.isArray(saved.armBestEasy) && saved.armBestEasy.length === 3 && saved.armBestEasy.every((b: unknown) => typeof b === "boolean")) career.armBestEasy = career.armBest.map((b, i) => b > 0 && saved.armBestEasy[i]);
      // Saves from before wear keep a fresh body. A bad field keeps the default.
      const regions = BODY_REGIONS.map(r => r.id);
      if (regions.every(r => Number.isFinite(saved.wear?.[r]) && saved.wear[r] >= 0)) career.wear = Object.fromEntries(regions.map(r => [r, saved.wear[r]])) as Wear;
      if (regions.every(r => typeof saved.injured?.[r] === "boolean")) career.injured = Object.fromEntries(regions.map(r => [r, saved.injured[r]])) as Injured;
      // Saves from before styles skate with none. A bad field keeps the default.
      // Saves from before the custom style have four masteries and no journal.
      if (Array.isArray(saved.styleMastery) && (saved.styleMastery.length === STYLES.length || saved.styleMastery.length === STYLES.length + 1) && saved.styleMastery.every((m: unknown) => unit(m)))
        career.styleMastery = [...saved.styleMastery, ...(saved.styleMastery.length === STYLES.length ? [0] : [])];
      const j = emptyJournal();
      if (saved.journal && (Object.keys(j) as (keyof Journal)[]).every((k) => Number.isFinite(saved.journal[k]) && saved.journal[k] >= 0))
        career.journal = Object.fromEntries((Object.keys(j) as (keyof Journal)[]).map((k) => [k, saved.journal[k]])) as unknown as Journal;
      if (Array.isArray(saved.customLeanings) && saved.customLeanings.length === STYLES.length && saved.customLeanings.every((m: unknown) => unit(m))) career.customLeanings = [...saved.customLeanings];
      if (Number.isInteger(saved.customNudge) && (saved.customNudge === -1 || STYLES[saved.customNudge])) career.customNudge = saved.customNudge;
      if (Number.isInteger(saved.style) && (saved.style === -1 || STYLES[saved.style] || (saved.style === CUSTOM_STYLE && career.customLeanings))) career.style = saved.style;
      // Saves from before the story remembered start with no history. Untrustworthy outings are dropped, one by one.
      if (Array.isArray(saved.history)) career.history = saved.history.filter(isOuting).slice(-MAX_OUTINGS);
      if (Array.isArray(saved.lessons) && saved.lessons.length <= 200 && saved.lessons.every((l: unknown) => typeof l === "string" && l.length <= 40)) career.lessons = [...saved.lessons];
    } catch { /* A missing or invalid save starts a playable career. */ }
    return career;
  }
}
