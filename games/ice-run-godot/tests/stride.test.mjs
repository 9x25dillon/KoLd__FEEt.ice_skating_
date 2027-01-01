// Forward stroking as it is drawn (scripts/stride.gd). Every stroke here is one the real engine took under a player's
// controls (tools/stride_clip.mjs), posed by the real skater script and measured joint by joint (tools/stride_lab.gd).
// Limits sit a little outside what was measured on 2026-12-26; where the old drawing's figure is known it is given.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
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
/** Curves deep enough that the solver calls the pushes crossovers: under assisted steering, and in the setups people play, Blade Explorer (which the game opens in) and Simulation. */
const crossing = ['cross', 'crossright', 'eight', 'snake', 'hard', 'explorer', 'over', 'simulation'];
/** As the owner plays: Full Repertoire, coached, where a held push comes twice a second. */
const coached = ['coached', 'coachcurve'];
/** @type {Promise<Record<string, any>>} */
const drawn = none ? Promise.resolve({}) : (async () => {
  const scenes = ['slow', 'fast', 'left', 'right', ...crossing, ...coached, 'held', 'coast', 'stand', 'edge', 'oneleg', 'fall', 'swerve'];
  await Promise.all([...scenes.map(scene => run(process.execPath, [join(root, 'tools/stride_clip.mjs'), scene, join(dir, `${scene}.json`)])), run(process.execPath, [join(root, 'tools/pose_clip.mjs'), join(dir, 'tricks.json')])]);
  const [fast144, ragged, tricks, ...rest] = await Promise.all([lab('fast', '--hz=144'), lab('fast', '--uneven'), lab('tricks'), ...scenes.map(scene => scene === 'hard' ? lab(scene, '--marks') : lab(scene))]);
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
/** m the right foot is to the right of the left one: less than nothing with her feet crossed. */
const apart = r => r.feet[1].sole[0]-r.feet[0].sole[0];
/** Each time her feet cross, until they are uncrossed: `over` has gone over the other, and `down` is while both are on the ice. */
const crossings = film => {
  const all = [];
  film.rows.forEach((r, i) => {
    if (r.t > .3 && apart(r) < 0) apart(film.rows[i-1]) < 0 && all.length ? all.at(-1).push(r) : all.push([r]);
  });
  return all.filter(rows => rows.at(-1) !== film.rows.at(-1)).map(rows => {
    const over = rows[0].feet[0].sole[2] < rows[0].feet[1].sole[2] ? 0 : 1, under = 1-over;
    return {over, under, rows, down: rows.filter(r => r.feet.every(foot => foot.low < .003)), ahead: r => r.feet[under].sole[2]-r.feet[over].sole[2],
      name: `${film.scene} ${rows[0].t.toFixed(2)} s, ${over ? 'right' : 'left'} foot over`};
  });
};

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

test('the engine says which foot she is kept on: a chosen one at once, one lifted by steering only when it lasts', () => {
  // Held on the left foot from tick 400 to 1000. The feet push in turn, and one off the ice moves nothing.
  const e = new IceEngine(), plain = new IceEngine(), said = [], pushes = [];
  for (const it of [e, plain]) it.start({mode: 'free'});
  plain.beat = plain.kept = () => null;
  for (let i = 0, was = 0; i < 1100; i++) {
    const hands = {pushHeld: true, weight: i < 400 || i >= 1000 ? .5 : 0}, f = e.advance(hands, 1);
    plain.advance(hands, 1);
    said.push({beat: f.beat ?? Infinity, kept: f.kept});
    if (f.state.strokeTime > was) pushes.push({at: i, foot: f.state.strokeFoot});
    was = f.state.strokeTime;
    const [left, right] = f.state.blade;
    assert.equal(f.kept, left.inContact && !right.inContact ? 0 : null, `tick ${i}: kept on ${f.kept}`);
  }
  assert.deepEqual(e.state, plain.state);
  const held = pushes.filter(p => p.at > 440 && p.at < 1000);
  assert.ok(held.some(p => p.foot === 0) && held.some(p => p.foot === 1), `${held.map(p => p.foot)}`);
  for (const p of held) for (let early = 2; early <= 30; early++) {
    const beat = said[p.at-early].beat;
    if (p.foot === 0) assert.ok(Math.abs(beat-early) <= 2, `${early} ticks before the push at ${p.at} it says ${beat}`);
    else assert.ok(beat > 60, `${early} ticks before the idle push at ${p.at} it says ${beat}`);
  }
  // Assisted steering with the stick held square to her: the steering itself puts her on one foot, as a rule for less than .3 s.
  // When it lasts she is kept on it, unless she is pushing her way round on crossovers, which take both feet.
  for (const pushing of [false, true]) {
    const d = new IceEngine();
    d.start({mode: 'free'});
    let alone = 0, told = 0, crossing = 0;
    for (let i = 0; i < 1400; i++) {
      if (i === 400) d.cruise = pushing;
      const {x, y} = d.state.heading, f = d.advance(i < 400 ? {} : {lx: -y, ly: x}, 1), [left, right] = f.state.blade;
      alone = left.inContact === right.inContact ? 0 : alone+1;
      if (alone < 50) assert.equal(f.kept, null, `tick ${i}: kept on ${f.kept} after ${alone} ticks`);
      if (alone > 60) {
        const crosses = f.state.crossover && f.beat !== null;
        assert.equal(f.kept, crosses ? null : left.inContact ? 0 : 1, `tick ${i}: kept on ${f.kept} after ${alone} ticks, crossover ${f.state.crossover}, next push in ${f.beat}`);
        crossing += crosses;
      }
      told += f.kept !== null;
    }
    assert.ok(pushing ? crossing > 200 : told > 200 && !crossing, `pushing ${pushing}: kept for ${told} ticks, crossing for ${crossing}`);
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

test('CROSSOVER, over: in a deep curve to either side the outside foot passes over the toe of the other and is set down across it', every, async () => {
  const d = await drawn;
  for (const scene of crossing) {
    const all = crossings(d[scene]);
    assert.ok(all.length >= (scene === 'snake' ? 3 : 4), `${scene}: her feet cross ${all.length} times (they never did)`);
    if (['eight', 'snake', 'hard', 'explorer'].includes(scene)) assert.equal(new Set(all.map(c => c.over)).size, 2, `${scene}: only the ${all[0].over ? 'right' : 'left'} foot ever goes over`);
    for (const c of all) {
      const first = c.rows[0], lands = c.down[0];
      assert.ok(Math.abs(first.lean) > 7 && c.over === (first.lean > 0 ? 1 : 0), `${c.name}, leaning ${first.lean} to the left`);
      assert.ok(first.feet[c.over].low > .06 && c.ahead(first) > .2, `${c.name}: it passes the other ${first.feet[c.over].low} m up and ${c.ahead(first)} m ahead`);
      assert.ok(lands && -apart(lands) > .08 && c.ahead(lands) > .17, `${c.name}: it is set down ${lands && -apart(lands)} m across and ${lands && c.ahead(lands)} m ahead`);
      assert.ok(d[scene].pushes.some(p => Math.abs(lands.t-p.tick/120) < .05), `${c.name}: it comes down at ${lands.t} s, and no push begins`);
      for (const r of c.rows) if (r.feet[c.over].low < .002) assert.ok(r.feet[c.over].knee > 50, `${c.name}: at ${r.t} s she is on a knee bent ${r.feet[c.over].knee} degrees`);
    }
  }
  for (const scene of ['slow', 'fast', 'left', 'right', 'coast', 'stand']) assert.equal(crossings(d[scene]).length, 0, `${scene}: her feet cross`);
});

test('CROSSOVER, under: the inside foot pushes out beneath her off its outside edge, if the push moves her, and comes back behind the other', every, async () => {
  const d = await drawn, seen = {moved: 0, idle: 0};
  for (const scene of crossing) for (const c of crossings(d[scene])) {
    const [from, to] = [c.down[0], c.down.at(-1)], last = c.rows.at(-1), moved = to.speed > from.speed;
    const out = apart(from)-apart(to), back = to.feet[c.under].sole[2]-from.feet[c.under].sole[2];
    seen[moved ? 'moved' : 'idle']++;
    if (moved) {
      const [bent, long] = [from, to].map(r => r.feet[c.under].knee);
      assert.ok(out > .06 && back > .12, `${c.name}: the foot beneath goes ${out} m out and ${back} m back`);
      assert.ok(bent > 48 && bent-long > 8, `${c.name}: the leg beneath straightens from ${bent} degrees to ${long}`);
    }
    // Steered so hard that the solver has this foot in the air, its turn gives her nothing: it only steps out from there.
    else assert.ok(Math.abs(out) < .04 && Math.abs(back) < .04, `${c.name}: nothing drives her, and the foot beneath goes ${out} m out and ${back} m back`);
    for (const r of c.down) {
      const foot = r.feet[c.under];
      if (moved && r.t > from.t+.05) assert.ok(foot.edge < -12, `${c.name}: at ${r.t} s it is ${-foot.edge} degrees on its outside edge`);
      assert.ok(foot.pick > foot.heel-.003, `${c.name}: at ${r.t} s it is on its pick`);
    }
    assert.ok(last.feet[c.under].low > .02 && -c.ahead(last) < -.4, `${c.name}: it comes back ${last.feet[c.under].low} m up and ${c.ahead(last)} m behind the other`);
    const next = d[scene].pushes.find(p => p.tick/120 > last.t), then = next && d[scene].rows.find(r => r.t >= next.tick/120);
    if (then) assert.ok(apart(then) > .09, `${c.name}: her feet are ${apart(then)} m apart as the next push begins`);
  }
  assert.ok(seen.moved >= 24 && seen.idle >= 3, JSON.stringify(seen));
});

test('held on one foot in a deep curve she does not cross them, and does again when she is let go', every, async () => {
  const {held} = await drawn, all = crossings(held);
  for (const r of held.rows.filter(r => r.t > 4 && r.t < 6.6)) {
    assert.ok(Math.abs(r.lean) > 20 && r.feet[1].low < .003, `${r.t} s: leaning ${r.lean}, the blade she is held on is ${r.feet[1].low} m up`);
    assert.ok(apart(r) > .08, `${r.t} s: the other foot is ${apart(r)} m to its own side`);
  }
  assert.ok(all.filter(c => c.rows.at(-1).t < 4).length > 1 && all.some(c => c.rows[0].t > 6.6), `her feet cross at ${all.map(c => c.rows[0].t)} s`);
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
    // Held on one foot, or down, she is drawn as the solver has her, and there a blade can really skid. The stride has
    // put an end to it within a tenth of a second of taking over.
    // Getting up, the clip has her legs: the stride answers for them from the frame it lets go.
    if (r.fallen || r.rising || ['edge', 'fall'].includes(scene) && r.stride.weight < .3) continue;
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
  // (Crossing her feet, she has her shoulders turned in to the middle of the curve, and bends that way a little too.)
  for (const [scene, to, off] of [['left', 1, 2], ['right', -1, 2], ['cross', 1, 3], ['crossright', -1, 3]]) {
    const all = strokes(d[scene]);
    // Not only on the whole: the inside foot's push neither stands her up nor goes wider than the outside foot's.
    for (const s of all) for (const r of s.rows) assert.ok(r.trunk_left*to > .8*r.lean*to-5.5, `${s.name}, ${r.since.toFixed(2)} s in: she stands up to ${r.trunk_left*to} degrees where the sim leans ${r.lean*to}`);
    const [inside, outside] = [-1, 1].map(at => mean(all.filter(s => s.side*to === at).map(width)));
    assert.ok(inside < outside+.08, `${scene}: the inside foot goes ${inside} m out and the outside one ${outside}`);
    for (let i = 1; i+1 < all.length; i += 2) {
      const pair = [...all[i].rows, ...all[i+1].rows], lean = mean(pair.map(r => r.lean)), trunk = mean(pair.map(r => r.trunk_left));
      assert.ok(lean*to > 3 && Math.abs(trunk-lean) < off, `${all[i].name}: she leans ${trunk} degrees and the sim ${lean}`);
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

/** Where each foot is in the world, m, so that a jump of her own body counts too. */
const steps = film => film.rows.slice(1).flatMap((r, i) => r.t < .3 ? [] : [0, 1].map(foot => ({t: r.t, foot, by: Math.hypot(...[0, 1, 2].map(k => r.feet[foot].ankle[k]-film.rows[i].feet[foot].ankle[k]))})));
const furthest = film => steps(film).reduce((a, b) => b.by > a.by ? b : a);

test('kept on one foot she is drawn on that foot alone: an edge, not a stroke', every, async () => {
  const {edge} = await drawn, {frames} = JSON.parse(readFileSync(join(dir, 'edge.json'), 'utf8'));
  let on = null, since = 0;
  const seen = [0, 0];
  for (const r of edge.rows) {
    const kept = frames[Math.min(r.tick, frames.length-1)].kept;
    since = kept === on ? since+1/60 : 0;
    on = kept;
    if (kept === null || since < .9) continue;
    seen[kept]++;
    assert.ok(r.feet[kept].low < .002, `${r.t} s: the blade she is on is ${r.feet[kept].low} m up`);
    assert.ok(r.feet[1-kept].sole[1] > .12 && r.feet[1-kept].sole[2] > .12, `${r.t} s: the other foot is ${r.feet[1-kept].sole[1]} m up and ${r.feet[1-kept].sole[2]} behind`);
  }
  assert.ok(seen[0] > 60 && seen[1] > 60, `${seen} frames`);
});

test('kept on one foot and pushing, the free leg makes the pushes that move her and no others', every, async () => {
  const {oneleg} = await drawn;
  const during = (p, from, to) => oneleg.rows.filter(r => r.t > p.tick/120+from && r.t < p.tick/120+to);
  const seen = {moved: 0, idle: 0};
  for (const p of oneleg.pushes.filter(p => p.tick > 300 && p.tick < 780)) {
    const all = during(p, 0, .32), moved = all.at(-1).speed-all[0].speed > .05;
    seen[moved ? 'moved' : 'idle']++;
    for (const r of during(p, .1, .27)) {
      assert.ok(r.feet[0].low < .002, `${r.t} s: the foot she is on is ${r.feet[0].low} m up`);
      if (moved) assert.ok(r.feet[1].low < .006, `${r.t} s: she is driven, and the free blade is ${r.feet[1].low} m up`);
      else assert.ok(r.feet[1].low > .05, `${r.t} s: nothing drives her, and the free blade is ${r.feet[1].low} m up`);
    }
    if (moved) assert.ok(during(p, .26, .30)[0].feet[1].sole[0]-during(p, .26, .30)[0].feet[0].sole[0] > .33, `${p.tick/120} s: the leg does not push out`);
  }
  assert.ok(seen.moved >= 2 && seen.idle >= 2, JSON.stringify(seen));
});

test('a fall in the middle of a stroke does not throw her feet, and she strokes again when she is up', every, async () => {
  const {fall} = await drawn;
  assert.ok(fall.rows.some(r => r.fallen));
  const far = furthest(fall);
  assert.ok(far.by < .19, `${far.t} s: a foot goes ${far.by} m in one frame (it was .16)`);
  const up = fall.rows.findLast(r => r.fallen).t, later = fall.rows.filter(r => r.t > up+1);
  const rising = fall.rows.filter(r => r.rising).map(r => r.t);
  assert.ok(rising.length && rising.at(-1)-up < 1, `getting up is drawn until ${rising.at(-1)} s, and she was up at ${up} s`);
  assert.ok(Math.max(...later.map(r => Math.abs(r.feet[0].sole[0]-r.feet[1].sole[0]))) > .3, 'no stroke after the fall');
});

/** m between two straight pieces, each from one point to another. */
const between = ([a, b], [c, d]) => {
  const less = (p, q) => p.map((v, k) => v-q[k]), dot = (p, q) => p.reduce((sum, v, k) => sum+v*q[k], 0), clip = v => Math.min(1, Math.max(0, v));
  const [u, v, w] = [less(b, a), less(d, c), less(a, c)], [uu, vv, uv] = [dot(u, u), dot(v, v), dot(u, v)];
  let s = clip((uv*dot(v, w)-dot(u, w)*vv)/(uu*vv-uv*uv || 1));
  const t = clip((uv*s+dot(v, w))/vv);
  s = clip((uv*t-dot(u, w))/uu);
  return Math.hypot(...w.map((x, k) => x+u[k]*s-v[k]*t));
};
/** m between the middles of her shins, and of her thighs from half way down. On the skater's own mesh the legs touch from .08 and .13. */
const legs = r => {
  const [a, b] = r.feet, low = foot => [foot.hip.map((v, k) => (v+foot.knee_at[k])/2), foot.knee_at];
  return {shins: between([a.knee_at, a.ankle], [b.knee_at, b.ankle]), thighs: between(low(a), low(b))};
};

test('steered hard one way and then the other, and crossing her feet, she always has a blade under her, and no foot jumps, sinks or meets the other', every, async () => {
  const d = await drawn;
  for (const scene of ['swerve', ...crossing, ...coached]) {
    for (const r of d[scene].rows.filter(r => r.t > .3)) {
      const [a, b] = r.feet, {shins, thighs} = legs(r), at = `${scene} ${r.t} s`;
      assert.ok(Math.min(a.low, b.low) < .004, `${at}: no blade is on the ice`);
      assert.ok(Math.min(a.low, b.low) > -.004, `${at}: a blade is ${-Math.min(a.low, b.low)} m through the ice (it was .017)`);
      const gap = Math.hypot(...[0, 1, 2].map(k => a.sole[k]-b.sole[k]));
      assert.ok(gap > .085, `${at}: the feet are ${gap} m apart`);
      assert.ok(shins > .080 && thighs > .13, `${at}: her shins are ${shins} m apart and her thighs ${thighs} (it was .078 and .124)`);
    }
    const far = furthest(d[scene]);
    assert.ok(far.by < .115, `${scene} ${far.t} s: a foot goes ${far.by} m in one frame (it was .12)`);
  }
});

test('a blade she is drawn on leaves its line on the ice and one in the air none, whichever foot the solver has her on', every, async () => {
  const {hard} = await drawn, {frames} = JSON.parse(readFileSync(join(dir, 'hard.json'), 'utf8'));
  let other = 0;
  for (const foot of [0, 1]) {
    let wrong = 0;
    for (const r of hard.rows.filter(r => r.t > .3)) {
      const on = r.feet[foot].low < .002;
      // The ice hears of it every fourth tick, and a line starts from its second point.
      wrong = on === r.marks[foot] ? 0 : wrong+1;
      assert.ok(wrong < 5, `${r.t} s: the ${foot ? 'right' : 'left'} blade is ${r.feet[foot].low} m up and ${r.marks[foot] ? 'leaves a line' : 'leaves none'}`);
      other += on && !frames[Math.min(r.tick, frames.length-1)].state.blade[foot].inContact;
    }
  }
  assert.ok(other > 100, `she is on a foot the solver has in the air for ${other} frames`);
});

test('only the strokes are new: gliding backward out of a spin, the free leg is still held long behind her', every, async () => {
  const {tricks} = await drawn, {frames} = JSON.parse(readFileSync(join(dir, 'tricks.json'), 'utf8'));
  let since = 0, seen = 0;
  for (const r of tricks.rows) {
    const s = frames[Math.min(r.tick, frames.length-1)].state;
    // (Loading a jump, the free leg is the take-off's, which goes by the edge she is on.)
    since = r.move === 0 && r.jump === 0 && s.blade[s.supportFoot].longSpeed < -.8 ? since+1/60 : 0;
    if (since < .5) continue;
    seen++;
    const free = r.feet[1-s.supportFoot].ankle[2];
    assert.ok(free > .35, `${r.t.toFixed(2)} s: the free foot is ${free} m behind her (it was .41 to .68)`);
  }
  assert.ok(seen > 80, `${seen} frames`);
});

test('paused in the middle of a push she holds it: the leg does not go on pushing behind the menu', every, async () => {
  const {fast} = await drawn, clip = JSON.parse(readFileSync(join(dir, 'fast.json'), 'utf8'));
  // One push of each foot, stopped as it begins and half way through.
  await Promise.all(fast.pushes.slice(2, 4).flatMap(push => [6, 18].map(async into => {
    const cut = push.tick+into, scene = `paused${cut}`;
    writeFileSync(join(dir, `${scene}.json`), JSON.stringify({...clip, frames: clip.frames.slice(0, cut+1)}));
    const {rows} = await lab(scene, '--hold=1.5');
    const held = rows.filter(r => r.t > cut/120+.1), first = held[0], last = held.at(-1);
    assert.ok(last.t-first.t > 1.2, `held for ${last.t-first.t} s`);
    for (const foot of [0, 1]) {
      const moved = Math.hypot(...first.feet[foot].ankle.map((x, i) => x-last.feet[foot].ankle[i]));
      assert.ok(moved < .03, `${into} ticks into a push, held: the ${foot ? 'right' : 'left'} foot went ${moved.toFixed(2)} m`);
    }
  })));
});
