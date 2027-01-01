import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {IceEngine, emptyControls} from '../bridge/engine.mjs';
import {SHOW_TRICKS} from '../runtime/game/motion/showtricks.js';

const pad = (keys = [], on = []) => ({
  axes: [0, 0, 0, 0],
  buttons: Array.from({length: 16}, (_, i) => (on.includes(i) ? 1 : 0)),
  keys,
  connected: true,
});

function hashState(e) {
  return createHash('sha256').update(JSON.stringify(e.state)).digest('hex');
}

function advanceTicks(e, count, ctrlFn = () => emptyControls()) {
  let rem = count;
  while (rem > 0 && !e.finished) {
    const step = Math.min(12, rem);
    e.advance(ctrlFn(e.state.tick), step);
    rem -= step;
  }
}

test('iceshow starts in gala by default, allows choosing venue/track/costume, and refuses unknown venue', () => {
  const e = new IceEngine();
  const def = e.start({mode: 'iceshow'});
  assert.equal(def.mode, 'iceshow');
  assert.equal(def.venue, 'gala');
  assert.equal(def.routine, null);
  assert.equal(def.iceshow.phase, 'lights-down');
  assert.equal(def.iceshow.performDuration, 60);
  const custom = e.start({mode: 'iceshow', venue: 'aurora-lake', track: 4, costume: 2});
  assert.equal(custom.venue, 'aurora-lake');
  assert.equal(custom.track, 4);
  assert.equal(custom.iceshow.costume, 2);
  assert.equal(custom.iceshow.venue, 'aurora-lake');
  assert.equal(custom.iceshow.track, 4);
  assert.throws(() => e.start({mode: 'iceshow', venue: 'nope'}), /Unknown venue/);
});

for (const setup of ['simulation', 'explorer', 'experimental', 'repertoire']) {
  test(`${setup}: picking and doing tricks in iceshow leaves solver state and base replay identical`, () => {
    const run = (withTricks) => {
      const e = new IceEngine();
      e.configure({setup});
      e.start({mode: 'iceshow', venue: 'gala', track: 1, costume: 0});
      const careerBefore = e.career.serialize();
      const hashes = [];
      // Get through 2 s lights-down into perform.
      advanceTicks(e, 260, () => ({hardware: pad([], [])}));
      for (let i = 0; i < 180; i++) {
        const push = i < 90 && i % 12 === 0;
        const keys = [];
        const btns = push ? [0] : [];
        if (withTricks && i === 10) keys.push('1'); // choose skating trick
        if (withTricks && i === 50) keys.push('1'); // choose another skating trick
        if (withTricks && i === 100) keys.push('2'); // choose slow trick
        if (withTricks && (i % 45 >= 20 && i % 45 < 24)) keys.push('m');
        const f = e.advance({hardware: pad(keys, btns)}, 6);
        assert.equal(f.technical, 0, 'no score in iceshow');
        assert.equal(f.combo, '', 'no combos in iceshow');
        hashes.push(hashState(e));
      }
      assert.equal(e.career.serialize(), careerBefore, 'career untouched');
      return {
        hashes,
        replayJson: JSON.stringify(JSON.parse(e.exportIceShow()).replay),
        trickCount: e.iceshow.trickLog.length,
        names: e.iceshow.trickLog.map(t => t.name),
      };
    };
    const off = run(false);
    const on = run(true);
    assert.equal(off.trickCount, 0);
    assert.ok(on.trickCount >= 2, `expected tricks in ${setup}, got ${on.names.join(', ')}`);
    assert.deepEqual(on.hashes, off.hashes, `${setup} solver state drifted`);
    assert.equal(on.replayJson, off.replayJson, `${setup} replay drifted`);
  });
}

