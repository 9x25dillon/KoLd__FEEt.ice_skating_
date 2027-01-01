// game/venues.ts — where you skate: a catalogue of rinks, each its own room around the same ice.
//
// PRESENTATION, BUT FOR STONES. Every venue stands around the same physical sheet (game/rink.ts
// RINK) and nothing here reaches sim/: the ice, the boards and the solver are identical in all
// of them. The one physical thing a venue may carry is a stone standing up through its ice
// (Venue.stones), which game/rink.ts answers between ticks just as it answers the boards.
// What changes is the room — how many people are in the seats, what the banners
// say, whether there is a roof, and how it is lit.
//
// EVERY NUMBER BELOW IS AUTHORED. Crowd fractions, colours and light levels are art
// direction, not measurements. Light levels are MULTIPLIERS on the Grand Prix arena as the
// clients built it before this file (Northlight: games/ice-run-godot/scripts/arena.gd,
// games/ice-run-unreal/Source/IceRun/IceRink.cpp), so each client keeps its own units
// (Godot energies, Unreal candelas) and "grand-prix" reproduces that look exactly.
//
// A client receives the whole catalogue once (the bridge's catalog().venues) and the
// venue in use with every snapshot (snapshot().venue), and builds the room from it.

import { CAREER_EVENTS } from "./career.ts";
import { NATIONAL_VENUES } from "./venues-national.ts";

export type Lighting = "dawn" | "club" | "arena" | "broadcast" | "night" | "gala" | "day" | "dusk";

/** How a venue is lit. Colours are "rrggbb" hex. Scales multiply the Grand Prix arena's levels. AUTHORED. */
export interface VenueLight {
  /** What you see past the stands (indoors) or overhead (outdoors). */
  sky: string;
  ambient: string;
  ambientScale: number;
  fog: string;
  fogScale: number;
  /** The directional key light: the arena's main light, the dawn windows, the moon. */
  key: string;
  keyScale: number;
  /** Fraction of the roof's fixture grid that is lit, 0..1, chosen evenly across the grid. */
  fixtures: number;
  fixtureColor: string;
  fixtureScale: number;
  /** Exposure, as a multiplier on the arena's. */
  exposure: number;
  /** Coloured spot washes on the ice (gala, broadcast accents); empty for none. */
  wash: readonly string[];
  /** Warm bulbs strung along the boards (the outdoor rink); 0 for none, else their colour's strength. */
  stringLights: number;
}

/** A boulder standing up through the ice, in sim metres (game/rink.ts RINK's frame). AUTHORED. */
export interface Stone {
  x: number;
  y: number;
  /** Its radius where it meets the ice. */
  r: number;
  /** How far it stands above the ice. */
  height: number;
  /** What it is, for a client dressing it: a river boulder when absent. The Water Treatment Works' concrete. */
  kind?: "pier" | "mixer" | "aerator";
}

export interface Venue {
  /** Optional presentation builder; does not change the solver surface. */
  pack?: string;
  id: string;
  name: string;
  /** One line, for a menu or a loading card. */
  description: string;
  /** Fraction of seats filled, 0..1. AUTHORED. */
  crowd: number;
  /** On the hanging banners ("\n" breaks a line). Empty: no banners. */
  banner: string;
  /** Along the stands' fascia. A column stands at its centre, so the text splits there on a
 *  wide "     /     " with balanced halves, as the Grand Prix's always has. */
  fascia: string;
  lighting: Lighting;
  /** No roof, no back walls, no centre-hung board: the sky. */
  outdoor: boolean;
  /** The Kiss & Cry booth is dressed rinkside. */
  kissAndCry: boolean;
  /** The judges' panel sits rinkside at centre ice: where a panel scores the skating. The gala has none (nobody is judging). AUTHORED. */
  judges: boolean;
  light: VenueLight;
  /** Stones standing up through the ice: she skates around them, or into them (game/rink.ts). */
  stones?: readonly Stone[];
  /** A frozen river: clear ice over a stony bed this many metres below the surface. */
  river?: { depth: number };
  /** Deep alpine tarn: teal-indigo water, stacked methane bubble columns, and golden-hour mountain ridges. */
  tarn?: boolean;
  /** Arctic tidewater glacier fjord: calving blue-ice glacier wall, sheer granite fjord cliffs, and blue icebergs. */
  fjord?: boolean;
  /** Alaskan aurora borealis night lake: shimmering emerald-and-violet northern lights over midnight black lake ice. */
  aurora?: boolean;
  /** A water treatment works: the sheet is a frozen settling basin between concrete walls, with the plant around it. */
  works?: true;
  /** A printed circuit board arena: FR-4 emerald solder mask, ENIG gold traces, and IC/capacitor obstacles. */
  circuit?: boolean;
  /** Frozen volcanic crater lake: hexagonal basalt organ-pipe cliffs, glowing magma fissures, obsidian ice, and three basalt spires. */
  caldera?: boolean;
  /** Vintage striped Big Top circus tent on ice: crimson-and-cream canopy, carnival bunting lights, and gilded ring pedestals. */
  circus?: boolean;
  /** Prime-time "AI on Ice" TV special: glowing neural-network lattice canopy, obsidian server monoliths, and tensor beacons. */
  aiSpecial?: boolean;
}

