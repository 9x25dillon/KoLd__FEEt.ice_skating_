// Forward stroking as it is drawn (scripts/stride.gd). Every stroke here is one the real engine took under a player's
// controls (tools/stride_clip.mjs), posed by the real skater script and measured joint by joint (tools/stride_lab.gd).
// Limits sit a little outside what was measured on 2026-12-26; where the old drawing's figure is known it is given.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {IceEngine} from '../bridge/engine.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const none = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status !== 0 && `no Godot (${godot})`;
const dir = mkdtempSync(join(tmpdir(), 'stride-'));
process.on('exit', () => rmSync(dir, {recursive: true, force: true}));

const run = (command, args) => new Promise((done, failed) => {
  const child = spawn(command, args, {timeout: 80000});
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', part => out += part);
  child.on('error', failed).on('close', code => code || /SCRIPT ERROR|Parse Error/.test(out) ? failed(Error(`${command} ${args.join(' ')}\n${out}`)) : done(out));
});
const lab = async (scene, ...display) => {
  const out = join(dir, `${scene}${display.join('')}.drawn.json`);
  await run(godot, ['--headless', '--path', root, '--script', 'res://tools/stride_lab.gd', '--', `--clip=${join(dir, scene)}.json`, `--out=${out}`, ...display]);
  return JSON.parse(readFileSync(out, 'utf8'));
};
/** @type {Promise<Record<string, any>>} */
const drawn = none ? Promise.resolve({}) : (async () => {
  const scenes = ['slow', 'fast', 'left', 'right', 'cross', 'coast', 'stand'];
  await Promise.all([...scenes.map(scene => run(process.execPath, [join(root, 'tools/stride_clip.mjs'), scene, join(dir, `${scene}.json`)])), run(process.execPath, [join(root, 'tools/pose_clip.mjs'), join(dir, 'tricks.json')])]);
  const [fast144, ragged, tricks, ...rest] = await Promise.all([lab('fast', '--hz=144'), lab('fast', '--uneven'), lab('tricks'), ...scenes.map(scene => lab(scene))]);
  return {...Object.fromEntries(scenes.map((scene, i) => [scene, rest[i]])), fast144, ragged, tricks};
})();
drawn.catch(() => {});

/** The strokes of a clip, without its first, which begins from a standing pose, and its last, which is cut off. */
const strokes = film => film.pushes.slice(1, -1).map((push, k) => {
  const from = push.tick/120, until = film.pushes[k+2].tick/120;
  const rows = film.rows.filter(r => r.t > from && r.t < until).map(r => ({...r, since: r.t-from, left: until-r.t, pushing: r.feet[push.foot], skating: r.feet[1-push.foot]}));
  return {foot: push.foot, side: push.foot ? 1 : -1, long: until-from, rows, name: `${film.scene} ${from.toFixed(2)} s, ${push.foot ? 'right' : 'left'}`,
    at: since => rows.reduce((a, b) => Math.abs(b.since-since) < Math.abs(a.since-since) ? b : a)};
});
const every = {skip: none, timeout: 90000};
const stroking = async () => {const d = await drawn; return ['slow', 'fast', 'left', 'right'].flatMap(scene => strokes(d[scene]));};
const mean = list => list.reduce((a, b) => a+b, 0)/list.length;
/** m from the skating foot to the pushing foot, out to the side, as the push ends. */
const width = s => s.side*(s.at(.31).pushing.sole[0]-s.at(.31).skating.sole[0]);

test('the engine tells the drawing when her next push is due, and changes nothing by it', () => {
  for (const held of [false, true]) {
    const e = new IceEngine(), plain = new IceEngine();
    const said = [], pushes = [];
    for (const it of [e, plain]) it.start({mode: 'free'});
    plain.beat = () => null;
    for (let i = 0, was = 0; i < 2400; i++) {
      const f = e.advance({pushHeld: held}, 1);
      plain.advance({pushHeld: held}, 1);
      said.push(f.beat ?? Infinity);
      if (f.state.strokeTime > was) pushes.push(i);
      was = f.state.strokeTime;
    }
    assert.deepEqual(e.state, plain.state);
    assert.ok(pushes.length > 10, `${pushes.length} pushes`);
    for (const p of pushes.slice(1)) for (let early = 2; early <= 30; early++) assert.ok(Math.abs(said[p-early]-early) <= 2, `held ${held}: ${early} ticks before the push at ${p} it says ${said[p-early]}`);
  }
});

