import { stepClipFrame } from './motion/stepclips.ts';
import { CareerState, Choreography, CAREER_EVENTS, CUSTOM_STYLE, ELEMENTS, MEDALS, seasonEnds, seasonOf } from "./career.ts";
import type { ElementId } from "./career.ts";
import { addElement, canAdd, moveEarlier, planRows, removeAt } from "./programplan.ts";
import { ARM_FOCUS, ArmDrill, armExpression, armParams } from "./armfocus.ts";
import { STYLES, styleParams } from "./styles.ts";
import { leanings, styleShares } from "./journal.ts";
import { seasonTable, standings } from "./rivals.ts";
import { BODY_REGIONS, FallWatch } from "./wear.ts";
import { legsCue } from "./fatigue.ts";
import { overall, xpToRaise } from "../sim/profile.ts";
import { createState, step } from "../sim/solver.ts";
import { SIM_DT } from "../sim/params.ts";
import { Pad } from "../app/pad.ts";
import { MenuInput, navigateMenu } from "./menu.ts";
// The story that remembers (owner, 2026-12-16): history.ts + lore.ts, in words chosen by storyview.ts.
import { eventStory, resultStory, storySoFar } from "./storyview.ts";
import { resultsCard } from "./results.ts";
import { newSchemeState, SCHEME } from "../app/schemes.ts";
import type { GameScheme as Scheme } from "./controls.ts";
import { FULL_SCHEME, ACTIONS, bindingLabel, loadControllerProfile, digStatus } from "./full-controls.ts";
import type { GameControlState } from "./full-controls.ts";
import { Ghost } from "./ghost.ts";
import { MOVE, TURN_KIND, FALL, codeToString } from "../sim/types.ts";
import { JUMP_PHASE, JUMP_CODE } from "../sim/jump.ts";
import { SETUPS, SETUP_KEY, isSetup, setupParams, setupInput } from "./setups.ts";
import type { Setup } from "./setups.ts";
import { GAME_PARAMS, CONTROL_NAMES, gameInput } from "./controls.ts";
import { IceRun } from "./run.ts";
import { SkateScene } from "./scene.ts";
import { SKINS, skinById, skinPreviewSvg } from "./appearance.ts";
import { Practice, LESSONS } from "./practice.ts";
import { CarveFeelDrill, CARVE_DRILL_TITLE, carveDrillResult } from "./carvefeel-drill.ts";
import { parseRouter, loadHistory, pushHistory } from "../app/router.ts";
import type { RouterConfig } from "../app/router.ts";
import { parseTierAssists, assistsFor, isRoutedTier, decide, loadDecisions, pushDecision } from "./tiers.ts";
import type { RoutedTier, TierAssists } from "./tiers.ts";
import { easyParams, EASY_STEADY, EASY_ASSISTANCE, EASY_DESCRIPTION } from "./easy.ts";
import { tierOffer, tierName, loadPlayed, savePlayed } from "./tieroffer.ts";
import { sensoryFeedback } from "./carvefeel.ts";
import { browserStorage } from "./storage.ts";
let carveDrill: CarveFeelDrill | null = null;
/** Saved data, or undefined where the browser blocks it. */
const saves = browserStorage();
/** app/router.ts: finished clean figures (shared with the rig's Figure Eight), and the answers to offers. */
let routerHistory = loadHistory(saves), routerDecisions = loadDecisions(saves);
/** Seconds skated on this machine, for D4's first hour. */
let played = loadPlayed(saves);
import { BeginnerCoach, BEGINNER_PARAMS } from "./beginner.ts";
import { Playground } from "./playground.ts";
import { RookieCourse } from "./rookie.ts";
// The floating rink (owner, 2026-12-16): a tilting sheet to learn to read the ice on.
import { FloatingCourse, floatingParams, FLOATING_BEST_KEY } from "./floating.ts";
import { Tutorial, STAGES, STEPS, tutorialGhost, entryState, entryOnBeat } from "./tutorial.ts";
import { SteadyHand, steadyDefault, steadyStrength, isSteadyLevel } from "./steady.ts";
import type { SteadyLevel } from "./steady.ts";
import { RustGate, JUMP_FAMILIES } from "./training.ts";
import { COURSES, courseSteps, howContext as padContext, elementHow } from "./padcourse.ts";
import type { PadCourse } from "./padcourse.ts";
import type { HowContext } from "./tutorial.ts";
import { collisionAhead, resolveRinkCollision } from "./rink.ts";
import { venueById } from "./venues.ts";
import { AuroraCourse, AURORA_REFERENCE_LIBRARY } from "./aurora.ts";
import type { AuroraReference } from "./aurora.ts";
import { readReferenceFile } from "./aurora-file.ts";
import { MOTION_SETTINGS, isMotionSetting, loadMotionSetting, reducesMotion, saveMotionSetting } from "./motion-setting.ts";
import { CircuitCourse } from "./circuit.ts";
import { GlacierCourse, GLACIER_GATES, GLACIER_VENUE } from "./glacier.ts";
import { LineRecorder, analyzeTrace, renderLinePoster, themeForVenue } from "./poster.ts";
import { IceGrid } from "../sim/ice.ts";
/** What Start skates. One value, so choosing one drops the last; it was ten flags, and a course left on by one
 *  forgotten reset carried over into the next run (2026-12-27). A drill is skated once, then it is free skating. */
type Activity = "free" | "timed" | "rookie" | "glacier" | "circuit" | "aurora" | "floating" | "carve" | "career" | "tutorial" | "drill";
let activity: Activity = "free";
/** Everything but the timed run and the carving drill skates without the light-chasing clock. */
const freeSkate = () => activity !== "timed" && activity !== "carve";
let careerEvent = 0, choreography: Choreography | null = null;
let armDrill: ArmDrill | null = null;
let fallWatch: FallWatch | null = null, newInjuries: string[] = [];
const bodyNote = () => newInjuries.length ? ` ${newInjuries.join(" and ")}: too many falls. It will cost you until you rest it.` : "";
let career = new CareerState();
try { career = CareerState.restore(localStorage.getItem("edgework-career-v1")); } catch { /* Storage is optional. */ }
let rookie: RookieCourse | null = null;
/** `auroraReference`: the pose pass the hologram skates, the library's or the player's own; null is the live echo partner. */
let aurora: AuroraCourse | null = null, auroraReference: AuroraReference | null = null;
let circuit: CircuitCourse | null = null;
let glacier: GlacierCourse | null = null;
let floating: FloatingCourse | null = null, floatingSaved = false;
const floatingBest = (): number | null => { try { const v = Number(localStorage.getItem(FLOATING_BEST_KEY)); return v > 0 ? v : null; } catch { return null; } };
/** game/easy.ts: the floating best above was skated on Easy mode (the owner, 2026-12-18: Easy runs are tagged). */
const FLOATING_BEST_EASY_KEY = "edgework-floating-best-easy/1";
const floatingBestEasy = (): boolean => { try { return localStorage.getItem(FLOATING_BEST_EASY_KEY) === "1"; } catch { return false; } };
let lineRecorder = new LineRecorder();
/** The Tutorial (game/tutorial.ts): balance, edges, travel, scrape & dig, air. */
let rustGate = new RustGate({ toe: 0, edge: 0 });
let tutorial: Tutorial | null = null, lessonCourse: PadCourse | null = null;
import { EdgeAudio } from "../app/audio.ts";
import type { EdgeEvent } from "../sim/types.ts";
import { SAMPLE_PROFILES, applyProfile } from "../sim/profile.ts";
import { ReplayRecorder, ReplayPlayer, parseReplay, MAX_REPLAY_BYTES } from "../sim/replay.ts";
import { loadTables, scoreJump } from "../sim/score.ts";
import { ComboTracker } from "../sim/combo.ts";
import type { ScoreTables } from "../sim/score.ts";
import { SpinLevelTracker, loadSpinFeatureThresholds, scoreSpinLevel } from "../sim/spinLevel.ts";
import type { SpinFeatureThresholds } from "../sim/spinLevel.ts";
import { loadStepFeatureThresholds } from "../sim/stepLevel.ts";
import type { StepFeatureThresholds } from "../sim/stepLevel.ts";
import { loadSegmentRules } from "../sim/pcs.ts";
import type { SegmentRule } from "../sim/pcs.ts";

const el = (id: string) => document.getElementById(id)!;
const canvas = el("rink") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const pad = new Pad();
const menuInput = new MenuInput();
let profileIndex = 0;
let beginner = true;
let params = { ...BEGINNER_PARAMS };

// ── the rhythm layer's music (game/audio/README.md): presentation only. The
// selected track's bpm/offset/beatsPerBar/barsPerPhrase feed Params before a
// run starts; the decoded audio itself never reaches sim/ or a replay. ──────
interface Track { id: string; title: string; file: string; bpm: number; offset: number; beatsPerBar: number; barsPerPhrase: number }
let tracks: Track[] = [];
let trackIndex = 0;
const musicEl = el("music") as HTMLAudioElement;
void fetch("audio/tracks.json").then(r => r.json()).then((list: Track[]) => {
  tracks = list;
  const select = el("track-select") as HTMLSelectElement;
  tracks.forEach((track, index) => {
    const option = document.createElement("option");
    option.value = String(index); option.textContent = track.title;
    select.append(option);
  });
  // The fetch can resolve after the first run already started (start() found
  // `tracks` empty and left the beat grid on its placeholder). Catch up now,
  // rather than skate the whole first run in silence.
  if (mode !== "ready") {
    applyTrack(params);
    // Starting from 0 here is a known approximation for this one race: a run
    // already a few seconds in restarts the track's phase rather than the
    // skater's. Every later run is exact, from start()'s own reset.
    if (sound && mode === "playing") { musicEl.currentTime = 0; void musicEl.play().catch(() => { /* still locked */ }); }
  }
}).catch(() => { /* No manifest: the rhythm layer keeps its placeholder grid. */ });
function applyTrack(p: typeof params): void {
  const track = tracks[trackIndex];
  if (!track) return;
  p.musicBpm = track.bpm; p.musicOffset = track.offset;
  p.musicBeatsPerBar = track.beatsPerBar; p.musicBarsPerPhrase = track.barsPerPhrase;
  if (musicEl.src !== new URL(`audio/${track.file}`, location.href).href) musicEl.src = `audio/${track.file}`;
}
let coach = new BeginnerCoach(), playground = new Playground(), pendingTrick = false;
let recorder = new ReplayRecorder(params, 4.5), playback: ReplayPlayer | null = null;
/** A lesson placed the skater this run (Tutorial.entry): nothing more is recorded. */
let unrecorded = false;
let replayJson = "", technical = 0, scoredTick = -1, tables: ScoreTables | null = null;
let replayNotice = "Recording your skating · first five minutes";
let spinThresholds: SpinFeatureThresholds | null = null;
const spinTracker = new SpinLevelTracker();
let lastSpinLabel = "", wasSpinning = false;
// data/assist-tiers.json: the tiers' assists and the router's bands. Until it loads, no tier applies.
void fetch("../data/assist-tiers.json").then(r => r.ok ? r.text() : Promise.reject(r.status)).then(text => {
  tierTable = parseTierAssists(text); routerCfg = parseRouter(text); renderSetup();
}).catch(() => { /* No tiers: the game plays exactly as without them. */ });
void fetch("../data/spin-features.json").then(r => r.ok ? r.text() : Promise.reject(r.status))
  .then(json => { spinThresholds = loadSpinFeatureThresholds(json); }).catch(() => { /* Spin level stays unshown. */ });
