// tools/ice-lab/showcase/scenarios.ts — pure, deterministic presentation scenarios.
//
// Zero DOM, zero globals, erasable TypeScript only. Every scenario drives the
// real 120 Hz solver (`sim/solver.ts`), feeds `game/elementstats.ts` for live
// broadcast cards, and reads ISU values from `data/` via `sim/score.ts` and
// `sim/spinLevel.ts`. Presentation never alters the physics.

import { PRESETS, SIM_DT, SIM_HZ } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { IceGrid } from "../sim/ice.ts";
import { supportSignal } from "../sim/support.ts";
import {
  EDGE, FALL, MOVE, MOVE_NAME, REGIME, REGIME_NAME, NEUTRAL_INPUT,
  codeSide, codeToString,
} from "../sim/types.ts";
import type { EdgeEvent, SkaterState, SkatingInput } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { scoreJump } from "../sim/score.ts";
import type { JumpScore, ScoreTables } from "../sim/score.ts";
import { SpinLevelTracker, scoreSpinLevel } from "../sim/spinLevel.ts";
import type { SpinFeatureThresholds, SpinLevelResult } from "../sim/spinLevel.ts";
import { ElementRecorder } from "../game/elementstats.ts";
import type { ElementCard } from "../game/elementstats.ts";
import { setupParams } from "../game/setups.ts";
import type { Setup } from "../game/setups.ts";
import { resolveRinkCollision } from "../game/rink.ts";
import { safeLean } from "../game/steady.ts";

export type ScenarioId = "carve" | "jump" | "spin" | "free";
export type ShowcaseMode = "demo" | "play";

export interface ScriptSegment {
  seconds: number;
  input: Partial<SkatingInput>;
  caption: string;
}

export interface ShowcaseScenario {
  id: ScenarioId;
  title: string;
  subtitle: string;
  playHint: string;
  defaultMode: ShowcaseMode;
  startSpeed: number;
  demoPreset: keyof typeof PRESETS;
  demoModes: Partial<Params>;
  playSetup: Setup;
  playStartSpeed: number;
  script: readonly ScriptSegment[];
}

export interface TraceSample {
  x: number;
  y: number;
  contact: boolean;
  edge: number;
  skid: boolean;
}

export interface ShowcaseTelemetry {
  scenario: ScenarioId;
  mode: ShowcaseMode;
  tick: number;
  seconds: number;
  caption: string;
  edgeCode: string;
  edgeClass: "outside" | "inside" | "flat" | "skid" | "air";
  moveLabel: string;
  regimeLabel: string;
  speedMs: number;
  speedKmh: number;
  leanDeg: number;
  eqLeanDeg: number;
  safeLeanShare: number;
  leanShare: number;
  spinRps: number;
  inertia: number | null;
  leftLoadPct: number;
  rightLoadPct: number;
  fallen: boolean;
  demoDone: boolean;
  card: ElementCard | null;
  scoreBadge: string;
}

const T = (ticks: number): number => ticks / SIM_HZ;
const RAD2DEG = 180 / Math.PI;
const TAU = 2 * Math.PI;
const MAX_TRAIL = 1600;

function toeLoopWoundScript(): ScriptSegment[] {
  const edge: Partial<SkatingInput> = { lean: -0.25, weight: 1 };
  const load: Partial<SkatingInput> = { ...edge, knee: 0.95, carriage: 1 };
  return [
    { seconds: T(180), input: edge, caption: "Gliding backward on a right back outside edge (RBO) — setting the entry curve." },
    { seconds: T(6), input: load, caption: "Compressing knee and opening arms to store takeoff impulse." },
    { seconds: T(6), input: { ...load, windup: 1 }, caption: "Pre-takeoff wind-up against the rotation direction." },
    { seconds: T(22), input: load, caption: "Deep knee load held on the entry edge — no jump button involved." },
    { seconds: T(1), input: { ...load, toe: true }, caption: "Left toe pick strikes the ice." },
    { seconds: T(1), input: load, caption: "Vaulting off the toe pick." },
    { seconds: T(1), input: { ...edge, knee: 0, carriage: 1 }, caption: "Knee release IS takeoff — height, air time and angular momentum are now fixed." },
    { seconds: T(2), input: { ...edge, knee: 0 }, caption: "Arms draw in — lowering moment of inertia to accelerate rotation." },
    { seconds: T(260), input: { ...edge, knee: 0.8 }, caption: "Tight air tuck, then knee bends to absorb the back outside landing." },
  ];
}