test('setup-safe pad picker chords switch set and trick without triggering brake or feet reset', () => {
  const cases = [
    {setup: 'simulation', nextBtns: [10, 13], setBtns: [10, 12]},
    {setup: 'explorer', nextBtns: [10, 13], setBtns: [10, 14]},
    {setup: 'repertoire', nextBtns: [10, 14], setBtns: [10, 12]},
    {setup: 'experimental', nextBtns: [4, 12], setBtns: [5, 12]},
  ];
  for (const {setup, nextBtns, setBtns} of cases) {
    const e = new IceEngine();
    e.configure({setup});
    e.start({mode: 'iceshow'});
    // Advance into perform and give simulation non-zero feet / explorer speed.
    advanceTicks(e, 260, () => ({hardware: pad([], [])}));
    const plain = new IceEngine();
    plain.configure({setup});
    plain.start({mode: 'iceshow'});
    advanceTicks(plain, 260, () => ({hardware: pad([], [])}));
    const f0 = e.snapshot();
    const startSet = f0.iceshow.browsedSet;
    const startTrick = f0.iceshow.upcoming[startSet].index;
    // Trigger set switch chord.
    e.advance({hardware: pad([], setBtns)}, 6);
    plain.advance({hardware: pad([], [])}, 6);
    const f1 = e.snapshot();
    assert.notEqual(f1.iceshow.browsedSet, startSet, `${setup} set chord switched set`);
    assert.equal(f1.move === 'Cantilever', false, `${setup} set chord stayed clean`);
    // Release, then trigger next trick chord.
    e.advance({hardware: pad([], [])}, 6);
    e.advance({hardware: pad([], nextBtns)}, 6);
    const f2 = e.snapshot();
    const browsed = f2.iceshow.browsedSet;
    assert.equal(f2.iceshow.upcoming[browsed].chosen, true, `${setup} next chord locked trick`);
    if (browsed === startSet) {
      assert.notEqual(f2.iceshow.upcoming[browsed].index, startTrick);
    }
    // Check explorer did not brake on set or next chord (same speed as idle).
    if (setup === 'explorer') {
      const spdE = Math.hypot(e.state.vel.x, e.state.vel.y);
      const spdP = Math.hypot(plain.state.vel.x, plain.state.vel.y);
      assert.ok(Math.abs(spdE - spdP) < 0.05, `explorer speed drifted: ${spdE} vs ${spdP}`);
    }
    // Check simulation did not trigger a foot-straighten from masked button 12.
    if (setup === 'simulation') {
      assert.deepEqual(e.steering.full?.feet, plain.steering.full?.feet);
    }
  }
});

test('live Ice Show and saved-show playback produce identical trick names, clips, sets, and ticks', () => {
  for (const setup of ['simulation', 'explorer']) {
    const live = new IceEngine();
    live.configure({setup, style: 'showman'});
    live.start({mode: 'iceshow', venue: 'championship', track: 2, costume: 1});
    // Lights down (2 s = 240 ticks).
    advanceTicks(live, 252, () => ({hardware: pad([], [])}));
    // Choose specific tricks on skating, slow, and air, and fire them.
    live.chooseTrick('skating', 5); // Hydroblade
    advanceTicks(live, 12, () => ({hardware: pad([], [])}));
    advanceTicks(live, 18, () => ({hardware: pad(['m'], [])}));
    advanceTicks(live, 180, () => ({hardware: pad([], [])}));
    live.chooseTrick('skating', 8); // Split slide (off ice)
    advanceTicks(live, 12, () => ({hardware: pad([], [])}));
    advanceTicks(live, 18, () => ({hardware: pad(['m'], [])}));
    advanceTicks(live, 160, () => ({hardware: pad([], [])}));
    live.chooseTrick('skating', null); // back to auto-cycle -> index 0 (Cartwheel)
    advanceTicks(live, 12, () => ({hardware: pad([], [])}));
    advanceTicks(live, 18, () => ({hardware: pad(['m'], [])}));
    advanceTicks(live, 60, () => ({hardware: pad([], [])}));
    const savedJson = live.exportIceShow();
    const liveLog = live.iceshow.trickLog.map(({tick, name, clip, set}) => ({tick, name, clip, set}));
    assert.deepEqual(liveLog.map(x => x.name), [
      SHOW_TRICKS.skating[5].name,
      SHOW_TRICKS.skating[8].name,
      SHOW_TRICKS.skating[0].name,
    ]);

    const play = new IceEngine();
    const startSnap = play.replayIceShow(savedJson);
    assert.equal(startSnap.mode, 'iceshow');
    assert.equal(startSnap.venue, 'championship');
    assert.equal(startSnap.track, 2);
    assert.equal(startSnap.iceshow.costume, 1);
    assert.equal(startSnap.iceshow.replaying, true);
    assert.equal(startSnap.style, 'showman');
    while (!play.finished) play.advance({}, 12);
    assert.equal(play.result.title, 'Show replay finished');
    assert.equal(play.player.divergence, null);
    const playLog = play.iceshow.trickLog.map(({tick, name, clip, set}) => ({tick, name, clip, set}));
    assert.deepEqual(playLog, liveLog, `${setup}: playback trick log must match live exactly`);
  }
});

