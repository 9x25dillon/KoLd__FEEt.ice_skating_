// game/history.ts — the career, remembered.
//
// The owner, 2026-12-16: a story mode "with history and backstory for
// characters", picked as a story that remembers: built into the career, where
// the briefings and the coach quote back what actually happened. This module
// is that memory. Every finished career run becomes an Outing: where you
// placed, what you scored, how often you went down, who finished ahead of you
// and who behind. From those it answers:
//
//   ledger()     your head-to-head with one rival, across seasons;
//   archive()    the career as a timeline, season by season;
//   remember()   what the briefing before an event can say about your past;
//   afterRun()   what the result screen can say about the run just skated
//                (a personal best, a comeback, a first time past a rival).
//
// The rule story.ts already keeps: everything here is WORDS. An Outing is read
// from a run the career has already scored; nothing in this file changes a
// score, a medal, XP, weeks, an unlock or a rival's number. Rivals' scores stay
// game/rivals.ts's measured BASELINE x level, so a rivalry is history, never a
// handicap. And the bible's one rule of tone (§ Anti-goals): falls are ordinary
// in this sport, so a fall is remembered as something you skated through.

import { CAREER_EVENTS, seasonOf } from "./career.ts";
import { RIVALS, standings } from "./rivals.ts";

/** One finished career run, as the career remembers it. */
export interface Outing {
  /** CAREER_EVENTS index. */
  event: number;
  season: number;
  /** The segment score, when the program was finished; null when the music ran out first. */
  score: number | null;
  /** Your place in the event's field; null when unfinished, or at an exhibition, which places nobody. */
  place: number | null;
  /** 0 none … 3 gold, as Choreography.medal. */
  medal: number;
  falls: number;
  /** A finished score above every earlier finished score at this event. */
  best: boolean;
  /** Rivals who finished ahead of you, and behind you, by name. Empty when nobody was placed. */
  ahead: string[];
  behind: string[];
  /** Skated on Easy mode (game/easy.ts). Absent on every other run; the owner, 2026-12-18: Easy runs count, tagged. */
  easy?: true;
}

/** What a run must tell the history: read off a scored Choreography. `easy` when Easy mode was on for it. */
export interface RunFacts { complete: boolean; score: number; medal: number; falls: number; easy?: boolean }

/** Kept per career; enough for many seasons of retries, never unbounded. */
export const MAX_OUTINGS = 300;

// Read when called, never at load: career.ts imports this file, and rivals.ts imports career.ts.
const rivalNames = (): readonly string[] => RIVALS.map(r => r.name);

/** Turn a scored run into an Outing, against the history before it. */
export function outing(history: readonly Outing[], event: number, run: RunFacts): Outing {
  const ev = CAREER_EVENTS[event];
  const finished = run.complete && Number.isFinite(run.score);
  const score = finished ? Math.round(run.score * 100) / 100 : null;
  const placed = score !== null && !ev?.exhibition;
  const table = placed ? standings(event, score) : [];
  const mine = table.find(r => r.you);
  const earlier = history.filter(o => o.event === event && o.score !== null).map(o => o.score as number);
  return {
    event,
    season: seasonOf(event),
    score,
    place: mine?.place ?? null,
    medal: run.medal,
    falls: Number.isFinite(run.falls) ? Math.max(0, Math.round(run.falls)) : 0,
    best: score !== null && earlier.every(s => score > s),
    ahead: mine ? table.filter(r => !r.you && r.place < mine.place).map(r => r.name) : [],
    behind: mine ? table.filter(r => !r.you && r.place > mine.place).map(r => r.name) : [],
    ...(run.easy ? { easy: true as const } : {}),
  };
}

/** Add one outing, keeping the newest MAX_OUTINGS. */
export function addOuting(history: readonly Outing[], o: Outing): Outing[] {
  return [...history, o].slice(-MAX_OUTINGS);
}

const names = (v: unknown): v is string[] => Array.isArray(v) && v.length <= rivalNames().length && v.every(n => rivalNames().includes(n as string));
/** A saved outing that can be trusted: restore drops anything else. */
export function isOuting(v: unknown): v is Outing {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return Number.isInteger(o.event) && (o.event as number) >= 0 && (o.event as number) < CAREER_EVENTS.length
    && o.season === seasonOf(o.event as number)
    && (o.score === null || (typeof o.score === "number" && Number.isFinite(o.score)))
    && (o.place === null || (Number.isInteger(o.place) && (o.place as number) >= 1 && (o.place as number) <= rivalNames().length + 1))
    && Number.isInteger(o.medal) && (o.medal as number) >= 0 && (o.medal as number) <= 3
    && Number.isInteger(o.falls) && (o.falls as number) >= 0
    && typeof o.best === "boolean" && names(o.ahead) && names(o.behind)
    && (o.easy === undefined || o.easy === true);
}

// ── rivalries ────────────────────────────────────────────────────────────────

export interface Ledger {
  name: string;
  /** Events where you were both placed. */
  met: number;
  /** Times you finished ahead of them, and they ahead of you. */
  wins: number;
  losses: number;
  /** +n: you have finished ahead of them the last n meetings; −n: they have. 0 when you have never met. */
  streak: number;
  /** The last meeting. */
  last: Outing | null;
}