export const SCENARIOS: readonly ShowcaseScenario[] = [
  {
    id: "carve",
    title: "Carve & Trace",
    subtitle: "Outside & inside arcs",
    playHint: "Hold A / D (or Left / Right buttons) to lean into an edge; tap Space to push.",
    defaultMode: "demo",
    startSpeed: 5.0,
    demoPreset: "responsive",
    demoModes: { jumpMode: 0, movesMode: 0, iceGridMode: 1 },
    playSetup: "explorer",
    playStartSpeed: 4.5,
    script: [
      { seconds: 4.5, input: { lean: 0.3, weight: 1 }, caption: "Leaning right on the right foot — carving a clean Right Forward Outside (RFO) arc." },
      { seconds: 4.5, input: { lean: -0.3, weight: 0 }, caption: "Shifting weight to the left foot — carving the mirror Left Forward Outside (LFO) lobe." },
      { seconds: 3.0, input: { lean: 0.28, weight: 1 }, caption: "Returning onto RFO — every line stays etched permanently into the ice sheet." },
    ],
  },
  {
    id: "jump",
    title: "Triple Toe Loop",
    subtitle: "No-jump-button takeoff",
    playHint: "Build speed with Space, carve a curve, hold Shift (Load) ~0.3 s, then release to leave the ice.",
    defaultMode: "demo",
    startSpeed: -5.0,
    demoPreset: "responsive",
    demoModes: { jumpMode: 2, movesMode: 0, iceGridMode: 1 },
    playSetup: "explorer",
    playStartSpeed: 4.5,
    script: toeLoopWoundScript(),
  },
  {
    id: "spin",
    title: "Spin & Inertia",
    subtitle: "Pull in to accelerate",
    playHint: "Build speed with Space, lean onto an edge, then hold Y (or Spin) to enter a spin. Hold Shift for sit.",
    defaultMode: "demo",
    startSpeed: 5.5,
    demoPreset: "responsive",
    demoModes: { movesMode: 1, jumpMode: 0, iceGridMode: 1 },
    playSetup: "explorer",
    playStartSpeed: 5.0,
    script: [
      { seconds: 2.0, input: { weight: 0, lean: 0.3, knee: 0.45 }, caption: "Carving a left forward outside curve to build entry angular momentum." },
      { seconds: 1.5, input: { weight: 0, lean: 0, knee: 0.35, carriage: 1, spin: true }, caption: "Spin entry with arms wide — high moment of inertia keeps rotation slow." },
      { seconds: 2.5, input: { weight: 0, lean: 0, knee: 0.35, carriage: 0, spin: true }, caption: "Arms pull in — moment of inertia drops and rotation speed climbs emergently." },
      { seconds: 1.6, input: { weight: 0, lean: 0, knee: 0.85, carriage: 0, spin: true }, caption: "Dropping the hip into a sit spin while maintaining centering." },
      { seconds: 1.4, input: { weight: 0, lean: 0.15, knee: 0.25, spin: false }, caption: "Checking out of the spin onto a clean exit glide." },
    ],
  },
  {
    id: "free",
    title: "Free Skate",
    subtitle: "Open ice sandbox",
    playHint: "You have the blades: A/D lean, Space push, Shift load→jump, Y spin, B turn. Switch to Simulation for manual two-blade control.",
    defaultMode: "play",
    startSpeed: 4.5,
    demoPreset: "responsive",
    demoModes: { movesMode: 1, jumpMode: 2, iceGridMode: 1 },
    playSetup: "explorer",
    playStartSpeed: 4.5,
    script: [
      { seconds: 4.0, input: { lean: 0.28, weight: 1 }, caption: "Gliding on a right forward outside curve." },
      { seconds: 4.0, input: { lean: -0.28, weight: 0 }, caption: "Transitioning onto a left forward outside curve." },
    ],
  },
];

