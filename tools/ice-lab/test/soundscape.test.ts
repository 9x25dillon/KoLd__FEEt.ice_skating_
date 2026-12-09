import test from "node:test";
import assert from "node:assert/strict";
import {
  SoundscapeDirector,
  acousticsForVenue,
  EDGE_SING_RAD,
  INTERIORITY_DUCK_DB,
} from "../game/soundscape.ts";
import { createState } from "../sim/solver.ts";
import { PRESETS } from "../sim/params.ts";
import { JUMP, JUMP_PHASE } from "../sim/jump.ts";

function makeState(overrides: Partial<ReturnType<typeof createState>> = {}) {
  const s = createState(PRESETS.responsive, 4.5);
  return Object.assign(s, overrides);
}

test("venue acoustics match each venue room size and crowd capacity", () => {
  assert.equal(acousticsForVenue("outdoor-night").crowdCapacity, 0);
  assert.ok(acousticsForVenue("championship").reverbTailSec > acousticsForVenue("club").reverbTailSec);
  assert.ok(acousticsForVenue("championship").crowdCapacity > 0.9);
  assert.equal(acousticsForVenue("dawn-practice").crowdCapacity, 0);
});

test("jump anticipation hush and -9 dB airborne interiority work per Design Bible §5.4-5.5", () => {
  const dir = new SoundscapeDirector({ mode: "career", venue: "championship", musicBpm: 120 });
  const s = makeState({ vel: { x: 0, y: 5.5 }, wind: 0.45 });

  // Normal skating builds arena bed.
  let f = dir.observe({ state: s, dt: 0.1, elapsed: 2.0 });
  const baseCrowd = f.crowdGain;
  assert.ok(baseCrowd > 0.1, "championship arena has live crowd bed");

  // Loading a jump triggers the anticipation hush.
  s.jump.phase = JUMP_PHASE.Load;
  for (let i = 0; i < 8; i++) {
    s.tick += 6;
    f = dir.observe({ state: s, dt: 0.05, elapsed: 2.1 + i * 0.05, routineCurrent: "jump" });
  }
  assert.equal(f.mood, "hush");
  assert.ok(f.anticipationHush > 0.5, "hush rises during jump load");
  assert.ok(f.crowdGain < baseCrowd * 0.65, "crowd hushes before takeoff");

  // Airborne flight engages interiority (-9 dB music duck + high-pass room + cloth rush).
  s.jump.phase = JUMP_PHASE.Air;
  s.jump.kind = JUMP.Lutz;
  s.yawRate = 18;
  for (let i = 0; i < 10; i++) {
    s.tick += 6;
    f = dir.observe({ state: s, dt: 0.05, elapsed: 2.6 + i * 0.05, routineCurrent: "jump" });
  }
  assert.ok(f.interiority > 0.9, "airborne interiority ramps to full");
  assert.ok(f.musicDuckDb <= INTERIORITY_DUCK_DB * 0.85, `expected near ${INTERIORITY_DUCK_DB} dB, got ${f.musicDuckDb}`);
  assert.ok(f.roomHighPassHz > 360, "room high-pass engages during flight");
  assert.ok(f.clothRush > 0.5, "cloth rush audible in air");
  assert.ok(f.breathGain > 0.15, "breath comes forward during interiority");

  // Clean landing erupts into crowd roar with high landing cleanliness.
  s.jump.phase = JUMP_PHASE.None;
  s.tick += 6;
  s.landed = {
    ...s.landed,
    tick: s.tick,
    kind: JUMP.Lutz,
    revolutions: 2,
    landingQuality: 0.9,
    fall: false,
    stepOut: false,
    twoFoot: false,
  };
  f = dir.observe({ state: s, dt: 0.05, elapsed: 3.2 });
  assert.equal(f.mood, "roar");
  assert.ok(f.roarLevel > 0.8);
  assert.ok(f.landingCleanliness > 0.9);
});

test("post-fall sympathetic silence suppresses crowd bed and cancels clap-along", () => {
  const dir = new SoundscapeDirector({ mode: "career", venue: "grand-prix", musicBpm: 120 });
  const s = makeState({ vel: { x: 0, y: 5.0 }, flow: 0.85, musicCredit: 2.0 });

  // Earn clap-along over 2 seconds of strong flow on music.
  let f = dir.current;
  for (let i = 0; i < 40; i++) {
    s.tick += 6;
    f = dir.observe({ state: s, dt: 0.05, elapsed: 1.0 + i * 0.05, routineCurrent: "step" });
  }
  assert.ok(f.clapAlong > 0.3, "high flow on music earns crowd clap-along");

  // Fall triggers immediate sympathetic silence.
  s.tick += 6;
  s.fallen = true;
  f = dir.observe({ state: s, dt: 0.05, elapsed: 3.1 });
  assert.equal(f.mood, "silence");
  assert.ok(f.fallSilence > 0.9);
  assert.equal(f.clapAlong, 0);
  assert.ok(f.crowdGain < 0.05, "crowd falls silent after a fall");
});

test("singing edge partial emerges on clean deep lean and fades under skid; Free Skate stays crowd-free", () => {
  const dir = new SoundscapeDirector({ mode: "free", venue: "outdoor-night", musicBpm: 120 });
  const s = makeState({ vel: { x: 0, y: 6.0 }, lean: EDGE_SING_RAD + 0.35, flow: 0.9, musicCredit: 3.0 });
  s.blade[0].latSlipAccel = 0;
  s.blade[1].latSlipAccel = 0;

  let clean = dir.observe({ state: s, dt: 0.05, elapsed: 2.0 });
  assert.ok(clean.edgeToneGain > 0.4, "deep clean edge sings");
  assert.ok(clean.edgeToneHz > 650, "singing pitch rises with speed and depth");
  assert.equal(clean.crowdGain, 0, "Free Skate has no crowd bed");
  assert.equal(clean.clapAlong, 0, "Free Skate never triggers clap-along");

  // Heavy lateral skid drowns out the singing edge with grit.
  s.blade[0].latSlipAccel = 3.5;
  const skidding = dir.observe({ state: s, dt: 0.05, elapsed: 2.05 });
  assert.ok(skidding.skidGain > 0.7);
  assert.equal(skidding.edgeToneGain, 0);

  // Strict read-only check.
  const before = JSON.stringify(s);
  dir.observe({ state: s, dt: 0.05, elapsed: 2.1 });
  assert.equal(JSON.stringify(s), before);
});
