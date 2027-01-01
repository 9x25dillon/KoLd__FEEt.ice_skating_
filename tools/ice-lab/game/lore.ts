// game/lore.ts — the world the career happens in: the coach's own past, the
// sport's past, and the characters' lives as the seasons move them on.
//
// The owner, 2026-12-16, choosing what the story's history covers: your career
// (game/history.ts), rivalries, the sport's past, and characters' lives. This
// file is the authored half: game/history.ts is what you did, this is what
// was there before you and what happens to everyone around you meanwhile.
//
//   COACH_STORY     Mara Ellison's backstory, which story.ts never told.
//   EVENT_PAST      each competition's history and its roll of past champions;
//                   rollOfHonour() adds this career's winners to the bottom.
//   LIVES           each character, season by season: injuries, coaching
//                   changes, a retirement announced. They move on whether you
//                   win or not.
//   RIVAL_SAYS      what each rival says about you, by your record together
//                   (history.ts ledger): before you meet, while you lead, while
//                   she does.
//
// Rules this file keeps:
//   - WORDS ONLY. A life story never changes a rival's score: rivals.ts's
//     measured BASELINE x level still decides every placing. A rival "injured"
//     here skates the same number there; the words say she skated it taped.
//   - Invented names only (decision D6: no real athlete's name or record). Every
//     past champion below is made up for this game. No scores are quoted for the
//     past, so no invented record can contradict the game's own scale.
//   - No failure shaming (bible § Anti-goals), for you or anyone else.
//   - Consistent with what is already written: story.ts's chapters and parts,
//     backstories.ts's origins, the bible's venues (§ Venues: the Rideau Arena,
//     the career's home rink; the Old Hall; the Nationals Coliseum).
// Every line is AUTHORED and the owner's to rewrite.

import { CAREER_EVENTS } from "./career.ts";
import { RIVALS, YOU } from "./rivals.ts";
import type { Ledger, Outing } from "./history.ts";

export const COACH_STORY = {
  name: "Mara Ellison",
  origin: "The last year of figures",
  story: "Mara learned to skate in the Old Hall, the timber barn by the river that is a car park now, and skated compulsory figures in the last season they counted. She came second at Nationals that year by the width of a tracing, and the year after the figures were gone and the sport wanted jumps she had never trained. She coached children at the Rideau Arena to pay for her own ice, then stopped paying for her own ice. The figures went thirty-six years ago. She still begins every skater on a figure eight, and she has never once told one of them why.",
  shaped: "Edges before jumps, always. Mara reads a tracing the way other coaches read a protocol sheet.",
} as const;

/** One past winner of a competition: invented, D6. `yearsAgo` is before your first season. */
export interface PastChampion { yearsAgo: number; name: string; note?: string }
export interface EventPast { history: string; champions: PastChampion[] }

