// game/story.ts — The Season's story: a first season, told by a coach.
//
// The owner's ask, 2026-11-05: "the career mode and its story". The design
// bible sets its shape (§ Game modes, The Season): club → regionals →
// nationals and on, a coach relationship, injury and form arcs, rivals who
// progress on their own; and its one rule of tone (§ Anti-goals): no failure
// shaming — "falls are ordinary in this sport; the game frames them as
// narrative". This is the first season of that arc, over the five events
// game/career.ts already runs, with the rivals game/rivals.ts already scores.
//
// Everything here is AUTHORED words. Nothing in it changes a score, a medal,
// an unlock or a training cost: coachAdvice() only reads the career and says
// what the coach would point at first.
//
// Season two (2026-11-11, owner's pick): the Nationals season, sectionals to the
// Coliseum's gala, with Teodora Wynn, the national champion, joining the field.
//
// Season three: the World season the endings of season two promise. Two Grand Prix
// events, the Final, the continental championships and Worlds, with Signe Ashby,
// the world champion, joining the field.

import { CAREER_EVENTS, type ElementId } from "./career.ts";
import { RIVALS } from "./rivals.ts";
import { BODY_REGIONS } from "./wear.ts";
import { JUMP_FAMILIES } from "./training.ts";
import { STAT_NAMES, type StatName } from "../sim/profile.ts";

export const COACH = { name: "Mara Ellison", role: "your coach since the first morning" } as const;

/** Each rival's part in the story, by game/rivals.ts's name. */
export const RIVAL_PARTS: Record<(typeof RIVALS)[number]["name"], string> = {
  "Ansa Merrow": "Two years younger and afraid of nothing. Skates like the ice owes her a jump.",
  "Lio Tarrant": "The club's crowd favourite. Jumps first and asks the program later.",
  "Katya Vell": "Your rinkmate at six in the morning. Runs her edges in the far corner while you run yours.",
  "Noor Ashdown": "Hasn't missed an element all season. Skates like a metronome.",
  "Remi Castellan": "The name the whole sport is saying. Waiting at the championship.",
  "Teodora Wynn": "The national champion. Has stood on top of the Coliseum's podium twice and skates as if the third is already hers.",
  "Signe Ashby": "The world champion, from an island with one rink. Polite in five languages, and nobody has ever seen her hurry.",
};

/** One event's chapter: before you skate it, and after, by how it went. */
export interface Chapter {
  /** The briefing: where you are, who is there, what the coach says. */
  before: string;
  gold: string;
  silver: string;
  bronze: string;
  /** The music ran out before the program did. */
  short: string;
}

export const SEASON = {
  title: "Your first season",
  opening: "Six in the morning at the community rink. The ice is new and nobody is on it but you, Katya Vell running her edges in the far corner, and Mara Ellison with a coffee she isn't drinking. \"Five competitions this season,\" she says. \"We start where everyone starts: can you stand on it.\"",
  /** After the championship, by where you finished the season's table. */
  finale: {
    champion: "Season champion, in your first year. On the drive home Mara finally shows you the word she wrote in her notebook on the first morning: Patient. \"Next season the ice gets bigger.\"",
    podium: "On the season's podium in your first year. Remi Castellan knows your name now, and so does everyone who was in that arena. Mara: \"Next season the ice gets bigger. So do we.\"",
    field: "A first season, finished. Mara: \"Every skater you watched this year started exactly where you did. Next season we go further.\"",
  },
} as const;

