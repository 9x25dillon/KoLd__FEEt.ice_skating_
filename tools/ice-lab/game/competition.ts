// tools/ice-lab/game/competition.ts — ISU, Olympic, National, and Developmental
// competition tiers, disciplines, tracks, program segments, and specialty events.
//
// Convention 3.2: rules live in data (`data/competition-formats.json`), never
// hardcoded inside solver logic. This module stays strictly outside `sim/`:
// it never touches SkaterState, Params, or replays (`/39` unchanged). It maps
// segment definitions onto `sim/pcs.ts`'s `SegmentRule` and provides pure,
// browser-safe lookup, progression, eligibility, and Team Event scoring helpers.

import type { SegmentRule } from "../sim/pcs.ts";

export type TierId = "juvenile" | "intermediate" | "novice" | "junior" | "senior";
export type DisciplineId = "women" | "men" | "pairs" | "ice-dance" | "synchronized" | "team";
export type TrackId = "developmental" | "national" | "international-isu" | "olympic";
export type SegmentId =
  | "short" | "free"
  | "pattern-dance" | "rhythm-dance" | "free-dance"
  | "synchro-short" | "synchro-free"
  | "team-short" | "team-free";

export type SimulationStatus =
  | "live-solver"
  | "prototype-partner"
  | "planned-partner"
  | "planned-formation"
  | "composite-ready";

export interface TierSpec {
  readonly id: TierId;
  readonly order: number;
  readonly title: string;
  readonly trackFamily: TrackId;
  readonly summary: string;
  readonly maxJumpRevolutions: number;
  readonly quadAllowed: boolean;
  readonly quadAllowedInShort?: boolean;
  readonly hasShortSegment: boolean;
  readonly pcsScaleNote: string;
  readonly provenance: string;
}

export interface DisciplineSpec {
  readonly id: DisciplineId;
  readonly title: string;
  readonly skatersOnIce: number;
  readonly olympicDiscipline: boolean;
  readonly simulationStatus: SimulationStatus;
  readonly elementFamilies: readonly string[];
  readonly summary: string;
}

export interface TrackEventSpec {
  readonly id: string;
  readonly title: string;
  readonly tiers: readonly TierId[];
  readonly disciplines: readonly DisciplineId[];
  readonly segments: readonly SegmentId[];
  readonly venue: string;
  readonly qualifiesTo: string | null;
}

export interface TrackSpec {
  readonly id: TrackId;
  readonly title: string;
  readonly order: number;
  readonly eligibleTiers: readonly TierId[];
  readonly summary: string;
  readonly events: readonly TrackEventSpec[];
}

export interface ProgramSegmentSpec {
  readonly tier: TierId;
  readonly discipline: DisciplineId;
  readonly segment: SegmentId;
  readonly title: string;
  readonly targetSeconds: number;
  readonly toleranceSeconds: number;
  readonly componentFactor: number;
  readonly jumpElements: number;
  readonly spinElements: number;
  readonly stepElements: number;
  readonly notes: string;
}

export interface OlympicTeamFormat {
  readonly title: string;
  readonly teamsCount: number;
  readonly cutToFree: number;
  readonly maxSubstitutions: number;
  readonly disciplines: readonly DisciplineId[];
  readonly pointsByRank: readonly number[];
}

export interface InvitationalTeamFormat {
  readonly title: string;
  readonly teamsCount: number;
  readonly cutToFree: number;
  readonly maxSubstitutions: number;
  readonly disciplines: readonly DisciplineId[];
  readonly singlesEntriesPerTeam: number;
  readonly pointsByRankSingles: readonly number[];
  readonly pointsByRankPartner: readonly number[];
}

export interface SpecialtyEventSpec {
  readonly id: string;
  readonly title: string;
  readonly eligibleTiers: readonly TierId[];
  readonly disciplines: readonly DisciplineId[];
  readonly scored: boolean;
  readonly durationSeconds: number;
  readonly venue: string;
  readonly focus: string;
}