/** The competitions' past, by game/career.ts event id. The first three events are club and district outings: they have no roll. */
export const EVENT_PAST: Partial<Record<(typeof CAREER_EVENTS)[number]["id"], EventPast>> = {
  "first-ice": {
    history: "The Rideau Arena: a municipal rink with the hockey lines showing through the white, plastic seats and a vending machine that has eaten coins since before Mara coached here. Every skater in this career started on this ice.",
    champions: [],
  },
  regional: {
    history: "The Regional Spotlight has run for forty years on the same arena's ice, and for most of them the same three judges' families have run the panel. It is where the federation first writes a skater's name down.",
    champions: [
      { yearsAgo: 1, name: "Noor Ashdown", note: "her first season, and not one element missed" },
      { yearsAgo: 2, name: "Oriane Faulk" },
      { yearsAgo: 3, name: "Remi Castellan", note: "a year after the ballet school let her go" },
    ],
  },
  finale: {
    history: "The championship program closes the Regional Developmental Open. A medal here is what sends a skater to Sectionals the next autumn.",
    champions: [
      { yearsAgo: 1, name: "Remi Castellan" },
      { yearsAgo: 2, name: "Remi Castellan", note: "in only her second season on the ice" },
      { yearsAgo: 3, name: "Juno Pell" },
    ],
  },
  sectionals: {
    history: "Sectionals is a qualifier and feels like one: an early start, a cold arena and a list on the wall at the end of the day with the names going on to Nationals.",
    champions: [
      { yearsAgo: 1, name: "Remi Castellan" },
      { yearsAgo: 2, name: "Wren Halloway" },
      { yearsAgo: 3, name: "Teodora Wynn", note: "the last time she needed to qualify" },
    ],
  },
  "autumn-trophy": {
    history: "The Autumn Trophy is most skaters' first senior international: a small arena, a big flag line and the first time the warm-up group speaks four languages.",
    champions: [
      { yearsAgo: 1, name: "Signe Ashby" },
      { yearsAgo: 2, name: "Teodora Wynn" },
      { yearsAgo: 4, name: "Hedda Sorrel" },
    ],
  },
  "northern-cup": {
    history: "The Northern Cup is held where the season's first real cold arrives early. Its four-minute free has decided more national team places than any other event in the autumn.",
    champions: [
      { yearsAgo: 1, name: "Teodora Wynn" },
      { yearsAgo: 2, name: "Signe Ashby" },
      { yearsAgo: 3, name: "Wren Halloway" },
    ],
  },
  nationals: {
    history: "The Nationals Coliseum: warm wood, six thousand seats and a real atmosphere. The championship has been skated here since before figures were dropped; Mara's silver medal is on the wall in the corridor to the ice, in a photograph nobody looks at.",
    champions: [
      { yearsAgo: 1, name: "Teodora Wynn" },
      { yearsAgo: 2, name: "Teodora Wynn", note: "her first title" },
      { yearsAgo: 3, name: "Hedda Sorrel", note: "the season before she retired" },
      { yearsAgo: 36, name: "Ilse Varden", note: "the last champion of the figures; Mara Ellison second" },
    ],
  },
  gala: {
    history: "The medallists' gala, the night after Nationals. Nobody is judged. The Coliseum keeps the lights low and the crowd that stays is the crowd that loves the sport.",
    champions: [],
  },
  "harbour-grand-prix": {
    history: "The Harbour Grand Prix opens the series every autumn in a hall built for unloading ships. The ice is laid over the old rails, and on a cold night you can see the line of them under the far end.",
    champions: [
      { yearsAgo: 1, name: "Signe Ashby" },
      { yearsAgo: 2, name: "Maren Oduya" },
      { yearsAgo: 3, name: "Teodora Wynn", note: "her Grand Prix medal, the season before her injury" },
    ],
  },
  "lantern-grand-prix": {
    history: "The Lantern Grand Prix takes its name from the river outside. Every skater sends a lantern down it on the last night with one word on it, and nobody is supposed to ask which.",
    champions: [
      { yearsAgo: 1, name: "Ilka Soren" },
      { yearsAgo: 2, name: "Signe Ashby", note: "her first Grand Prix" },
      { yearsAgo: 3, name: "Maren Oduya" },
    ],
  },
  "grand-prix-final": {
    history: "The Grand Prix Final moves to a new city each year and takes only the best of the autumn. There is no qualifying round and no warm-up event: the first skater out is already one of the best in the world.",
    champions: [
      { yearsAgo: 1, name: "Signe Ashby" },
      { yearsAgo: 2, name: "Ilka Soren" },
      { yearsAgo: 3, name: "Maren Oduya", note: "by the smallest margin the Final has had" },
    ],
  },
  continentals: {
    history: "The Continental Championships are the oldest international on the calendar, and the one where skaters sit in team boxes and shout. More friendships in the sport began here than anywhere else.",
    champions: [
      { yearsAgo: 1, name: "Ilka Soren" },
      { yearsAgo: 2, name: "Hedda Sorrel", note: "her last competition" },
      { yearsAgo: 3, name: "Hedda Sorrel" },
    ],
  },
  worlds: {
    history: "The World Championships. The names of the winners are cut into the base of one trophy, which is on its third base. The compulsory figures were skated here for the last time in the same winter as Mara's Nationals.",
    champions: [
      { yearsAgo: 1, name: "Signe Ashby", note: "her second title running" },
      { yearsAgo: 2, name: "Signe Ashby" },
      { yearsAgo: 3, name: "Maren Oduya" },
    ],
  },
};