test('full 60 s Ice Show plays bow before Curtain call end card and replays the bow', () => {
  const e = new IceEngine();
  e.configure({setup: 'explorer', style: 'classical'});
  e.start({mode: 'iceshow', venue: 'gala', track: 0, costume: 3});
  let sawBow = false;
  let sawBowBeforeFinish = false;
  for (let i = 0; i < 800 && !e.finished; i++) {
    const f = e.advance({hardware: pad(i === 30 ? ['m'] : [], [])}, 12);
    if (f.iceshow.phase === 'bow') {
      sawBow = true;
      if (f.choreo?.top?.kind === 'bow' && !f.finished) sawBowBeforeFinish = true;
    }
  }
  assert.equal(e.finished, true);
  assert.equal(sawBow, true);
  assert.equal(sawBowBeforeFinish, true, 'bow plan must play before finished end card');
  assert.equal(e.result.title, 'Curtain call');
  assert.equal(e.result.protocol, undefined);
  assert.equal(e.result.medal, undefined);
  assert.equal(e.result.xp, undefined);
  assert.equal(e.career.xp, undefined);
  assert.equal(e.career.profile.xp, 0);
  // Save and watch back including the bow.
  const saved = e.exportIceShow();
  const play = new IceEngine();
  play.replayIceShow(saved);
  let playSawBow = false;
  for (let i = 0; i < 800 && !play.finished; i++) {
    const f = play.advance({}, 12);
    if (f.iceshow.phase === 'bow' && f.choreo?.top?.kind === 'bow') playSawBow = true;
  }
  assert.equal(playSawBow, true);
  assert.equal(play.result.title, 'Show replay finished');
  assert.throws(() => play.replayIceShow('{"schema":"edgework-iceshow/0"}'), /outdated/);
});

test('a show is skated in the style chosen for it, and that style stays in the show', () => {
  const e = new IceEngine();
  for (const {id} of e.catalog().choreoStyles) {
    assert.equal(e.start({mode: 'iceshow', venue: 'gala', track: 0, costume: 0, style: id}).style, id);
  }
  advanceTicks(e, 252, () => ({hardware: pad([], [])}));
  const saved = e.exportIceShow();
  assert.equal(e.style, 'showman');
  assert.equal(e.start({mode: 'free'}).style, 'classical', 'free skating keeps her own style');
  assert.equal(e.replayIceShow(saved).style, 'showman');
  assert.equal(e.start({mode: 'free'}).style, 'classical', 'so does free skating after a show replay');
  assert.throws(() => e.start({mode: 'iceshow', style: 'nope'}), /Unknown style/);
  assert.equal(e.mode, 'free', 'a refused show leaves the run alone');
});