export interface CompetitionFormats {
  readonly schema: string;
  readonly provenance: {
    readonly isuReference: string;
    readonly authoredAdaptations: string;
  };
  readonly tiers: readonly TierSpec[];
  readonly disciplines: readonly DisciplineSpec[];
  readonly tracks: readonly TrackSpec[];
  readonly segments: readonly ProgramSegmentSpec[];
  readonly teamFormats: {
    readonly olympic: OlympicTeamFormat;
    readonly "invitational-cup": InvitationalTeamFormat;
  };
  readonly specialtyEvents: readonly SpecialtyEventSpec[];
}

export const COMPETITION_SCHEMA = "edgework-competition-formats/1";

export const TIER_ORDER: readonly TierId[] = ["juvenile", "intermediate", "novice", "junior", "senior"];

/** Parses and validates `data/competition-formats.json` (browser- and Node-safe). */
export function loadCompetitionFormats(json: string): CompetitionFormats {
  const parsed = JSON.parse(json) as CompetitionFormats;
  const issues = validateCompetitionFormats(parsed);
  if (issues.length > 0) {
    throw new Error(`Invalid competition-formats.json: ${issues.join("; ")}`);
  }
  return parsed;
}

/** Structural integrity check across tiers, disciplines, tracks, segments, and specialty events. */
export function validateCompetitionFormats(f: CompetitionFormats): string[] {
  const issues: string[] = [];
  if (!f || f.schema !== COMPETITION_SCHEMA) issues.push(`expected schema ${COMPETITION_SCHEMA}`);
  if (!Array.isArray(f?.tiers) || f.tiers.length === 0) return [...issues, "missing tiers"];
  if (!Array.isArray(f?.disciplines) || f.disciplines.length === 0) return [...issues, "missing disciplines"];
  if (!Array.isArray(f?.tracks) || f.tracks.length === 0) return [...issues, "missing tracks"];
  if (!Array.isArray(f?.segments) || f.segments.length === 0) return [...issues, "missing segments"];

  const tierIds = new Set(f.tiers.map(t => t.id));
  const discIds = new Set(f.disciplines.map(d => d.id));
  const segKeys = new Set<string>();

  for (const s of f.segments) {
    if (!tierIds.has(s.tier)) issues.push(`segment ${s.title}: unknown tier ${s.tier}`);
    if (!discIds.has(s.discipline)) issues.push(`segment ${s.title}: unknown discipline ${s.discipline}`);
    if (!(s.targetSeconds > 0)) issues.push(`segment ${s.title}: targetSeconds must be positive`);
    if (!(s.componentFactor > 0)) issues.push(`segment ${s.title}: componentFactor must be positive`);
    const key = `${s.tier}/${s.discipline}/${s.segment}`;
    if (segKeys.has(key)) issues.push(`duplicate segment ${key}`);
    segKeys.add(key);
  }

  for (const tr of f.tracks) {
    for (const tid of tr.eligibleTiers) {
      if (!tierIds.has(tid)) issues.push(`track ${tr.id}: unknown tier ${tid}`);
    }
    for (const ev of tr.events) {
      for (const tid of ev.tiers) {
        if (!tierIds.has(tid)) issues.push(`event ${ev.id}: unknown tier ${tid}`);
      }
      for (const did of ev.disciplines) {
        if (!discIds.has(did)) issues.push(`event ${ev.id}: unknown discipline ${did}`);
      }
    }
  }

  for (const sp of f.specialtyEvents ?? []) {
    for (const tid of sp.eligibleTiers) {
      if (!tierIds.has(tid)) issues.push(`specialty ${sp.id}: unknown tier ${tid}`);
    }
    for (const did of sp.disciplines) {
      if (!discIds.has(did)) issues.push(`specialty ${sp.id}: unknown discipline ${did}`);
    }
  }

  return issues;
}

export function tierById(f: CompetitionFormats, id: TierId): TierSpec | undefined {
  return f.tiers.find(t => t.id === id);
}

export function disciplineById(f: CompetitionFormats, id: DisciplineId): DisciplineSpec | undefined {
  return f.disciplines.find(d => d.id === id);
}

export function trackById(f: CompetitionFormats, id: TrackId): TrackSpec | undefined {
  return f.tracks.find(t => t.id === id);
}