/** Season two: the Nationals season (owner, 2026-11-11). The same coach, the same rivals grown, one new senior. */
export const SEASON_TWO = {
  title: "The Nationals season",
  opening: "Same rink, same hour, but the ice is no longer new to you. Mara has a calendar now instead of a notebook: sectionals, two senior internationals, then Nationals at the Coliseum. \"Six thousand seats,\" she says. \"And Teodora Wynn, who has won it twice. Last season you learned to trust the ice. This season it has to trust you back.\"",
  finale: {
    champion: "National champion. Teodora Wynn finds you at the gala's end and hands you the bouquet someone threw her. \"Keep it. Next year they'll throw them at you.\" Mara: \"The Grand Prix sends invitations in spring. Ours is coming.\"",
    podium: "A national medal in your second season, and an exhibition skated under the Coliseum's lights for the people who stayed. Mara: \"The federation is talking about you. The Grand Prix is next. We get ready.\"",
    field: "Your first Nationals, finished, and a gala skated for the crowd that stayed to watch. Mara: \"Two seasons ago you couldn't stand on it. Look at the ice you skated this year.\"",
  },
} as const;

/** Season three: the Grand Prix, the continental championships and Worlds. */
export const SEASON_THREE = {
  title: "The World season",
  opening: "The invitation is one page long and Mara has read it so often it has gone soft at the folds. Two Grand Prix events, and the Final if they go well. Continentals in the new year. Worlds in March. \"I've never coached anyone at any of these,\" she says. \"So we'll both be new.\" The first entry list has a name on it you have only seen on television: Signe Ashby, world champion. Under it, in the same plain type, is yours.",
  finale: {
    champion: "Top of the World season. Signe Ashby shakes your hand, then Mara's, and asks Mara who taught her figures. At six the next morning the rink at home is dark and the ice is new. Mara unlocks the door and hands you the notebook, the first one, open at the first page. \"Your turn. Write down what you see.\"",
    podium: "One of the best three over a whole World season. On the flight home Mara falls asleep with the results sheet in her hand, your name under her thumb. The woman across the aisle asks if you are somebody. Mara, eyes shut: \"Yes.\"",
    field: "A World season, start to finish, and your name on every entry list of it. Mara pins the Worlds accreditation up behind the office counter, where her old photo used to hang. \"Three years ago I asked if you could stand on it. Same time tomorrow?\"",
  },
} as const;

/** Each season's words, in order: SEASONS in game/career.ts. */
export const SEASONS_STORY = [SEASON, SEASON_TWO, SEASON_THREE] as const;