/** A competition's roll: the authored past, oldest first, then this career's winners, newest last. */
export function rollOfHonour(eventId: string, history: readonly Outing[]): { when: string; name: string; note?: string; you: boolean }[] {
  const past = (EVENT_PAST as Record<string, EventPast | undefined>)[eventId];
  const authored = [...(past?.champions ?? [])].sort((a, b) => b.yearsAgo - a.yearsAgo)
    .map(c => ({ when: c.yearsAgo === 1 ? "Last year" : `${c.yearsAgo} years ago`, name: c.name, note: c.note, you: false }));
  const event = CAREER_EVENTS.findIndex(e => e.id === eventId);
  const placed = history.filter(o => o.event === event && o.place !== null);
  if (!placed.length) return authored;
  // The best finish you have had there decides the winner of your season at it.
  const best = placed.reduce((a, b) => (b.place! < a.place! ? b : a));
  const name = best.place === 1 ? YOU : best.ahead[0];
  // game/easy.ts: a finish skated on Easy mode is on the roll, marked (the owner, 2026-12-18).
  return [...authored, { when: `Your season ${best.season}`, name, you: best.place === 1, ...(best.easy ? { note: "on Easy" } : {}) }];
}

type Name = (typeof RIVALS)[number]["name"] | typeof COACH_STORY.name;

/** Each character, season by season. A season a character has no line for, they are not in the story yet. */
export const LIVES: Record<Name, Partial<Record<number, string>>> = {
  "Mara Ellison": {
    1: "Mara coaches four skaters out of the Rideau Arena and drives a car older than you. She doesn't talk about her own skating. The photo behind the office counter does: the Old Hall, a figure eight on clean ice, a girl of fifteen in a long skirt.",
    2: "One of Mara's skaters is going to Nationals, and she has started coming in at five instead of six. She took the photo down from the office wall over the summer and keeps it in her bag now. She hasn't said why.",
    3: "Mara has a passport for the first time in twenty years, and a waiting list. She still coaches the Saturday beginners herself. The photo travels in her bag, wrapped in a glove.",
  },
  "Ansa Merrow": {
    1: "Thirteen, and skating like the ice owes her a jump. Her brothers come to every event and shout louder than the announcer.",
    2: "Ansa grew eight centimetres over the summer and lost her loop for three months. She got it back the week before Sectionals and landed it eleven times in a row to make sure.",
    3: "Ansa is fifteen and has stopped growing, to everyone's relief. She has her own Grand Prix invitation taped inside her locker and lands the loop now without counting.",
  },
  "Lio Tarrant": {
    1: "The club's crowd favourite, with a banner in the stands at every event, painted by the circus family that raised Lio.",
    2: "Lio left the club in the summer for a jump coach two hours away and drives there and back four days a week. The crowd followed: the banner at Sectionals is bigger than last year's.",
    3: "Lio's new coach asked for one season without the banner. It lasted a week. Her family are touring the Grand Prix cities this autumn, one town behind the skaters, and the tent is always full of them.",
  },
  "Katya Vell": {
    1: "Your rinkmate at six in the morning. Her grandmother watches every session from the same seat, the one by the vending machine.",
    2: "Katya's grandmother can't take the cold any more and hasn't come to the rink this autumn. Katya still traces her figures first every morning, and now she films them and sends them home.",
    3: "Katya made the national team on the quality of her edges. Her grandmother watches every competition from home, on a screen the whole street clubbed together to buy, and rings afterwards with corrections.",
  },
  "Noor Ashdown": {
    1: "A training log for every session and the same warm-up to the second. Last year's regional champion, and not a missed element since.",
    2: "Noor's knee went again in August. She is skating the season taped, has taken the hardest jump out of her program, and hasn't mentioned it once.",
    3: "Noor's knee is mended. The hard jump went back in on the first of August, as her log said it would. She has started leaving one line blank at the bottom of each page, for things she didn't plan.",
  },
  "Remi Castellan": {
    1: "Two-time winner of the championship program. The sport has been saying her name since spring.",
    2: "Remi spent the summer abroad with a coach who has made world champions, and came back skating senior internationals. The sport is still saying her name. Now it says it like a question.",
    3: "Remi came home. She trains at the Coliseum now, with the coach she started with, and skates to music she chose herself. The sport has stopped asking the question.",
  },
  "Teodora Wynn": {
    2: "Two national titles, a Grand Prix medal and an injury year behind her. In September she told one reporter this would be her last season. Nobody in the sport believes her, and she hasn't said it again.",
    3: "Teodora's last season has turned into one more. She told the same reporter she'd been misquoted. On Sundays the juniors' tango class is full, and she has started looking at coaching courses and leaving them open on her desk.",
  },
  "Signe Ashby": {
    3: "Two world titles and a season of people asking about the third. Every August she goes home to the island and drives the ice machine for a month, so her father can have a holiday.",
  },
};