export function specialtyById(f: CompetitionFormats, id: string): SpecialtyEventSpec | undefined {
  return f.specialtyEvents.find(s => s.id === id);
}

/** The next competitive tier on the ladder, or null at Senior. */
export function nextTier(f: CompetitionFormats, current: TierId): TierSpec | null {
  const cur = tierById(f, current);
  if (!cur) return null;
  const sorted = [...f.tiers].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex(t => t.id === cur.id);
  return idx >= 0 && idx + 1 < sorted.length ? sorted[idx + 1] : null;
}

/** Whether advancing directly from `from` to `to` moves upward along the tier ladder. */
export function canAdvanceTier(f: CompetitionFormats, from: TierId, to: TierId): boolean {
  const a = tierById(f, from), b = tierById(f, to);
  return Boolean(a && b && b.order > a.order);
}

/** All competition tracks open to a skater competing at `tier`. */
export function tracksForTier(f: CompetitionFormats, tier: TierId): TrackSpec[] {
  return f.tracks.filter(tr => tr.eligibleTiers.includes(tier)).sort((a, b) => a.order - b.order);
}

/** All program segments required for a given tier and discipline (in skating order). */
export function segmentsFor(f: CompetitionFormats, tier: TierId, discipline: DisciplineId): ProgramSegmentSpec[] {
  return f.segments.filter(s => s.tier === tier && s.discipline === discipline);
}

/** Exact segment specification lookup. */
export function segmentSpec(
  f: CompetitionFormats,
  tier: TierId,
  discipline: DisciplineId,
  segment: SegmentId,
): ProgramSegmentSpec | undefined {
  return f.segments.find(s => s.tier === tier && s.discipline === discipline && s.segment === segment);
}

/** Filters track events by optional tier and discipline. */
export function eventsForTrack(
  f: CompetitionFormats,
  trackId: TrackId,
  filter?: { tier?: TierId; discipline?: DisciplineId },
): TrackEventSpec[] {
  const tr = trackById(f, trackId);
  if (!tr) return [];
  return tr.events.filter(ev =>
    (!filter?.tier || ev.tiers.includes(filter.tier)) &&
    (!filter?.discipline || ev.disciplines.includes(filter.discipline)),
  );
}

/** Specialty events open to a given tier and discipline. */
export function specialtiesFor(
  f: CompetitionFormats,
  tier: TierId,
  discipline: DisciplineId,
): SpecialtyEventSpec[] {
  return f.specialtyEvents.filter(sp => sp.eligibleTiers.includes(tier) && sp.disciplines.includes(discipline));
}

/** Bridges any segment spec into `sim/pcs.ts`'s `SegmentRule` shape without altering `sim/`. */
export function toSegmentRule(spec: ProgramSegmentSpec): SegmentRule {
  return {
    discipline: spec.discipline,
    segment: spec.segment,
    targetSeconds: spec.targetSeconds,
    toleranceSeconds: spec.toleranceSeconds,
    componentFactor: spec.componentFactor,
    jumpElements: spec.jumpElements,
    spinElements: spec.spinElements,
    stepElements: spec.stepElements,
  };
}

/** Verifies Senior Women/Men Short & Free specs stay aligned with `data/segment-rules.csv`. */
export function checkSeniorCsvParity(
  f: CompetitionFormats,
  csvRules: readonly SegmentRule[],
): string[] {
  const diffs: string[] = [];
  for (const r of csvRules) {
    const spec = segmentSpec(f, "senior", r.discipline as DisciplineId, r.segment as SegmentId);
    if (!spec) {
      diffs.push(`missing senior/${r.discipline}/${r.segment}`);
      continue;
    }
    if (spec.targetSeconds !== r.targetSeconds) diffs.push(`${r.discipline}/${r.segment} targetSeconds ${spec.targetSeconds} != ${r.targetSeconds}`);
    if (spec.componentFactor !== r.componentFactor) diffs.push(`${r.discipline}/${r.segment} componentFactor ${spec.componentFactor} != ${r.componentFactor}`);
    if (spec.jumpElements !== r.jumpElements) diffs.push(`${r.discipline}/${r.segment} jumpElements ${spec.jumpElements} != ${r.jumpElements}`);
    if (spec.spinElements !== r.spinElements) diffs.push(`${r.discipline}/${r.segment} spinElements ${spec.spinElements} != ${r.spinElements}`);
    if (spec.stepElements !== r.stepElements) diffs.push(`${r.discipline}/${r.segment} stepElements ${spec.stepElements} != ${r.stepElements}`);
  }
  return diffs;
}