export const VENUES: readonly Venue[] = [
  {
    id: "dawn-practice", name: "Practice rink at dawn",
    description: "Empty stands and work lights; the resurfacer's lines are still wet.",
    crowd: 0, banner: "", fascia: "PUBLIC SKATE     /     LEARN TO SKATE", lighting: "dawn", outdoor: false, kissAndCry: false, judges: false,
    light: { sky: "1a2230", ambient: "9fb4cc", ambientScale: 0.7, fog: "3b4a5c", fogScale: 0.6, key: "ffe3c8", keyScale: 0.5,
      fixtures: 0.2, fixtureColor: "f4f7ff", fixtureScale: 0.85, exposure: 0.95, wash: [], stringLights: 0 },
  },
  {
    id: "club", name: "Riverside club rink",
    description: "Club banners, parents in the front rows, a coffee urn somewhere behind the boards.",
    crowd: 0.12, banner: "RIVERSIDE\nFSC", fascia: "RIVERSIDE CLUB     /     FIGURE SKATING", lighting: "club", outdoor: false, kissAndCry: false, judges: true,
    light: { sky: "1c1a1f", ambient: "d8c7b0", ambientScale: 0.9, fog: "40382f", fogScale: 0.7, key: "ffe2bc", keyScale: 0.8,
      fixtures: 0.6, fixtureColor: "fff1dc", fixtureScale: 0.9, exposure: 1.0, wash: [], stringLights: 0 },
  },
  {
    // Today's look, unchanged: every scale is 1 and the crowd is the 86% the stands always seated.
    id: "grand-prix", name: "Northlight Arena",
    description: "The Grand Prix: banners in the rafters and a full house that reacts to every landing.",
    crowd: 0.86, banner: "GRAND\nPRIX", fascia: "E D G E W O R K     /     GRAND PRIX", lighting: "arena", outdoor: false, kissAndCry: false, judges: true,
    light: { sky: "101724", ambient: "bacddd", ambientScale: 1, fog: "34465b", fogScale: 1, key: "e5efff", keyScale: 1,
      fixtures: 1, fixtureColor: "eaf2ff", fixtureScale: 1, exposure: 1, wash: [], stringLights: 0 },
  },
  {
    id: "championship", name: "Nationals Coliseum",
    description: "Six thousand seats, broadcast lighting, and the Kiss & Cry dressed rinkside.",
    crowd: 0.97, banner: "NATIONALS", fascia: "THE NATIONALS     /     CHAMPIONSHIP", lighting: "broadcast", outdoor: false, kissAndCry: true, judges: true,
    light: { sky: "0b1020", ambient: "c2d4ee", ambientScale: 0.85, fog: "2c3d58", fogScale: 1.1, key: "f2f6ff", keyScale: 1.2,
      fixtures: 1, fixtureColor: "f6f9ff", fixtureScale: 1.35, exposure: 1.1, wash: ["3d6bff"], stringLights: 0 },
  },
  {
    id: "outdoor-night", name: "Lakeside rink at night",
    // No crowd: the clients' spectators are seated figures, and outdoors there are no stands to seat them on.
    description: "Outdoors under a dark sky and the pines, bulbs strung along the boards, the whole rink to yourself.",
    crowd: 0, banner: "", fascia: "LAKESIDE WINTER RINK", lighting: "night", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "060a14", ambient: "6a7ea8", ambientScale: 0.55, fog: "1a2438", fogScale: 0.5, key: "b9c8ff", keyScale: 0.45,
      fixtures: 0, fixtureColor: "ffd9a0", fixtureScale: 0, exposure: 1.05, wash: [], stringLights: 1 },
  },
  {
    // A clearing shovelled on a river's black ice, snow banked where the boards would be. AUTHORED,
    // like every venue: the depth, the stone's place and size, the winter-noon light.
    id: "frozen-river", name: "Frozen river",
    description: "A sheet shovelled clear on a frozen river: ice so clear you see the stones on the bed, and a boulder to skate around.",
    crowd: 0, banner: "", fascia: "", lighting: "day", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "a9c1dc", ambient: "c9d8ea", ambientScale: 1.7, fog: "c3d1e0", fogScale: 0.18, key: "fff0dc", keyScale: 2.6,
      fixtures: 0, fixtureColor: "fff4e6", fixtureScale: 0, exposure: 1.0, wash: [], stringLights: 0 },
    stones: [{ x: 11, y: 27, r: 1.4, height: 1.25 }],
    river: { depth: 1.1 },
  },
  {
    // Golden-hour alpine tarn: black glass over deep glacial water, three granite erratics, and
    // frozen methane bubble rings under the clear sheet. AUTHORED.
    id: "alpine-tarn", name: "The Glacial Tarn",
    description: "Golden-hour alpine black ice over deep glacial water: three granite erratics, methane bubble rings beneath the glass, and mountain silence.",
    crowd: 0, banner: "", fascia: "", lighting: "day", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "d9a273", ambient: "9bb5d4", ambientScale: 1.35, fog: "c89f82", fogScale: 0.22, key: "ffca8c", keyScale: 2.3,
      fixtures: 0, fixtureColor: "ffd7a8", fixtureScale: 0, exposure: 1.0, wash: [], stringLights: 0 },
    stones: [
      { x: -9.5, y: 18, r: 1.5, height: 1.45 },
      { x: 9.5, y: 18, r: 1.35, height: 1.2 },
      { x: 0, y: 36.5, r: 1.2, height: 1.05 },
    ],
    river: { depth: 2.2 },
    tarn: true,
  },
  {
    // A settling basin frozen over at dusk, the plant's floodlights on. AUTHORED, like every venue: the
    // basin's look and the four concrete things standing in its ice (two piers of the service catwalk
    // overhead, a mixer's pylon, an aerator frozen mid-spray). They are stones to the sim, and clear of the walls.
    id: "water-treatment", name: "Water Treatment Works",
    description: "A settling basin frozen over at dusk: concrete walls, floodlights, a catwalk overhead, and a mixer pylon and a frozen aerator to carve around.",
    crowd: 0, banner: "", fascia: "", lighting: "dusk", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "22313d", ambient: "8aa3b1", ambientScale: 0.8, fog: "2d4350", fogScale: 0.5, key: "c3d3e6", keyScale: 0.55,
      fixtures: 0, fixtureColor: "ffb764", fixtureScale: 0, exposure: 1.05, wash: [], stringLights: 0 },
    stones: [
      { x: -14, y: 18, r: 0.9, height: 5.2, kind: "pier" },
      { x: 14, y: 18, r: 0.9, height: 5.2, kind: "pier" },
      { x: -9, y: 31, r: 1.1, height: 3.0, kind: "mixer" },
      { x: 7, y: 7.5, r: 1.4, height: 1.7, kind: "aerator" },
    ],
    works: true,
  },
  {
    id: "gala", name: "Exhibition gala",
    description: "Spotlights and a coloured wash on the ice; nobody is judging.",
    crowd: 0.9, banner: "GALA", fascia: "EXHIBITION     /     GALA NIGHT", lighting: "gala", outdoor: false, kissAndCry: false, judges: false,
    light: { sky: "07060d", ambient: "8f86b8", ambientScale: 0.35, fog: "2a1f3d", fogScale: 1.3, key: "c9b8ff", keyScale: 0.35,
      fixtures: 0.25, fixtureColor: "fff4e6", fixtureScale: 1.6, exposure: 1.0, wash: ["8a4dff", "ff4d9a", "3dd6ff"], stringLights: 0 },
  },
  {
    // A giant emerald-and-gold printed circuit board: skate as a live electrical charge across
    // ENIG copper traces, carving around physical IC packages and electrolytic capacitors. AUTHORED.
    id: "silicon-bus", name: "The Silicon Bus",
    description: "Skate as an electrical charge across a glowing emerald-and-gold circuit board, carving around IC chips and capacitors.",
    crowd: 0, banner: "", fascia: "VCC +5.0V     /     SILICON BUS 01", lighting: "night", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "040b0e", ambient: "32c4b4", ambientScale: 0.85, fog: "071c19", fogScale: 0.55, key: "ffe7b3", keyScale: 1.35,
      fixtures: 0, fixtureColor: "52f0ff", fixtureScale: 0, exposure: 1.08, wash: ["00e5ff", "f4c152"], stringLights: 0 },
    stones: [
      { x: -11, y: 18, r: 1.8, height: 1.35 },
      { x: 11, y: 18, r: 1.45, height: 2.4 },
      { x: -7.5, y: 32, r: 1.25, height: 1.1 },
      { x: 7.5, y: 32, r: 1.35, height: 1.25 },
    ],
    circuit: true,
  },
  {
    // Arctic tidewater glacier fjord: clear sea-ice before a calving sapphire glacier wall, flanked by sheer granite cliffs. AUTHORED.
    id: "glacier-fjord", name: "The Glacier Fjord",
    description: "Black sea-ice inside an Arctic tidewater fjord: a towering calving blue-ice glacier wall ahead, sheer granite cliffs, and three sculpted icebergs to carve around.",
    crowd: 0, banner: "", fascia: "", lighting: "day", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "78a6cc", ambient: "94c4e2", ambientScale: 1.55, fog: "9ebfd8", fogScale: 0.24, key: "fff4e2", keyScale: 2.45,
      fixtures: 0, fixtureColor: "dff4ff", fixtureScale: 0, exposure: 1.0, wash: [], stringLights: 0 },
    stones: [
      { x: -11.5, y: 20, r: 1.55, height: 2.3 },
      { x: 11.5, y: 22, r: 1.45, height: 1.95 },
      { x: -1.5, y: 36, r: 1.3, height: 2.6 },
    ],
    fjord: true,
  },
  {
    // Frozen Alaskan boreal lake at midnight beneath shimmering emerald, teal, and violet curtains of the Aurora Borealis. AUTHORED.
    id: "aurora-lake", name: "Alaskan Aurora Borealis Night Lake",
    description: "Midnight black-glass ice on a frozen Alaskan boreal lake: ribbons of emerald and violet aurora borealis dancing overhead, snow-dusted peaks, spruce shoreline, and star reflections.",
    crowd: 0, banner: "", fascia: "", lighting: "night", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "040915", ambient: "4c8fa8", ambientScale: 0.72, fog: "0a1b2d", fogScale: 0.32, key: "9ce8ff", keyScale: 0.75,
      fixtures: 0, fixtureColor: "5bf2c8", fixtureScale: 0, exposure: 1.08, wash: ["3df5c4", "8a7cff"], stringLights: 0 },
    aurora: true,
  },
  {
    // Frozen volcanic crater lake at polar twilight: obsidian mirror ice ringed by hexagonal basalt
    // organ-pipe cliffs, distant glowing magma fissures, snow-dusted crater peaks, and three basalt spires. AUTHORED.
    id: "obsidian-caldera", name: "The Obsidian Caldera",
    description: "Mirror-black volcanic crater ice ringed by towering hexagonal basalt columns, distant glowing magma fissures, snow-dusted caldera peaks, and three sculpted basalt spires to carve around.",
    crowd: 0, banner: "", fascia: "", lighting: "dusk", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "1b1c2e", ambient: "687a9c", ambientScale: 0.92, fog: "2b2128", fogScale: 0.34, key: "ffba7e", keyScale: 1.55,
      fixtures: 0, fixtureColor: "ff8a42", fixtureScale: 0, exposure: 1.06, wash: ["ff6a2b", "4e7ec2"], stringLights: 0 },
    stones: [
      { x: -10.5, y: 16, r: 1.5, height: 2.4 },
      { x: 11.0, y: 20, r: 1.4, height: 2.1 },
      { x: 0.5, y: 34, r: 1.35, height: 2.7 },
    ],
    caldera: true,
  },
  {
    // Vintage crimson-and-cream striped Big Top circus tent over glossy three-ring show ice, with
    // carnival festoon lights, gilded king-poles, and three acrobatic ring pedestals to carve around. AUTHORED.
    id: "big-top-circus", name: "The Big Top Circus",
    description: "Skate beneath a soaring crimson-and-cream striped Big Top canopy: warm carnival bunting lights, golden three-ring show ice, and three gilded circus pedestals and acrobatic hoops to carve around.",
    crowd: 0, banner: "", fascia: "", lighting: "gala", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "1b0a12", ambient: "d8a882", ambientScale: 0.8, fog: "2c121a", fogScale: 0.28, key: "ffe5b8", keyScale: 0.95,
      fixtures: 0, fixtureColor: "ffcf66", fixtureScale: 0, exposure: 1.08, wash: ["e63946", "f6c453", "35c9e8"], stringLights: 0 },
    stones: [
      { x: -11.0, y: 17, r: 1.45, height: 2.3 },
      { x: 11.0, y: 19, r: 1.45, height: 2.3 },
      { x: 0.0, y: 35, r: 1.5, height: 2.6 },
    ],
    circus: true,
  },
  {
    // Prime-time "AI on Ice" broadcast TV special: suspended holographic neural-network lattice overhead,
    // obsidian GPU monolith towers around the stage, token-grid mirror ice, and three glowing tensor beacons. AUTHORED.
    id: "ai-on-ice", name: "AI on Ice Special",
    description: "A dazzling prime-time 'AI on Ice' broadcast special: skate across neural token-grid mirror ice beneath a glowing overhead attention lattice, obsidian server monoliths, and three holographic tensor beacons.",
    crowd: 0, banner: "", fascia: "", lighting: "night", outdoor: true, kissAndCry: false, judges: false,
    light: { sky: "06081a", ambient: "5874c4", ambientScale: 0.95, fog: "0c112b", fogScale: 0.30, key: "c2ecff", keyScale: 1.50,
      fixtures: 0, fixtureColor: "38f0ff", fixtureScale: 0, exposure: 1.08, wash: ["32f0ff", "b45cff", "ffd166"], stringLights: 0 },
    stones: [
      { x: -10.0, y: 17, r: 1.4, height: 2.5 },
      { x: 10.5, y: 19, r: 1.4, height: 2.5 },
      { x: -0.5, y: 34.5, r: 1.5, height: 2.8 },
    ],
    aiSpecial: true,
  },
];