/** The lives for a season, in the cast's order: the coach first. */
export function livesFor(season: number): { name: string; life: string }[] {
  return (Object.entries(LIVES) as [Name, Partial<Record<number, string>>][])
    .filter(([, by]) => by[season]).map(([name, by]) => ({ name, life: by[season]! }));
}

/** What each rival says about you, by your record together. */
export const RIVAL_SAYS: Record<(typeof RIVALS)[number]["name"], { unmet: string; leading: string; trailing: string; even: string }> = {
  "Ansa Merrow": {
    unmet: "\"Who's that? Is she any good at jumps?\"",
    leading: "\"You're only ahead because you're older. Wait till next year.\"",
    trailing: "\"Tell your coach to teach you a loop. A real one.\"",
    even: "\"Next time. I mean it. Next time.\"",
  },
  "Lio Tarrant": {
    unmet: "\"Another one from Mara's rink? She keeps them hidden.\"",
    leading: "\"The crowd's starting to clap for you before you've done anything. I hate that. Well done.\"",
    trailing: "\"Jump first. Ask the program later. Works every time.\"",
    even: "\"You and me, one each. Feels like the start of something.\"",
  },
  "Katya Vell": {
    unmet: "\"Six o'clock tomorrow? Bring a better coffee for Mara.\"",
    leading: "\"My grandmother says your edges are getting deeper. She means it as a threat.\"",
    trailing: "\"Same ice, same hour, different result. That's figures for you.\"",
    even: "\"Nobody knows your skating like I do. That's going to get awkward.\"",
  },
  "Noor Ashdown": {
    unmet: "\"I've got a page in my log for every skater in this field. Yours is empty.\"",
    leading: "\"Your page in my log is getting long. That's not a compliment, it's a problem.\"",
    trailing: "\"Clean is a habit. You'll get it.\"",
    even: "\"I wrote you down as a rival in October. I don't write that often.\"",
  },
  "Remi Castellan": {
    unmet: "\"I don't know you yet. I'll watch your warm-up.\"",
    leading: "\"You skated the music today. Nobody does that to me.\"",
    trailing: "\"Don't count the jumps. Listen to the second half of your music.\"",
    even: "\"Good. I was getting bored up here.\"",
  },
  "Teodora Wynn": {
    unmet: "\"Mara Ellison's skater. I've heard. Come and see what the top looks like.\"",
    leading: "\"Two titles taught me what it feels like when someone's coming. It feels like this.\"",
    trailing: "\"Don't rush it. I didn't win my first until I'd lost here twice.\"",
    even: "\"One each. If this is my last season, I'm glad it's you.\"",
  },
  "Signe Ashby": {
    unmet: "\"We haven't met. I'm Signe. I saw your free from Nationals. Twice.\"",
    leading: "\"I used to watch tapes of whoever was best. I've asked for yours.\"",
    trailing: "\"You wait for the jump. Try letting it wait for you.\"",
    even: "\"On my island we'd have to share the rink. I think we'd manage.\"",
  },
};

/** The line a rival has for you now, from your ledger with her. */
export function rivalSays(name: (typeof RIVALS)[number]["name"], l: Ledger): string {
  const says = RIVAL_SAYS[name];
  if (l.met === 0) return says.unmet;
  return l.wins > l.losses ? says.leading : l.wins < l.losses ? says.trailing : says.even;
}
