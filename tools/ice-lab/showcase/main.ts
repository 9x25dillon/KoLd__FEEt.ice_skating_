// tools/ice-lab/showcase/main.ts — browser controller for the one-click showcase.
//
// Starts running live 120 Hz physics immediately on load. Supports mouse/touch
// hold buttons, keyboard, and standard USB/Xbox gamepads without any install.

import { SIM_DT } from "../sim/params.ts";
import { EDGE } from "../sim/types.ts";
import { loadTables } from "../sim/score.ts";
import { loadSpinFeatureThresholds } from "../sim/spinLevel.ts";
import { Pad } from "../app/pad.ts";
import type { Controls } from "../app/pad.ts";
import { EdgeAudio } from "../app/audio.ts";
import { Camera } from "../app/camera.ts";
import { newSchemeState } from "../app/schemes.ts";
import { SkateScene } from "../game/scene.ts";
import { setupInput } from "../game/setups.ts";
import { defaultControllerProfile } from "../game/full-controls.ts";
import type { GameControlState } from "../game/full-controls.ts";
import { SteadyHand, steadyDefault, steadyStrength } from "../game/steady.ts";
import { ShowcaseRunner } from "./scenarios.ts";
import type { ScenarioId, TraceSample } from "./scenarios.ts";

const el = (id: string): HTMLElement => document.getElementById(id)!;
const canvas = el("rink") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

const runner = new ShowcaseRunner("carve");
const scene = new SkateScene();
const overviewCam = new Camera();
const pad = new Pad();
const audio = new EdgeAudio();
const profile = defaultControllerProfile();

let ctrlState: GameControlState = newSchemeState();
let steady = new SteadyHand(steadyStrength(steadyDefault(runner.playSetup)));
let playbackRate = 1;
let soundOn = false;
let lastCardId = -1;
let accum = 0;
let lastTime = performance.now();

// Virtual hold buttons for one-click mouse / trackpad / touch play.
const held = { left: false, right: false, push: false, load: false, spin: false, turn: false };

// Load real ISU scoring tables beside the page (data/).
let loadedTables: ReturnType<typeof loadTables> | null = null;
let loadedSpin: ReturnType<typeof loadSpinFeatureThresholds> | null = null;
void Promise.all([
  fetch("../data/scale-of-values.csv").then((r) => (r.ok ? r.text() : Promise.reject(r.status))),
  fetch("../data/calls-and-deductions.csv").then((r) => (r.ok ? r.text() : Promise.reject(r.status))),
]).then(([sov, calls]) => {
  loadedTables = loadTables(sov, calls);
  runner.setScoring(loadedTables, loadedSpin);
}).catch(() => { /* Runs cleanly without scoring tables on offline file hosts. */ });

void fetch("../data/spin-features.json")
  .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
  .then((json) => {
    loadedSpin = loadSpinFeatureThresholds(json);
    runner.setScoring(loadedTables, loadedSpin);
  }).catch(() => { /* Spin level stays optional. */ });

function syncButtons(): void {
  document.querySelectorAll<HTMLButtonElement>(".scenario-tab").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.scenario === runner.scenario.id));
  });
  const isDemo = runner.mode === "demo";
  el("demo-controls").hidden = !isDemo;
  el("play-controls").hidden = isDemo;
  el("mode-badge").textContent = isDemo ? "LIVE PHYSICS DEMO" : "YOU HAVE THE BLADES";
  el("caption-dot").classList.toggle("live", !isDemo);
  el("btn-setup").textContent = runner.playSetup === "simulation" ? "Simulation (2-Blade)" : "Blade Explorer";
  el("btn-camera").textContent = scene.overview ? "Rink View" : "Chase Cam";
}

function selectScenario(id: ScenarioId, mode?: "demo" | "play"): void {
  runner.reset(id, mode);
  ctrlState = newSchemeState();
  steady = new SteadyHand(steadyStrength(steadyDefault(runner.playSetup)));
  scene.reset(runner.state);
  lastCardId = -1;
  el("element-card").hidden = true;
  accum = 0;
  syncButtons();
}

function toggleSound(): void {
  soundOn = !soundOn;
  if (soundOn) audio.unlock();
  const btn = el("btn-sound");
  btn.setAttribute("aria-pressed", String(soundOn));
  btn.textContent = soundOn ? "Sound On" : "Sound Off";
}

