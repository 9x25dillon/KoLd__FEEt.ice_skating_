// app/router.ts — D4's adaptive router: The Patch's tracing recommends a tier.
//
// docs/open-decisions.md D4 (resolved 2026-09-03): "The Patch recommends a
// tier from the player's own tracing score." The number was already measured
// — the Figure Eight's RMS deviation, the pre-production plan's §6 skill
// metric — and was being thrown away after grading. This file is the only new
// thing: it reads that number off the last few figures and says where to
// start, in words built from the player's own line.
//
// Every balance number lives in data/assist-tiers.json's `router` block, not
// here: the bands, the fallback, how many figures it samples. This module
// parses that block and refuses one that breaks D4's guardrails, so a bad edit
// to the data fails loudly instead of routing someone to Show.
//
// D4's four guardrails, and where each one is kept:
//   1. Only the middle three tiers.     parseRouter: every band must name an
//                                       auto_routable tier; evaluateReoffer
//                                       steps only along the auto_routable
//                                       ladder (never into Show or Patch).
//   2. Recommends, never imposes.       Nothing here returns a Params or
//                                       touches a setup. The rig has no tiers
//                                       to apply; the game's setups are not the
//                                       bible's tiers, and mapping one onto the
//                                       other is the owner's call, not this
//                                       file's.
//   3. Explains itself with the line.   explain(): edge hold and lobe drift,
//                                       both measured on the player's tracing.
//   4. Allowed to be wrong once.        evaluateReoffer(): six falls in the
//                                       first program offers a step down;
//                                       three clean programs above the GOE bar
//                                       offers a step up; capped at
//                                       max_per_career (1) so it cannot nag.
//
// A pure module: no storage, no DOM, no fetch. app/lab.ts owns those.

/** One finished Figure Eight, as the router sees it. All from FigureResult. */
export interface Attempt {
  /** §6 figure-eight deviation: RMS of the tracing from the figure, m. */
  rms: number;
  /** Share of on-ice ticks on the edge the lobe asks for, 0..1. */
  edgeShare: number;
  /** Mean SIGNED distance from the nearer circle, m: + outside (wide), − inside (tight). */
  drift: number;
}

export interface Band { maxRms: number; tier: string }
export interface TierName { id: string; name: string }

export interface ReofferConfig {
  enabled: boolean;
  maxPerCareer: number;
  fallsInFirstProgram: number;
  consecutiveCleanPrograms: number;
  meanGoeAbove: number;
}

export interface RouterConfig {
  /** Ascending; the last is Infinity (the JSON's `null`). */
  bands: Band[];
  /** Auto-routable tiers in JSON order, easiest to hardest (Club → Novice → Senior). */
  ladder: string[];
  fallback: string;
  /** How many of the most recent figures are looked at. */
  window: number;
  /** How many of those, best first, are averaged. */
  best: number;
  names: Record<string, string>;
  /** Guardrail 4: one-time career step-up / step-down re-offer thresholds from JSON. */
  reoffer: ReofferConfig;
  /** Wave 1 beta metric target (1 − first-hour override rate). */
  accuracyTarget: number;
}

/** One finished career program, as Guardrail 4 reads it. */
export interface ProgramOutcome {
  complete: boolean;
  falls: number;
  /** Mean element GOE for the program, or null when no judged elements exist. */
  meanGoe: number | null;
}

/** A one-time tier step suggestion: offered, never applied. */
export interface Reoffer {
  direction: "down" | "up";
  fromTier: string;
  toTier: string;
  toName: string;
  reason: string;
}

/** One player's router outcome for Wave 1 beta accuracy tracking. */
export interface RouterDecision {
  recommended: string;
  chosen: string;
  withinFirstHour: boolean;
}

export interface RouterAccuracyReport {
  total: number;
  overrides: number;
  /** 1 − overrides / total, or null when total === 0. */
  accuracy: number | null;
  target: number;
  meetsTarget: boolean | null;
}

export interface Recommendation {
  tier: string;
  name: string;
  /** True until `window` figures are in: the fallback, not a reading. */
  fallback: boolean;
  /** Figures still needed before a reading. 0 once there is one. */
  toGo: number;
  /** The sample's means, or null on the fallback. */
  rms: number | null;
  edgeShare: number | null;
  drift: number | null;
  /** The why, in the player's terms. */
  explanation: string;
  /** The sample's shape, from the data: best `best` of the last `window`. */
  best: number;
  window: number;
}

