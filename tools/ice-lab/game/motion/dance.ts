// game/motion/dance.ts — dance styles for choreographing routines.
//
// The owner, 2026-11-11: "we're definitely going to need dancing styles for choreographing
// routines." A style is a vocabulary and a way of using it: which arm phrases and holds, which
// carriage, which free-leg lines and moves in the field, which turns and steps; its tempo, meter
// and feel; how it accents the music; how it opens and how it ends. choreograph() lays a style
// over a program's bars as cues a client plays (game/composer.ts already places the elements on
// the music; this dresses the time between and around them). styleFit() says how well a piece of
// music suits a style, for the Composer to suggest.
//
// Presentation, like every Composer timeline (owner, 2026-11-02: routines are shown, not scored).
// The PCS meter keeps reading what the sim sees. AUTHORED vocabularies, from each form's
// well-known movement language; nothing here claims to teach the form itself.

import type { Clip } from "./types.ts";

export type Feel = "sharp" | "fluid" | "percussive" | "sustained" | "bouncy";
export type Accent = "downbeat" | "offbeat" | "syncopated" | "phrase";

export interface DanceStyle {
  id: string;
  name: string;
  family:
    | "classical"
    | "contemporary"
    | "jazz"
    | "ballroom"
    | "latin"
    | "spanish"
    | "street"
    | "folk"
    | "theatre";
  blurb: string;
  /** Tempo the style lives in, bpm, and its meter (beats to a bar). */
  tempo: { min: number; max: number };
  meter: 2 | 3 | 4;
  feel: Feel;
  accent: Accent;
  /** Clip ids from game/motion: arm phrases and holds, carriage, free-leg lines, moves in the field. */
  phrases: readonly string[];
  holds: readonly string[];
  carriage: readonly string[];
  freeLeg: readonly string[];
  moves: readonly string[];
  /** sim/stepLevel.ts STEP_TYPE keys a step sequence in this style leans on (toe steps and chassés are moves, not step types). */
  steps: readonly string[];
  opening: string;
  ending: string;
  /** game/atelier.ts fabric, and a costume note. */
  fabric: "satin" | "velvet" | "lycra" | "mesh";
  costume: string;
  music: string;
}