export function ledger(history: readonly Outing[], name: string): Ledger {
  let wins = 0, losses = 0, streak = 0, last: Outing | null = null;
  for (const o of history) {
    const won = o.behind.includes(name), lost = o.ahead.includes(name);
    if (!won && !lost) continue;
    if (won) { wins++; streak = streak > 0 ? streak + 1 : 1; }
    else { losses++; streak = streak < 0 ? streak - 1 : -1; }
    last = o;
  }
  return { name, met: wins + losses, wins, losses, streak, last };
}

/** Every rival you have met, the longest-running rivalry first. */
export function ledgers(history: readonly Outing[]): Ledger[] {
  return rivalNames().map(n => ledger(history, n)).filter(l => l.met > 0)
    .sort((a, b) => b.met - a.met || Math.abs(b.streak) - Math.abs(a.streak));
}

// ── the archive ──────────────────────────────────────────────────────────────

export interface SeasonArchive {
  season: number;
  /** Every outing that season, oldest first. */
  outings: Outing[];
  /** Best medal per event skated, by CAREER_EVENTS index. */
  medals: Record<number, number>;
  falls: number;
  /** Finished programs, and the personal bests among them. */
  finished: number;
  bests: number;
}

/** The career as a timeline, one row per season it has reached. */
export function archive(history: readonly Outing[]): SeasonArchive[] {
  const seasons = [...new Set(history.map(o => o.season))].sort((a, b) => a - b);
  return seasons.map(season => {
    const outings = history.filter(o => o.season === season);
    const medals: Record<number, number> = {};
    for (const o of outings) medals[o.event] = Math.max(medals[o.event] ?? 0, o.medal);
    return {
      season, outings, medals,
      falls: outings.reduce((n, o) => n + o.falls, 0),
      finished: outings.filter(o => o.score !== null).length,
      bests: outings.filter(o => o.best).length,
    };
  });
}

// ── what the story can say ───────────────────────────────────────────────────

const ORD = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh"];
export const ordinal = (n: number): string => ORD[n - 1] ?? `${n}th`;
const times = (n: number): string => n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;

/** The rivals in an event's field, by name. */
function fieldOf(event: number): string[] {
  return standings(event, null).map(r => r.name);
}

/**
 * What the briefing before `event` can say about your past, at most three
 * lines, most specific first: your last time at this event, then the rivalry
 * in this field with the most history, then a first meeting. Empty before
 * the career has any history to quote.
 */
export function remember(history: readonly Outing[], event: number): string[] {
  const lines: string[] = [];
  const here = [...history].reverse().find(o => o.event === event);
  if (here) {
    if (here.score === null) lines.push("Last time here the music ran out before the program did. Mara: \"That was a rehearsal. This one counts.\"");
    else {
      const placed = here.place !== null ? `you finished ${ordinal(here.place)} with ${here.score.toFixed(2)}` : `you skated it for the crowd, ${here.score.toFixed(2)} on the panel's sheet`;
      lines.push(`Last time here ${placed}${here.easy ? ", on Easy" : ""}.${here.falls ? ` You went down ${times(here.falls)} and finished anyway.` : " Not a fall in it."}`);
    }
  }
  if (CAREER_EVENTS[event]?.exhibition) return lines;
  const field = fieldOf(event);
  const met = ledgers(history).filter(l => field.includes(l.name));
  const top = met.sort((a, b) => Math.abs(b.streak) - Math.abs(a.streak) || b.met - a.met)[0];
  if (top) {
    if (top.streak >= 2) lines.push(`You have finished ahead of ${top.name} ${top.streak} times running.`);
    else if (top.streak <= -2) lines.push(`${top.name} has finished ahead of you ${-top.streak} times running.`);
    else lines.push(`${top.name} and you: ${top.wins}–${top.losses} so far.`);
  }
  if (history.length) {
    const stranger = field.find(n => ledger(history, n).met === 0);
    if (stranger) lines.push(`You have never skated against ${stranger}.`);
  }
  return lines.slice(0, 3);
}

/**
 * What the result screen can say about the run just recorded (the last
 * outing), against the history before it: a personal best, a comeback at an
 * event that went badly before, a first time ahead of a rival.
 */
export function afterRun(history: readonly Outing[]): string[] {
  const o = history[history.length - 1];
  if (!o) return [];
  const before = history.slice(0, -1);
  const lines: string[] = [];
  const prev = [...before].reverse().find(p => p.event === o.event);
  if (o.best && prev?.score != null) lines.push(`A personal best here: ${o.score!.toFixed(2)}, up from ${Math.max(...before.filter(p => p.event === o.event && p.score !== null).map(p => p.score as number)).toFixed(2)}${o.easy ? ", on Easy" : ""}.`);
  if (prev && o.score !== null && o.falls === 0 && (prev.score === null || prev.falls > 0))
    lines.push("Clean this time, at the event that put you down before. Mara will bring it up for weeks.");
  for (const name of o.behind) {
    const earlier = ledger(before, name);
    if (earlier.met > 0 && earlier.wins === 0) lines.push(`Ahead of ${name} for the first time.`);
    else if (earlier.streak <= -2) lines.push(`Ahead of ${name} again, after ${-earlier.streak} meetings behind.`);
  }
  return lines.slice(0, 3);
}
