import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ICESHOW_BOW_SECONDS,
  ICESHOW_LIGHTS_DOWN_SECONDS,
  ICESHOW_PERFORM_SECONDS,
  ICESHOW_SCHEMA,
  IceShowSession,
  IceShowTrickPlayer,
  IceShowTrickRecorder,
  parseIceShowSave,
  serializeIceShowSave,
} from "../game/iceshow.ts";
import { SHOW_TRICKS, ShowTricks } from "../game/motion/showtricks.ts";
import { createState, step } from "../sim/solver.ts";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { ReplayPlayer, ReplayRecorder } from "../sim/replay.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";

function makeReplay(ticks = 12) {
  const params = { ...PRESETS.responsive };
  const s = createState(params, 4.5);
  const rec = new ReplayRecorder(params, 4.5);
  for (let i = 0; i < ticks; i++) {
    const events: never[] = [];
    step(s, NEUTRAL_INPUT, params, SIM_DT, events);
    rec.capture(NEUTRAL_INPUT, params, s, events, "A");
  }
  return JSON.parse(rec.toJson());
}

test("show phases run lights down -> 60 s performing -> bow -> end card with no score or medals", () => {
  const show = new IceShowSession({ venue: "gala", track: 2, costume: 1 });
  assert.equal(show.phase, "lights-down");
  assert.equal(show.tricksAllowed, false);
  for (
    let i = 0;
    i < Math.round((ICESHOW_LIGHTS_DOWN_SECONDS - 0.1) / SIM_DT);
    i++
  )
    show.tick(SIM_DT);
  assert.equal(show.phase, "lights-down");
  assert.ok(show.lightsDown > 0.9 && show.lightsDown <= 1);
  // Cross into perform.
  for (let i = 0; i < Math.round(0.2 / SIM_DT); i++) show.tick(SIM_DT);
  assert.equal(show.phase, "perform");
  assert.equal(show.tricksAllowed, true);
  assert.equal(show.lightsDown, 1);
  assert.ok(show.remaining > 59 && show.remaining <= ICESHOW_PERFORM_SECONDS);
  // Run out the rest of the 60 s performance into the bow.
  while (show.phase === "perform") show.tick(SIM_DT);
  assert.equal(show.phase, "bow");
  assert.equal(show.tricksAllowed, false);
  assert.ok(
    Math.abs(
      show.elapsed - (ICESHOW_LIGHTS_DOWN_SECONDS + ICESHOW_PERFORM_SECONDS),
    ) < 0.02,
  );
  // Run out the bow into done.
  const bowStart = show.elapsed;
  while (show.phase === "bow") show.tick(SIM_DT);
  assert.equal(show.phase, "done");
  assert.ok(Math.abs(show.elapsed - bowStart - ICESHOW_BOW_SECONDS) < 0.02);
  const res = show.resultSummary();
  assert.equal(res.title, "Curtain call");
  assert.equal("protocol" in res, false);
  assert.equal("medal" in res, false);
  assert.equal("xp" in res, false);
  assert.equal("score" in res, false);
  assert.equal(show.cycleBrowsedSet(), "slow");
  assert.equal(show.cycleBrowsedSet(), "air");
  assert.equal(show.cycleBrowsedSet(), "skating");
});