export const DEFAULT_VENUE = "grand-prix";

const BY_ID = new Map([...VENUES, ...NATIONAL_VENUES].map(v => [v.id, v]));
export function venueById(id: string): Venue | undefined { return BY_ID.get(id); }

/** Which venue each career event is skated in, by event id. AUTHORED. */
export const EVENT_VENUE: Readonly<Record<string, string>> = {
  "first-ice": "dawn-practice",
  "club-debut": "club",
  "jump-showcase": "club",
  "regional": "grand-prix",
  "finale": "championship",
  "sectionals": "grand-prix",
  "autumn-trophy": "grand-prix",
  "northern-cup": "grand-prix",
  "nationals": "championship",
  "gala": "gala",
  "harbour-grand-prix": "grand-prix",
  "lantern-grand-prix": "grand-prix",
  "grand-prix-final": "championship",
  "continentals": "grand-prix",
  "worlds": "championship",
};

/** Training happens on practice ice; free skating is outdoors; shows are galas. AUTHORED. */
export const MODE_VENUE: Readonly<Record<string, string>> = {
  free: "outdoor-night",
  rookie: "dawn-practice",
  lesson: "dawn-practice",
  armdrill: "dawn-practice",
  timed: "dawn-practice",
  composer: "dawn-practice",
  exhibition: "gala",
  showcase: "gala",
  iceshow: "gala",
  pairs: "grand-prix",
  circuit: "silicon-bus",
  glacier: "glacier-fjord",
  aurora: "aurora-lake",
};

/**
 * The venue a run is skated in. Career and arcade skate their event's venue (an arcade
 * round is a career event), given as its CAREER_EVENTS index or its id; every other mode
 * has its own. Anything unknown gets the arena.
 */
export function venueFor(mode: string, event: number | string | null = null): Venue {
  if ((mode === "career" || mode === "arcade") && event !== null) {
    const evId = typeof event === "number" ? CAREER_EVENTS[event]?.id : event;
    const id = evId ? EVENT_VENUE[evId] : undefined;
    if (id) return BY_ID.get(id)!;
  }
  return BY_ID.get(MODE_VENUE[mode] ?? DEFAULT_VENUE) ?? BY_ID.get(DEFAULT_VENUE)!;
}