test('LOAD: the feet are together and both knees deeply bent, left and right in turn', every, async () => {
  const all = await stroking();
  assert.ok(all.length > 25, `${all.length} strokes`);
  for (const [i, s] of all.entries()) {
    const r = s.at(.03);
    assert.ok(Math.abs(r.pushing.sole[0]-r.skating.sole[0]) < .17, `${s.name}: the feet are ${Math.abs(r.pushing.sole[0]-r.skating.sole[0])} m apart (it was .24)`);
    for (const foot of [r.pushing, r.skating]) assert.ok(foot.knee > 55, `${s.name}: a knee is bent ${foot.knee} degrees`);
    if (i && all[i-1].name.split(' ')[0] === s.name.split(' ')[0]) assert.notEqual(s.foot, all[i-1].foot, `${s.name}: the same foot twice`);
  }
});

test('PUSH: out to the side and back off the inside edge, the whole blade down and never the pick', every, async () => {
  for (const s of await stroking()) {
    // Down until the solver's force ends, .30 s in, but for the last frame of one that runs out of leg.
    for (const r of s.rows.filter(r => r.since > .12 && r.since < .28)) {
      assert.ok(r.pushing.edge > 5, `${s.name}: ${r.pushing.edge} degrees of inside edge`);
      assert.ok(r.pushing.pick > r.pushing.heel-.003 && r.pushing.low < .003, `${s.name}: at ${r.since} s the pick is ${r.pushing.pick} up and the heel ${r.pushing.heel}`);
    }
    assert.ok(s.rows.find(r => r.since > .12 && r.pushing.low > .003).since < .35, `${s.name}: the blade stays down after the push`);
    assert.ok(s.at(.28).pushing.edge > s.at(.12).pushing.edge+9, `${s.name}: the edge does not deepen`);
    const [a, b] = [s.at(.03).pushing.sole, s.at(.28).pushing.sole];
    assert.ok(s.side*(b[0]-a[0]) > .12 && b[2]-a[2] > .07, `${s.name}: the foot goes ${s.side*(b[0]-a[0])} m out and ${b[2]-a[2]} m back (it was 0 and 0)`);
  }
});

test('GLIDE: over one bent leg, the other long behind her, turned out and pointed', every, async () => {
  for (const s of await stroking()) {
    for (const r of s.rows.filter(r => r.since > .40 && r.left > .19)) {
      assert.ok(r.skating.low < .002 && r.pushing.low > .02, `${s.name}: at ${r.since} s the blades are ${r.skating.low} and ${r.pushing.low} up`);
      assert.ok(Math.abs(r.skating.over) < .04, `${s.name}: her weight is ${r.skating.over} m to the side of the blade she is on`);
      assert.ok(r.skating.knee > 45, `${s.name}: she glides on a knee bent ${r.skating.knee} degrees`);
    }
    const far = s.rows.reduce((a, b) => b.pushing.sole[2]-b.hips[2] > a.pushing.sole[2]-a.hips[2] ? b : a);
    assert.ok(far.pushing.sole[2]-far.hips[2] > .42, `${s.name}: the free foot gets ${far.pushing.sole[2]-far.hips[2]} m behind her`);
    assert.ok(far.pushing.knee < 32, `${s.name}: the free knee is bent ${far.pushing.knee} degrees`);
    assert.ok(far.pushing.out > 75 && far.pushing.point > 15, `${s.name}: the free foot is turned out ${far.pushing.out} and pointed down ${far.pushing.point}`);
  }
});

test('RECOVER: the skating knee rises softly as the free foot comes in, and bends again to load', every, async () => {
  for (const [i, s] of (await stroking()).entries()) {
    const tall = Math.min(...s.rows.filter(r => r.since > .4).map(r => r.skating.knee)), last = s.rows.at(-1), next = (await stroking())[i+1];
    assert.ok(s.at(.03).skating.knee-tall > 9, `${s.name}: it rises ${s.at(.03).skating.knee-tall} degrees`);
    assert.ok(Math.abs(last.pushing.sole[0]-last.skating.sole[0]) < .20, `${s.name}: the free foot ends ${Math.abs(last.pushing.sole[0]-last.skating.sole[0])} m from the other`);
    // The same knee is the pushing one of the next stroke, and deepest as that gets under way.
    if (next?.name.split(' ')[0] !== s.name.split(' ')[0]) continue;
    const deep = Math.max(...next.rows.filter(r => r.since < .12).map(r => r.pushing.knee));
    assert.ok(deep-tall > 9, `${s.name}: it bends ${deep-tall} degrees for the next push`);
  }
});