export const DANCE_STYLES: readonly DanceStyle[] = [
  {
    id: "classical",
    name: "Classical ballet",
    family: "classical",
    blurb:
      "Turnout, line and épaulement: every position placed, nothing wasted.",
    tempo: { min: 60, max: 130 },
    meter: 3,
    feel: "sustained",
    accent: "phrase",
    phrases: [
      "expr.phrase.port-de-bras-1",
      "expr.phrase.port-de-bras-2",
      "expr.phrase.circle-up",
      "expr.phrase.swan-wings",
    ],
    holds: [
      "expr.hold.fifthEnHaut",
      "expr.hold.second",
      "expr.hold.arabesque1",
      "expr.hold.arabesque2",
      "expr.hold.attitudeArms",
      "expr.hold.allonge",
      "expr.hold.fourthEnHaut",
    ],
    carriage: [
      "expr.carriage.epaulement",
      "expr.carriage.proud",
      "expr.carriage.cambre-back",
    ],
    freeLeg: [
      "leg.free.arabesque",
      "leg.free.attitude-back",
      "leg.free.passe",
      "leg.free.developpe-side",
      "leg.free.coupe",
    ],
    moves: [
      "move.spiral.forward",
      "move.spread-eagle.outside",
      "move.ina-bauer",
      "move.charlotte",
    ],
    steps: ["ThreeTurn", "Bracket", "Rocker", "Counter", "ChangeOfEdge"],
    opening: "expr.phrase.opening-pose",
    ending: "expr.phrase.reverence",
    fabric: "satin",
    costume:
      "Pale satin and crystal, a romantic skirt; nothing to break the line.",
    music: "Tchaikovsky, Delibes, Minkus: waltzes and adagios.",
  },
  {
    id: "neoclassical",
    name: "Neoclassical",
    family: "classical",
    blurb:
      "Balanchine's speed and angles on a classical frame: fast feet, off-centre lines.",
    tempo: { min: 100, max: 160 },
    meter: 4,
    feel: "sharp",
    accent: "downbeat",
    phrases: [
      "expr.phrase.port-de-bras-2",
      "expr.phrase.spiral-reach",
      "expr.phrase.reach-and-pull",
    ],
    holds: [
      "expr.hold.arabesque3",
      "expr.hold.allonge",
      "expr.hold.tArms",
      "expr.hold.reachUpOne",
      "expr.hold.third",
    ],
    carriage: ["expr.carriage.cambre-side", "expr.carriage.epaulement"],
    freeLeg: [
      "leg.free.developpe-side",
      "leg.free.arabesque",
      "leg.free.flexed-foot",
    ],
    moves: ["move.spiral.y", "move.spread-eagle.inside", "move.lunge"],
    steps: ["Twizzle", "Choctaw", "Counter", "Rocker", "ThreeTurn"],
    opening: "expr.hold.reachUpOne",
    ending: "expr.phrase.final-pose",
    fabric: "lycra",
    costume: "A plain leotard-cut dress, one strong colour.",
    music: "Stravinsky, Bach, Hindemith: driving, rhythmic.",
  },
  {
    id: "romantic",
    name: "Romantic",
    family: "classical",
    blurb:
      "Giselle and La Sylphide: soft arms, forward-tilted heads, floating.",
    tempo: { min: 50, max: 100 },
    meter: 3,
    feel: "sustained",
    accent: "phrase",
    phrases: [
      "expr.phrase.swan-wings",
      "expr.phrase.melt",
      "expr.phrase.heart",
    ],
    holds: [
      "expr.hold.demiSeconde",
      "expr.hold.brasBas",
      "expr.hold.prayer",
      "expr.hold.headCradle",
      "expr.hold.lowV",
    ],
    carriage: ["expr.carriage.gaze-down", "expr.carriage.forward-bow"],
    freeLeg: [
      "leg.free.attitude-back",
      "leg.free.coupe",
      "leg.free.extended-back",
    ],
    moves: ["move.spiral.forward", "move.spiral.back", "move.ina-bauer"],
    steps: ["ThreeTurn", "Mohawk", "ChangeOfEdge"],
    opening: "expr.hold.prayer",
    ending: "expr.phrase.reverence",
    fabric: "mesh",
    costume: "Long tulle, soft colours, sleeves that drift.",
    music: "Adam, Chopin nocturnes, Massenet's Méditation.",
  },
  {
    id: "contemporary",
    name: "Contemporary",
    family: "contemporary",
    blurb: "Weight, release and the floor: movement from the centre outward.",
    tempo: { min: 60, max: 120 },
    meter: 4,
    feel: "fluid",
    accent: "phrase",
    phrases: [
      "expr.phrase.contract-release",
      "expr.phrase.reach-and-pull",
      "expr.phrase.spiral-reach",
      "expr.phrase.push-away",
      "expr.phrase.wave",
    ],
    holds: [
      "expr.hold.hugSelf",
      "expr.hold.wingsBack",
      "expr.hold.sweepBack",
      "expr.hold.reachUpOne",
      "expr.hold.crossChest",
    ],
    carriage: [
      "expr.carriage.contraction",
      "expr.carriage.release",
      "expr.carriage.cambre-back",
    ],
    freeLeg: [
      "leg.free.tuck",
      "leg.free.attitude-front",
      "leg.free.flexed-foot",
    ],
    moves: [
      "move.hydroblade",
      "move.choreo-slide",
      "move.cantilever",
      "move.lunge",
    ],
    steps: ["Choctaw", "Rocker", "Loop", "ChangeOfEdge", "Twizzle"],
    opening: "expr.phrase.opening-pose",
    ending: "expr.carriage.contraction",
    fabric: "mesh",
    costume: "Bare-legged or nude mesh, muted colours, nothing glittering.",
    music: "Max Richter, Ólafur Arnalds, film scores.",
  },
  {
    id: "lyrical",
    name: "Lyrical",
    family: "contemporary",
    blurb:
      "Ballet technique telling the song's story: big reaches, held breaths.",
    tempo: { min: 55, max: 110 },
    meter: 4,
    feel: "fluid",
    accent: "phrase",
    phrases: [
      "expr.phrase.melt",
      "expr.phrase.heart",
      "expr.phrase.spiral-reach",
      "expr.phrase.circle-up",
      "expr.phrase.swan-wings",
    ],
    holds: [
      "expr.hold.vArms",
      "expr.hold.headCradle",
      "expr.hold.allonge",
      "expr.hold.reachUpOne",
    ],
    carriage: [
      "expr.carriage.release",
      "expr.carriage.cambre-back",
      "expr.carriage.gaze-down",
    ],
    freeLeg: [
      "leg.free.arabesque",
      "leg.free.attitude-back",
      "leg.free.developpe-side",
    ],
    moves: [
      "move.spiral.catch-foot",
      "move.ina-bauer",
      "move.hydroblade",
      "move.spiral.biellmann",
    ],
    steps: ["ThreeTurn", "Choctaw", "Loop", "ChangeOfEdge"],
    opening: "expr.hold.headCradle",
    ending: "expr.phrase.melt",
    fabric: "mesh",
    costume: "Flowing chiffon in one colour, long sleeves.",
    music: "Ballads, piano covers, slow pop.",
  },
  {
    id: "modern",
    name: "Modern (Graham)",
    family: "contemporary",
    blurb: "Contraction and spiral: the pelvis drives, the arms answer.",
    tempo: { min: 60, max: 110 },
    meter: 4,
    feel: "percussive",
    accent: "downbeat",
    phrases: ["expr.phrase.contract-release", "expr.phrase.push-away"],
    holds: [
      "expr.hold.hugSelf",
      "expr.hold.wingsBack",
      "expr.hold.tArms",
      "expr.hold.lowV",
    ],
    carriage: [
      "expr.carriage.contraction",
      "expr.carriage.release",
      "expr.carriage.forward-bow",
    ],
    freeLeg: ["leg.free.flexed-foot", "leg.free.tuck", "leg.free.kick-back"],
    moves: ["move.lunge", "move.cantilever", "move.shoot-the-duck"],
    steps: ["Choctaw", "Bracket", "Counter"],
    opening: "expr.carriage.contraction",
    ending: "expr.carriage.release",
    fabric: "lycra",
    costume: "A long jersey dress, dark, wrapped.",
    music: "Copland, Barber's Adagio, percussion.",
  },
  {
    id: "jazz",
    name: "Jazz",
    family: "jazz",
    blurb:
      "Isolations, attack and style: shoulders, hips and hands on the accents.",
    tempo: { min: 100, max: 180 },
    meter: 4,
    feel: "sharp",
    accent: "syncopated",
    phrases: [
      "expr.phrase.jazz-hands",
      "expr.phrase.fosse",
      "expr.phrase.broadway-sell",
      "expr.phrase.wave",
    ],
    holds: [
      "expr.hold.oneHandHip",
      "expr.hold.vArms",
      "expr.hold.tArms",
      "expr.hold.handsOnHips",
    ],
    carriage: ["expr.carriage.proud", "expr.carriage.cambre-side"],
    freeLeg: ["leg.free.kick-back", "leg.free.flexed-foot", "leg.free.passe"],
    moves: [
      "move.split-jump-pose",
      "move.stag-pose",
      "move.lunge",
      "move.bunny-hop",
    ],
    steps: ["Twizzle", "Mohawk", "Crossover"],
    opening: "expr.hold.oneHandHip",
    ending: "expr.phrase.final-pose",
    fabric: "lycra",
    costume: "Black with sequins and fringe, a bowler hat in spirit.",
    music: "Big band, Gershwin, All That Jazz.",
  },
  {
    id: "broadway",
    name: "Broadway",
    family: "theatre",
    blurb: "Sell it to the back row: big lines, a grin, a character.",
    tempo: { min: 100, max: 170 },
    meter: 4,
    feel: "sharp",
    accent: "downbeat",
    phrases: [
      "expr.phrase.broadway-sell",
      "expr.phrase.jazz-hands",
      "expr.phrase.salute",
      "expr.phrase.beckon",
    ],
    holds: ["expr.hold.vArms", "expr.hold.oneHandHip", "expr.hold.tArms"],
    carriage: ["expr.carriage.proud", "expr.carriage.release"],
    freeLeg: [
      "leg.free.kick-back",
      "leg.free.attitude-front",
      "leg.free.flexed-foot",
    ],
    moves: [
      "move.split-jump-pose",
      "move.spread-eagle.outside",
      "move.bunny-hop",
      "move.toe-step",
    ],
    steps: ["Twizzle", "ThreeTurn"],
    opening: "expr.phrase.salute",
    ending: "expr.phrase.final-pose",
    fabric: "satin",
    costume: "Show colours: red, gold, sequins, a character's dress.",
    music: "Show tunes: Chicago, West Side Story, Cats.",
  },
  {
    id: "swing",
    name: "Swing and Charleston",
    family: "jazz",
    blurb: "Bounce, kicks and swivels: the 1920s on ice.",
    tempo: { min: 140, max: 220 },
    meter: 4,
    feel: "bouncy",
    accent: "offbeat",
    phrases: ["expr.phrase.charleston", "expr.phrase.jazz-hands"],
    holds: ["expr.hold.handsOnHips", "expr.hold.vArms", "expr.hold.lowV"],
    carriage: ["expr.carriage.proud"],
    freeLeg: ["leg.free.kick-back", "leg.free.flexed-foot", "leg.free.tuck"],
    moves: ["move.bunny-hop", "move.toe-step", "move.swizzle"],
    steps: ["Twizzle", "Crossover"],
    opening: "expr.hold.handsOnHips",
    ending: "expr.phrase.jazz-hands",
    fabric: "satin",
    costume: "A dropped-waist flapper dress with fringe.",
    music: "Sing Sing Sing, the Charleston, electro-swing.",
  },
  {
    id: "tango",
    name: "Argentine tango",
    family: "ballroom",
    blurb: "Held as if in an embrace: sharp heads, slow walks, sudden stops.",
    tempo: { min: 55, max: 70 },
    meter: 4,
    feel: "percussive",
    accent: "syncopated",
    phrases: [
      "expr.phrase.tango-frame",
      "expr.phrase.tango-snap",
      "expr.phrase.tango-frame.mirror",
    ],
    holds: ["expr.hold.tArms", "expr.hold.crossChest", "expr.hold.oneHandHip"],
    carriage: ["expr.carriage.proud", "expr.carriage.epaulement"],
    freeLeg: [
      "leg.free.crossed-behind",
      "leg.free.passe",
      "leg.free.kick-back",
    ],
    moves: ["move.lunge", "move.ina-bauer", "move.shoot-the-duck"],
    steps: ["Choctaw", "Mohawk", "Rocker", "Counter", "ChangeOfEdge"],
    opening: "expr.phrase.tango-frame",
    ending: "expr.phrase.tango-snap",
    fabric: "velvet",
    costume: "Black and red, a high slit, a rose in spirit.",
    music: "Piazzolla: Libertango, Oblivion.",
  },
  {
    id: "waltz",
    name: "Viennese waltz",
    family: "ballroom",
    blurb: "One-two-three, rise and fall, turning and turning.",
    tempo: { min: 150, max: 186 },
    meter: 3,
    feel: "fluid",
    accent: "downbeat",
    phrases: ["expr.phrase.waltz-sway", "expr.phrase.port-de-bras-1"],
    holds: ["expr.hold.second", "expr.hold.demiSeconde", "expr.hold.allonge"],
    carriage: ["expr.carriage.proud", "expr.carriage.epaulement"],
    freeLeg: ["leg.free.extended-back", "leg.free.extended-front"],
    moves: ["move.spread-eagle.outside", "move.spiral.forward"],
    steps: ["ThreeTurn", "Mohawk", "Choctaw", "Crossover"],
    opening: "expr.hold.second",
    ending: "expr.phrase.reverence",
    fabric: "satin",
    costume: "A ball gown cut short: full skirt, one jewel colour.",
    music: "Strauss: The Blue Danube, Emperor Waltz.",
  },
  {
    id: "paso",
    name: "Paso doble",
    family: "latin",
    blurb:
      "The matador and the cape: proud chest, stamped accents, held shapes.",
    tempo: { min: 112, max: 124 },
    meter: 2,
    feel: "percussive",
    accent: "downbeat",
    phrases: ["expr.phrase.paso-cape", "expr.phrase.flamenco-desplante"],
    holds: ["expr.hold.tArms", "expr.hold.oneHandHip", "expr.hold.reachUpOne"],
    carriage: ["expr.carriage.proud", "expr.carriage.cambre-back"],
    freeLeg: ["leg.free.flexed-foot", "leg.free.crossed-behind"],
    moves: ["move.lunge", "move.spread-eagle.outside", "move.toe-step"],
    steps: ["Choctaw", "Twizzle", "Crossover"],
    opening: "expr.phrase.flamenco-desplante",
    ending: "expr.phrase.final-pose",
    fabric: "velvet",
    costume: "Red and black, a cape's sweep in the skirt.",
    music: "España Cañí, Carmen.",
  },
  {
    id: "latin",
    name: "Rumba, samba, cha-cha",
    family: "latin",
    blurb: "Hips, rolls and checks: slow-quick-quick, the cha-cha-cha.",
    tempo: { min: 96, max: 128 },
    meter: 4,
    feel: "bouncy",
    accent: "syncopated",
    phrases: [
      "expr.phrase.rumba-arms",
      "expr.phrase.samba-roll",
      "expr.phrase.cha-cha-hips",
    ],
    holds: [
      "expr.hold.oneHandHip",
      "expr.hold.allonge",
      "expr.hold.handsOnHips",
    ],
    carriage: ["expr.carriage.cambre-side", "expr.carriage.proud"],
    freeLeg: [
      "leg.free.passe",
      "leg.free.extended-front",
      "leg.free.crossed-behind",
    ],
    moves: ["move.toe-step", "move.chasse", "move.lunge"],
    steps: ["Twizzle", "Mohawk"],
    opening: "expr.hold.oneHandHip",
    ending: "expr.phrase.final-pose",
    fabric: "lycra",
    costume: "Fringe that swings, bright colour, open back.",
    music: "Rumba, samba, Latin pop.",
  },
  {
    id: "flamenco",
    name: "Flamenco",
    family: "spanish",
    blurb: "Braceo above, zapateado below: proud, fierce, slow then sudden.",
    tempo: { min: 80, max: 180 },
    meter: 3,
    feel: "percussive",
    accent: "syncopated",
    phrases: [
      "expr.phrase.braceo",
      "expr.phrase.flamenco-desplante",
      "expr.phrase.flamenco-desplante.mirror",
    ],
    holds: ["expr.hold.fifthEnHaut", "expr.hold.oneHandHip", "expr.hold.third"],
    carriage: ["expr.carriage.proud", "expr.carriage.cambre-back"],
    freeLeg: [
      "leg.free.flexed-foot",
      "leg.free.crossed-behind",
      "leg.free.passe",
    ],
    moves: ["move.toe-step", "move.lunge", "move.ina-bauer"],
    steps: ["Twizzle", "Choctaw", "Counter"],
    opening: "expr.phrase.flamenco-desplante",
    ending: "expr.phrase.flamenco-desplante",
    fabric: "velvet",
    costume: "Ruffles at the hem, polka dots or deep red, a high bun.",
    music: "Bulerías, Malagueña, guitar.",
  },
  {
    id: "street",
    name: "Hip-hop and street",
    family: "street",
    blurb: "Grooves, hits and freezes: the body as the drum kit.",
    tempo: { min: 85, max: 110 },
    meter: 4,
    feel: "percussive",
    accent: "downbeat",
    phrases: [
      "expr.phrase.pop",
      "expr.phrase.tutting",
      "expr.phrase.groove",
      "expr.phrase.wave",
    ],
    holds: ["expr.hold.crossChest", "expr.hold.lowV", "expr.hold.tArms"],
    carriage: ["expr.carriage.forward-bow", "expr.carriage.gaze-down"],
    freeLeg: ["leg.free.tuck", "leg.free.flexed-foot", "leg.free.kick-back"],
    moves: [
      "move.shoot-the-duck",
      "move.hockey-stop",
      "move.choreo-slide",
      "move.toe-step",
    ],
    steps: ["Twizzle", "Mohawk", "Crossover"],
    opening: "expr.carriage.gaze-down",
    ending: "expr.phrase.pop",
    fabric: "lycra",
    costume: "Street cut: joggers-look trousers and a cropped top.",
    music: "Hip-hop, funk, breakbeat.",
  },
  {
    id: "character",
    name: "Slavic character",
    family: "folk",
    blurb:
      "Russian and Polish character dance: hands on hips, flung arms, stamped heels.",
    tempo: { min: 100, max: 180 },
    meter: 2,
    feel: "bouncy",
    accent: "downbeat",
    phrases: ["expr.phrase.slavic-hands", "expr.phrase.russian-shawl"],
    holds: ["expr.hold.handsOnHips", "expr.hold.tArms", "expr.hold.wingsBack"],
    carriage: ["expr.carriage.proud"],
    freeLeg: ["leg.free.flexed-foot", "leg.free.kick-back", "leg.free.passe"],
    moves: ["move.shoot-the-duck", "move.toe-step", "move.split-jump-pose"],
    steps: ["Twizzle", "ThreeTurn", "Crossover"],
    opening: "expr.hold.handsOnHips",
    ending: "expr.phrase.slavic-hands",
    fabric: "velvet",
    costume: "Embroidered bodice, a kokoshnik in spirit, red boots.",
    music: "Kalinka, Khachaturian, Hungarian dances.",
  },
  {
    id: "irish",
    name: "Irish step",
    family: "folk",
    blurb:
      "Arms still at the sides, everything in the feet: quick, crossed, high.",
    tempo: { min: 110, max: 140 },
    meter: 2,
    feel: "sharp",
    accent: "downbeat",
    phrases: ["expr.phrase.irish-still"],
    holds: ["expr.hold.brasBas"],
    carriage: ["expr.carriage.proud"],
    freeLeg: [
      "leg.free.crossed-behind",
      "leg.free.kick-back",
      "leg.free.passe",
    ],
    moves: ["move.toe-step", "move.bunny-hop", "move.chasse"],
    steps: ["Twizzle", "ThreeTurn", "Crossover"],
    opening: "expr.phrase.irish-still",
    ending: "expr.phrase.irish-still",
    fabric: "velvet",
    costume: "A stiff embroidered dress, Celtic knots.",
    music: "Reels and jigs: Riverdance.",
  },
  {
    id: "bollywood",
    name: "Bollywood",
    family: "theatre",
    blurb: "Joy, hands and hips: storytelling gestures at speed.",
    tempo: { min: 100, max: 150 },
    meter: 4,
    feel: "bouncy",
    accent: "downbeat",
    phrases: [
      "expr.phrase.bollywood",
      "expr.phrase.samba-roll",
      "expr.phrase.beckon",
    ],
    holds: ["expr.hold.vArms", "expr.hold.reachUpOne", "expr.hold.prayer"],
    carriage: ["expr.carriage.proud", "expr.carriage.cambre-side"],
    freeLeg: ["leg.free.flexed-foot", "leg.free.passe", "leg.free.kick-back"],
    moves: ["move.toe-step", "move.chasse", "move.spread-eagle.outside"],
    steps: ["Twizzle", "ThreeTurn", "Crossover"],
    opening: "expr.hold.prayer",
    ending: "expr.phrase.final-pose",
    fabric: "satin",
    costume: "Jewel colours, gold trim, a lehenga's swing in the skirt.",
    music: "Filmi songs, bhangra beats.",
  },
  {
    id: "wushu",
    name: "Wushu and flow",
    family: "contemporary",
    blurb:
      "Circular martial grace: coiled guards, sweeping strikes, deep low lunges and high fan lines.",
    tempo: { min: 76, max: 132 },
    meter: 4,
    feel: "fluid",
    accent: "phrase",
    phrases: [
      "expr.phrase.wushu-flow",
      "expr.phrase.wushu-flow.mirror",
      "expr.phrase.silk-ribbon",
      "expr.phrase.push-away",
    ],
    holds: [
      "expr.hold.martialGuard",
      "expr.hold.bowDraw",
      "expr.hold.capeSweep",
      "expr.hold.lowGlide",
    ],
    carriage: [
      "expr.carriage.proud",
      "expr.carriage.epaulement",
      "expr.carriage.contraction",
    ],
    freeLeg: [
      "leg.free.fan",
      "leg.free.kick-back",
      "leg.free.developpe-side",
      "leg.free.penche",
    ],
    moves: [
      "move.russian-lunge",
      "move.spiral.fan",
      "move.hydroblade",
      "move.besti-squat",
      "jump.butterfly-twist",
    ],
    steps: ["Choctaw", "Rocker", "Counter", "Twizzle"],
    opening: "expr.hold.martialGuard",
    ending: "expr.phrase.wushu-flow",
    fabric: "satin",
    costume: "Flowing silk-cut tunic and tapered trousers, sash at the waist.",
    music: "Flute, taiko drums, sweeping orchestral scores.",
  },
  {
    id: "electroswing",
    name: "Electro-swing",
    family: "jazz",
    blurb:
      "Bouncy vintage brass over club beats: crisp elbow snaps, struts and playful kicks.",
    tempo: { min: 118, max: 146 },
    meter: 4,
    feel: "bouncy",
    accent: "syncopated",
    phrases: [
      "expr.phrase.electro-snap",
      "expr.phrase.charleston",
      "expr.phrase.jazz-hands",
      "expr.phrase.fosse",
    ],
    holds: [
      "expr.hold.oneHandHip",
      "expr.hold.vArms",
      "expr.hold.handsOnHips",
      "expr.hold.tArms",
    ],
    carriage: ["expr.carriage.proud", "expr.carriage.cambre-side"],
    freeLeg: ["leg.free.kick-back", "leg.free.flexed-foot", "leg.free.passe"],
    moves: [
      "step.heel-toe-strut",
      "step.edge-flick",
      "jump.mazurka",
      "move.twizzle.sit",
    ],
    steps: ["Twizzle", "Mohawk", "Crossover", "Bracket"],
    opening: "expr.phrase.electro-snap",
    ending: "expr.phrase.jazz-hands",
    fabric: "lycra",
    costume: "Sleek monochrome with gold trim and sharp lapels or fringe.",
    music: "Caravan Palace, Parov Stelar, brass remixes.",
  },
  {
    id: "freestyle",
    name: "Street freestyle",
    family: "street",
    blurb:
      "Show-stopping gala energy: moonwalks, deep slides, cartwheels and low spinning twizzles.",
    tempo: { min: 90, max: 132 },
    meter: 4,
    feel: "sharp",
    accent: "syncopated",
    phrases: [
      "expr.phrase.park-freestyle",
      "expr.phrase.pop",
      "expr.phrase.tutting",
      "expr.phrase.wave",
    ],
    holds: [
      "expr.hold.lowGlide",
      "expr.hold.crossChest",
      "expr.hold.bowDraw",
      "expr.hold.lowV",
    ],
    carriage: [
      "expr.carriage.forward-bow",
      "expr.carriage.release",
      "expr.carriage.gaze-down",
    ],
    freeLeg: ["leg.free.tuck", "leg.free.flexed-foot", "leg.free.kick-back"],
    moves: [
      "step.moonwalk",
      "move.cartwheel",
      "move.superman-slide",
      "move.hydroblade",
      "move.twizzle.sit",
      "jump.butterfly-twist",
    ],
    steps: ["Twizzle", "Choctaw", "Crossover"],
    opening: "expr.hold.lowGlide",
    ending: "expr.phrase.park-freestyle",
    fabric: "lycra",
    costume:
      "Layered street jacket over performance gear, bold contrast stripes.",
    music: "Electronic bass, boom-bap, funk, skate-park anthems.",
  },
  {
    id: "noir",
    name: "Film noir",
    family: "theatre",
    blurb:
      "Rainy-street mystery: stalking glides, sharp head snaps, tight pivots and held stillness.",
    tempo: { min: 58, max: 92 },
    meter: 4,
    feel: "sustained",
    accent: "phrase",
    phrases: [
      "expr.phrase.noir-shadow",
      "expr.phrase.noir-shadow.mirror",
      "expr.phrase.tango-snap",
      "expr.phrase.tango-boleo",
    ],
    holds: [
      "expr.hold.crossChest",
      "expr.hold.oneHandHip",
      "expr.hold.arabesque1",
      "expr.hold.lowGlide",
    ],
    carriage: [
      "expr.carriage.gaze-down",
      "expr.carriage.epaulement",
      "expr.carriage.proud",
    ],
    freeLeg: [
      "leg.free.crossed-behind",
      "leg.free.extended-back",
      "leg.free.attitude-back",
    ],
    moves: [
      "move.toe-pivot",
      "move.outside-pivot",
      "move.russian-lunge",
      "move.ina-bauer",
    ],
    steps: ["Rocker", "Counter", "Choctaw", "ChangeOfEdge"],
    opening: "expr.phrase.noir-shadow",
    ending: "expr.carriage.gaze-down",
    fabric: "velvet",
    costume: "Deep charcoal or midnight velvet, dramatic high collar.",
    music: "Muted jazz trumpet, solo piano, slow saxophone.",
  },
  {
    id: "afrobeats",
    name: "Afrobeats and groove",
    family: "street",
    blurb:
      "Warm buoyant pulse: rolling shoulders, fluid waves, weaving steps and crisp edge flicks.",
    tempo: { min: 95, max: 124 },
    meter: 4,
    feel: "bouncy",
    accent: "syncopated",
    phrases: [
      "expr.phrase.afrobeats-groove",
      "expr.phrase.wave",
      "expr.phrase.groove",
      "expr.phrase.samba-roll",
    ],
    holds: [
      "expr.hold.second",
      "expr.hold.lowV",
      "expr.hold.openCrown",
      "expr.hold.oneHandHip",
    ],
    carriage: [
      "expr.carriage.proud",
      "expr.carriage.cambre-side",
      "expr.carriage.release",
    ],
    freeLeg: ["leg.free.flexed-foot", "leg.free.passe", "leg.free.kick-back"],
    moves: [
      "step.grapevine",
      "step.edge-flick",
      "step.glide-wave",
      "step.running-edge",
    ],
    steps: ["Twizzle", "Mohawk", "ThreeTurn", "Crossover"],
    opening: "expr.phrase.afrobeats-groove",
    ending: "expr.phrase.final-pose",
    fabric: "lycra",
    costume: "Bright warm earth tones and sunlit gold, light flowing hem.",
    music: "Afrobeats, amapiano, syncopated percussion.",
  },
  {
    id: "cirque",
    name: "Acrobatic and cirque",
    family: "theatre",
    blurb:
      "Extreme flexibility and daring lines: ribbons, cantilevers, cartwheels and soaring leaps.",
    tempo: { min: 70, max: 128 },
    meter: 3,
    feel: "fluid",
    accent: "phrase",
    phrases: [
      "expr.phrase.silk-ribbon",
      "expr.phrase.spiral-reach",
      "expr.phrase.circle-up",
      "expr.phrase.swan-wings",
    ],
    holds: [
      "expr.hold.openCrown",
      "expr.hold.capeSweep",
      "expr.hold.wingsBack",
      "expr.hold.fifthEnHaut",
    ],
    carriage: [
      "expr.carriage.cambre-back",
      "expr.carriage.release",
      "expr.carriage.cambre-side",
    ],
    freeLeg: [
      "leg.free.penche",
      "leg.free.fan",
      "leg.free.developpe-side",
      "leg.free.arabesque",
    ],
    moves: [
      "move.spiral.penche",
      "move.spiral.biellmann",
      "move.cantilever",
      "move.cartwheel",
      "move.superman-slide",
      "jump.tour-jete",
      "jump.backflip",
    ],
    steps: ["Loop", "Rocker", "Counter", "Twizzle"],
    opening: "expr.hold.openCrown",
    ending: "expr.phrase.silk-ribbon",
    fabric: "mesh",
    costume:
      "Translucent theatrical unitard with dramatic shoulder drapery and shimmer.",
    music: "Cinematic circus strings, ethereal vocals, soaring percussion.",
  },
  {
    id: "carve",
    name: "Nordic carving",
    family: "folk",
    blurb:
      "Long silent arcs across cold open ice: deep edges, wide squats and unhurried breath.",
    tempo: { min: 64, max: 108 },
    meter: 3,
    feel: "sustained",
    accent: "phrase",
    phrases: [
      "expr.phrase.ice-surf",
      "expr.phrase.ice-surf.mirror",
      "expr.phrase.melt",
      "expr.phrase.wave",
    ],
    holds: [
      "expr.hold.lowGlide",
      "expr.hold.allonge",
      "expr.hold.demiSeconde",
      "expr.hold.sweepBack",
    ],
    carriage: [
      "expr.carriage.release",
      "expr.carriage.cambre-back",
      "expr.carriage.forward-bow",
    ],
    freeLeg: ["leg.free.extended-back", "leg.free.arabesque", "leg.free.fan"],
    moves: [
      "move.besti-squat",
      "move.spread-eagle.outside",
      "move.outside-pivot",
      "move.hydroblade",
      "step.glide-wave",
    ],
    steps: ["ChangeOfEdge", "Rocker", "Counter", "ThreeTurn", "Loop"],
    opening: "expr.hold.lowGlide",
    ending: "expr.phrase.ice-surf",
    fabric: "mesh",
    costume: "Slate, frost and glacier blue with subtle silver veining.",
    music: "Nordic folk fiddle, ambient cello, atmospheric post-rock.",
  },
  {
    id: "kabuki",
    name: "Dramatic theatre",
    family: "theatre",
    blurb:
      "Slow coiled tension snapping into wide frozen poses, cape sweeps and commanding lunges.",
    tempo: { min: 66, max: 118 },
    meter: 4,
    feel: "percussive",
    accent: "downbeat",
    phrases: [
      "expr.phrase.kabuki-mie",
      "expr.phrase.kabuki-mie.mirror",
      "expr.phrase.paso-cape",
      "expr.phrase.push-away",
    ],
    holds: [
      "expr.hold.capeSweep",
      "expr.hold.bowDraw",
      "expr.hold.openCrown",
      "expr.hold.martialGuard",
    ],
    carriage: [
      "expr.carriage.proud",
      "expr.carriage.epaulement",
      "expr.carriage.cambre-back",
    ],
    freeLeg: ["leg.free.flexed-foot", "leg.free.penche", "leg.free.fan"],
    moves: [
      "move.russian-lunge",
      "move.besti-squat",
      "move.toe-pivot",
      "step.cossack-drop",
      "jump.saut-de-basque",
    ],
    steps: ["Bracket", "Counter", "Choctaw", "Twizzle"],
    opening: "expr.phrase.kabuki-mie",
    ending: "expr.hold.capeSweep",
    fabric: "velvet",
    costume:
      "Structured crimson, indigo and gold with sweeping layered sleeves.",
    music: "Taiko, shamisen, dramatic opera overtures.",
  },
  {
    id: "capoeira",
    name: "Capoeira flow",
    family: "folk",
    blurb:
      "Nonstop rocking ginga, low dodging slides, sweeping kicks, cartwheels and spinning twists.",
    tempo: { min: 96, max: 142 },
    meter: 2,
    feel: "bouncy",
    accent: "offbeat",
    phrases: [
      "expr.phrase.capoeira-ginga",
      "expr.phrase.wushu-flow",
      "expr.phrase.park-freestyle",
    ],
    holds: [
      "expr.hold.martialGuard",
      "expr.hold.lowGlide",
      "expr.hold.bowDraw",
    ],
    carriage: [
      "expr.carriage.forward-bow",
      "expr.carriage.cambre-side",
      "expr.carriage.release",
    ],
    freeLeg: ["leg.free.kick-back", "leg.free.flexed-foot", "leg.free.tuck"],
    moves: [
      "move.cartwheel",
      "jump.butterfly-twist",
      "move.hydroblade",
      "step.cossack-drop",
      "step.edge-flick",
      "step.running-edge",
    ],
    steps: ["Twizzle", "Choctaw", "Mohawk", "Crossover"],
    opening: "expr.phrase.capoeira-ginga",
    ending: "expr.hold.martialGuard",
    fabric: "lycra",
    costume: "Clean athletic white or emerald with woven waist cord accent.",
    music: "Berimbau, hand percussion, energetic Brazilian rhythms.",
  },
  {
    id: "anime",
    name: "Anime opening",
    family: "theatre",
    blurb:
      "Big heroic arcs: dramatic pauses, skyward reaches, soaring leaps and blazing speed.",
    tempo: { min: 132, max: 188 },
    meter: 4,
    feel: "sharp",
    accent: "downbeat",
    phrases: [
      "expr.phrase.anime-op",
      "expr.phrase.anime-op.mirror",
      "expr.phrase.reach-and-pull",
      "expr.phrase.spiral-reach",
    ],
    holds: [
      "expr.hold.reachUpOne",
      "expr.hold.bowDraw",
      "expr.hold.openCrown",
      "expr.hold.vArms",
    ],
    carriage: [
      "expr.carriage.release",
      "expr.carriage.proud",
      "expr.carriage.cambre-back",
    ],
    freeLeg: ["leg.free.fan", "leg.free.arabesque", "leg.free.tuck"],
    moves: [
      "jump.star-jump",
      "jump.grand-jete",
      "jump.delayed-stag",
      "move.twizzle.attitude",
      "move.spiral.fan",
    ],
    steps: ["Twizzle", "Choctaw", "Rocker", "Crossover"],
    opening: "expr.phrase.anime-op",
    ending: "expr.phrase.final-pose",
    fabric: "satin",
    costume:
      "Bold high-contrast silhouette with crisp metallic trim and fluttering hem.",
    music: "High-tempo J-rock, sweeping anime themes, driving piano.",
  },
  {
    id: "kpop",
    name: "K-pop idol",
    family: "street",
    blurb:
      "Razor-sharp point choreography: synchronized snaps, playful hearts and snappy drops.",
    tempo: { min: 108, max: 136 },
    meter: 4,
    feel: "sharp",
    accent: "syncopated",
    phrases: [
      "expr.phrase.kpop-point",
      "expr.phrase.kpop-point.mirror",
      "expr.phrase.pop",
      "expr.phrase.wave",
    ],
    holds: [
      "expr.hold.idolHeart",
      "expr.hold.cyberAngle",
      "expr.hold.oneHandHip",
      "expr.hold.discoPoint",
    ],
    carriage: [
      "expr.carriage.proud",
      "expr.carriage.cambre-side",
      "expr.carriage.gaze-down",
    ],
    freeLeg: ["leg.free.kick-back", "leg.free.passe", "leg.free.flexed-foot"],
    moves: [
      "step.drop-and-pop",
      "step.disco-point",
      "step.kick-ball-change",
      "move.twizzle.sit",
      "move.slide.hip",
    ],
    steps: ["Twizzle", "Mohawk", "Bracket", "Crossover"],
    opening: "expr.hold.idolHeart",
    ending: "expr.phrase.kpop-point",
    fabric: "lycra",
    costume:
      "Crisp stage outfit with glittering geometric panels and sleek lines.",
    music: "Synth-pop hooks, punchy dance-pop beats.",
  },
  {
    id: "disco",
    name: "Disco fever",
    family: "jazz",
    blurb:
      "Mirrorball energy: diagonal points, upbeat shuffles, heel-taps and buoyant spins.",
    tempo: { min: 112, max: 134 },
    meter: 4,
    feel: "bouncy",
    accent: "downbeat",
    phrases: [
      "expr.phrase.disco-fever",
      "expr.phrase.jazz-hands",
      "expr.phrase.electro-snap",
      "expr.phrase.samba-roll",
    ],
    holds: [
      "expr.hold.discoPoint",
      "expr.hold.vArms",
      "expr.hold.handsOnHips",
      "expr.hold.tArms",
    ],
    carriage: ["expr.carriage.proud", "expr.carriage.release"],
    freeLeg: [
      "leg.free.kick-back",
      "leg.free.flexed-foot",
      "leg.free.extended-front",
    ],
    moves: [
      "step.disco-point",
      "step.shuffle",
      "step.heel-spin-tap",
      "jump.star-jump",
      "move.slide.split",
    ],
    steps: ["Twizzle", "Mohawk", "ThreeTurn", "Crossover"],
    opening: "expr.hold.discoPoint",
    ending: "expr.phrase.disco-fever",
    fabric: "satin",
    costume:
      "Shimmering sequined jumpsuit or flared skirt with mirrored gold accents.",
    music: "Four-on-the-floor disco, funky strings, bass grooves.",
  },
  {
    id: "gothic",
    name: "Gothic romantic",
    family: "classical",
    blurb:
      "Velvet shadow and soaring drama: sweeping cloaks, deep arches and haunting spirals.",
    tempo: { min: 56, max: 96 },
    meter: 3,
    feel: "sustained",
    accent: "phrase",
    phrases: [
      "expr.phrase.gothic-waltz",
      "expr.phrase.gothic-waltz.mirror",
      "expr.phrase.melt",
      "expr.phrase.noir-shadow",
    ],
    holds: [
      "expr.hold.gothicCloak",
      "expr.hold.wingsBack",
      "expr.hold.prayer",
      "expr.hold.headCradle",
    ],
    carriage: [
      "expr.carriage.cambre-back",
      "expr.carriage.gaze-down",
      "expr.carriage.forward-bow",
    ],
    freeLeg: [
      "leg.free.penche",
      "leg.free.arabesque",
      "leg.free.attitude-back",
    ],
    moves: [
      "move.eagle.arch",
      "move.bauer.low",
      "move.spiral.penche",
      "move.spiral.arabesque-cross",
      "move.slide.spiral",
    ],
    steps: ["ThreeTurn", "Rocker", "Counter", "ChangeOfEdge", "Loop"],
    opening: "expr.hold.gothicCloak",
    ending: "expr.phrase.gothic-waltz",
    fabric: "velvet",
    costume:
      "Deep burgundy or obsidian velvet with dark lace sleeves and dramatic drape.",
    music: "Pipe organ, dark waltzes, cello requiems, symphonic rock.",
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk synth",
    family: "street",
    blurb:
      "Sharp neon geometry: machine-clean angles, low slides, tucked twizzles and sudden holds.",
    tempo: { min: 98, max: 132 },
    meter: 4,
    feel: "percussive",
    accent: "downbeat",
    phrases: [
      "expr.phrase.cyber-pulse",
      "expr.phrase.tutting",
      "expr.phrase.pop",
      "expr.phrase.park-freestyle",
    ],
    holds: [
      "expr.hold.cyberAngle",
      "expr.hold.crossChest",
      "expr.hold.lowGlide",
      "expr.hold.tArms",
    ],
    carriage: [
      "expr.carriage.gaze-down",
      "expr.carriage.forward-bow",
      "expr.carriage.contraction",
    ],
    freeLeg: ["leg.free.tuck", "leg.free.flexed-foot", "leg.free.fan"],
    moves: [
      "move.slide.hip",
      "move.twizzle.cannonball",
      "move.slide.figure-four",
      "step.drop-and-pop",
      "move.hydroblade",
    ],
    steps: ["Twizzle", "Choctaw", "Bracket", "Counter"],
    opening: "expr.hold.cyberAngle",
    ending: "expr.phrase.cyber-pulse",
    fabric: "lycra",
    costume:
      "Matte black technical cut with electric cyan or magenta edge piping.",
    music: "Synthwave, dark electro, breakbeat, industrial pulse.",
  },
  {
    id: "baroque",
    name: "Baroque court",
    family: "classical",
    blurb:
      "Ornate minuet poise: scrolled wrists, crisp symmetry, courtly bows and clean turns.",
    tempo: { min: 72, max: 118 },
    meter: 3,
    feel: "sustained",
    accent: "phrase",
    phrases: [
      "expr.phrase.baroque-court",
      "expr.phrase.baroque-court.mirror",
      "expr.phrase.port-de-bras-1",
      "expr.phrase.reverence",
    ],
    holds: [
      "expr.hold.baroqueScroll",
      "expr.hold.fourthEnHaut",
      "expr.hold.demiSeconde",
      "expr.hold.second",
    ],
    carriage: [
      "expr.carriage.epaulement",
      "expr.carriage.proud",
      "expr.carriage.cambre-side",
    ],
    freeLeg: ["leg.free.coupe", "leg.free.passe", "leg.free.attitude-back"],
    moves: [
      "move.spiral.arabesque-cross",
      "move.spread-eagle.outside",
      "move.pivot.sit",
      "jump.mazurka",
    ],
    steps: ["ThreeTurn", "Bracket", "Rocker", "Counter", "Mohawk"],
    opening: "expr.phrase.baroque-court",
    ending: "expr.phrase.reverence",
    fabric: "satin",
    costume:
      "Ivory and brocade gold with structured bodice and scrolled embroidery.",
    music: "Vivaldi, Handel, Purcell, harpsichord concertos.",
  },
  {
    id: "parkour",
    name: "Ice parkour",
    family: "street",
    blurb:
      "Full-throttle acrobatic lines: speed bursts, arabian flips, low vaults and long slides.",
    tempo: { min: 118, max: 162 },
    meter: 4,
    feel: "sharp",
    accent: "syncopated",
    phrases: [
      "expr.phrase.parkour-pump",
      "expr.phrase.park-freestyle",
      "expr.phrase.wushu-flow",
    ],
    holds: ["expr.hold.lowGlide", "expr.hold.sweepBack", "expr.hold.bowDraw"],
    carriage: ["expr.carriage.forward-bow", "expr.carriage.release"],
    freeLeg: ["leg.free.tuck", "leg.free.kick-back", "leg.free.flexed-foot"],
    moves: [
      "step.running-edge",
      "step.skater-stride-seq",
      "jump.arabian",
      "jump.butterfly-twist",
      "move.cartwheel",
      "move.superman-slide",
    ],
    steps: ["Twizzle", "Choctaw", "Crossover", "Bracket"],
    opening: "expr.phrase.parkour-pump",
    ending: "expr.hold.lowGlide",
    fabric: "lycra",
    costume:
      "Streamlined charcoal activewear with bright high-visibility utility straps.",
    music: "Drum and bass, high-energy rock, percussive breaks.",
  },
  {
    id: "showtime",
    name: "Classic showtime",
    family: "theatre",
    blurb:
      "Golden-age gala dazzle: heel clicks, kick-ball-changes, knee spins and beaming star jumps.",
    tempo: { min: 106, max: 152 },
    meter: 4,
    feel: "bouncy",
    accent: "downbeat",
    phrases: [
      "expr.phrase.showtime-finale",
      "expr.phrase.broadway-sell",
      "expr.phrase.jazz-hands",
      "expr.phrase.circle-up",
    ],
    holds: [
      "expr.hold.openCrown",
      "expr.hold.vArms",
      "expr.hold.oneHandHip",
      "expr.hold.tArms",
    ],
    carriage: [
      "expr.carriage.proud",
      "expr.carriage.release",
      "expr.carriage.cambre-back",
    ],
    freeLeg: [
      "leg.free.kick-back",
      "leg.free.attitude-front",
      "leg.free.arabesque",
    ],
    moves: [
      "jump.heel-click",
      "jump.star-jump",
      "move.knee-spin",
      "step.kick-ball-change",
      "move.slide.split",
    ],
    steps: ["Twizzle", "ThreeTurn", "Crossover"],
    opening: "expr.phrase.salute",
    ending: "expr.phrase.showtime-finale",
    fabric: "satin",
    costume:
      "Old-Hollywood ivory, emerald or sapphire with sparkling bias-cut skirt.",
    music: "Swing orchestra, movie-musical overtures, brass fanfare.",
  },
  {
    id: "celtic",
    name: "Highland reel",
    family: "folk",
    blurb:
      "Joyful brisk footwork with ribbon-bright overhead arms, crisp hops and soaring leaps.",
    tempo: { min: 112, max: 154 },
    meter: 2,
    feel: "bouncy",
    accent: "downbeat",
    phrases: [
      "expr.phrase.highland-reel",
      "expr.phrase.irish-still",
      "expr.phrase.circle-up",
    ],
    holds: [
      "expr.hold.openCrown",
      "expr.hold.handsOnHips",
      "expr.hold.oneHandHip",
      "expr.hold.vArms",
    ],
    carriage: ["expr.carriage.proud", "expr.carriage.epaulement"],
    freeLeg: [
      "leg.free.crossed-behind",
      "leg.free.passe",
      "leg.free.kick-back",
    ],
    moves: [
      "step.ribbon-turn",
      "step.shuffle",
      "step.toe-run",
      "jump.tour-jete",
      "jump.delayed-stag",
    ],
    steps: ["Twizzle", "ThreeTurn", "Mohawk", "Crossover"],
    opening: "expr.hold.handsOnHips",
    ending: "expr.phrase.highland-reel",
    fabric: "velvet",
    costume:
      "Forest green or royal tartan velvet with crisp white and silver lacing.",
    music: "Fiddle reels, tin whistle, driving bodhrán drums.",
  },
];

