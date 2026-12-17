// game/tiers.ts — the router's tiers (Club / Novice / Senior) as an assist
// layer in the game.
//
// The owner's calls, 2026-12-16 (Porter Q6, then "scale existing assists"):
// the bible's tiers go in as their own assist choice, separate from the setups,
// which the player accepts or overrides when the router recommends one; and a
// chosen tier turns up or down assists the game already has. It invents none:
//
//   balance assist   setupParams' `assistance` (game/setups.ts, 0.5–1), which
//                    only Blade Explorer reads, as today;
//   steadying hand   game/steady.ts's Off / Light;
//   boards assist    the bridge's and main.ts's `boardsAssistMode` (0 / 1).
//
// Every number is in data/assist-tiers.json (`game_assists` on each routed
// tier), AUTHORED and untuned. Novice is the game exactly as it is today
// (assistance .75, the hand Light, no boards assist), so a player who never
// chooses sees no change.
//
// The owner's earlier picks still bind, because a tier is a layer over a
// setup, not a replacement for it: where the setup promises minimal added
// assistance (Simulation, Experimental, Dig Gate: steadyDefault's "off"), no
// tier turns the hand or the boards assist back on. The boards assist's own
// rule (2026-12-10) kept it off in Simulation; this keeps that.
//
// The choice is recorded for D4's beta metric: router accuracy = 1 − first-
// hour override rate (app/router.ts routerAccuracy). A pure module: storage
// goes through the KeyValue the caller hands in.

import type { Setup } from "./setups.ts";
import { steadyDefault, isSteadyLevel } from "./steady.ts";
import type { SteadyLevel } from "./steady.ts";
import type { RouterDecision } from "../app/router.ts";

/** The tiers the router may recommend (D4 guardrail 1): never Show or Patch. */
export const ROUTED_TIERS = ["club", "novice", "senior"] as const;
export type RoutedTier = typeof ROUTED_TIERS[number];
export const isRoutedTier = (v: unknown): v is RoutedTier => (ROUTED_TIERS as readonly unknown[]).includes(v);

/** What a tier sets, before the setup has its say. */
export interface TierAssists {
  /** setupParams' assistance, 0.5–1: Blade Explorer's balance and lean assist. */
  balanceAssist: number;
  steadyingHand: SteadyLevel;
  /** boardsAssistMode: 1 the boards ease the skater off, 0 they don't. */
  boardsAssist: 0 | 1;
}

/** The tier the game plays as when nobody has chosen: the router's fallback, and today's game. */
export const DEFAULT_TIER: RoutedTier = "novice";

/**
 * Read each routed tier's `game_assists` from data/assist-tiers.json. Refuses
 * a missing or out-of-range value rather than guessing, the way parseRouter
 * refuses a band that would route someone to Show.
 */
export function parseTierAssists(json: string): Record<RoutedTier, TierAssists> {
  const data = JSON.parse(json) as { tiers?: Array<{ id?: unknown; game_assists?: Record<string, unknown> }> };
  const out = {} as Record<RoutedTier, TierAssists>;
  for (const id of ROUTED_TIERS) {
    const raw = data.tiers?.find(t => t.id === id)?.game_assists;
    if (!raw) throw new Error(`assist-tiers: ${id} has no game_assists`);
    const balance = raw.balance_assist, hand = raw.steadying_hand, boards = raw.boards_assist;
    if (typeof balance !== "number" || !(balance >= 0.5 && balance <= 1)) throw new Error(`assist-tiers: ${id} balance_assist must be 0.5–1`);
    if (!isSteadyLevel(hand)) throw new Error(`assist-tiers: ${id} steadying_hand must be a steady level`);
    if (boards !== 0 && boards !== 1) throw new Error(`assist-tiers: ${id} boards_assist must be 0 or 1`);
    out[id] = { balanceAssist: balance, steadyingHand: hand, boardsAssist: boards };
  }
  return out;
}

/**
 * The assists to skate with: the tier's, inside what the setup allows. A
 * setup that promises minimal added assistance keeps the hand and the boards
 * assist off whatever the tier; the balance assist is returned as is (only
 * Explorer reads it, as it always has).
 */
export function assistsFor(setup: Setup | null, tier: TierAssists): TierAssists {
  const minimal = steadyDefault(setup) === "off";
  return {
    balanceAssist: tier.balanceAssist,
    steadyingHand: minimal ? "off" : tier.steadyingHand,
    boardsAssist: minimal ? 0 : tier.boardsAssist,
  };
}

/** D4's first hour, s: an override after it no longer counts against the router. */
export const FIRST_HOUR_SECONDS = 3600;

/** A player's answer to a recommendation: what was offered, what they took, and when. */
export function decide(recommended: RoutedTier, chosen: RoutedTier, secondsPlayed: number): RouterDecision {
  return { recommended, chosen, withinFirstHour: Number.isFinite(secondsPlayed) && secondsPlayed <= FIRST_HOUR_SECONDS };
}

export const DECISIONS_KEY = "edgework-router-decisions/1";
/** Kept per machine; enough for a beta's worth of first hours, never unbounded. */
export const MAX_DECISIONS = 200;

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The decisions kept on this machine, oldest first; malformed ones dropped. */
export function loadDecisions(store: KeyValue | undefined): RouterDecision[] {
  try {
    const raw = JSON.parse(store?.getItem(DECISIONS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((d): d is RouterDecision => typeof d === "object" && d !== null
      && isRoutedTier((d as RouterDecision).recommended) && isRoutedTier((d as RouterDecision).chosen)
      && typeof (d as RouterDecision).withinFirstHour === "boolean");
  } catch { return []; }
}

/** Add one decision and keep the newest MAX_DECISIONS. Storage failing loses the record, never the game. */
export function pushDecision(store: KeyValue | undefined, list: readonly RouterDecision[], d: RouterDecision): RouterDecision[] {
  const next = [...list, d].slice(-MAX_DECISIONS);
  try { store?.setItem(DECISIONS_KEY, JSON.stringify(next)); } catch { /* the session still has it */ }
  return next;
}