let stepThresholds: StepFeatureThresholds | null = null;
void fetch("../data/step-features.json").then(r => r.ok ? r.text() : Promise.reject(r.status))
  .then(json => { stepThresholds = loadStepFeatureThresholds(json); }).catch(() => { /* Step level stays unscored. */ });
let segmentRules: SegmentRule[] | null = null;
void fetch("../data/segment-rules.csv").then(r => r.ok ? r.text() : Promise.reject(r.status))
  .then(csv => { segmentRules = loadSegmentRules(csv); }).catch(() => { /* PCS stays unscored. */ });
void Promise.all(["scale-of-values.csv", "calls-and-deductions.csv"].map(async file => {
  const response = await fetch(`../data/${file}`);
  if (!response.ok) throw new Error(`Scoring table ${response.status}`);
  return response.text();
})).then(([sov, calls]) => { tables = loadTables(sov, calls); }).catch(() => {
  el("technical").textContent = "Jump scoring unavailable: tables could not load";
});
const scene = new SkateScene(), audio = new EdgeAudio();
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
let motionSetting = loadMotionSetting(saves);
function applyMotion() {
  scene.effects.reducedMotion = reducesMotion(motionSetting, motionPreference.matches);
  document.body.dataset.motion = scene.effects.reducedMotion ? "reduced" : "full";
}
applyMotion();
motionPreference.addEventListener("change", applyMotion);
const motionSelect = el("motion-select") as HTMLSelectElement;
motionSelect.append(...MOTION_SETTINGS.map(m => new Option(m.name, m.id)));
motionSelect.value = motionSetting;
motionSelect.addEventListener("change", () => {
  if (!isMotionSetting(motionSelect.value)) return;
  motionSetting = motionSelect.value; saveMotionSetting(saves, motionSetting); applyMotion();
});
try { scene.skin = skinById(localStorage.getItem("edgework-skin")); } catch { /* Style works without storage. */ }
let practice = new Practice(), cruise = true, sound = false, pushHeld = false;
let controllerProfile = loadControllerProfile();
window.addEventListener("focus", () => { controllerProfile = loadControllerProfile(); renderFullBindings(); });
let scheme: Scheme = SCHEME.B;
try { const saved = Number(localStorage.getItem("edgework-control-scheme") ?? SCHEME.B); if ([0, 1, 2, 3].includes(saved)) scheme = saved as Scheme; } catch { /* Session controls work without storage. */ }
let setup: Setup | null = "explorer", assistance = 0.75;
/** game/steady.ts: null follows the setup's default (off in Simulation, Experimental and Dig Gate, light elsewhere). */
let steadyChoice: SteadyLevel | null = null;
/** game/tiers.ts: the router tier the player chose, or null (plays as Novice, today's game). */
let tierChoice: RoutedTier | null = null;
let tierTable: Record<RoutedTier, TierAssists> | null = null, routerCfg: RouterConfig | null = null;
/** The assists the chosen tier asks for, inside what the setup allows; null when none is chosen. */
const tierNow = (): TierAssists | null => tierChoice && tierTable ? assistsFor(setup, tierTable[tierChoice]) : null;
/** game/easy.ts: the player's Easy mode switch, kept with the setup. `runEasy` is the switch this run was laid
 *  with: start() latches it, so a change mid-program takes effect from the next run, and it tags the records. */
let easyMode = false, runEasy = false;
/** Blade Explorer's balance and lean assistance: Easy mode's top value for this run, else the player's (0.5–1). */
const leanAssistance = (): number => runEasy ? EASY_ASSISTANCE : assistance;
/** The words a finished run's card adds when it was skated on Easy. */
const easyNote = (): string => runEasy ? " Skated on Easy mode." : "";
try {
  const saved = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
  if (saved && (isSetup(saved.setup) || saved.setup === null)) {
    setup = saved.setup;
    if (Number.isFinite(saved.assistance) && saved.assistance >= 0.5 && saved.assistance <= 1) assistance = saved.assistance;
    if (isSteadyLevel(saved.steady)) steadyChoice = saved.steady;
    if (isRoutedTier(saved.tier)) tierChoice = saved.tier;
    easyMode = saved.easy === true;
  }
} catch { /* Use the exploration starting point. */ }
// The hand's precedence, as the bridge's: the player's own pick, then Easy (firm), then the tier, then the setup.
const steadyLevel = (): SteadyLevel => steadyChoice ?? (easyMode ? EASY_STEADY : null) ?? tierNow()?.steadyingHand ?? steadyDefault(setup);
const hand = new SteadyHand(steadyStrength(steadyLevel()));
if (setup) { scheme = FULL_SCHEME; beginner = setup === "repertoire"; cruise = false; }
let cantilever = false, lowHeld = false;
let elapsedSkate = 0, pendingToe = false;
const guide = el("guide") as HTMLDialogElement;
let resumeAfterGuide = false;
const wardrobe = el("wardrobe") as HTMLDialogElement;
let resumeAfterWardrobe = false;
let skater = createState(params, 4.5), steering = newSchemeState(), run = new IceRun();
// The AI ghost (game/ghost.ts): on by default, remembered, toggled with / or the settings box
// (G was Choctaw's key and the lab's game toggle). ` hides the HUD.
let ghostOn = (() => { try { return localStorage.getItem("edgework-ghost") !== "off"; } catch { return true; } })();
let ghost: Ghost | null = null;
function setGhost(on: boolean) {
  ghostOn = on; (el("ghost-toggle") as HTMLInputElement).checked = on;
  try { localStorage.setItem("edgework-ghost", on ? "on" : "off"); } catch { /* Session only. */ }
  ghost = !on ? null : tutorial ? tutorialGhost(tutorial.step, null, skater, true) : new Ghost(skater);
}
/** A fresh sheet each run: resurfaced between skaters, the way a rink actually is. */
let ice = new IceGrid(params.rinkHalfLength, params.rinkHalfWidth);
let mode: "ready" | "playing" | "paused" | "done" = "ready";
let best = 0, accumulator = 0, last = 0, flash = 0;
/** Foot-change mid-spin (sim/moves.ts spinTick), never surfaced anywhere before: a toast the moment
 *  SpinState.changeCompletedTick advances, the same decaying-flash idiom `flash` already uses. */
let footChangeFlash = 0, lastChangeCompletedTick = -1;
/** sim/combo.ts: a jump taken straight off the last one's landing edge is a combination. */
const combo = new ComboTracker();
let comboFlash = 0, comboLabel = "";
let width = 0, height = 0;
const trail: Array<Array<{ x: number; y: number; contact: boolean }>> = [[], []];
function traceBlades() {
  if(skater.tick % 4) return;
  skater.blade.forEach((blade, i) => {
    trail[i].push({...blade.contact, contact: blade.inContact && skater.jump.phase !== JUMP_PHASE.Air});
    if(trail[i].length > 3000) trail[i].shift();
  });
}
// game/easy.ts: the Ice Run best was set on Easy mode (the owner, 2026-12-18: Easy runs are tagged).
let bestEasy = false;
try { best = Math.max(0, Number(localStorage.getItem("edgework-ice-run-best")) || 0); bestEasy = best > 0 && localStorage.getItem("edgework-ice-run-best-easy") === "1"; } catch { /* Storage is optional. */ }
const recordText = (): string => `Personal best · ${best.toLocaleString()} pts${bestEasy ? " (Easy)" : ""}`;
el("record").textContent = recordText();