function mergeVirtualControls(base: Controls): Controls {
  const vx = (held.right ? 1 : 0) - (held.left ? 1 : 0);
  if (vx === 0 && !held.push && !held.load && !held.spin && !held.turn) return base;
  return {
    ...base,
    kx: vx !== 0 ? vx : base.kx,
    kPrimaryX: vx !== 0 ? vx : base.kPrimaryX,
    kAltX: vx !== 0 ? vx : base.kAltX,
    push: base.push || held.push,
    knee: held.load ? Math.max(base.knee, 0.95) : base.knee,
    spin: base.spin || held.spin,
    turn: base.turn || held.turn,
  };
}

function drawColoredTraces(w: number, h: number): void {
  const scale = scene.overview
    ? Math.max(5, Math.min(w / 67, h / 45))
    : Math.min(94, Math.max(48, h / 9)) * scene.zoom;
  const cam = scene.overview ? overviewCam : scene.camera;
  if (scene.overview) {
    overviewCam.cx = 0;
    overviewCam.cy = 18;
    overviewCam.zoom = scale / 26;
  } else {
    cam.zoom = scale / 26;
  }
  const matrix = cam.groundMatrix(w, h);
  ctx.save();
  ctx.transform(...matrix);
  ctx.lineCap = "round";
  ctx.lineWidth = scene.overview ? 0.14 : 0.055;

  const drawBlade = (samples: readonly TraceSample[]): void => {
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i];
      if (!a.contact || !b.contact) continue;
      ctx.strokeStyle = b.skid
        ? "rgba(255, 201, 74, 0.9)"
        : b.edge === EDGE.Outside
          ? "rgba(90, 169, 255, 0.85)"
          : b.edge === EDGE.Inside
            ? "rgba(255, 107, 138, 0.85)"
            : "rgba(184, 205, 224, 0.45)";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  };
  drawBlade(runner.trails[0]);
  drawBlade(runner.trails[1]);
  ctx.restore();
}

function updateHud(): void {
  const t = runner.telemetry();
  el("stage-caption").textContent = t.caption;
  const edgeEl = el("hud-edge");
  edgeEl.textContent = t.edgeCode;
  edgeEl.dataset.edge = t.edgeClass;
  el("hud-move").textContent = t.moveLabel;
  el("hud-regime").textContent = t.regimeLabel;
  el("hud-speed").textContent = `${t.speedKmh.toFixed(1)} km/h`;
  el("hud-speed-ms").textContent = `${t.speedMs.toFixed(2)} m/s`;
  el("hud-lean").textContent = `${t.leanDeg >= 0 ? "+" : ""}${t.leanDeg.toFixed(1)}°`;
  el("hud-eq").textContent = `eq ${t.eqLeanDeg >= 0 ? "+" : ""}${t.eqLeanDeg.toFixed(1)}°`;
  el("hud-spin").textContent = t.spinRps.toFixed(2);
  el("hud-inertia").textContent = t.inertia !== null ? t.inertia.toFixed(2) : "—";
  el("hud-load").textContent = `L ${t.leftLoadPct}% · R ${t.rightLoadPct}%`;

  const safeW = Math.max(8, Math.min(100, t.safeLeanShare * 100));
  const safeBand = el("hud-safe-band");
  safeBand.style.left = `${(100 - safeW) / 2}%`;
  safeBand.style.width = `${safeW}%`;
  const pinPct = 50 - t.leanShare * 50;
  el("hud-lean-pin").style.left = `${Math.max(2, Math.min(98, pinPct))}%`;
  const leanDiff = Math.abs(t.leanDeg - t.eqLeanDeg);
  el("hud-balance-note").textContent = t.fallen
    ? "Fallen"
    : t.edgeClass === "air"
      ? "Airborne"
      : leanDiff < 4
        ? "Locked in"
        : leanDiff < 12
          ? "Carving"
          : "Pushing limit";

  if (t.card && t.card.id !== lastCardId) {
    lastCardId = t.card.id;
    const cardEl = el("element-card");
    cardEl.hidden = false;
    el("card-name").textContent = t.card.name;
    const callEl = el("card-call");
    callEl.textContent = t.card.call || "RECORDED";
    callEl.dataset.rough = String(/FALL|STEP OUT|TWO-FOOT/i.test(t.card.call));
    const scoreEl = el("card-score");
    if (t.scoreBadge) {
      scoreEl.hidden = false;
      scoreEl.textContent = t.scoreBadge;
    } else {
      scoreEl.hidden = true;
    }
    const rowsEl = el("card-rows");
    rowsEl.replaceChildren();
    for (const [label, value] of t.card.rows.slice(0, 8)) {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      rowsEl.append(dt, dd);
    }
    const tagsEl = el("card-tags");
    tagsEl.replaceChildren();
    for (const tag of t.card.style) {
      const span = document.createElement("span");
      span.textContent = tag;
      tagsEl.append(span);
    }
  }
}