interface RawTier { id?: unknown; name?: unknown; auto_routable?: unknown }
interface RawBand { max_rms_m?: unknown; recommend?: unknown }

/**
 * Parse and check data/assist-tiers.json. Throws on anything that would let
 * the router break a D4 guardrail or read a band out of order: a router that
 * cannot be trusted should not route.
 */
export function parseRouter(text: string): RouterConfig {
  const doc = JSON.parse(text) as {
    tiers?: RawTier[];
    router?: Record<string, unknown>;
    beta_metric?: Record<string, unknown>;
  };
  const tiers = doc.tiers ?? [];
  const r = doc.router;
  if (!r || r.enabled !== true) throw new Error("assist-tiers: router missing or disabled");
  const byId = new Map(tiers.map((t) => [String(t.id), t]));
  const names: Record<string, string> = {};
  const ladder: string[] = [];
  for (const t of tiers) {
    const id = String(t.id);
    names[id] = String(t.name);
    if (t.auto_routable === true) ladder.push(id);
  }
  if (ladder.length === 0) throw new Error("assist-tiers: no auto_routable tiers");

  const raw = (r.bands ?? []) as RawBand[];
  if (raw.length === 0) throw new Error("assist-tiers: router has no bands");
  const bands: Band[] = raw.map((b, i) => {
    const last = i === raw.length - 1;
    if (last !== (b.max_rms_m === null)) throw new Error("assist-tiers: only the last band is open-ended");
    const maxRms = b.max_rms_m === null ? Infinity : Number(b.max_rms_m);
    if (!Number.isFinite(maxRms) && !last) throw new Error(`assist-tiers: band ${i} has no bound`);
    const tier = String(b.recommend);
    const t = byId.get(tier);
    if (!t) throw new Error(`assist-tiers: band ${i} names unknown tier ${tier}`);
    if (t.auto_routable !== true) throw new Error(`assist-tiers: band ${i} routes to ${tier}, which is never auto-routed`);
    return { maxRms, tier };
  });
  for (let i = 1; i < bands.length; i++) {
    if (!(bands[i].maxRms > bands[i - 1].maxRms)) throw new Error("assist-tiers: bands must ascend");
  }

  const fallback = String(r.fallback_tier);
  if (!byId.has(fallback)) throw new Error(`assist-tiers: unknown fallback ${fallback}`);
  const window = Number(r.sample_window), best = Number(r.sample_best);
  if (!Number.isInteger(window) || !Number.isInteger(best) || best < 1 || best > window) {
    throw new Error("assist-tiers: sample_best must be 1..sample_window");
  }

  const re = r.reoffer as Record<string, unknown> | undefined;
  if (!re || typeof re.enabled !== "boolean") throw new Error("assist-tiers: reoffer block missing");
  const maxPerCareer = Number(re.max_per_career);
  if (!Number.isInteger(maxPerCareer) || maxPerCareer < 0) {
    throw new Error("assist-tiers: reoffer.max_per_career must be a non-negative integer");
  }
  const down = re.step_down_trigger as Record<string, unknown> | undefined;
  const up = re.step_up_trigger as Record<string, unknown> | undefined;
  const fallsInFirstProgram = Number(down?.falls_in_first_program);
  const consecutiveCleanPrograms = Number(up?.consecutive_clean_programs);
  const meanGoeAbove = Number(up?.mean_goe_above);
  if (!Number.isInteger(fallsInFirstProgram) || fallsInFirstProgram < 1) {
    throw new Error("assist-tiers: reoffer.step_down_trigger.falls_in_first_program must be >= 1");
  }
  if (!Number.isInteger(consecutiveCleanPrograms) || consecutiveCleanPrograms < 1) {
    throw new Error("assist-tiers: reoffer.step_up_trigger.consecutive_clean_programs must be >= 1");
  }
  if (!Number.isFinite(meanGoeAbove)) {
    throw new Error("assist-tiers: reoffer.step_up_trigger.mean_goe_above must be finite");
  }

  const accuracyTarget = Number(doc.beta_metric?.target);
  if (!Number.isFinite(accuracyTarget) || accuracyTarget <= 0 || accuracyTarget > 1) {
    throw new Error("assist-tiers: beta_metric.target must be in (0, 1]");
  }

  return {
    bands, ladder, fallback, window, best, names,
    reoffer: {
      enabled: re.enabled,
      maxPerCareer,
      fallsInFirstProgram,
      consecutiveCleanPrograms,
      meanGoeAbove,
    },
    accuracyTarget,
  };
}