/** By game/career.ts's CAREER_EVENTS, in order. */
export const CHAPTERS: readonly Chapter[] = [
  {
    before: "A community rink, a panel of three, and a program you could skate in your sleep: glide, carve, finish. Mara: \"Nobody here is watching for jumps. They're watching whether you trust your feet.\"",
    gold: "Clean from the first push to the pose. Mara writes one word in her notebook and won't show you. Katya, from the boards: \"Show-off.\" She's smiling.",
    silver: "A fall, and up again before the panel could look away. Mara: \"That's the skill. The rest comes later.\"",
    bronze: "You finished. Some of it was skating and some of it was getting up, and both count. Mara: \"Finishing is the first medal everyone wins. Now we earn the others.\"",
    short: "The music ran out before the program did. Mara doesn't mention it until the very end of the drive home: \"Same time tomorrow.\"",
  },
  {
    before: "The club's first competition of the year. Lio Tarrant warms up with jumps nobody asked for, and the crowd loves her for it. Your program adds crossovers. Mara: \"Speed you make yourself. Let them watch her leave the ice; you show them how you cover it.\"",
    gold: "Every crossover on the beat, every edge held. Lio finds you afterwards: \"How are you that fast without jumping?\" Mara answers for you: \"Feet.\"",
    silver: "A fall in the crossovers, and you skated the rest of it as if it never happened. The club notices that kind of thing.",
    bronze: "Rough in the middle, steady at the end. Mara circles the crossover phrase on the protocol sheet. \"This week, this.\"",
    short: "Not all of it made it onto the ice today. Mara books the early session for the whole week.",
  },
  {
    before: "A district exhibition, and the first program with a jump in it. Ansa Merrow, two years younger and fearless, skates just before you. Mara: \"Load it, let it go, and land on the same quiet knees you glide on. That's all a jump is.\"",
    gold: "You left the ice turning and came back to it standing, and the district crowd makes the noise it saves for that. Ansa, afterwards: \"Teach me the landing?\"",
    silver: "One jump went down and the rest stayed up. Mara: \"Now you know it's possible. Possible is most of it.\"",
    bronze: "The jump wasn't there today. The skating around it was. Mara: \"Rust doesn't care how talented you are. Drill it.\"",
    short: "The showcase ended before your program did. Mara: \"Air is the last thing we trust. We'll get there.\"",
  },
  {
    before: "The regional arena: real seats, a real scoreboard, and Noor Ashdown, who hasn't missed an element all season. Your program adds a spin. Mara: \"Noor skates like a metronome. You don't need to beat her. You need to skate your own time.\"",
    gold: "Above Noor on the board, for the first time anyone can remember. She shakes your hand as if she means it. Somewhere in the stands: \"Castellan's going to hear about this.\"",
    silver: "The spin wandered and the jump held. The second-best skating in the building isn't nothing. Mara: \"The championship is a few weeks out. Plenty.\"",
    bronze: "A fall where it cost the most, and a finish that held together anyway. Mara: \"Your body will remember this one. Rest it, then we go again.\"",
    short: "The regional panel saw half a program. Mara: \"Find the element that stopped you. That's the next few weeks.\"",
  },
  {
    before: "The championship arena, the full routine, and Remi Castellan, the skater the whole sport has been talking about since spring. Two and a half minutes of everything you've learned. Mara, at the boards: \"You trust the ice now. Go and show them.\"",
    gold: "No falls. The arena is on its feet before the pose finishes, and Remi is the first one to the boards. Mara doesn't say anything at all, which is how you know.",
    silver: "Almost everything. One fall in two and a half minutes on the biggest ice of the season, and you got up into the next element. Remi: \"See you next season.\" It sounds like a promise.",
    bronze: "Not the program you planned: the one you finished, on championship ice. Mara: \"A first season is for learning what the ice will give you. You learned it.\"",
    short: "The music ended with the program unfinished. The crowd's silence is kind; the sport is like that. Mara: \"Again. As many times as it takes.\"",
  },
  // Season two: the Nationals season.
  {
    before: "Sectionals, in a rink you have never skated, at senior length for the first time: two minutes forty. Katya Vell is in your warm-up group, and so is Noor Ashdown. Mara: \"Longer programs don't ask for more skating. They ask you to keep skating well when the legs are going. Pace it.\"",
    gold: "Clean, at senior length, and the qualifying list has your name at the top of it. Katya hugs you at the boards and says \"Nationals\" in your ear like a secret.",
    silver: "One fall in the long middle of it, and the end was as strong as the start. You're through. Mara: \"That's the shape of a senior program. The legs go; you don't.\"",
    bronze: "Through to Nationals, and not prettily. Mara puts the protocol in her bag without reading it. \"We qualified. Tomorrow we find out why it was hard.\"",
    short: "Two minutes forty is a long way. The program ran out before it reached the pose. Mara: \"We build the legs first. The skating is already there.\"",
  },
  {
    before: "Your first international, a senior B in a cold town with a warm crowd, and a flag on your back you have only seen on television. Ansa Merrow is here too, a season older and no less fearless. Mara: \"Nobody here knows your name. That's a gift. Skate like it.\"",
    gold: "Gold at your first international. The anthem is your country's and you didn't know you knew the words. Ansa, on the podium beside you: \"Next time I'm teaching you something.\"",
    silver: "A medal abroad, with a fall in it. The panel didn't hold it against you for long and neither does Mara. \"Those judges will remember you at the next one.\"",
    bronze: "A rough one, a long way from home. On the bus Mara makes you list three things that went right before she lets you list anything else. You get to five.",
    short: "The program ran out in a strange rink, on a strange ice. Mara: \"It's the same sport everywhere. Next time it will feel like it.\"",
  },
  {
    before: "The Northern Cup, and the four-minute free for the first time. Lio Tarrant has added a jump nobody thought she had, and Remi Castellan is entered too, testing her free before Nationals. Mara: \"Four minutes. The first jump is easy. The last one is the one you train for.\"",
    gold: "Four minutes, every element, no falls, and Remi Castellan clapping from the kiss-and-cry. Mara writes something in the calendar's margin you aren't allowed to see.",
    silver: "One fall in four minutes, and the last jump stood up anyway. Remi, passing: \"The end of yours was better than the end of mine.\"",
    bronze: "Some of the four minutes were skating and some were getting up, and you finished all of them. Mara: \"That's the distance. Now we make it short.\"",
    short: "The free ran past the music. Mara: \"Four minutes is a new country. We'll learn the roads.\"",
  },
  {
    before: "The Nationals Coliseum: warm wood, six thousand seats, the broadcast lights, and every skater you have met in two seasons in one warm-up group. Teodora Wynn skates last. Mara, at the boards, quieter than she has ever been: \"You've skated this program a hundred times at six in the morning. This is just a bigger morning.\"",
    gold: "Clean at Nationals. The Coliseum stands before the pose is finished, and Teodora Wynn is waiting at the bottom of the stairs to shake your hand. Mara doesn't let go of the boards for a long time.",
    silver: "One fall under six thousand pairs of eyes, and you got up into the next element as if you'd rehearsed it. The crowd was louder after it than before. Mara: \"That's what Nationals is for.\"",
    bronze: "Not the Nationals you planned: the one you finished, on the biggest ice of your life. Mara: \"Everyone in that building fell once to get here. You just did it where they could see.\"",
    short: "The music ended and the program hadn't. The Coliseum's silence is the kind one, and then the applause comes anyway. Mara: \"Next year. We'll be here.\"",
  },
  {
    before: "The medallists' gala, at the Coliseum the night after. No panel, no protocol that matters, no required elements: a spotlight, the music you love, and a crowd that stayed. Mara: \"Tonight nobody's judging. Skate the way you skate at six in the morning when you think nobody is watching.\"",
    gold: "Not a fall in it. The spotlight follows you all the way round, and six thousand people hum the end of the music with you.",
    silver: "A fall, and the crowd cheered you up off the ice like it was choreography. In a gala, it was.",
    bronze: "Rough at the edges, and the Coliseum loved it anyway. Galas are like that: they came to see you skate, not to count.",
    short: "The music ran out before the skating did, so you kept skating. In a gala you're allowed. The crowd stayed for all of it.",
  },
  // Season three: the World season.
  {
    before: "The Harbour Grand Prix: an arena on a working dock, cranes in the windows, and a hotel lobby full of people you grew up watching. Signe Ashby holds the lift door for you. Your short has two jumps now, each straight out of an edge. Mara: \"They invited you. Nobody invites a mistake. Go and be who they asked for.\"",
    gold: "Clean, at your first Grand Prix. Down on the dock a ship sounds its horn, for some reason of its own, and the whole arena laughs and claps at once. Mara takes the credit for the ship.",
    silver: "One fall, and two minutes forty of skating that belonged in that building. Signe Ashby, unlacing beside you: \"Good knees. Who's your coach?\" Mara pretends she didn't hear.",
    bronze: "You got up each time and finished on the music. Mara, on the dock afterwards, watching the cranes: \"They lift one box at a time. We'll do the first jump tomorrow. Then the second.\"",
    short: "The music finished first. Mara buys two hot chocolates from the van on the dock. \"The invitation said two events,\" she says. \"That was one.\"",
  },
  {
    before: "The Lantern Grand Prix, in a city that hangs paper lanterns the length of the river for it. Four minutes, with more steering between the jumps than you have ever skated. Noor Ashdown is here with her knee untaped for the first time in a year. Mara: \"Anyone can skate at a jump. I want to see you skate away from one.\"",
    gold: "Nothing touched the ice but the blades. That night you write one word on a lantern, the way everyone does here, and Mara watches it go down the river until it's too small to see. \"What did you put?\" \"Patient.\"",
    silver: "A fall, and then the best minute of skating you've done, straight after it. Noor shows you the page in her log. Under your name she has written the time of the fall and, next to it, \"didn't matter\".",
    bronze: "A long four minutes with some hard ice in it, and the ending was still yours. Mara lights a lantern for each element that worked. It takes her a while.",
    short: "The lanterns outside were lit before the program was done. Mara: \"There's more ground to cover in this one. We'll cover it faster, not harder.\"",
  },
  {
    before: "The Grand Prix Final. The practice sheet is so quiet you can hear whose blades are whose. Lio Tarrant qualified with a jump the crowd stood up for, and she has brought the banner. Mara: \"There's no easy group here to warm up behind. Good. You never liked waiting.\"",
    gold: "No falls, at the Final. Lio gets to you before the flowers do and turns you round to look at the stands. Somebody has painted a second banner. It has your name on it, spelled wrong. You keep it for ever.",
    silver: "One fall in the best field you've skated in, and the rest of it held its own. Remi Castellan, on the stairs: \"I counted your crossovers. You have more time than I do. How?\"",
    bronze: "It came apart twice and you put it back together twice, in front of people who know exactly how hard that is. Several of them say so.",
    short: "The Final's clock is the same as anyone's, and it ran out. Lio sits down next to you with half a sandwich. \"I cried at my first one,\" she says. \"Eat.\"",
  },
  {
    before: "Continentals. A team jacket with your country on the back, and Katya Vell in the next seat on the plane, on her first national team. Her grandmother is watching from home. The free turns back on itself after the first spin. Mara: \"Today you're not skating against the girl beside you. You're skating with her.\"",
    gold: "Clean, and Katya is screaming from the team box before you've stopped. Her phone is propped on the boards with an old woman's face filling the screen. \"Deeper,\" says the grandmother. \"But good.\"",
    silver: "One fall, and the whole team box on its feet to get you through the next element. You could hear them. You'd forgotten skating could sound like that.",
    bronze: "A rough one in a borrowed-feeling jacket. Katya zips it up to your chin on the bench. \"It fits,\" she says. \"Look. It fits.\"",
    short: "The free had another turn in it and the music didn't. Katya holds your guards out to you at the gate and doesn't say anything, which from Katya is a speech.",
  },
  {
    before: "The World Championships. Mara has brought the photograph: the Old Hall, a girl of fifteen, a figure eight on clean ice. She props it against the boards where you can see it. \"I never got to one of these. So look at it for me while you're out there.\" The last group is called. Signe Ashby. Remi Castellan. You.",
    gold: "Clean, at Worlds. You finish where you started, at the end of a long curve that closes on itself, and only one person in the building knows what shape you just drew. She has both hands over her mouth.",
    silver: "One fall at Worlds, and you were up and into the next edge before the crowd had finished breathing in. Signe Ashby, afterwards: \"I fell at my first. I don't remember the fall. I remember the noise after.\" So will you.",
    bronze: "Four minutes at the World Championships, all of them finished, some of them on the way back up. Mara puts the photograph in your bag, not hers. \"You carry it now.\"",
    short: "The music stopped at Worlds with skating still left in you. Mara picks up the photograph and wipes the frost off the glass. \"Thirty-eight years I waited to get here. I can manage one more.\"",
  },
];