export function styleById(id: string): DanceStyle | undefined {
  return DANCE_STYLES.find((s) => s.id === id);
}

/** Every clip id a style names, for checking they all exist. */
export function styleClipIds(s: DanceStyle): string[] {
  return [
    ...s.phrases,
    ...s.holds,
    ...s.carriage,
    ...s.freeLeg,
    ...s.moves,
    s.opening,
    s.ending,
  ];
}

/**
 * How well music suits a style, 0..1: its tempo inside the style's range (or a half or double of
 * it, which dancers count in all the time), and its meter. AUTHORED weights.
 */
export function styleFit(
  s: DanceStyle,
  bpm: number,
  beatsPerBar: number,
): number {
  const inRange = (t: number) => t >= s.tempo.min && t <= s.tempo.max;
  const centre = (s.tempo.min + s.tempo.max) / 2,
    half = (s.tempo.max - s.tempo.min) / 2 || 1;
  const near = (t: number) =>
    Math.max(0, 1 - Math.abs(t - centre) / (half * 2));
  const tempo = inRange(bpm)
    ? 1
    : inRange(bpm * 2) || inRange(bpm / 2)
      ? 0.7
      : Math.max(near(bpm), near(bpm * 2), near(bpm / 2)) * 0.6;
  const meter =
    beatsPerBar === s.meter
      ? 1
      : (s.meter === 2 && beatsPerBar === 4) ||
          (s.meter === 4 && beatsPerBar === 2)
        ? 0.85
        : 0.4;
  return Math.round(tempo * meter * 100) / 100;
}

