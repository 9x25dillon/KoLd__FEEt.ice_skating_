// tools/ice-lab/test/competition.test.ts — verifies data/competition-formats.json
// and tools/ice-lab/game/competition.ts against data/segment-rules.csv and
// ISU/Olympic/National/Developmental format contracts.

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadSegmentRules } from "../sim/pcs.ts";
import {
  TIER_ORDER,
  canAdvanceTier,
  checkSeniorCsvParity,
  disciplineById,
  eventsForTrack,
  loadCompetitionFormats,
  nextTier,
  scoreTeamEvent,
  segmentSpec,
  segmentsFor,
  specialtiesFor,
  teamPointsForRank,
  tierById,
  toSegmentRule,
  tracksForTier,
} from "../game/competition.ts";
import type { TeamPlacement } from "../game/competition.ts";

const dataDir = new URL("../../../data/", import.meta.url);
const formats = loadCompetitionFormats(readFileSync(new URL("competition-formats.json", dataDir), "utf8"));
const csvRules = loadSegmentRules(readFileSync(new URL("segment-rules.csv", dataDir), "utf8"));

test("competition formats load cleanly and include all 5 tiers, 6 disciplines, and 4 tracks", () => {
  assert.deepEqual(formats.tiers.map(t => t.id), [...TIER_ORDER]);
  assert.deepEqual(
    formats.disciplines.map(d => d.id),
    ["women", "men", "pairs", "ice-dance", "synchronized", "team"],
  );
  assert.deepEqual(
    formats.tracks.map(tr => tr.id),
    ["developmental", "national", "international-isu", "olympic"],
  );
  assert.ok(formats.specialtyEvents.length >= 5);
});

test("Senior women and men segment specs match data/segment-rules.csv exactly", () => {
  const diffs = checkSeniorCsvParity(formats, csvRules);
  assert.deepEqual(diffs, []);
  const seniorWomenFree = segmentSpec(formats, "senior", "women", "free");
  assert.ok(seniorWomenFree);
  const bridged = toSegmentRule(seniorWomenFree);
  assert.equal(bridged.targetSeconds, 240);
  assert.equal(bridged.componentFactor, 2.67);
});

test("tier progression and eligibility follow Developmental -> National -> ISU -> Olympic", () => {
  assert.equal(nextTier(formats, "juvenile")?.id, "intermediate");
  assert.equal(nextTier(formats, "intermediate")?.id, "novice");
  assert.equal(nextTier(formats, "novice")?.id, "junior");
  assert.equal(nextTier(formats, "junior")?.id, "senior");
  assert.equal(nextTier(formats, "senior"), null);
  assert.equal(canAdvanceTier(formats, "juvenile", "intermediate"), true);
  assert.equal(canAdvanceTier(formats, "senior", "junior"), false);

  assert.deepEqual(tracksForTier(formats, "juvenile").map(t => t.id), ["developmental", "national"]);
  assert.deepEqual(tracksForTier(formats, "junior").map(t => t.id), ["national", "international-isu"]);
  assert.deepEqual(tracksForTier(formats, "senior").map(t => t.id), ["national", "international-isu", "olympic"]);

  const juv = tierById(formats, "juvenile");
  const jun = tierById(formats, "junior");
  assert.equal(juv?.hasShortSegment, false);
  assert.equal(juv?.quadAllowed, false);
  assert.equal(jun?.quadAllowedInShort, false);
});

test("each tier and discipline exposes the right program segments and simulation status", () => {
  assert.deepEqual(segmentsFor(formats, "juvenile", "women").map(s => s.segment), ["free"]);
  assert.deepEqual(segmentsFor(formats, "intermediate", "women").map(s => s.segment), ["short", "free"]);
  assert.deepEqual(segmentsFor(formats, "novice", "ice-dance").map(s => s.segment), ["pattern-dance", "free-dance"]);
  assert.deepEqual(segmentsFor(formats, "senior", "ice-dance").map(s => s.segment), ["rhythm-dance", "free-dance"]);
  assert.deepEqual(segmentsFor(formats, "senior", "synchronized").map(s => s.segment), ["synchro-short", "synchro-free"]);
  assert.deepEqual(segmentsFor(formats, "senior", "team").map(s => s.segment), ["team-short", "team-free"]);

  assert.equal(disciplineById(formats, "women")?.simulationStatus, "live-solver");
  assert.equal(disciplineById(formats, "pairs")?.simulationStatus, "prototype-partner");
  assert.equal(disciplineById(formats, "synchronized")?.simulationStatus, "planned-formation");
  assert.equal(disciplineById(formats, "team")?.simulationStatus, "composite-ready");

  assert.ok(eventsForTrack(formats, "olympic", { tier: "senior", discipline: "team" }).some(e => e.id === "oly-team-event"));
  assert.ok(specialtiesFor(formats, "juvenile", "women").some(s => s.id === "compulsory-figures"));
});

test("Olympic Team Event scoring applies 10..1 points, Top-5 cut, and tie-break rules", () => {
  assert.equal(teamPointsForRank(1), 10);
  assert.equal(teamPointsForRank(10), 1);
  assert.equal(teamPointsForRank(11), 0);

  const teams = ["A", "B", "C", "D", "E", "F"];
  const discs = ["men", "women", "pairs", "ice-dance"] as const;
  const shortPlacements: TeamPlacement[] = [];
  for (const d of discs) {
    teams.forEach((team, idx) => shortPlacements.push({ team, discipline: d, rank: idx + 1 }));
  }
  // Team F placed 6th in every short segment -> eliminated by Top-5 cut even if passed in freePlacements.
  const freePlacements: TeamPlacement[] = [
    { team: "B", discipline: "men" as const, rank: 1 },
    { team: "A", discipline: "men" as const, rank: 2 },
    { team: "F", discipline: "men" as const, rank: 1 }, // ignored because F missed the Top-5 cut
  ];

  const standings = scoreTeamEvent(shortPlacements, freePlacements, formats.teamFormats.olympic);
  assert.equal(standings[0].team, "A");
  assert.equal(standings[0].shortPoints, 40);
  assert.equal(standings[0].freePoints, 9);
  assert.equal(standings[0].totalPoints, 49);
  assert.equal(standings[0].qualifiedForFree, true);

  const teamF = standings.find(s => s.team === "F");
  assert.ok(teamF);
  assert.equal(teamF.qualifiedForFree, false);
  assert.equal(teamF.freePoints, 0);
  assert.equal(teamF.totalPoints, 20);
});