function start() {
  el("results").hidden = true;
  runEasy = easyMode;
  params = applyProfile(setup ? setupParams(setup, leanAssistance()) : beginner ? BEGINNER_PARAMS : GAME_PARAMS, activity === "career" ? career.bodyProfile : SAMPLE_PROFILES[profileIndex]);
  // Only career trades balance for line; every other mode has both at once (game/armfocus.ts).
  armDrill = activity === "drill" ? new ArmDrill(career.armFocus) : null;
  if (activity === "drill") activity = "free"; // Once: Start after a drill is free skating.
  if (activity === "career" || armDrill) params = armParams(params, career.armFocus, career.armBest[career.armFocus]);
  // The career skater's style (game/styles.ts): career only, like the arms' trade.
  if (activity === "career" && career.activeStyle) params = styleParams(params, career.activeStyle, career.styleMastery[career.style] ?? 0);
  // game/rink.ts boardsAssist: the learner's boards in Beginner mode and the tutorial (the owner, 2026-11-27).
  // A chosen tier may add them anywhere its setup allows (game/tiers.ts assistsFor).
  params = { ...params, boardsAssistMode: beginner || activity === "tutorial" || tierNow()?.boardsAssist === 1 ? 1 : 0 };
  // game/easy.ts: Easy mode last, so nothing above takes its assists back (it sets the boards assist too).
  if (runEasy) params = easyParams(params);
  // Only the floating rink tilts: a career run or the tutorial always skates a level sheet.
  if (activity === "floating") params = floatingParams(params);
  el("result-standings").hidden = true; el("result-story").hidden = true; el("tier-offer").hidden = true;
  fallWatch = activity === "career" || armDrill ? new FallWatch() : null; newInjuries = [];
  applyTrack(params);
  document.body.dataset.career = String(activity === "career");
  document.body.dataset.carve = String(activity === "carve");
  el("coach-label").textContent = activity === "career" ? "CAREER / CHOREOGRAPHY" : armDrill ? "CAREER / ARM DRILL" : "ON THE ICE / PRACTICE";
  coach = new BeginnerCoach(); playground = new Playground(); pendingTrick = false; rookie = activity === "rookie" ? new RookieCourse() : null;
  tutorial = activity === "tutorial" ? new Tutorial(setup, 0, lessonCourse ? courseSteps(lessonCourse, setup) : STEPS) : null;
  document.body.dataset.tutorial = String(tutorial !== null);
  recorder = new ReplayRecorder(params, 4.5); unrecorded = false; playback = null; replayJson = "";
  technical = 0; scoredTick = -1; replayNotice = "Recording your skating · first five minutes";
  skater = createState(params, 4.5); steering = newSchemeState(); run = new IceRun();
  carveDrill = activity === "carve" ? new CarveFeelDrill(skater) : null;
  if (carveDrill) el("coach-label").textContent = "DRILL / CARVING FEEL";
  el("overlay-label").textContent = carveDrill ? "EDGEWORK / CARVING DRILL" : "EDGEWORK / OPEN PRACTICE";
  el("record").hidden = carveDrill !== null;
  ice = new IceGrid(params.rinkHalfLength, params.rinkHalfWidth);
  // Choreography's own PCS scoring (sim/pcs.ts) reads `ice.coverage()` at the
  // end of the routine — it must hold the SAME grid instance play actually
  // uses, so it is built only after `ice` above is the fresh one for this run.
  rustGate = new RustGate(career.rust);
  choreography = activity === "career"
    ? new Choreography(career.planned(careerEvent), tables ?? undefined, spinThresholds ?? undefined, stepThresholds ?? undefined, segmentRules ?? undefined, ice)
    : null;
  if (choreography) choreography.armExpression = armExpression(career.armFocus, career.armBest[career.armFocus]);
  renderRoutine();
  spinTracker.reset(); lastSpinLabel = ""; wasSpinning = false;
  lastChangeCompletedTick = -1; footChangeFlash = 0;
  combo.reset(); comboFlash = 0; comboLabel = "";
  trail.forEach(t => t.length = 0); accumulator = 0; flash = 0; pendingPush = false; mode = "playing";
  pendingToe = false; cantilever = false; elapsedSkate = 0;
  practice = new Practice(); scene.reset(skater);
  aurora = activity === "aurora" ? new AuroraCourse(auroraReference) : null; showAuroraVideo();
  circuit = activity === "circuit" ? new CircuitCourse() : null;
  glacier = activity === "glacier" ? new GlacierCourse() : null;
  floating = activity === "floating" ? new FloatingCourse(floatingBest(), floatingBestEasy()) : null; floatingSaved = false;
  lineRecorder = new LineRecorder();
  ghost = carveDrill ? null : tutorial ? tutorialGhost(tutorial.step, null, skater, ghostOn) : ghostOn ? new Ghost(skater) : null;
  el("overlay").hidden = true; el("pause").hidden = false;
  // A run's tick zero is the beat grid's phase origin (sim/music.ts): the
  // track restarts from its own zero at the same moment, so the two stay in
  // phase for the run's length. Only once unlocked (the Sound button).
  musicEl.currentTime = 0;
  if (sound && musicEl.src) void musicEl.play().catch(() => { /* still locked; the Sound button retries */ });
}
function pause() {
  if (mode !== "playing") return;
  mode = "paused"; accumulator = 0;
  musicEl.pause();
  el("title").textContent = "Take a breath.";
  el("description").textContent = "Your run is paused. The clock will wait for you.";
  el("help").hidden = true; el("start").textContent = "Back to the ice →";
  el("overlay").hidden = false; el("pause").hidden = true;
  el("start").focus();
}
function resume() {
  mode = "playing"; accumulator = 0;
  if (sound && musicEl.src) void musicEl.play().catch(() => { /* still locked */ });
  el("overlay").hidden = true; el("pause").hidden = false;
}
function finish() {
  mode = "done";
  musicEl.pause();
  const record = run.score > best;
  best = Math.max(best, run.score);
  if (record) bestEasy = runEasy;
  try { localStorage.setItem("edgework-ice-run-best", String(best)); localStorage.setItem("edgework-ice-run-best-easy", bestEasy ? "1" : "0"); } catch { /* Play without persistence. */ }
  el("title").textContent = run.score >= 3000 ? "Golden edges." : run.score >= 1500 ? "Finding flow." : "Your first lines.";
  el("description").textContent = `${run.score.toLocaleString()} points · ${run.collected} lights · ${run.falls} falls. ${record ? "A new personal best! " : ""}Next target: ${run.score < 1500 ? "1,500 points for silver" : run.score < 3000 ? "3,000 points for gold" : "beat your best"}.${easyNote()}`;
  el("help").hidden = true; el("start").textContent = "Skate again →";
  el("record").textContent = recordText();
  el("overlay").hidden = false; el("pause").hidden = true;
  el("start").focus();
}
el("start").addEventListener("click", () => mode === "paused" && !playback?.done ? resume() : start());
el("pause").addEventListener("click", pause);
/** Choose what Start skates, and start it. */
function skate(next: Activity, cruising: boolean) { activity = next; cruise = cruising; start(); }
for (const [id, next] of [["free", "free"], ["rookie", "rookie"], ["glacier-mode", "glacier"], ["circuit-mode", "circuit"], ["aurora-mode", "aurora"], ["floating-mode", "floating"]] as const)
  el(id).addEventListener("click", () => skate(next, setup === null));