/** Readable stat names for the coach and the menus. */
export const STAT_TITLES: Record<StatName, string> = {
  strength: "Strength", spring: "Spring", edgeControl: "Edge control", balance: "Balance", stamina: "Stamina",
};

/** A chapter's words for a finished run, by game/career.ts's medal index (0 when the program ran out). */
export function outcome(event: number, medal: number, complete: boolean): string {
  const c = CHAPTERS[event];
  if (!c) return "";
  if (!complete) return c.short;
  return medal >= 3 ? c.gold : medal === 2 ? c.silver : c.bronze;
}

/** A season's last words (1 to 3), by your place in game/rivals.ts's season table. */
export function finale(place: number, season = 1): string {
  const f = (SEASONS_STORY[season - 1] ?? SEASON).finale;
  return place === 1 ? f.champion : place <= 3 ? f.podium : f.field;
}

/** What the career knows that the coach reads: the snapshot's own fields. */
export interface CareerView {
  xp: number;
  weeks: number;
  unlocked: number;
  stats: Record<StatName, number>;
  costs: Record<StatName, number>;
  rust: Record<string, number>;
  wear: Record<string, number>;
  injured: Record<string, boolean>;
  /** CareerState.outOfWeeks: no week in hand and the next medalled event stat-locked. Unset reads as false. */
  outOfWeeks?: boolean;
}