test("saved show round-trips cleanly and reproduces exact trick names and ticks", () => {
  const params = { ...PRESETS.responsive };
  const s = createState(params, 4.5);
  const rec = new ReplayRecorder(params, 4.5);
  const trickRec = new IceShowTrickRecorder();
  const liveTricks = new ShowTricks();
  const liveSeen: { tick: number; name: string; clip: string }[] = [];
  let prevSeq = 0;
  for (let i = 0; i < 600; i++) {
    const events: never[] = [];
    step(s, NEUTRAL_INPUT, params, SIM_DT, events);
    rec.capture(NEUTRAL_INPUT, params, s, events, "A");
    // Lock choices on specific ticks, press/release trick button.
    if (s.tick === 10) {
      liveTricks.choose("skating", 4);
      trickRec.recordChoice(s.tick, "skating", 4);
    }
    if (s.tick === 200) {
      liveTricks.choose("skating", 7);
      trickRec.recordChoice(s.tick, "skating", 7);
    }
    if (s.tick === 420) {
      liveTricks.choose("skating", null);
      trickRec.recordChoice(s.tick, "skating", null);
    }
    const held =
      (s.tick >= 20 && s.tick < 40) ||
      (s.tick >= 220 && s.tick < 245) ||
      (s.tick >= 440 && s.tick < 460);
    trickRec.recordHeld(s.tick, held);
    liveTricks.tick(s, held, SIM_DT, true);
    if (liveTricks.trickSeq > prevSeq) {
      prevSeq = liveTricks.trickSeq;
      liveSeen.push({
        tick: s.tick,
        name: liveTricks.frame()!.name,
        clip: liveTricks.frame()!.clip,
      });
    }
  }
  const raw = serializeIceShowSave({
    schema: ICESHOW_SCHEMA,
    venue: "gala",
    track: 3,
    costume: 2,
    style: "showman",
    character: "career",
    replay: JSON.parse(rec.toJson()),
    trickEvents: trickRec.events(),
  });
  const loaded = parseIceShowSave(raw, { trackCount: 5 });
  assert.equal(loaded.venue, "gala");
  assert.equal(loaded.track, 3);
  assert.equal(loaded.costume, 2);
  assert.equal(loaded.style, "showman");
  // Play back into a fresh ShowTricks.
  const player = new ReplayPlayer(loaded.replay);
  const trickPlay = new IceShowTrickPlayer(loaded.trickEvents);
  const playTricks = new ShowTricks();
  const playSeen: { tick: number; name: string; clip: string }[] = [];
  prevSeq = 0;
  while (!player.done) {
    player.advance();
    const held = trickPlay.applyAtTick(player.state.tick, playTricks);
    playTricks.tick(player.state, held, SIM_DT, true);
    if (playTricks.trickSeq > prevSeq) {
      prevSeq = playTricks.trickSeq;
      playSeen.push({
        tick: player.state.tick,
        name: playTricks.frame()!.name,
        clip: playTricks.frame()!.clip,
      });
    }
  }
  assert.equal(player.divergence, null);
  assert.equal(liveSeen.length, 3);
  assert.equal(liveSeen[0].name, SHOW_TRICKS.skating[4].name);
  assert.equal(liveSeen[1].name, SHOW_TRICKS.skating[7].name);
  assert.equal(liveSeen[2].name, SHOW_TRICKS.skating[0].name);
  assert.deepEqual(playSeen, liveSeen);
});

test("parseIceShowSave refuses outdated, unknown, and damaged shows with clear messages", () => {
  const base = () => ({
    schema: ICESHOW_SCHEMA,
    venue: "gala",
    track: 0,
    costume: 0,
    style: "classical",
    character: "career",
    replay: makeReplay(12),
    trickEvents: [
      { tick: 1, held: true },
      { tick: 3, held: false },
    ],
  });
  assert.throws(() => parseIceShowSave(""), /empty/);
  assert.throws(() => parseIceShowSave("{bad"), /JSON/);
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({ ...base(), schema: "edgework-iceshow/0" }),
      ),
    /outdated/,
  );
  assert.throws(
    () => parseIceShowSave(JSON.stringify({ ...base(), venue: "mars-dome" })),
    /rink/,
  );
  assert.throws(
    () =>
      parseIceShowSave(JSON.stringify({ ...base(), track: 5 }), {
        trackCount: 5,
      }),
    /song/,
  );
  assert.throws(
    () => parseIceShowSave(JSON.stringify({ ...base(), costume: -1 })),
    /costume/,
  );
  assert.throws(
    () => parseIceShowSave(JSON.stringify({ ...base(), style: "disco" })),
    /style/,
  );
  assert.throws(
    () => parseIceShowSave(JSON.stringify({ ...base(), extra: 1 })),
    /unexpected field/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({
          ...base(),
          replay: { ...makeReplay(12), solver: "ice-lab-f64/1" },
        }),
      ),
    /solver version/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({ ...base(), trickEvents: [{ tick: 99, held: true }] }),
      ),
    /out of range/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({
          ...base(),
          trickEvents: [
            { tick: 4, held: true },
            { tick: 2, held: false },
          ],
        }),
      ),
    /out of order/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({
          ...base(),
          trickEvents: [
            { tick: 1, held: true },
            { tick: 1, held: false },
          ],
        }),
      ),
    /duplicate/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({ ...base(), trickEvents: [{ tick: 1, held: false }] }),
      ),
    /redundant/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({
          ...base(),
          trickEvents: [{ tick: 1, choice: { set: "air", index: 999 } }],
        }),
      ),
    /out of range/,
  );
  assert.throws(
    () =>
      parseIceShowSave(
        JSON.stringify({ ...base(), trickEvents: [{ tick: 1 }] }),
      ),
    /empty entry/,
  );
});
