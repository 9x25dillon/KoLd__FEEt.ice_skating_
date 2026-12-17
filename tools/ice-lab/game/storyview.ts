// game/storyview.ts — the story that remembers, as the browser game shows it.
//
// The owner, 2026-12-16: the story inside the career (game/history.ts, game/lore.ts),
// shown in the native game by PR #228 and here in the browser. This module only
// chooses the words, so a test can read them without a DOM; game/main.ts draws them.
// Words only: nothing here changes a score.

import { CAREER_EVENTS, seasonOf, type CareerState } from "./career.ts";
import { CHAPTERS, outcome } from "./story.ts";
import { RIVALS } from "./rivals.ts";
import { afterRun, archive, ledger, remember } from "./history.ts";
import { COACH_STORY, EVENT_PAST, livesFor, rivalSays, rollOfHonour } from "./lore.ts";

export interface StoryBlock { heading: string; lines: string[] }

/** "The story so far": the coach, this season's lives, the rivals with your record, your record. */
export function storySoFar(career: CareerState): StoryBlock[] {
  const season = seasonOf(career.unlocked);
  const blocks: StoryBlock[] = [
    { heading: `${COACH_STORY.name} / ${COACH_STORY.origin}`, lines: [COACH_STORY.story, COACH_STORY.shaped] },
    { heading: `Season ${season}`, lines: livesFor(season).map(l => `${l.name}. ${l.life}`) },
    {
      heading: "Rivals",
      lines: RIVALS.filter(r => r.season <= season).map(r => {
        const l = ledger(career.history, r.name);
        const record = l.met === 0 ? "not met yet" : `you ${l.wins}, ${r.name.split(" ")[0]} ${l.losses}`;
        return `${r.name} (${record}): ${rivalSays(r.name, l)}`;
      }),
    },
  ];
  const seasons = archive(career.history);
  if (seasons.length) blocks.push({
    heading: "Your record",
    lines: seasons.map(a => `Season ${a.season}: ${a.outings.length} runs, ${a.finished} finished, ${a.bests} personal bests, ${a.falls} falls skated through.`),
  });
  return blocks;
}

/** An event card's story: the chapter's briefing, your past there, and the event's own past and roll. */
export function eventStory(career: CareerState, event: number): string[] {
  const id = CAREER_EVENTS[event]?.id;
  const lines: string[] = [];
  const chapter = CHAPTERS[event];
  if (chapter) lines.push(chapter.before);
  lines.push(...remember(career.history, event));
  const past = id ? (EVENT_PAST as Record<string, { history: string } | undefined>)[id] : undefined;
  if (past) {
    lines.push(past.history);
    const roll = rollOfHonour(id!, career.history);
    if (roll.length) lines.push(`Champions: ${roll.map(r => `${r.when}, ${r.name}${r.note ? ` (${r.note})` : ""}`).join(" · ")}.`);
  }
  return lines;
}

/** The result card's story after a career run award() has recorded: the chapter's ending, then what the run means. */
export function resultStory(career: CareerState, event: number, medal: number, complete: boolean, recorded: boolean): string[] {
  const lines = [outcome(event, medal, complete)].filter(Boolean);
  if (recorded) lines.push(...afterRun(career.history));
  return lines;
}