/**
 * The band a sample's RMS falls in. "Under 0.35 m" is Senior, so a bound is
 * exclusive: exactly 0.35 m reads as the band above it.
 */
export function bandFor(cfg: RouterConfig, rms: number): string {
  for (const b of cfg.bands) if (rms < b.maxRms) return b.tier;
  return cfg.bands[cfg.bands.length - 1].tier;
}

// ── words ───────────────────────────────────────────────────────────────────
// Presentation thresholds, not balance: they pick the sentence, never the
// tier. The tier comes from RMS alone, as D4 specifies.

/** Edge hold at or above this reads as clean; below MOSTLY, as lost. */
const EDGE_CLEAN = 0.8;
const EDGE_MOSTLY = 0.5;
/** A mean offset past this, m, and dominating the scatter, is a drift. */
const DRIFT_SAYS = 0.15;
/** Scatter about the mean offset past this, m, is a wandering line. */
const WANDER_SAYS = 0.15;

/**
 * "Your edges held clean but the lobes drifted wide" — D4's example, built
 * from two measurements. Drift is the mean signed offset; what is left of the
 * RMS once the drift is taken out is the scatter, the line wandering about it
 * (rms² = drift² + scatter², exactly, for one sample set).
 */
export function explain(rms: number, edgeShare: number, drift: number): string {
  const edgeGood = edgeShare >= EDGE_CLEAN;
  const edge = edgeGood ? "edges held clean"
    : edgeShare >= EDGE_MOSTLY ? "edges mostly held" : "edges kept slipping";
  const scatter = Math.sqrt(Math.max(0, rms * rms - drift * drift));
  const signed = `${drift >= 0 ? "+" : "−"}${Math.abs(drift).toFixed(2)} m`;
  let line: string, lineGood = false;
  if (Math.abs(drift) > DRIFT_SAYS && Math.abs(drift) >= scatter) {
    line = drift > 0 ? `lobes drifted wide ${signed}` : `lobes came in tight ${signed}`;
  } else if (scatter > WANDER_SAYS) {
    line = `line wandered ±${scatter.toFixed(2)} m`;
  } else {
    line = "lobes stayed on the line";
    lineGood = true;
  }
  return `${edge}${edgeGood === lineGood ? "," : " but"} ${line}`;
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * The recommendation from a history of finished figures, oldest first. Fewer
 * than `window` figures is the fallback (data: "fewer than 5 attempts"); then
 * the best `best` of the last `window`, by RMS, "to reward the learning curve
 * rather than the first fumble".
 */
export function recommend(cfg: RouterConfig, history: readonly Attempt[]): Recommendation {
  const name = (id: string): string => cfg.names[id] ?? id;
  const valid = history.filter((a) => Number.isFinite(a.rms) && Number.isFinite(a.edgeShare) && Number.isFinite(a.drift));
  if (valid.length < cfg.window) {
    const toGo = cfg.window - valid.length;
    return {
      tier: cfg.fallback, name: name(cfg.fallback), fallback: true, toGo,
      rms: null, edgeShare: null, drift: null,
      explanation: `${toGo} more figure${toGo === 1 ? "" : "s"} for a reading`,
      best: cfg.best, window: cfg.window,
    };
  }
  const sample = valid.slice(-cfg.window).sort((a, b) => a.rms - b.rms).slice(0, cfg.best);
  const rms = mean(sample.map((a) => a.rms));
  const edgeShare = mean(sample.map((a) => a.edgeShare));
  const drift = mean(sample.map((a) => a.drift));
  const tier = bandFor(cfg, rms);
  return {
    tier, name: name(tier), fallback: false, toGo: 0, rms, edgeShare, drift,
    explanation: explain(rms, edgeShare, drift),
    best: cfg.best, window: cfg.window,
  };
}

// ── the history, kept ───────────────────────────────────────────────────────

/** Per browser. Only finished figures: a fall is not graded, so it is not an attempt. */
export const HISTORY_KEY = "edgework-figure8-router/1";

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function loadHistory(store: KeyValue | undefined): Attempt[] {
  try {
    const raw = store?.getItem(HISTORY_KEY);
    const xs = raw ? JSON.parse(raw) as unknown : [];
    if (!Array.isArray(xs)) return [];
    return xs.filter((a): a is Attempt => typeof a?.rms === "number"
      && typeof a?.edgeShare === "number" && typeof a?.drift === "number");
  } catch {
    return [];
  }
}

/**
 * Figures kept: comfortably more than any sample_window the data might set,
 * and small enough that storage never notices. The reading slices its own.
 */
export const HISTORY_KEEP = 20;

/** Append one figure, keeping the last `keep`. */
export function pushHistory(store: KeyValue | undefined, history: Attempt[], a: Attempt,
  keep = HISTORY_KEEP): Attempt[] {
  const next = [...history, { rms: a.rms, edgeShare: a.edgeShare, drift: a.drift }].slice(-keep);
  try { store?.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* full or blocked: this session only */ }
  return next;
}

// ── guardrail 4: allowed to be wrong once ───────────────────────────────────

/**
 * Evaluate whether the router should offer a one-time tier step after a career
 * program. Returns an offer (never applied automatically) or null.
 *
 * Guardrail 1 still holds here: players who chose Show or Patch manually are
 * never nudged, Club never steps down to Show, and Senior never steps up to
 * Patch. Guardrail 4 caps total offers at `reoffer.maxPerCareer` (1) per career.
 */
export function evaluateReoffer(
  cfg: RouterConfig,
  currentTier: string,
  programs: readonly ProgramOutcome[],
  offersMade: number,
): Reoffer | null {
  const re = cfg.reoffer;
  if (!re.enabled || offersMade >= re.maxPerCareer || programs.length === 0) return null;
  const idx = cfg.ladder.indexOf(currentTier);
  if (idx < 0) return null;

  const nameOf = (id: string): string => cfg.names[id] ?? id;

  // Step down: N+ falls in the first program only.
  if (programs.length === 1 && idx > 0) {
    const first = programs[0];
    if (Number.isFinite(first.falls) && first.falls >= re.fallsInFirstProgram) {
      const toTier = cfg.ladder[idx - 1];
      const toName = nameOf(toTier);
      return {
        direction: "down",
        fromTier: currentTier,
        toTier,
        toName,
        reason: `${first.falls} falls in your first program — want to try ${toName}? Yours to change anytime.`,
      };
    }
  }

  // Step up: N consecutive clean completed programs with mean GOE strictly above the bar.
  const n = re.consecutiveCleanPrograms;
  if (programs.length >= n && idx < cfg.ladder.length - 1) {
    const recent = programs.slice(-n);
    const allClean = recent.every((p) => p.complete && p.falls === 0 && p.meanGoe !== null && Number.isFinite(p.meanGoe));
    if (allClean) {
      const avgGoe = mean(recent.map((p) => p.meanGoe as number));
      if (avgGoe > re.meanGoeAbove) {
        const toTier = cfg.ladder[idx + 1];
        const toName = nameOf(toTier);
        return {
          direction: "up",
          fromTier: currentTier,
          toTier,
          toName,
          reason: `${n} clean programs averaging +${avgGoe.toFixed(2)} GOE — ready to try ${toName}? Yours to change anytime.`,
        };
      }
    }
  }

  return null;
}

/**
 * Wave 1 beta metric (docs/open-decisions.md D4, data/assist-tiers.json):
 * router accuracy = 1 − (first-hour override rate), target >= 0.75.
 */
export function routerAccuracy(
  decisions: readonly RouterDecision[],
  target: number,
): RouterAccuracyReport {
  const total = decisions.length;
  if (total === 0) return { total: 0, overrides: 0, accuracy: null, target, meetsTarget: null };
  const overrides = decisions.filter((d) => d.withinFirstHour && d.chosen !== d.recommended).length;
  const accuracy = 1 - overrides / total;
  return { total, overrides, accuracy, target, meetsTarget: accuracy >= target };
}