// ── Team Event scoring (Olympic 10->1 with Top-5 cut, or Invitational Cup) ───

export interface TeamPlacement {
  readonly team: string;
  readonly discipline: DisciplineId;
  readonly rank: number; // 1-based placement within the segment
}

export interface TeamStanding {
  readonly team: string;
  readonly shortPoints: number;
  readonly freePoints: number;
  readonly totalPoints: number;
  readonly qualifiedForFree: boolean;
  readonly bestPlacement: number;
  readonly firstPlaces: number;
}

/** Points awarded for a 1-based `rank` against a rank-points table (default Olympic 10..1). */
export function teamPointsForRank(
  rank: number,
  pointsTable: readonly number[] = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
): number {
  if (!Number.isInteger(rank) || rank < 1 || rank > pointsTable.length) return 0;
  return pointsTable[rank - 1];
}

/**
 * Scores a two-phase Team Event (Short/Rhythm qualification -> Top-N cut -> Free final).
 * Only teams qualifying above the cut receive Free points. Ties break by total points,
 * then count of first-place finishes, then best single placement, then team name.
 */
export function scoreTeamEvent(
  shortPlacements: readonly TeamPlacement[],
  freePlacements: readonly TeamPlacement[],
  format: { readonly cutToFree: number; readonly pointsByRank: readonly number[] } = {
    cutToFree: 5,
    pointsByRank: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  },
): TeamStanding[] {
  const shortMap = new Map<string, { pts: number; best: number; firsts: number }>();
  for (const p of shortPlacements) {
    const cur = shortMap.get(p.team) ?? { pts: 0, best: 999, firsts: 0 };
    cur.pts += teamPointsForRank(p.rank, format.pointsByRank);
    if (p.rank < cur.best) cur.best = p.rank;
    if (p.rank === 1) cur.firsts += 1;
    shortMap.set(p.team, cur);
  }

  const rankedShort = [...shortMap.entries()].sort((a, b) =>
    (b[1].pts - a[1].pts) ||
    (b[1].firsts - a[1].firsts) ||
    (a[1].best - b[1].best) ||
    a[0].localeCompare(b[0]),
  );
  const qualifiers = new Set(rankedShort.slice(0, format.cutToFree).map(([team]) => team));

  const freeMap = new Map<string, { pts: number; best: number; firsts: number }>();
  for (const p of freePlacements) {
    if (!qualifiers.has(p.team)) continue;
    const cur = freeMap.get(p.team) ?? { pts: 0, best: 999, firsts: 0 };
    cur.pts += teamPointsForRank(p.rank, format.pointsByRank);
    if (p.rank < cur.best) cur.best = p.rank;
    if (p.rank === 1) cur.firsts += 1;
    freeMap.set(p.team, cur);
  }

  const out: TeamStanding[] = rankedShort.map(([team, s]) => {
    const fr = freeMap.get(team) ?? { pts: 0, best: 999, firsts: 0 };
    return {
      team,
      shortPoints: s.pts,
      freePoints: fr.pts,
      totalPoints: s.pts + fr.pts,
      qualifiedForFree: qualifiers.has(team),
      bestPlacement: Math.min(s.best, fr.best),
      firstPlaces: s.firsts + fr.firsts,
    };
  });

  return out.sort((a, b) =>
    (Number(b.qualifiedForFree) - Number(a.qualifiedForFree)) ||
    (b.totalPoints - a.totalPoints) ||
    (b.firstPlaces - a.firstPlaces) ||
    (a.bestPlacement - b.bestPlacement) ||
    a.team.localeCompare(b.team),
  );
}