export function scenarioById(id: string): ShowcaseScenario {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}

export class ShowcaseRunner {
  scenario: ShowcaseScenario;
  mode: ShowcaseMode;
  playSetup: Setup;
  params: Params;
  state: SkaterState;
  ice: IceGrid;
  trails: [TraceSample[], TraceSample[]];
  readonly recorder: ElementRecorder;
  readonly spinTracker: SpinLevelTracker;
  latestCard: ElementCard | null;
  latestScoreBadge: string;
  latestJumpScore: JumpScore | null;
  latestSpinLevel: SpinLevelResult | null;
  demoDone: boolean;
  caption: string;
  private tables: ScoreTables | null;
  private spinThresholds: SpinFeatureThresholds | null;
  private scriptTicks: number;
  private demoTick: number;
  private wasSpinning: boolean;
  private lastScoredTick: number;

  constructor(initial: ScenarioId = "carve") {
    this.scenario = scenarioById(initial);
    this.mode = this.scenario.defaultMode;
    this.playSetup = this.scenario.playSetup;
    // A placeholder until reset() sizes it to the scenario's params; IceGrid needs the rink's size.
    this.ice = new IceGrid(PRESETS.responsive.rinkHalfLength, PRESETS.responsive.rinkHalfWidth);
    this.recorder = new ElementRecorder();
    this.spinTracker = new SpinLevelTracker();
    this.tables = null;
    this.spinThresholds = null;
    this.latestCard = null;
    this.latestScoreBadge = "";
    this.latestJumpScore = null;
    this.latestSpinLevel = null;
    this.demoDone = false;
    this.caption = "";
    this.scriptTicks = 0;
    this.demoTick = 0;
    this.wasSpinning = false;
    this.lastScoredTick = -1;
    this.trails = [[], []];
    this.params = this.buildParams();
    this.state = createState(this.params, this.startSpeed());
    this.reset(initial, this.scenario.defaultMode);
  }

  setScoring(tables: ScoreTables | null, spinThresholds: SpinFeatureThresholds | null): void {
    this.tables = tables;
    this.spinThresholds = spinThresholds;
  }

  setPlaySetup(setup: Setup): void {
    this.playSetup = setup;
    if (this.mode === "play") this.reset(this.scenario.id, "play");
  }

  reset(id: ScenarioId = this.scenario.id, mode?: ShowcaseMode): void {
    this.scenario = scenarioById(id);
    this.mode = mode ?? this.scenario.defaultMode;
    this.params = this.buildParams();
    this.ice = new IceGrid(this.params.rinkHalfLength, this.params.rinkHalfWidth);
    this.state = createState(this.params, this.startSpeed(), 0);
    // Place the skater cleanly inside the rink (centre ice is (0, 18), heading +x)
    // and shift both initial blade contacts with pos so tick 0->1 never draws a jump line.
    let startX = -6;
    let startY = 18;
    if (this.mode === "demo") {
      if (this.scenario.id === "jump") {
        startX = 6;
        startY = 18;
      } else if (this.scenario.id === "spin") {
        startX = -4;
        startY = 14;
      } else {
        startX = -2;
        startY = 12;
      }
    }
    this.state.pos.x = startX;
    this.state.pos.y = startY;
    this.state.blade[0].contact.x = startX;
    this.state.blade[0].contact.y = startY;
    this.state.blade[1].contact.x = startX;
    this.state.blade[1].contact.y = startY;
    this.trails = [[], []];
    this.recorder.reset();
    this.spinTracker.reset();
    this.latestCard = null;
    this.latestScoreBadge = "";
    this.latestJumpScore = null;
    this.latestSpinLevel = null;
    this.demoDone = false;
    this.demoTick = 0;
    this.wasSpinning = false;
    this.lastScoredTick = -1;
    this.scriptTicks = this.scenario.script.reduce((acc, seg) => acc + Math.round(seg.seconds * SIM_HZ), 0);
    this.caption = this.mode === "demo"
      ? (this.scenario.script[0]?.caption ?? this.scenario.playHint)
      : this.scenario.playHint;
  }