test('the push drives the speed: it rises only while a leg is pushing, and with no push there is no stroke', every, async () => {
  for (const s of await stroking()) {
    const gained = (from, to) => s.rows.slice(1).reduce((sum, r, i) => sum+(r.since > from && r.since <= to ? Math.max(0, r.speed-s.rows[i].speed) : 0), 0);
    assert.ok(gained(0, .32) > .04, `${s.name}: the push adds ${gained(0, .32)} m/s`);
    assert.ok(gained(.34, 9) < .001, `${s.name}: she gains ${gained(.34, 9)} m/s gliding`);
    s.rows.slice(1).forEach((r, i) => {
      const was = s.rows[i], goes = s.side*(r.pushing.sole[0]-was.pushing.sole[0])/(r.t-was.t);
      if (r.since > .06 && r.speed > was.speed+.0005) assert.ok(goes > .1, `${s.name}: at ${r.since} s she gains speed on a leg that goes out at ${goes} m/s`);
      if (r.pushing.low < .002 && goes > .2) assert.ok(r.since < .34, `${s.name}: at ${r.since} s a leg pushes and nothing drives her`);
    });
  }
  const {coast} = await drawn;
  assert.equal(coast.pushes.length, 1);
  const after = coast.rows.filter(r => r.t > coast.pushes[0].tick/120+2.3);
  assert.ok(after.length > 100);
  for (const [i, r] of after.entries()) for (const foot of [0, 1]) {
    assert.ok(r.feet[foot].low < .002, `one push, then ${r.t} s: a foot is up`);
    const was = after[Math.max(0, i-1)].feet[foot].sole, now = r.feet[foot].sole;
    assert.ok(Math.hypot(now[0]-was[0], now[2]-was[2])*60 < .06, `one push, then ${r.t} s: a foot still moves`);
  }
});

test('no blade on the ice slips sideways, whatever the display and however raggedly frames arrive', every, async () => {
  for (const [scene, film] of Object.entries(await drawn)) for (const r of film.rows) for (const foot of r.feet) {
    if (scene === 'tricks') continue; // Turns, jumps and spins, where a blade does pivot.
    if (r.t < .2) continue; // The clip starts from a standing pose at full speed; the game never does.
    assert.ok(!(foot.skid > .15), `${scene} ${r.t} s: a blade goes ${foot.skid} m/s across itself (it was up to .35)`);
    if (foot.low < .004) assert.ok(foot.knee > 24, `${scene} ${r.t} s: a knee over a blade is nearly straight, ${foot.knee} degrees`);
  }
  const d = await drawn, usual = strokes(d.fast).map(width);
  for (const other of [d.fast144, d.ragged]) strokes(other).map(width).forEach((w, i) => assert.ok(Math.abs(w-usual[i]) < .04, `stroke ${i} is ${w} m wide, not ${usual[i]}`));
});

test('faster is longer and deeper on the same beat, and no two strokes are quite alike', every, async () => {
  const {slow, fast} = await drawn, first = strokes(slow), quick = strokes(fast);
  assert.ok(width(first[0]) < .36 && width(first[0]) < width(first.at(-1))-.1, `from a standstill the strokes are ${first.map(width)} m wide`);
  assert.ok(mean(quick.map(width)) > .52, `at speed they are ${quick.map(width)}`);
  const deep = list => mean(list.map(s => s.at(.03).skating.knee));
  assert.ok(deep(quick) > deep(first)+5, `she loads ${deep(first)} degrees deep, and at speed ${deep(quick)}`);
  assert.ok(Math.abs(mean(quick.map(s => s.long))-mean(first.map(s => s.long))) < .01, 'the feet go quicker');
  quick.slice(2).forEach((s, i) => {
    const same = quick[i], off = Math.max(...[.1, .2, .3, .4, .5, .6].map(t => Math.hypot(...[0, 1, 2].map(m => s.at(t).pushing.sole[m]-same.at(t).pushing.sole[m]))));
    assert.ok(off > .008 && off < .09, `${s.name}: the foot is at most ${off} m from where it went in the stroke before`);
  });
});