/** Styles ranked for a piece of music, best first. */
export function suggestStyles(
  bpm: number,
  beatsPerBar: number,
): { style: DanceStyle; fit: number }[] {
  return DANCE_STYLES.map((style) => ({
    style,
    fit: styleFit(style, bpm, beatsPerBar),
  })).sort((a, b) => b.fit - a.fit);
}

export interface ChoreoCue {
  /** Bar index from the program's start, and the beat within it. */
  bar: number;
  beat: number;
  /** Seconds from the program's start. */
  at: number;
  clip: string;
  /** What the clip drives: the arms and carriage, the free leg, or a whole move in the field. */
  layer: "arms" | "leg" | "move";
  /** Seconds it plays before the next cue on its layer. */
  seconds: number;
}

/**
 * A style over a program's bars: the opening on the first bar, then arm phrases and holds by the
 * style's feel (fluid and sustained styles hold longer and phrase in fours; sharp and percussive
 * ones change every bar), a free-leg line and a move in the field at the end of each phrase, and
 * the ending on the last bar. Deterministic in its seed; the same music and style lay the same.
 */
export function choreograph(
  style: DanceStyle,
  music: { bpm: number; beatsPerBar: number; offset?: number; bars: number },
  seed = 1,
): ChoreoCue[] {
  const beat = 60 / music.bpm,
    bar = beat * music.beatsPerBar,
    off = music.offset ?? 0;
  let x = (seed * 2654435761) >>> 0;
  const rand = (n: number) => {
    x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
    x = (x ^ (x >>> 13)) >>> 0;
    return x % n;
  };
  const pick = (list: readonly string[]) => list[rand(list.length)];
  const span = style.feel === "fluid" || style.feel === "sustained" ? 2 : 1;
  const phraseBars =
    style.feel === "fluid" || style.feel === "sustained" ? 4 : 2;
  const out: ChoreoCue[] = [];
  const cue = (
    b: number,
    beatIn: number,
    clip: string,
    layer: ChoreoCue["layer"],
    bars: number,
  ) =>
    out.push({
      bar: b,
      beat: beatIn,
      at: off + b * bar + beatIn * beat,
      clip,
      layer,
      seconds: bars * bar,
    });
  if (music.bars < 1) return out;
  cue(0, 0, style.opening, "arms", 1);
  for (let b = 1; b < music.bars - 1; b += span) {
    const endOfPhrase =
      (b + span) % phraseBars === 0 || b + span >= music.bars - 1;
    // Syncopated and offbeat styles come in on the "and"; the rest on the downbeat.
    const beatIn =
      style.accent === "offbeat" ||
      (style.accent === "syncopated" && rand(2) === 0)
        ? 0.5
        : 0;
    const usePhrase = style.feel === "sustained" ? rand(3) > 0 : rand(2) === 0;
    cue(
      b,
      beatIn,
      usePhrase
        ? pick(style.phrases)
        : pick([...style.holds, ...style.carriage]),
      "arms",
      Math.min(span, music.bars - 1 - b),
    );
    if (endOfPhrase) {
      cue(b, music.beatsPerBar - 1, pick(style.freeLeg), "leg", 1);
      if (rand(2) === 0)
        cue(b + Math.max(0, span - 1), 0, pick(style.moves), "move", 1);
    }
  }
  if (music.bars > 1) cue(music.bars - 1, 0, style.ending, "arms", 1);
  return out.sort((a, b) => a.at - b.at);
}

/** A clip the style's cues name, resolved against a library; undefined if the library lacks it. */
export function resolve(
  cue: ChoreoCue,
  library: ReadonlyMap<string, Clip>,
): Clip | undefined {
  return library.get(cue.clip);
}