  private buildParams(): Params {
    if (this.mode === "demo") {
      return { ...PRESETS[this.scenario.demoPreset], ...this.scenario.demoModes };
    }
    return setupParams(this.playSetup, 0.78);
  }

  private startSpeed(): number {
    return this.mode === "demo" ? this.scenario.startSpeed : this.scenario.playStartSpeed;
  }

  private demoInputAt(tick: number): { input: SkatingInput; caption: string; done: boolean } {
    let cursor = 0;
    for (const seg of this.scenario.script) {
      const n = Math.round(seg.seconds * SIM_HZ);
      if (tick < cursor + n) {
        return { input: { ...NEUTRAL_INPUT, ...seg.input }, caption: seg.caption, done: false };
      }
      cursor += n;
    }
    return {
      input: { ...NEUTRAL_INPUT },
      caption: `${this.scenario.title} complete — click "Take Control" to skate it yourself, or Replay.`,
      done: true,
    };
  }

  /** Advance one deterministic 120 Hz tick. Returns events emitted on this tick. */
  stepTick(liveInput?: SkatingInput): { events: EdgeEvent[]; input: SkatingInput; card: ElementCard | null; boardHit: boolean } {
    const events: EdgeEvent[] = [];
    let input: SkatingInput;
    if (this.mode === "demo") {
      const scripted = this.demoInputAt(this.demoTick);
      input = scripted.input;
      this.caption = scripted.caption;
      this.demoDone = scripted.done;
      if (this.demoDone) {
        return { events, input, card: null, boardHit: false };
      }
      this.demoTick++;
    } else {
      input = liveInput ?? { ...NEUTRAL_INPUT };
      this.caption = this.state.fallen
        ? "Down on the ice — tap Space (or A) to stand up."
        : this.scenario.playHint;
    }

    step(this.state, input, this.params, SIM_DT, events, this.ice);
    let boardHit = false;
    if (this.mode === "play") {
      // As game/main.ts does: the boards answer through events and the state, not a return value.
      const wasUp = !this.state.fallen;
      resolveRinkCollision(this.state, events, this.params);
      boardHit = wasUp && this.state.fallReason === FALL.Collision;
    }

    // Track spin level while spinning.
    const spinning = this.state.move === MOVE.Spin;
    if (spinning) {
      if (!this.wasSpinning) this.spinTracker.reset();
      this.spinTracker.sample(this.state.spin);
    } else if (this.wasSpinning) {
      const segs = this.spinTracker.finish();
      if (this.spinThresholds && segs.length > 0) {
        this.latestSpinLevel = scoreSpinLevel(
          segs,
          this.spinThresholds,
          this.spinTracker.footChanges,
          this.spinTracker.variations,
        );
      }
    }
    this.wasSpinning = spinning;

    // Feed ElementRecorder for real broadcast cards.
    const g = supportSignal(this.state);
    const card = this.recorder.sample(this.state, events, g, SIM_DT);
    if (card) {
      this.latestCard = card;
      this.latestScoreBadge = "";
      if (card.kind === "jump" && this.tables && this.state.landed.tick !== this.lastScoredTick) {
        this.lastScoredTick = this.state.landed.tick;
        const js = scoreJump(this.tables, this.state.landed);
        this.latestJumpScore = js;
        if (js) {
          const sign = js.goe >= 0 ? "+" : "";
          this.latestScoreBadge = `${js.score.toFixed(2)} pts (BV ${js.baseValue.toFixed(2)} ${sign}${js.goe.toFixed(2)})`;
        }
      } else if (card.kind === "spin" && this.latestSpinLevel) {
        const lvl = this.latestSpinLevel.level;
        this.latestScoreBadge = lvl > 0 ? `ISU Level ${lvl}` : "ISU Level B";
      }
    }

    // Record persistent blade traces every 2 ticks (~60 Hz) to stay light and crisp.
    if (this.state.tick % 2 === 0) {
      for (let i = 0; i < 2; i++) {
        const b = this.state.blade[i];
        const buf = this.trails[i];
        buf.push({
          x: b.contact.x,
          y: b.contact.y,
          contact: b.inContact,
          edge: codeSide(b.code),
          skid: b.regime === REGIME.Skid,
        });
        if (buf.length > MAX_TRAIL) buf.shift();
      }
    }

    return { events, input, card, boardHit };
  }