test('all of her leans into the curve as the sim does, the head is up and the arms hang easy, a little behind the shoulders', every, async () => {
  const d = await drawn;
  for (const [scene, to] of [['left', 1], ['right', -1], ['cross', 1]]) {
    const all = strokes(d[scene]);
    // Not only on the whole: the inside foot's push neither stands her up nor goes wider than the outside foot's.
    for (const s of all) for (const r of s.rows) assert.ok(r.trunk_left*to > .8*r.lean*to-5.5, `${s.name}, ${r.since.toFixed(2)} s in: she stands up to ${r.trunk_left*to} degrees where the sim leans ${r.lean*to}`);
    const [inside, outside] = [-1, 1].map(at => mean(all.filter(s => s.side*to === at).map(width)));
    assert.ok(inside < outside+.08, `${scene}: the inside foot goes ${inside} m out and the outside one ${outside}`);
    for (let i = 1; i+1 < all.length; i += 2) {
      const pair = [...all[i].rows, ...all[i+1].rows], lean = mean(pair.map(r => r.lean)), trunk = mean(pair.map(r => r.trunk_left));
      assert.ok(lean*to > 3 && Math.abs(trunk-lean) < 2, `${all[i].name}: she leans ${trunk} degrees and the sim ${lean}`);
    }
  }
  for (const s of await stroking()) for (const r of s.rows) {
    assert.ok(Math.abs(r.gaze_down) < 8 && r.trunk_fwd > 2 && r.trunk_fwd < 14, `${s.name}: she looks ${r.gaze_down} down and is bent ${r.trunk_fwd} forward`);
    for (const arm of r.arms) {
      assert.ok(arm.elbow > 18 && arm.elbow < 65, `${s.name}: an elbow is bent ${arm.elbow} degrees`);
      assert.ok(Math.abs(arm.hand[0]) < .37 && arm.hand[1] < -.22, `${s.name}: a hand is ${Math.abs(arm.hand[0])} m out and ${-arm.hand[1]} m down (it was .41 and .12)`);
    }
  }
  // When in the left-right cycle each is furthest on, by its first harmonic: s after a right push begins.
  const all = strokes(d.fast).slice(1, -1), pairs = all.slice(0, all.length & ~1), cycle = 2*pairs[0].long, start = pairs[0].rows[0].t-pairs[0].rows[0].since;
  const swing = value => {
    const [c, s] = pairs.flatMap(p => p.rows).reduce(([c, s], r) => {const a = 2*Math.PI*(r.t-start)/cycle; return [c+value(r)*Math.cos(a), s+value(r)*Math.sin(a)];}, [0, 0]);
    return {when: ((Math.atan2(s, c)/2/Math.PI*cycle)%cycle+cycle)%cycle, by: Math.hypot(c, s)*2/pairs.flatMap(p => p.rows).length};
  };
  const f = pairs[0].foot, shoulders = swing(r => pairs[0].side*r.shoulders), hands = swing(r => r.arms[1-f].hand[2]-r.arms[f].hand[2]);
  assert.ok(hands.when-shoulders.when > .05 && hands.when-shoulders.when < .2, `the hands come ${hands.when-shoulders.when} s after the shoulders`);
  assert.ok(hands.by > .1 && hands.by < .35, `one hand gets ${hands.by} m ahead of the other`);
  for (const r of d.stand.rows.filter(r => r.t > .7 && r.t < d.stand.pushes[0].tick/120-.05)) {
    for (const arm of r.arms) assert.ok(Math.abs(arm.hand[0]) < .32 && arm.hand[1] < -.25, `standing, a hand is ${Math.abs(arm.hand[0])} m out and ${-arm.hand[1]} m down`);
    for (const foot of r.feet) assert.ok(Math.abs(foot.edge) < 1, `standing still, a blade rocks to ${foot.edge} degrees`);
  }
});

test('only the strokes are new: gliding backward out of a jump or a spin, the free leg is still held long behind her', every, async () => {
  const {tricks} = await drawn, {frames} = JSON.parse(readFileSync(join(dir, 'tricks.json'), 'utf8'));
  let since = 0, seen = 0;
  for (const r of tricks.rows) {
    const s = frames[Math.min(r.tick, frames.length-1)].state;
    since = r.move === 0 && r.jump !== 2 && s.blade[s.supportFoot].longSpeed < -.8 ? since+1/60 : 0;
    if (since < .5) continue;
    seen++;
    const free = r.feet[1-s.supportFoot].ankle[2];
    assert.ok(free > .35, `${r.t.toFixed(2)} s: the free foot is ${free} m behind her (it was .41 to .68)`);
  }
  assert.ok(seen > 150, `${seen} frames`);
});