// Wire scenario tabs.
document.querySelectorAll<HTMLButtonElement>(".scenario-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.scenario as ScenarioId;
    selectScenario(id);
  });
});

// Wire demo controls.
el("btn-take-control").addEventListener("click", () => {
  playbackRate = 1;
  document.querySelectorAll<HTMLButtonElement>(".speed-btn").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.rate === "1"));
  });
  selectScenario(runner.scenario.id, "play");
});

el("btn-replay").addEventListener("click", () => {
  selectScenario(runner.scenario.id, "demo");
});

el("btn-watch-demo").addEventListener("click", () => {
  selectScenario(runner.scenario.id === "free" ? "carve" : runner.scenario.id, "demo");
});

document.querySelectorAll<HTMLButtonElement>(".speed-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    playbackRate = Number(btn.dataset.rate ?? "1") || 1;
    document.querySelectorAll<HTMLButtonElement>(".speed-btn").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
  });
});

// Wire play controls.
el("btn-setup").addEventListener("click", () => {
  runner.setPlaySetup(runner.playSetup === "explorer" ? "simulation" : "explorer");
  ctrlState = newSchemeState();
  steady = new SteadyHand(steadyStrength(steadyDefault(runner.playSetup)));
  scene.reset(runner.state);
  syncButtons();
});

el("btn-clear-ice").addEventListener("click", () => {
  selectScenario(runner.scenario.id, "play");
});

el("btn-camera").addEventListener("click", () => {
  scene.overview = !scene.overview;
  syncButtons();
});

el("btn-sound").addEventListener("click", toggleSound);

const aboutDialog = el("about-dialog") as HTMLDialogElement;
el("btn-about").addEventListener("click", () => aboutDialog.showModal());
el("btn-close-about").addEventListener("click", () => aboutDialog.close());

// Wire interactive on-screen hold buttons (mouse + touch).
document.querySelectorAll<HTMLButtonElement>(".hold-btn").forEach((btn) => {
  const act = btn.dataset.act as keyof typeof held;
  const setDown = (down: boolean): void => {
    held[act] = down;
    btn.classList.toggle("active", down);
    if (down && soundOn) audio.unlock();
  };
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    setDown(true);
  });
  btn.addEventListener("pointerup", () => setDown(false));
  btn.addEventListener("pointercancel", () => setDown(false));
});

// Keyboard shortcuts that stay out of dialogs.
window.addEventListener("keydown", (e) => {
  if (aboutDialog.open) return;
  if (soundOn) audio.unlock();
  if (e.key === "v" || e.key === "V") {
    scene.overview = !scene.overview;
    syncButtons();
  } else if (e.key === "r" || e.key === "R") {
    selectScenario(runner.scenario.id, runner.mode);
  } else if (runner.mode === "demo" && (e.key === "a" || e.key === "d" || e.key === "A" || e.key === "D" || e.key === " ")) {
    // Pressing a skating key during a demo smoothly hands over control.
    selectScenario(runner.scenario.id, "play");
  }
});

window.addEventListener("wheel", (e) => {
  if (aboutDialog.open) return;
  scene.zoom = Math.max(0.55, Math.min(1.85, scene.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
}, { passive: true });

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

// Boot immediately into Scenario 01 live physics!
selectScenario("carve", "demo");

function frame(now: number): void {
  const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  if (!aboutDialog.open) {
    const rate = runner.mode === "demo" ? playbackRate : 1;
    accum = Math.min(0.1, accum + rawDt * rate);
    while (accum >= SIM_DT) {
      accum -= SIM_DT;
      let liveInput;
      if (runner.mode === "play") {
        const rawPad = mergeVirtualControls(pad.read());
        const mapped = setupInput(rawPad, runner.state, runner.playSetup, ctrlState, runner.params, profile, 0.78);
        liveInput = steady.apply(mapped.input, runner.state, runner.params);
      }
      const stepRes = runner.stepTick(liveInput);
      scene.update(runner.state, SIM_DT);
      if (soundOn) {
        audio.onTick(stepRes.input, stepRes.events, runner.state);
        if (stepRes.boardHit) audio.crash();
      }
    }
  }

  audio.update(runner.state, runner.params, soundOn && !aboutDialog.open);

  const w = window.innerWidth;
  const h = window.innerHeight;
  scene.draw(ctx, w, h, runner.state, runner.params, runner.trails, false, null);
  drawColoredTraces(w, h);
  updateHud();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