  /** Run the entire scripted demo to completion (handy for headless tests). */
  runDemoToEnd(): { ticks: number; cards: ElementCard[] } {
    const maxTicks = this.scriptTicks + 1;
    let ticks = 0;
    while (!this.demoDone && ticks < maxTicks) {
      this.stepTick();
      ticks++;
    }
    return { ticks, cards: [...this.recorder.cards] };
  }

  telemetry(): ShowcaseTelemetry {
    const s = this.state;
    const p = this.params;
    const speedMs = Math.hypot(s.vel.x, s.vel.y);
    const b = s.blade[s.supportFoot];
    const inAir = s.jump.phase === JUMP_PHASE.Air;
    const edgeCode = inAir ? "AIR" : codeToString(b.code);
    const side = codeSide(b.code);
    const edgeClass: ShowcaseTelemetry["edgeClass"] = inAir
      ? "air"
      : b.regime === REGIME.Skid
        ? "skid"
        : side === EDGE.Outside
          ? "outside"
          : side === EDGE.Inside
            ? "inside"
            : "flat";
    const moveLabel = inAir
      ? "Airborne Jump"
      : s.jump.phase === JUMP_PHASE.Load
        ? "Jump Load"
        : s.move !== MOVE.None
          ? (MOVE_NAME[s.move] || "Move")
          : s.fallen
            ? "Fallen"
            : s.strokeTime > 0
              ? (s.crossover ? "Crossover" : "Stroke")
              : "Glide";
    const spinRps = inAir
      ? Math.abs(s.jump.angMomentum / Math.max(s.jump.inertia, 1e-6)) / TAU
      : s.move === MOVE.Spin
        ? Math.abs(s.spin.omega) / TAU
        : Math.abs(s.yawRate) / TAU;
    const inertia = inAir
      ? s.jump.inertia
      : s.move === MOVE.Spin
        ? s.spin.inertia
        : null;
    const totalLoad = s.blade[0].weight + s.blade[1].weight;
    const leftLoadPct = totalLoad > 1e-4 ? Math.round((s.blade[0].weight / totalLoad) * 100) : 0;
    const rightLoadPct = totalLoad > 1e-4 ? 100 - leftLoadPct : 0;
    return {
      scenario: this.scenario.id,
      mode: this.mode,
      tick: s.tick,
      seconds: s.tick * SIM_DT,
      caption: this.caption,
      edgeCode,
      edgeClass,
      moveLabel,
      regimeLabel: inAir ? "AIRBORNE" : (REGIME_NAME[b.regime] ?? "GLIDE"),
      speedMs,
      speedKmh: speedMs * 3.6,
      leanDeg: s.lean * RAD2DEG,
      eqLeanDeg: s.leanEq * RAD2DEG,
      safeLeanShare: Math.min(1, safeLean(s, p)),
      leanShare: Math.max(-1, Math.min(1, s.lean / Math.max(p.maxLean, 1e-3))),
      spinRps,
      inertia,
      leftLoadPct,
      rightLoadPct,
      fallen: s.fallen,
      demoDone: this.demoDone,
      card: this.latestCard,
      scoreBadge: this.latestScoreBadge,
    };
  }
}
