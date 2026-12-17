// game/tieroffer.ts — the router's tier offer, as the browser game shows it.
//
// The owner's call, 2026-12-16 (Porter Q6): the bible's tiers (Club / Novice /
// Senior) go in as their own assist choice, which the player accepts or
// overrides when the router recommends one, so D4's router accuracy can be
// measured. game/tiers.ts turns a tier into assists; app/router.ts reads a
// tier from figure-eight tracings. This file is the words and the choices in
// between, and nothing else: no DOM, storage through the KeyValue handed in.
//
// The source is the figure-eight carving drill (game/carvefeel.ts): the same
// metric as the rig's Figure Eight (RMS of the support blade's contact from
// the nearer of two 6 m outside circles, D4's `patch_figure_eight_rms_deviation_m`),
// so both feed the one history, app/router.ts HISTORY_KEY. As in the rig, only
// a finished figure counts, and a figure with a fall is not graded.
//
// Presentation, from data/assist-tiers.json `router.presentation`: a
// recommendation, never an imposition; it always says why; overriding it is
// one input. So the offer lists every routed tier, the recommended one first,
// and changes nothing until the player picks.

import { recommend } from "../app/router.ts";
import type { Attempt, RouterConfig } from "../app/router.ts";
import { ROUTED_TIERS, isRoutedTier } from "./tiers.ts";
import type { RoutedTier } from "./tiers.ts";

export type TierOffer =
  /** Too few clean figures yet: no reading, nothing to choose. */
  | { kind: "reading"; toGo: number; text: string }
  /** The reading matches the tier the player already chose: said, not asked. */
  | { kind: "agrees"; tier: RoutedTier; text: string }
  /** A recommendation to accept or override. `choices` starts with it. */
  | { kind: "offer"; recommended: RoutedTier; text: string; choices: RoutedTier[] };

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The tier name the data gives, else the id capitalised. */
export function tierName(cfg: RouterConfig, tier: RoutedTier): string {
  return cfg.names[tier] ?? cap(tier);
}

/**
 * What to show after a drill. `current` is the tier the player chose, or null
 * if they never have (the game then plays as Novice, game/tiers.ts
 * DEFAULT_TIER, but a player who never chose is still asked).
 */
export function tierOffer(cfg: RouterConfig, history: readonly Attempt[], current: RoutedTier | null): TierOffer {
  const r = recommend(cfg, history);
  if (r.fallback || !isRoutedTier(r.tier)) {
    const toGo = Math.max(1, r.toGo);
    return { kind: "reading", toGo, text: `${toGo} more finished figure eight${toGo === 1 ? "" : "s"} without a fall, and the router reads your tier.` };
  }
  const tier = r.tier, name = tierName(cfg, tier), why = cap(r.explanation);
  if (tier === current) return { kind: "agrees", tier, text: `${why}. ${name} still suits you.` };
  return {
    kind: "offer", recommended: tier,
    text: `${why}. ${name} looks like the right place to start — you can change this whenever you like.`,
    choices: [tier, ...ROUTED_TIERS.filter(t => t !== tier)],
  };
}

// ── time played, for D4's "first hour" ─────────────────────────────────────

/** Seconds skated on this machine, summed across sessions. */
export const PLAYED_KEY = "edgework-seconds-played/1";

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function loadPlayed(store: KeyValue | undefined): number {
  try {
    const n = Number(store?.getItem(PLAYED_KEY) ?? 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch { return 0; }
}

/** Storage failing loses the count, never the game. */
export function savePlayed(store: KeyValue | undefined, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  try { store?.setItem(PLAYED_KEY, String(Math.round(seconds))); } catch { /* session only */ }
}