/** AUTHORED: rust a coach would send you to drill before a program with a jump in it; wear she would rest. */
export const RUSTY = 0.25, WORN = 0.5;

/**
 * What Mara points at first, at most two things, for the next event you can skate: an injury
 * before anything, then a lock, then rust before a program with a jump, then wear, then your
 * weakest stat you can afford. Reads the career; changes nothing.
 */
export function coachAdvice(c: CareerView): string[] {
  const out: string[] = [];
  const next = Math.min(c.unlocked, CAREER_EVENTS.length - 1);
  const event = CAREER_EVENTS[next];
  for (const r of BODY_REGIONS) if (c.injured[r.id]) out.push(`"Rest the ${r.title.toLowerCase()} before anything else. It costs you every time until you do."`);
  const jumps = (event.routine as readonly ElementId[]).includes("jump");
  if (out.length < 2 && jumps) {
    const rusty = JUMP_FAMILIES.map(f => ({ f, rust: c.rust[f.id] ?? 0 })).filter(x => x.rust >= RUSTY).sort((a, b) => b.rust - a.rust)[0];
    if (rusty) out.push(c.weeks >= 1
      ? `"Your ${rusty.f.title.toLowerCase()} have gone rusty, ${Math.round(rusty.rust * 100)}%. ${event.title} has a jump in it. A week of drills wins it back."`
      : `"Your ${rusty.f.title.toLowerCase()} have gone rusty. Skate for a better medal: it buys the weeks to drill them."`);
  }
  if (out.length < 2) {
    const worn = BODY_REGIONS.map(r => ({ r, wear: c.wear[r.id] ?? 0 })).filter(x => x.wear >= WORN && !c.injured[x.r.id]).sort((a, b) => b.wear - a.wear)[0];
    if (worn && c.weeks >= 1) out.push(`"Your ${worn.r.title.toLowerCase()} are carrying a lot of falls. A week's rest before it becomes an injury."`);
  }
  if (out.length < 2) {
    const weakest = [...STAT_NAMES].sort((a, b) => c.stats[a] - c.stats[b])[0];
    const cost = c.costs[weakest];
    // Level stats have no weakest: say so rather than pick one by list order.
    const level = STAT_NAMES.every(n => c.stats[n] === c.stats[weakest]);
    const what = level ? `Your stats are level, at ${c.stats[weakest]}.` : `${STAT_TITLES[weakest]} is your weakest, at ${c.stats[weakest]}.`;
    if (c.weeks < 1 && c.outOfWeeks) out.push(`"No weeks left, and you need training to go on. Skate any event you have medalled again: a finished run buys a week of practice."`);
    else if (c.weeks < 1) out.push(`"No weeks left to train. Skate for a better medal: each tier buys two."`);
    else if (c.xp >= cost) out.push(level ? `"${what} Raise the one your next program leans on: a week and ${cost} XP."` : `"${what} Spend a week on it: ${cost} XP."`);
    else out.push(`"${what} A better medal pays the ${cost} XP to train ${level ? "one" : "it"}."`);
  }
  return out.slice(0, 2);
}

/** Who you'll meet in a season: its field's rivals, with their parts, best first. */
export function cast(season = 1): { name: string; part: string; season: number }[] {
  return RIVALS.filter(r => r.season <= season).sort((a, b) => b.level - a.level).map(r => ({ name: r.name, part: RIVAL_PARTS[r.name], season: r.season }));
}