el("timed").addEventListener("click", () => skate("timed", false));
el("carvefeel-drill").addEventListener("click", () => skate("carve", false));
const auroraRefSelect = el("aurora-reference-select") as HTMLSelectElement;
auroraRefSelect.append(...AURORA_REFERENCE_LIBRARY.map((ref, i) => new Option(ref.name, String(i))));
/** The menu's entry for the player's own file, there once one is loaded, and what choosing it brings back. */
const ownReference = new Option("", "own");
let ownFile: { reference: AuroraReference | null; video: string } | null = null;
/** The player's video plays only on Aurora Night, and only while their file is the one chosen. */
function showAuroraVideo() {
  const video = el("aurora-video") as HTMLVideoElement, url = auroraRefSelect.value === "own" ? ownFile?.video ?? "" : "";
  if (video.dataset.url !== url) { video.dataset.url = url; if (url) video.src = url; else video.removeAttribute("src"); video.load(); }
  video.hidden = !url || !aurora;
  if (video.hidden) video.pause(); else void video.play().catch(() => { /* A clip this browser cannot play stays a still panel. */ });
}
function chooseAuroraReference() {
  const choice = auroraRefSelect.value;
  auroraReference = choice === "own" ? ownFile?.reference ?? null : choice === "" ? null : AURORA_REFERENCE_LIBRARY[Number(choice)];
  aurora?.setReference(auroraReference); showAuroraVideo();
}
auroraRefSelect.addEventListener("change", () => { el("aurora-file-status").textContent = ""; chooseAuroraReference(); });
(el("aurora-file") as HTMLInputElement).addEventListener("change", async e => {
  const input = e.target as HTMLInputElement, file = input.files?.[0], status = el("aurora-file-status");
  if (!file) return;
  try {
    const { reference, video, note } = await readReferenceFile(file);
    if (ownFile?.video) URL.revokeObjectURL(ownFile.video);
    ownFile = { reference, video: video ? URL.createObjectURL(file) : "" };
    ownReference.textContent = `Your file · ${file.name}`;
    auroraRefSelect.append(ownReference); auroraRefSelect.value = "own";
    chooseAuroraReference(); status.textContent = note;
  } catch (error) { status.textContent = error instanceof Error ? error.message : String(error); }
  input.value = "";
});
el("save-poster").addEventListener("click", () => {
  const v = activeVenue();
  const theme = themeForVenue(v?.id ?? (activity === "circuit" ? "silicon-bus" : "grand-prix"));
  const svg = renderLinePoster(lineRecorder.samples, lineRecorder.markers, {
    venueName: v?.name ?? (activity === "aurora" ? "Aurora Night" : "Edgework Rink"),
    mode: activity === "circuit" ? "circuit" : activity === "aurora" ? "aurora" : freeSkate() ? "free" : "timed",
    durationSeconds: elapsedSkate,
    iceCoverage: ice.coverage(),
    theme,
    stones: v?.stones,
  });
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `edgework-line-${theme}.svg`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
function startCourse(course: PadCourse | null) { lessonCourse = course; startTutorial(); }
/** The courses this setup has: its own, and the paddles' where it reads them. */
function renderCourses() {
  const mine = setup ? COURSES.filter(c => c.setups.includes(setup!)) : [];
  const own = mine.find(c => c.id !== "paddles" && c.id !== "doubleloop") ?? null, paddles = mine.find(c => c.id === "paddles") ?? null;
  const loop = mine.find(c => c.id === "doubleloop") ?? null;
  el("course").hidden = !own; el("course").textContent = own ? `Controls course · ${own.title}` : "";
  el("course-paddles").hidden = !paddles; el("course-paddles").textContent = paddles ? paddles.title : "";
  el("course-loop").hidden = !loop; el("course-loop").textContent = loop ? `Jump lesson · ${loop.title}` : "";
}
el("course-loop").addEventListener("click", () => startCourse(COURSES.find(c => c.id === "doubleloop") ?? null));
el("course").addEventListener("click", () => startCourse(COURSES.find(c => c.id !== "paddles" && c.id !== "doubleloop" && setup !== null && c.setups.includes(setup)) ?? null));
el("course-paddles").addEventListener("click", () => startCourse(COURSES.find(c => c.id === "paddles") ?? null));
function startTutorial() { skate("tutorial", false); }
el("tutorial").addEventListener("click", () => startCourse(null));
el("tutorial-skip").addEventListener("click", e => {
  (e.currentTarget as HTMLButtonElement).blur(); // Space is the push: it must not press this again.
  if (!tutorial || playback) return;
  tutorial.skip();
  ghost = tutorialGhost(tutorial.step, ghost, skater, ghostOn);
  if (tutorial.done) finishTutorial();
});
el("controls").addEventListener("click", () => {
  resumeAfterGuide = mode === "playing"; pause(); guide.showModal();
});
el("opening-controls").addEventListener("click", () => el("controls").click());
el("opening-sound").addEventListener("click", () => el("sound").click());
el("opening-camera").addEventListener("click", () => el("camera").click());
// The wardrobe's own buttons, built from SKINS rather than hand-authored per
// costume (appearance.ts's own header explains why): a future costume is one
// entry there, nothing here or in index.html needs to change to show it.
for (const skin of SKINS) {
  const button = document.createElement("button");
  button.className = "skin-option"; button.id = `skin-${skin.id}`; button.setAttribute("aria-pressed", "false");
  button.style.setProperty("--accent", skin.bodice);
  button.style.setProperty("--accent-wash", `${skin.bodice}20`);
  button.innerHTML = `${skinPreviewSvg(skin)}<strong>${skin.name}</strong><span>${skin.description}</span><span class="skin-selected">Selected ✓</span>`;
  button.addEventListener("click", () => {
    scene.skin = skin;
    try { localStorage.setItem("edgework-skin", skin.id); } catch { /* Keep the choice for this session. */ }
    refreshWardrobe();
  });
  el("skin-options").appendChild(button);
}
function refreshWardrobe() {
  for (const skin of SKINS) el(`skin-${skin.id}`).setAttribute("aria-pressed", String(scene.skin.id === skin.id));
  el("skin-status").textContent = `${scene.skin.name} selected · ready for the ice`;
}
function openWardrobe() {
  resumeAfterWardrobe = mode === "playing"; pause(); refreshWardrobe(); wardrobe.showModal();
}
el("style").addEventListener("click", openWardrobe);
el("opening-style").addEventListener("click", openWardrobe);
el("close-wardrobe").addEventListener("click", () => wardrobe.close());
wardrobe.addEventListener("close", () => { if (resumeAfterWardrobe) resume(); });
(el("difficulty") as HTMLSelectElement).addEventListener("change", e => {
  beginner=(e.target as HTMLSelectElement).value==="beginner" && (setup === null || setup === "repertoire"); start(); pause();
});
el("trick").addEventListener("click", () => { pendingTrick=true; });
const schemeSelect = el("scheme-select") as HTMLSelectElement;
schemeSelect.value = String(scheme);
const profileSelect = el("profile-select") as HTMLSelectElement;
SAMPLE_PROFILES.forEach((profile, index) => { const option = document.createElement("option"); option.value = String(index); option.textContent = profile.name; profileSelect.append(option); });
function saveControlScheme() { try { localStorage.setItem("edgework-control-scheme", String(scheme)); } catch { /* Session-only selection. */ } }
function renderFullBindings() {
  el("full-bindings").innerHTML = ACTIONS.map(a => `<tr><td>${a.name}</td><td>${a.key === " " ? "Space" : a.key.toUpperCase()}</td><td>${bindingLabel(controllerProfile, a.id)}</td></tr>`).join("");
  el("full-guide").hidden = scheme !== FULL_SCHEME || (setup !== null && setup !== "repertoire");
  el("legacy-guide").hidden = scheme === FULL_SCHEME;
}
const setupSelect = el("setup-select") as HTMLSelectElement;
(el("ghost-toggle") as HTMLInputElement).checked = ghostOn;
el("ghost-toggle").addEventListener("change", e => setGhost((e.target as HTMLInputElement).checked));
function saveSetup() { try { localStorage.setItem(SETUP_KEY, JSON.stringify({ setup, assistance, steady: steadyChoice, tier: tierChoice, easy: easyMode })); } catch { /* Session only. */ } }
function renderSetup() {
  renderCourses();
  setupSelect.value = setup ?? "custom";
  el("setup-description").textContent = SETUPS.find(s => s.id === setup)?.description ?? "Custom legacy mapping and assists.";
  el("manual-guide").hidden = setup === null || setup === "repertoire";
  (el("assistance") as HTMLInputElement).value = String(assistance);
  (el("assistance") as HTMLInputElement).disabled = setup !== "explorer";
  hand.strength = steadyStrength(steadyLevel());
  (el("steady-select") as HTMLSelectElement).value = steadyChoice ?? "";
  (el("steady-select") as HTMLSelectElement).options[0].text = easyMode ? "Easy mode default (firm)" : tierNow() ? `Tier default (${tierNow()!.steadyingHand})` : `Setup default (${steadyDefault(setup)})`;
  (el("tier-select") as HTMLSelectElement).value = tierChoice ?? "";
  (el("tier-select") as HTMLSelectElement).disabled = tierTable === null;
  (el("easy-toggle") as HTMLInputElement).checked = easyMode;
  el("easy-description").textContent = `${EASY_DESCRIPTION} Runs and bests skated on it are marked Easy. A free skate restarts with it; any other run takes it from the next.`;
  el("assistance-value").textContent = `${Math.round(assistance * 100)}%`;
  (el("difficulty") as HTMLSelectElement).disabled = setup !== null && setup !== "repertoire";
  (el("difficulty") as HTMLSelectElement).value = beginner ? "beginner" : "simulation";
  (el("cruise") as HTMLButtonElement).disabled = setup === "simulation" || setup === "experimental" || setup === "diggate";
  renderFullBindings();
}
setupSelect.addEventListener("change", () => {
  setup = isSetup(setupSelect.value) ? setupSelect.value : null;
  if (setup) { scheme = FULL_SCHEME; beginner = setup === "repertoire"; cruise = false; }
  saveSetup(); saveControlScheme(); renderSetup(); start(); pause();
});
el("steady-select").addEventListener("change", e => {
  const value = (e.target as HTMLSelectElement).value;
  steadyChoice = isSteadyLevel(value) ? value : null; saveSetup(); renderSetup();
});
/** Take a tier: its balance assist moves the slider, and the hand follows it until set by hand again. */
function chooseTier(t: RoutedTier | null) {
  tierChoice = t;
  if (t && tierTable) { assistance = tierTable[t].balanceAssist; steadyChoice = null; }
  saveSetup(); renderSetup();
}
el("tier-select").addEventListener("change", e => {
  const value = (e.target as HTMLSelectElement).value;
  chooseTier(isRoutedTier(value) ? value : null); start(); pause();
});
el("easy-toggle").addEventListener("change", e => {
  easyMode = (e.target as HTMLInputElement).checked; saveSetup(); renderSetup();
  // The params are laid at a run's start: a free skate restarts so it is felt at once; a career program, a lesson,
  // a drill or a course is never cut short, and takes it from the next run (the Easy decision, 2026-12-17).
  if (["free", "glacier", "circuit", "aurora"].includes(activity) && !armDrill && !playback) { start(); pause(); }
});
el("assistance").addEventListener("change", e => {
  assistance = Number((e.target as HTMLInputElement).value); saveSetup(); renderSetup(); start(); pause();
});
renderSetup();
schemeSelect.addEventListener("change", () => { setup = null; saveSetup(); scheme = Number(schemeSelect.value) as Scheme; steering = newSchemeState(); saveControlScheme(); renderFullBindings(); renderSetup(); start(); pause(); });
profileSelect.addEventListener("change", () => { profileIndex = Number(profileSelect.value); start(); pause(); });
el("save-replay").addEventListener("click", () => {
  const blob = new Blob([playback ? replayJson : recorder.toJson()], {type:"application/json"});
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = "edgework-replay.json"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
(el("open-replay") as HTMLInputElement).addEventListener("change", async e => {
  const input = e.target as HTMLInputElement, file = input.files?.[0];
  if(!file) return;
  try {
    if(file.size > MAX_REPLAY_BYTES) throw new Error("Replay exceeds the 64 MiB limit");
    const json = await file.text(), clip = parseReplay(json);
    // Start after the replay skates the course chosen before it; anything else gives way to free skating.
    if (!["glacier", "circuit", "aurora", "floating"].includes(activity)) activity = "free";
    start(); playback = new ReplayPlayer(clip); replayJson = json;
    // A replay skates the params it recorded; nothing in them says Easy, so it is never tagged.
    runEasy = false;
    skater = playback.state; params = playback.params;
    scene.reset(skater); resumeAfterGuide = false; guide.close();
    replayNotice = `Playing ${file.name} · inputs locked`;
  } catch(error) { replayNotice = error instanceof Error ? error.message : String(error); }
  input.value = "";
});
el("close-guide").addEventListener("click", () => guide.close());
guide.addEventListener("close", () => { if (resumeAfterGuide) resume(); });
el("camera").addEventListener("click", () => { scene.overview = !scene.overview; });
el("cruise").addEventListener("click", () => { cruise = !cruise; });
el("sound").addEventListener("click", () => {
  sound = !sound;
  if (sound) { audio.unlock(); if (mode === "playing" && musicEl.src) void musicEl.play().catch(() => { /* needs another gesture */ }); }
  else musicEl.pause();
});
const trackSelect = el("track-select") as HTMLSelectElement;
trackSelect.addEventListener("change", () => {
  trackIndex = Number(trackSelect.value);
  const wasPlaying = !musicEl.paused;
  applyTrack(params);
  if (wasPlaying) void musicEl.play().catch(() => { /* still locked */ });
});
canvas.addEventListener("wheel", e => { e.preventDefault(); scene.zoom = Math.max(0.65, Math.min(1.8, scene.zoom * (e.deltaY > 0 ? 0.9 : 1.1))); }, { passive: false });
window.addEventListener("keydown", e => { if (e.key.toLowerCase() === "u") lowHeld = true; if(e.key === " ") pushHeld = true; if (e.key === "/" && !e.repeat) setGhost(!ghostOn); if (e.key === "`" && !e.repeat) document.body.classList.toggle("hud-hidden"); });
window.addEventListener("keyup", e => { if (e.key.toLowerCase() === "u") lowHeld = false; if(e.key === " ") pushHeld = false; });
window.addEventListener("blur", () => { lowHeld = false; pushHeld = false; pause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { pause(); savePlayed(saves, played); } });

const activeVenue = () => activity === "circuit" ? venueById("silicon-bus") ?? null : activity === "glacier" ? venueById(GLACIER_VENUE) ?? null : activity === "tutorial" && lessonCourse?.venue ? venueById(lessonCourse.venue) ?? null : null;

function draw(_now: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (width !== innerWidth || height !== innerHeight || canvas.width !== Math.round(innerWidth * dpr)) {
    width = innerWidth; height = innerHeight;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scene.stepMotion = stepClipFrame(skater, !playback && choreography && !choreography.done ? choreography.current : null);
  scene.draw(ctx, width, height, skater, params, trail, cantilever, freeSkate() || carveDrill ? null : run.collected % 12, freeSkate() && !playback && activity !== "rookie" && activity !== "career" && !tutorial && !armDrill && !aurora && !circuit && !glacier && !floating ? playground : null, !playback ? rookie : null, playback ? null : ghost, tutorial && !playback ? { targets: tutorial.targets, next: tutorial.target } : null, !playback ? activeVenue() : null, !playback ? aurora : null, !playback ? circuit : null, !playback ? carveDrill?.snapshot() ?? null : null, !playback ? floating : null, !playback ? glacier : null);
  const note = el("ghost-note");
  note.hidden = !ghost || !!playback;
  if (ghost && !playback) {
    note.replaceChildren(`Ghost · ${ghost.trick.name}${ghost.pressing ? ` · ${ghost.pressing}` : ""}`);
    const how = document.createElement("small"); how.textContent = ghost.trick.how; note.append(how);
  }
  const landingEffect = scene.effects.landing;
  el("jump-feedback").hidden = !landingEffect;
  if (landingEffect) {
    el("jump-feedback").dataset.outcome = landingEffect.clean ? "landed" : "rough";
    el("jump-feedback").style.opacity = String(Math.min(1, (1.8 - landingEffect.age) / .35));
    // Avoid re-announcing the same live-region text on every animation frame.
    if (el("jump-result").textContent !== landingEffect.label) el("jump-result").textContent = landingEffect.label;
    if (el("jump-detail").textContent !== landingEffect.detail) el("jump-detail").textContent = landingEffect.detail;
  }
  audio.update(skater, params, sound && mode === "playing");
  schemeSelect.value = String(scheme);
  el("replay-status").textContent = recorder.full && !playback ? "Five-minute recording full · export and reset for a new clip" : replayNotice;
  if(tables) el("technical").textContent = `Jump technical total · ${technical.toFixed(2)} (separate from practice points)`;
  el("music-credit").textContent = `Musical credit · ${skater.musicCredit.toFixed(0)}`;
  const traceStats = analyzeTrace(lineRecorder.samples, lineRecorder.markers, ice.coverage());
  el("line-trace").textContent = `Line · ${Math.round(traceStats.coverage * 100)}% ice · ${Math.round(traceStats.deepEdgeShare * 100)}% deep edge`;
  const fatigue = legsCue(skater.legs, choreography && !choreography.done ? choreography.current : null);
  const staminaEl = el("stamina-label");
  staminaEl.textContent = `Wind ${Math.round(skater.wind * 100)}% · Legs ${fatigue.pct}%`;
  staminaEl.dataset.legs = fatigue.level;
  el("hype-label").textContent = `Hype ${Math.round(skater.hype * 100)}%${skater.hypeStreak > 1 ? ` · ${skater.hypeStreak} in a row` : ""}`;
  el("edge-fill").style.width = `${skater.flow * 100}%`;
  el("edge-label").textContent = `EDGE ${Math.round(skater.flow * 100)} · clean, unskidded edges build it`;
  el("time").textContent = freeSkate() ? `${Math.floor(elapsedSkate / 60)}:${String(Math.floor(elapsedSkate % 60)).padStart(2, "0")}` : run.seconds.toFixed(1);
  el("time-label").textContent = playback ? "Replay" : freeSkate() ? "Free skate" : "Time";
  el("score").textContent = (freeSkate() ? practice.count * 250 + playground.score + (rookie?.score ?? 0) + (glacier?.score ?? 0) : run.score).toLocaleString();
  el("combo").textContent = freeSkate() ? `${practice.count}/7` : `×${run.multiplier}`;
  el("combo-label").textContent = freeSkate() ? "Moves learned" : "Chain";
  el("cruise").textContent = `Cruise ${cruise ? "on" : "off"}`;
  el("cruise").setAttribute("aria-pressed", String(cruise));
  el("camera").textContent = scene.overview ? "Close view" : "Rink view";
  el("sound").textContent = `Sound ${sound ? "on" : "off"}`;
  el("sound").setAttribute("aria-pressed", String(sound));
  const speed=Math.hypot(skater.vel.x,skater.vel.y);
  el("speed-value").textContent=`${(speed*3.6).toFixed(0)}`;
  el("flow-fill").style.width=`${playground.flow}%`;
  el("flow-label").textContent=`FLOW ${Math.round(playground.flow)} · stay upright to build speed`;
  (el("trick") as HTMLButtonElement).disabled=!beginner || !!playback || mode!=="playing" || speed<2.5 || skater.fallen || skater.jump.phase!==JUMP_PHASE.None;
  el("trick").textContent=beginner ? speed<2.5 ? "Build speed to spin jump" : "J · Launch a spin jump" : "Simulation · manual jumps";
  const next = practice.next;
  el("lesson-title").textContent = floating && !playback ? floating.title : glacier && !playback ? glacier.title : rookie && !playback ? rookie.title : beginner && freeSkate() ? "Stay up. Get fast. Send it." : freeSkate() ? next < 0 ? "You have the moves." : LESSONS[next][0] : "Chase the gold lights";
  el("lesson-tip").textContent = floating && !playback ? floating.hint : glacier && !playback ? glacier.hint : rookie && !playback ? rookie.hint : beginner && freeSkate() && scheme !== FULL_SCHEME ? "A / D or left stick to carve; Space / A to push. J / D-pad up launches a coached spin jump; Y holds a spin. Collect snowflakes and bump pucks into gold circles." : freeSkate() ? next < 0 ? "Try linking back crossovers, a jump and a spin. Make it your own." : LESSONS[next][1] : "Start turning before each light. Keep pickups within 8 seconds to build your chain.";
  el("lesson-progress").textContent = floating && !playback ? `${floating.index}/8 beacons · ${floating.elapsed.toFixed(1)} s` : glacier && !playback ? `${glacier.index}/${GLACIER_GATES.length} gates · ${glacier.cleared} clean · ${glacier.surfaceLabel}` : rookie && !playback ? `${rookie.index}/8 gates · ${rookie.cleared} clean` : freeSkate() ? practice.done.map(v => v ? "●" : "○").join("  ") : "90 SECOND TIME ATTACK";
  el("charge").style.width = `${skater.knee * 100}%`;
  el("charge-label").textContent = skater.jump.phase === JUMP_PHASE.Load ? skater.jump.t < 0.18 ? "Loading…" : skater.jump.t < 0.6 ? "Release to jump" : "Load held too long" : "Knee pressure";
  const backward = skater.vel.x * skater.heading.x + skater.vel.y * skater.heading.y < -0.1;
  const move = skater.jump.phase === JUMP_PHASE.Air ? `AIR · ${(skater.jump.rotation / (2 * Math.PI)).toFixed(1)} rev · ${skater.jump.z.toFixed(2)} m`
    : skater.move === MOVE.Spin ? `${["UPRIGHT", "SIT", "CAMEL"][skater.spin.position]} SPIN · ${(skater.spin.swept / (2 * Math.PI)).toFixed(1)} rev`
    : skater.move === MOVE.Turn ? (scheme === FULL_SCHEME ? ["THREE-TURN", "MOHAWK", "BRACKET", "LOOP", "ROCKER", "COUNTER", "CHOCTAW"][skater.turn.kind] : skater.turn.against
        ? (skater.turn.kind === TURN_KIND.Counter ? "COUNTER" : "BRACKET · hold through, stick reversed, for a counter")
        : skater.turn.kind === TURN_KIND.Mohawk ? "MOHAWK" : skater.turn.kind === TURN_KIND.Choctaw ? "CHOCTAW"
        : skater.turn.kind === TURN_KIND.Loop ? "LOOP" : skater.turn.kind === TURN_KIND.Rocker ? "ROCKER"
        : "THREE-TURN · shift weight for a mohawk, hold through for a loop or reversed for a rocker, both for a choctaw")
    : skater.move === MOVE.Twizzle ? "TWIZZLE" : skater.move === MOVE.InaBauer ? "INA BAUER"
    : skater.move === MOVE.Spiral ? "SPIRAL"
    : cantilever ? "CANTILEVER POSE" : skater.crossover && skater.strokeTime > 0 ? `${backward ? "BACK " : ""}CROSSOVER`
    : skater.jump.phase === JUMP_PHASE.Load ? "LOADING · release Shift / RT to jump" : backward ? "BACKWARD GLIDE" : "FORWARD GLIDE";
  el("move").textContent = skater.fallen
    ? skater.fallReason === FALL.Collision ? "HIT THE BOARDS · tap Space / A to get up" : "FALL · tap Space / A to get up"
    : move;
  const dig = digStatus((steering as GameControlState).full);
  el("stance").textContent = `${SETUPS.find(s => s.id === setup)?.name ?? CONTROL_NAMES[scheme]} · ${codeToString(skater.blade[0].code)} / ${codeToString(skater.blade[1].code)} · ${Math.hypot(skater.vel.x, skater.vel.y).toFixed(1)} m/s${dig ? " · " + dig : ""}${runEasy ? " · EASY" : ""}`;
  el("landing").textContent = skater.landed.tick < 0 ? "" : `Last jump: ${JUMP_CODE[skater.landed.kind] ?? "hop"} · ${skater.landed.turned.toFixed(2)} rev · ${skater.landed.fall ? "fall" : skater.landed.stepOut ? "step-out" : "landed"}`;
  el("spin-level").textContent = lastSpinLabel;
  const ahead = collisionAhead(skater, activeVenue()?.stones);
  el("hint").textContent = skater.fallen ? "Down on the ice — tap Space / A to get up" : footChangeFlash > 0 ? "Foot change!" : comboFlash > 0 ? `Combination ${comboLabel}!` : !playback && ahead ? ahead === "stone" ? "Look out ahead — turn or brake" : "Boards ahead — turn or brake" : glacier && !playback && glacier.toast > 0 ? glacier.message : rookie && rookie.toast>0 ? rookie.message : flash > 0 ? "Light caught. Keep the chain alive!" : freeSkate() && playground.toast > 0 ? playground.message : freeSkate() && beginner ? coach.message : freeSkate() ? practice.toast > 0 ? `✓ ${practice.last} · +250 practice points` : "Hold Space / A to push · V changes the view" : "Follow the gold light · tap Space / A to keep your speed";
  drawCareer();
  drawTutorial();
  drawDrill();
  drawCarveDrill();
}
function frame(now: number) {
  const elapsed = Math.min((now - (last || now)) / 1000, 0.1); last = now;
  const controls = pad.read(true, ","); // U remains the game's low pose; comma winds up.
  const menu = menuInput.read(controls.hardware, now);
  const connected = controls.hardware?.connected ?? false;
  document.body.classList.toggle("using-controller", connected);
  const connection = connected ? "Controller connected · D-pad to navigate · A select · B back · Menu pause"
    : "Xbox Elite Series 2 · connect by USB or Bluetooth, then press A. Keyboard also supported.";
  if (el("controller-status").textContent !== connection) el("controller-status").textContent = connection;
  el("opening-sound").textContent = sound ? "Sound on" : "Sound off";
  if (menu.disconnected) {
    const wasPlaying = mode === "playing";
    pause(); pendingPush = false; pendingToe = false; pendingTrick = false;
    if (wasPlaying) el("description").textContent = "Controller disconnected. Your run is paused. Reconnect and press Menu to resume, or continue with the keyboard.";
  }
  const padY = (controls.hardware?.buttons[3] ?? 0) > 0.5;
  const tutorialPressed = padY && !padYWas;
  padYWas = padY;
  const dialog = guide.open ? guide : wardrobe.open ? wardrobe : careerBoard.open ? careerBoard : null;
  if (dialog || mode !== "playing") {
    if (dialog) {
      if (menu.back || menu.start) dialog.close();
      else if (connected) navigateMenu(dialog, menu);
    } else if (mode === "ready" && tutorialPressed) {
      startCourse(null);
    } else if (controls.reset && mode !== "ready") {
      start();
    } else if (menu.start || (menu.back && mode === "paused") || (controls.pause && mode === "paused")) {
      el("start").click();
    } else if (connected) navigateMenu(el("overlay"), menu);
    else if (controls.push) el("start").click();
    pendingPush = false; pendingToe = false; pendingTrick = false;
    draw(now); requestAnimationFrame(frame); return;
  }
  if (controls.cycleView && !lowHeld && !(navigator.getGamepads?.().find(g => g?.connected)?.buttons[13]?.pressed)) scene.overview = !scene.overview;
  if (controls.zoom) scene.zoom = Math.max(0.65, Math.min(1.8, scene.zoom * Math.pow(1.15, controls.zoom)));
  if (controls.cycleScheme) { setup = null; saveSetup(); scheme = ((scheme + 1) % 4) as Scheme; steering = newSchemeState(); schemeSelect.value = String(scheme); saveControlScheme(); renderFullBindings(); renderSetup(); start(); }
  if (controls.pause) pause();
  if (controls.reset) start();
  if (mode === "playing") {
    accumulator += elapsed;
    // A press lasts one simulation tick. Preserve it if this display frame has no tick.
    pendingPush ||= controls.push;
    pendingToe ||= controls.toe;
    if(beginner && scheme !== FULL_SCHEME) pendingTrick ||= controls.cycleJump;
    const lowPose = lowHeld || (navigator.getGamepads?.().find(g => g?.connected)?.buttons[13]?.pressed ?? false);
    while (accumulator >= SIM_DT && mode === "playing") {
      if(playback) {
        playback.advance(); skater = playback.state; params = playback.params;
        resolveRinkCollision(skater, playback.events, params);
        elapsedSkate += SIM_DT; scene.update(skater, SIM_DT);
        traceBlades();
        if(tables && skater.landed.tick >= 0 && scoredTick !== skater.landed.tick) {
          scoredTick = skater.landed.tick; technical += scoreJump(tables, skater.landed)?.score ?? 0;
        }
        accumulator -= SIM_DT;
        if(playback.done) {
          replayNotice = playback.divergence ? `Replay diverged at tick ${playback.divergence.tick}` : `Replay verified · ${playback.index} ticks`;
          pause(); el("title").textContent = playback.divergence ? "Replay mismatch." : "Every edge, replayed.";
          el("description").textContent = replayNotice; el("start").textContent = "New practice →";
        }
        continue;
      }
      const padPush = navigator.getGamepads?.().find(g => g?.connected)?.buttons[0]?.pressed ?? false;
      const canStroke = !skater.fallen && skater.move === MOVE.None && skater.jump.phase === JUMP_PHASE.None && !controls.brake && !controls.spin && !controls.turn && !controls.twizzle && !controls.inaBauer && !lowPose;
      const repeated = canStroke && skater.tick % 90 === 0 && ((scheme !== FULL_SCHEME && (pushHeld || padPush)) || (cruise && Math.hypot(skater.vel.x, skater.vel.y) < (activity === "rookie" ? 5.5 : beginner ? 5.5 + playground.flow * 0.035 : 5.5)));
      const aim = scene.worldAim(controls.lx, controls.ly);
      const aimed = scheme === SCHEME.B ? { ...controls, lx: aim.x, ly: aim.y } : controls;
      const liveControls = { ...aimed, push: pendingPush || repeated, autoPush: repeated, toe: pendingToe };
      const mapped = setup ? setupInput(liveControls, skater, setup, steering, params, controllerProfile, leanAssistance())
        : gameInput(liveControls, skater, scheme, steering, lowPose, params, controllerProfile);
      const coached = beginner ? coach.apply(mapped.input, skater, params, pendingTrick, SIM_DT) : mapped.input;
      // The steadying hand (game/steady.ts), as the native bridge applies it.
      const steadied = hand.apply(coached, skater, params);
      // Applied before the recorder, so a replay holds what the skater actually did.
      const input = activity === "career" && !playback ? rustGate.apply(steadied, skater) : steadied;
      pendingTrick = false; cantilever = mapped.cantilever;
      pendingPush = false; pendingToe = false;
      const events: EdgeEvent[] = [];
      step(skater, input, params, SIM_DT, events, ice);
      if (ghost) ghost.tick(skater);
      // sim/moves.ts spinTick's own foot change: changeCompletedTick advances
      // the instant a transfer resolves, mid-spin, well before the spin
      // itself ends — a toast now, not only ever reflected later in the
      // level `lastSpinLabel` shows once the whole spin is scored.
      if (skater.spin.changeCompletedTick >= 0 && skater.spin.changeCompletedTick !== lastChangeCompletedTick) {
        lastChangeCompletedTick = skater.spin.changeCompletedTick;
        footChangeFlash = 1.2;
      }
      const linked = combo.sample(skater);
      if (linked) { comboLabel = linked; comboFlash = 1.8; }
      // sim/spinLevel.ts: sample every tick a spin is live, score the moment
      // it ends (fallen or released — either way, s.move leaves MOVE.Spin).
      const spinning = skater.move === MOVE.Spin;
      if (spinning) spinTracker.sample(skater.spin);
      else if (wasSpinning) {
        const segments = spinTracker.finish();
        if (spinThresholds) {
          const result = scoreSpinLevel(segments, spinThresholds, spinTracker.footChanges, spinTracker.variations);
          lastSpinLabel = `Last spin: level ${result.level > 0 ? result.level : "B"}`;
        }
        spinTracker.reset();
      }
      wasSpinning = spinning;
      if (sound) audio.onTick(input, events, skater);
      if (!carveDrill) practice.sample(skater, cantilever, SIM_DT);
      if(freeSkate() && activity !== "rookie" && activity !== "career" && !tutorial && !armDrill && !floating && !glacier) {
        playground.sample(skater,SIM_DT);
        for (const reward of playground.rewards) scene.effects.reward(reward);
      }
      rookie?.sample(skater,SIM_DT);
      if (floating && !playback) {
        floating.sample(skater, SIM_DT, params);
        if (floating.done && !floatingSaved) {
          floatingSaved = true;
          const best = floatingBest();
          if (best === null || floating.elapsed < best) try { localStorage.setItem(FLOATING_BEST_KEY, floating.elapsed.toFixed(2)); localStorage.setItem(FLOATING_BEST_EASY_KEY, runEasy ? "1" : "0"); } catch { /* Storage is optional. */ }
        }
      }
      if (tutorial && !playback) {
        // It only watches: the pass conditions read the solver's state, nothing else.
        const at = tutorial.step;
        tutorial.sample(skater, SIM_DT);
        if (at && tutorial.step !== at && career.recordLesson(at.id)) saveCareer();
        ghost = tutorialGhost(tutorial.step, ghost, skater, ghostOn);
        if (tutorial.done) finishTutorial();
        // A step with an entry (game/tutorial.ts): a fresh skater at its place, on a fresh sheet, for each
        // try, started on the music. The recording ends there: a clip starts from the spawn, and this skater did not.
        else if (tutorial.entry && entryOnBeat(params, tutorial.entry, skater.tick)) {
          skater = entryState(params, tutorial.entry, skater.tick); steering = newSchemeState();
          ice = new IceGrid(params.rinkHalfLength, params.rinkHalfWidth);
          recorder = new ReplayRecorder(params, 4.5); unrecorded = true;
          replayNotice = "Not recorded · this lesson places you on the ice";
          trail.forEach(t => t.length = 0); scene.reset(skater);
          tutorial.entered(skater);
        }
      }
      scene.update(skater, SIM_DT);
      if (aurora) aurora.sample(skater, SIM_DT);
      if (circuit) circuit.sample(skater, SIM_DT);
      if (glacier) glacier.sample(skater, SIM_DT);
      lineRecorder.sample(skater);
      if (!unrecorded) recorder.capture(input, params, skater, events, (["A","B","C","D"] as const)[scheme]);
      const wasUp = !skater.fallen;
      resolveRinkCollision(skater, events, params, activeVenue()?.stones ?? []);
      if (sound && wasUp && skater.fallReason === FALL.Collision) audio.crash();
      if(tables && skater.landed.tick >= 0 && scoredTick !== skater.landed.tick) {
        scoredTick = skater.landed.tick; technical += scoreJump(tables, skater.landed)?.score ?? 0;
      }
      elapsedSkate += SIM_DT; played += SIM_DT;
      if (carveDrill) {
        carveDrill.sample(skater, SIM_DT);
        if (carveDrill.done) finishCarveDrill();
      }
      if (!freeSkate() && !carveDrill) {
        const target = run.target, previousScore = run.score;
        if (run.sample(skater, SIM_DT)) {
          flash = 1.2;
          scene.effects.reward({ ...target, kind: "light", points: run.score - previousScore });
        }
      }
      flash = Math.max(0, flash - SIM_DT);
      footChangeFlash = Math.max(0, footChangeFlash - SIM_DT);
      comboFlash = Math.max(0, comboFlash - SIM_DT);
      traceBlades();
      accumulator -= SIM_DT;
      if (!freeSkate() && !carveDrill && run.done) finish();
      if (choreography && !playback) {
        const previous = choreography.index;
        choreography.sample(skater, cantilever, SIM_DT, events);
        if (previous !== choreography.index) renderRoutine();
        if (choreography.done) finishCareer();
      }
      // Taken as it happens, so walking out of a program does not undo a fall.
      const hit = playback ? null : fallWatch?.sample(skater);
      if (hit) {
        const hurt = career.takeFall(hit); saveCareer();
        if (hurt) newInjuries.push(BODY_REGIONS.find(r => r.id === hurt)!.injury);
      }
      if (armDrill && !playback && mode === "playing") {
        armDrill.sample(skater, input, SIM_DT);
        if (armDrill.done) finishDrill();
      }
    }
  } else { pendingPush = false; pendingToe = false; pendingTrick=false; }
  draw(now); requestAnimationFrame(frame);
}

const careerBoard = el("career-board") as HTMLDialogElement;
let resumeAfterCareer = false, saveNotice = "Progress saves automatically on this browser.";
function saveCareer() {
  try { localStorage.setItem("edgework-career-v1", career.serialize()); saveNotice = "Career saved on this browser."; }
  catch { saveNotice = "Storage is unavailable. Your career continues for this session only."; }
}
/** Which events' planning panels are open, and the element each one's chooser is on: a redraw keeps both. */
const openPlans = new Set<number>(), planChoice = new Map<number, ElementId>();
function makeButton(key: string, text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const button = document.createElement("button");
  button.dataset.focus = key; button.textContent = text; button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}
function makeText(tag: string, text: string, className?: string): HTMLElement {
  const node = document.createElement(tag); node.textContent = text;
  if (className) node.className = className;
  return node;
}
/** A standings table, your row marked. */
function standingsTable(rows: readonly { place: number; name: string; you: boolean }[], value: (row: never) => string, heading: string): HTMLElement {
  const table = document.createElement("table"); table.className = "standings";
  const head = document.createElement("tr");
  for (const label of ["", "Skater", heading]) head.append(makeText("th", label));
  table.append(head);
  for (const row of rows) {
    const tr = document.createElement("tr");
    if (row.you) tr.dataset.you = "true";
    tr.append(makeText("td", String(row.place)), makeText("td", row.name), makeText("td", value(row as never)));
    table.append(tr);
  }
  return table;
}
/** An edit programplan.ts allowed; a refused one (null) leaves the plan as it is, never back to the event's own. */
function setPlan(i: number, plan: ElementId[] | null) {
  if (!plan || !career.setPlan(i, plan)) return;
  saveCareer(); refreshCareer();
}
/** An event's program as the skater will skate it, and who they are measured against. */
function planPanel(i: number): HTMLElement {
  const event = CAREER_EVENTS[i], plan = career.plans[i];
  const panel = document.createElement("details"); panel.className = "career-plan"; panel.open = openPlans.has(i);
  panel.addEventListener("toggle", () => { if (panel.open) openPlans.add(i); else openPlans.delete(i); });
  const summary = makeText("summary", "Your program, and the field"); summary.dataset.focus = `plan-${i}`;
  panel.append(summary, makeText("p", "It must hold everything this event asks for, in any order, and may add a little of your own. More to skate is more to score, and more to fall on."));
  const list = document.createElement("ol"); list.className = "plan-rows";
  planRows(event, plan).forEach((row, at) => {
    const item = document.createElement("li");
    item.append(makeText("span", `${row.title}${row.required ? "" : " (yours)"}`));
    item.append(makeButton(`up-${i}-${at}`, "↑", () => setPlan(i, moveEarlier(event, plan, at)), at === 0));
    if (!row.required) item.append(makeButton(`out-${i}-${at}`, "×", () => setPlan(i, removeAt(event, plan, at))));
    list.append(item);
  });
  panel.append(list);
  if (canAdd(event, plan)) {
    const chooser = document.createElement("select"); chooser.dataset.focus = `pick-${i}`;
    chooser.setAttribute("aria-label", "Element to add");
    for (const id of Object.keys(ELEMENTS) as ElementId[]) {
      const option = makeText("option", ELEMENTS[id].title) as HTMLOptionElement; option.value = id;
      chooser.append(option);
    }
    chooser.value = planChoice.get(i) ?? chooser.value;
    chooser.addEventListener("change", () => planChoice.set(i, chooser.value as ElementId));
    panel.append(chooser, makeButton(`add-${i}`, "+ Add to your program", () => setPlan(i, addElement(event, plan, chooser.value as ElementId))));
  }
  if (plan) panel.append(makeButton(`reset-${i}`, "Use the event's own program", () => { career.setPlan(i, null); saveCareer(); refreshCareer(); }));
  panel.append(makeText("p", "They don't decide your medal. They are who you're measured against."));
  panel.append(standingsTable(standings(i, career.best[i]), (row: { score: number }) => row.score.toFixed(2), "Score"));
  return panel;
}
function refreshCareer() {
  // Everything below is rebuilt, so a pad's place would fall back to the first button: keep it.
  const before = Array.from(careerBoard.querySelectorAll<HTMLElement>("[data-focus]"));
  const had = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const key = had?.dataset.focus, at = had ? before.indexOf(had) : -1;

  el("career-summary").textContent = `${career.medals.filter(Boolean).length}/${CAREER_EVENTS.length} events completed · ${career.profile.xp} XP available · overall ${overall(career.profile).toFixed(1)}`;
  const events = el("career-events"); events.replaceChildren();
  CAREER_EVENTS.forEach((event, i) => {
    const card = document.createElement("article"); card.className = "career-event";
    const title = document.createElement("h3"); title.textContent = `${String(i + 1).padStart(2, "0")} / ${event.title}`;
    const details = document.createElement("p"); details.textContent = `${event.venue} · ${event.seconds}s · ${MEDALS[career.medals[i]]}${career.best[i] === null ? "" : ` · best ${career.best[i]!.toFixed(2)}`}`;
    const routine = document.createElement("p"); routine.textContent = career.planned(i).routine.map(id => ELEMENTS[id].title).join(" → ");
    const locked = i > career.unlocked;
    const button = makeButton(`skate-${i}`, !locked ? (career.medals[i] ? "Replay program →" : "Skate this program →")
      : i > career.medalCap ? "Complete the previous event to unlock"
      : career.lockReason(i), () => skateEvent(i), locked);
    // The chapter's briefing, your past at this event, and the event's own past: open on the next event to skate.
    const story = document.createElement("details"); story.className = "career-story"; story.open = i === career.unlocked;
    const storySummary = document.createElement("summary"); storySummary.textContent = "The story";
    story.append(storySummary, ...eventStory(career, i).map(line => makeText("p", line)));
    card.append(title, details, routine, story, button, planPanel(i)); events.append(card);
  });
  const arms = el("career-arms"); arms.replaceChildren();
  ARM_FOCUS.forEach((tier, i) => {
    const chosen = i === career.armFocus;
    const row = document.createElement("div"); row.className = "arm-tier";
    const button = makeButton(`arm-${i}`, `${chosen ? "● " : ""}${tier.title} · drill best ${career.armBest[i]}${career.armBestEasy[i] ? " (Easy)" : ""}`, () => { career.armFocus = i; saveCareer(); refreshCareer(); });
    button.setAttribute("aria-pressed", String(chosen));
    row.append(button, makeText("p", tier.blurb));
    arms.append(row);
  });
  arms.append(makeButton("arm-drill", `Drill ${ARM_FOCUS[career.armFocus].title} · 45 seconds`, () => {
    resumeAfterCareer = false; careerBoard.close(); skate("drill", setup === null);
  }));
  const styles = el("career-style"); styles.replaceChildren();
  [{ title: "No style", blurb: "The skater as trained, nothing traded." }, ...STYLES].forEach((st, k) => {
    const i = k - 1, chosen = i === career.style;
    const row = document.createElement("div"); row.className = "arm-tier";
    const mastery = i >= 0 ? ` · drilled ${Math.round(career.styleMastery[i] * 100)}%` : "";
    const button = makeButton(`style-${i < 0 ? "none" : STYLES[i].id}`, `${chosen ? "● " : ""}${st.title}${mastery}`, () => { career.chooseStyle(i); saveCareer(); refreshCareer(); });
    button.setAttribute("aria-pressed", String(chosen));
    row.append(button, makeText("p", st.blurb));
    styles.append(row);
  });
  // The custom style: forged from the first season, nudged by the player (game/journal.ts).
  {
    const row = document.createElement("div"); row.className = "arm-tier";
    const lean = career.customLeanings ?? leanings(career.journal);
    const shares = styleShares(lean, career.customNudge);
    const mix = STYLES.map((st, i) => `${st.title} ${Math.round(shares[i] * 100)}%`).join(" · ");
    if (career.customLeanings) {
      const chosen = career.style === CUSTOM_STYLE;
      const button = makeButton("style-custom", `${chosen ? "● " : ""}Your style · drilled ${Math.round(career.styleMastery[CUSTOM_STYLE] * 100)}%`,
        () => { career.chooseStyle(CUSTOM_STYLE); saveCareer(); refreshCareer(); });
      button.setAttribute("aria-pressed", String(chosen));
      row.append(button, makeText("p", `Forged from how you skated your first season: ${mix}. Nudge it a little toward one:`));
      [{ title: "No nudge" }, ...STYLES].forEach((st, k) => {
        const i = k - 1;
        row.append(makeButton(`nudge-${i < 0 ? "none" : STYLES[i].id}`, `${career.customNudge === i ? "● " : ""}${st.title}`,
          () => { career.nudgeCustom(i); saveCareer(); refreshCareer(); }));
      });
    } else row.append(makeText("p", `Your own style is forged when you medal the Championship and finish your first season. How you skate until then is what it is made of — so far: ${mix}.`));
    styles.append(row);
  }
  if (career.activeStyle) styles.append(makeButton("style-drill", `Drill ${career.activeStyle.title} · 1 week`,
    () => { career.drillStyle(); saveCareer(); refreshCareer(); }, career.weeks < 1 || career.styleMastery[career.style] >= 1));
  const training = el("career-training"); training.replaceChildren();
  for (const [stat, label] of [["strength", "Push power"], ["spring", "Jump spring"], ["edgeControl", "Edge control"], ["balance", "Balance"], ["stamina", "Stamina"]] as const) {
    const value = career.profile.stats[stat], cost = xpToRaise(value);
    training.append(makeButton(`train-${stat}`, `${label} ${value} · ${value === 100 ? "Max" : `+1 / ${cost} XP, 1 week`}`,
      () => { career.train(stat); saveCareer(); refreshCareer(); },
      value === 100 || career.profile.xp < cost || career.weeks < 1));
  }
  for (const family of JUMP_FAMILIES) {
    training.append(makeButton(`rust-${family.id}`, `${family.title} · rust ${Math.round(career.rust[family.id] * 100)}% · drill 1 week`,
      () => { career.drill(family.id); saveCareer(); refreshCareer(); }, career.weeks < 1));
  }
  const body = el("career-body"); body.replaceChildren();
  for (const region of BODY_REGIONS) {
    const wear = career.wear[region.id], injured = career.injured[region.id];
    const row = document.createElement("div"); row.className = "arm-tier";
    if (injured) row.dataset.injured = "true";
    row.append(makeButton(`rest-${region.id}`, `${injured ? region.injury : region.title} · ${injured ? "injured" : `wear ${Math.round(wear * 100)}%`} · rest 1 week`,
      () => { career.rest(region.id); saveCareer(); refreshCareer(); }, career.weeks < 1 || wear <= 0), makeText("p", region.blurb));
    body.append(row);
  }
  el("career-story").replaceChildren(...storySoFar(career).flatMap(block => {
    const heading = document.createElement("h4"); heading.textContent = block.heading;
    return [heading, ...block.lines.map(line => makeText("p", line))];
  }));
  el("career-season").replaceChildren(standingsTable(seasonTable(career.best, seasonOf(career.unlocked)), (row: { points: number }) => String(row.points), "Points"));
  el("career-save").textContent = `${career.weeks} training weeks left. ${saveNotice}`;

  if (key !== undefined) {
    const after = Array.from(careerBoard.querySelectorAll<HTMLElement>("[data-focus]")).filter(n => !n.matches(":disabled") && n.getClientRects().length > 0);
    (after.find(n => n.dataset.focus === key) ?? after[Math.min(Math.max(at, 0), after.length - 1)])?.focus();
  }
}
function drawCarveDrill() {
  if (!carveDrill || playback) return;
  const d = carveDrill.snapshot(skater), feel = sensoryFeedback(skater, params);
  setText("lesson-title", d.title);
  setText("lesson-tip", d.hint);
  setText("lesson-progress", `Stage ${d.stage + 1}/3 · RMS deviation ${d.rms.toFixed(2)} m`);
  setText("time-label", "Drill time"); setText("time", d.seconds.toFixed(1));
  setText("score", String(d.score)); setText("combo-label", "Stage"); setText("combo", `${d.stage + 1}/3`);
  setText("hint", skater.fallen ? "Down on the ice — tap Space / A to get up" : "Trace the marked circles · LFO → RFO → LFO · P / Menu pauses");
  // Sensory telemetry only drives the existing visual grip bar; the sim and controls never read it.
  el("edge-fill").style.width = `${feel.gripHeadroom * 100}%`;
  setText("edge-label", `GRIP ${Math.round(feel.gripHeadroom * 100)}% · ${feel.edgeState} edge${feel.chatter > 0.1 ? " · chatter: ease the lean" : ""}`);
}
/** The drill's end card: the router's reading, and if it recommends a change, every tier to pick from. */
function renderTierOffer() {
  const box = el("tier-offer");
  if (!routerCfg) { box.hidden = true; return; }
  const cfg = routerCfg, offer = tierOffer(cfg, routerHistory, tierChoice);
  box.replaceChildren();
  const p = document.createElement("p"); p.textContent = offer.text; box.append(p);
  if (offer.kind === "offer") {
    const row = document.createElement("div"); row.className = "choices";
    for (const t of offer.choices) {
      const b = document.createElement("button"); b.className = "secondary";
      b.textContent = t === offer.recommended ? `Skate as ${tierName(cfg, t)} (recommended)` : tierName(cfg, t);
      b.addEventListener("click", () => {
        routerDecisions = pushDecision(saves, routerDecisions, decide(offer.recommended, t, played));
        chooseTier(t);
        p.textContent = `Skating as ${tierName(cfg, t)}. Change it any time in Controls.`; row.remove(); el("start").focus();
      });
      row.append(b);
    }
    box.append(row);
  }
  box.hidden = false;
}
function finishCarveDrill() {
  if (!carveDrill) return;
  mode = "done"; musicEl.pause();
  el("title").textContent = CARVE_DRILL_TITLE;
  el("description").textContent = carveDrillResult(carveDrill.snapshot());
  el("help").hidden = true; el("start").textContent = "Try figure eight again →";
  savePlayed(saves, played);
  const attempt = carveDrill.attempt();
  if (attempt) routerHistory = pushHistory(saves, routerHistory, attempt);
  renderTierOffer();
  el("overlay").hidden = false; el("pause").hidden = true; el("start").focus();
}
function drawDrill() {
  if (!armDrill || playback) return;
  setText("lesson-title", armDrill.title);
  setText("lesson-tip", armDrill.hint);
  setText("lesson-progress", `${Math.ceil(armDrill.seconds)} s left · ${armDrill.score} / 100`);
  el("time-label").textContent = "Drill time"; el("time").textContent = armDrill.seconds.toFixed(1);
  el("score").textContent = String(armDrill.score);
  el("combo-label").textContent = "Best"; el("combo").textContent = String(career.armBest[armDrill.focus]);
}
function finishDrill() {
  if (!armDrill) return;
  const d = armDrill, tier = ARM_FOCUS[d.focus], gained = career.recordDrill(d.focus, d.score, runEasy); saveCareer();
  mode = "done"; musicEl.pause(); armDrill = null;
  el("title").textContent = `${tier.title} drill: ${d.score} / 100.`;
  el("description").textContent = `${gained > 0 ? `A new best, up ${gained}. Your arms give up less for ${tier.title} now.` : `Your best stays ${career.armBest[d.focus]}.`}${easyNote()}${bodyNote()} ${saveNotice}`;
  el("help").hidden = true; el("start").textContent = "Free skate →";
  el("overlay").hidden = false; el("pause").hidden = true; el("start").focus();
}
/** Skate career event `i`: from its card on the career board, or the results card's next-event button. */
function skateEvent(i: number) {
  careerEvent = i; resumeAfterCareer = false; careerBoard.close(); skate("career", true);
}
/** game/results.ts's card after a career program (PR #174). */
function renderResults(c: Choreography, xp: number, newBest: boolean) {
  const nextIndex = careerEvent + 1, last = nextIndex >= CAREER_EVENTS.length;
  const card = resultsCard(c, xp, career.best[careerEvent], newBest, !last && career.unlocked >= nextIndex ? CAREER_EVENTS[nextIndex] : null, last);
  el("results-eyebrow").textContent = card.eyebrow + (runEasy ? " · EASY MODE" : "");
  el("results-title").textContent = card.title;
  el("results-score").textContent = card.score;
  el("results-medal").textContent = card.medal;
  el("results-best").textContent = card.best;
  el("results-breakdown").replaceChildren(...card.breakdown.map(line => makeText("li", line)));
  el("results-judges-list").replaceChildren(...card.judges.map(line => makeText("li", line)));
  el("results-next").textContent = card.next;
  const action = el("results-next-action") as HTMLButtonElement;
  action.hidden = card.nextAction === null;
  action.textContent = card.nextAction ?? "";
  el("results").hidden = false;
}
el("results-career").addEventListener("click", () => openCareer());
el("results-next-action").addEventListener("click", () => {
  const nextIndex = careerEvent + 1;
  if (nextIndex < CAREER_EVENTS.length && career.unlocked >= nextIndex) skateEvent(nextIndex);
});
function openCareer() { resumeAfterCareer = mode === "playing"; pause(); refreshCareer(); careerBoard.showModal(); }
el("career-menu").addEventListener("click", openCareer);
el("career-open").addEventListener("click", openCareer);
el("career-close").addEventListener("click", () => careerBoard.close());
careerBoard.addEventListener("close", () => { if (resumeAfterCareer) resume(); });
function renderRoutine() {
  const list = el("routine-list"); list.replaceChildren();
  if (!choreography) return;
  choreography.event.routine.forEach((id, i) => {
    const item = document.createElement("li"); item.textContent = ELEMENTS[id].title;
    item.dataset.state = i < choreography!.index ? "done" : i === choreography!.index ? "current" : "next";
    if (i === choreography!.index) item.setAttribute("aria-current", "step");
    list.append(item);
  });
}
function drawCareer() {
  el("routine-hud").hidden = !choreography || !!playback;
  if (!choreography || playback) return;
  const c = choreography, element = ELEMENTS[c.current];
  el("time-label").textContent = "Program time"; el("time").textContent = c.seconds.toFixed(1);
  el("score").textContent = String(c.index * 250);
  el("combo-label").textContent = "Choreography"; el("combo").textContent = `${c.index}/${c.event.routine.length}`;
  el("lesson-title").textContent = element?.title ?? "Program complete";
  // On a pad, the words for this setup's pad; the keyboard keeps the keyboard's.
  const padWords = setup && navigator.getGamepads?.().some(Boolean) && c.current ? elementHow(c.current, padContext(setup, controllerProfile)) : null;
  const baseTip = padWords ?? element?.hint ?? "Your choreography is complete. See your result and next event.";
  const fatigueTip = legsCue(skater.legs, c.done ? null : c.current).tip;
  el("lesson-tip").textContent = fatigueTip ? `${baseTip} ${fatigueTip}` : baseTip;
  el("lesson-progress").textContent = `${c.index}/${c.event.routine.length} elements`;
  const status = `${c.event.title} · ${c.falls} falls · ${c.complete ? MEDALS[c.medal] : "Finish to unlock the next event"}`;
  if (el("routine-status").textContent !== status) el("routine-status").textContent = status;
  (el("routine-meter") as HTMLProgressElement).value = c.complete ? 1 : element?.duration ? Math.min(1, c.held / element.duration) : 0;
  if (!skater.fallen) el("hint").textContent = `CHOREOGRAPHY · ${element?.title ?? "Complete"} · ${c.event.routine[c.index + 1] ? `Next: ${ELEMENTS[c.event.routine[c.index + 1]].title}` : "Final element"}`;
}
function finishCareer() {
  if (!choreography) return;
  mode = "done"; musicEl.pause();
  const previousBest = career.best[careerEvent];
  const c = choreography, lastOuting = career.history.at(-1), xp = career.award(c, runEasy); saveCareer();
  // A new personal best only when award() actually recorded one.
  renderResults(c, xp, career.best[careerEvent] !== previousBest);
  el("title").textContent = c.complete ? `${MEDALS[c.medal]} on ice.` : "One more rehearsal.";
  const next = seasonEnds(careerEvent) && careerEvent < CAREER_EVENTS.length - 1 ? `Season ${seasonOf(careerEvent)} complete! Season ${seasonOf(careerEvent + 1)} opens with ${CAREER_EVENTS[careerEvent + 1].title}. Open Career to continue.`
    : careerEvent < CAREER_EVENTS.length - 1 ? `Next event: ${CAREER_EVENTS[careerEvent + 1].title}. Open Career to continue.` : "Season complete! Replay events to improve your medals.";
  el("description").textContent = `${c.index}/${c.event.routine.length} elements · ${c.falls} falls · +${xp} XP. ${c.complete ? next : `Time ran out at ${ELEMENTS[c.current].title}. Follow the moves in order and try again.`}${easyNote()}${bodyNote()} ${saveNotice}`;
  // The chapter's ending, then what the history makes of this run (a best, a comeback, a first time ahead).
  const told = resultStory(career, careerEvent, c.medal, c.complete, career.history.at(-1) !== lastOuting);
  el("result-story").hidden = told.length === 0;
  el("result-story").replaceChildren(...told.map(line => makeText("p", line)));
  const field = el("result-standings");
  field.hidden = !c.complete;
  if (c.complete) field.replaceChildren(standingsTable(standings(careerEvent, c.segmentScore), (row: { score: number }) => row.score.toFixed(2), "Score"));
  el("help").hidden = true; el("start").textContent = "Retry this program →";
  el("overlay").hidden = false; el("pause").hidden = true; el("start").focus();
}
/** The words for this setup's controls: the profile's own labels where it has them. */
function howContext(): HowContext {
  return padContext(setup, controllerProfile);
}
const setText = (id: string, text: string) => { if (el(id).textContent !== text) el(id).textContent = text; };
function drawTutorial() {
  el("tutorial-hud").hidden = !tutorial || !!playback;
  if (!tutorial || playback) return;
  const t = tutorial, now = t.step, c = howContext();
  const stage = STAGES[Math.min(t.stage, STAGES.length - 1)];
  setText("coach-label", now ? `TUTORIAL · ${stage.name.toUpperCase()}` : "TUTORIAL · COMPLETE");
  setText("lesson-title", now?.title ?? "You trust the ice.");
  setText("lesson-tip", now?.prose ?? "Everything you felt standing still is still there when you leave the ice.");
  setText("tutorial-how", now ? now.how(c) : "");
  setText("tutorial-keys", now?.keys?.(c) ?? "");
  const stages = STAGES.map((g, i) => `<li data-state="${i < t.stage ? "done" : i === t.stage ? "current" : "next"}"${i === t.stage ? ' aria-current="step"' : ""}>${g.name}</li>`).join("");
  if (el("tutorial-stages").innerHTML !== stages) el("tutorial-stages").innerHTML = stages;
  (el("tutorial-meter") as HTMLProgressElement).value = t.fraction;
  setText("tutorial-status", t.falls >= 2 && hand.strength === 0 ? `${t.status} · Falling a lot? The steadying hand keeps your lean to what your speed can carry: turn it on in the guide's settings.` : t.status);
  setText("lesson-progress", `Step ${Math.min(t.index + 1, t.steps.length)} of ${t.steps.length}`);
  el("combo-label").textContent = "Tutorial"; el("combo").textContent = `${Math.min(t.index, t.steps.length)}/${t.steps.length}`;
  if (!skater.fallen) el("hint").textContent = t.toast > 0 ? `✓ ${t.message}` : now ? `${stage.name} · ${stage.line}` : "";
}
function finishTutorial() {
  if (!tutorial) return;
  const t = tutorial;
  mode = "done"; musicEl.pause(); activity = "free";
  const passed = t.steps.length - t.skipped.length;
  const skipped = t.skipped.map(id => t.steps.find(x => x.id === id)!.title).join(", ");
  el("title").textContent = "You trust the ice.";
  el("description").textContent = `${lessonCourse ? lessonCourse.title : "Balance, edges, the scrape and the dig, the air"} — ${passed}/${t.steps.length} steps${t.falls ? `, and ${t.falls} fall${t.falls > 1 ? "s" : ""} you got up from` : ", without a fall"}. Everything you felt standing still is still there when you leave the ice.${skipped ? ` Skipped: ${skipped}.` : ""}`;
  el("help").hidden = true; el("start").textContent = "Free skate →";
  el("overlay").hidden = false; el("pause").hidden = true; el("start").focus();
}
let pendingPush = false, padYWas = false;
requestAnimationFrame(frame);
