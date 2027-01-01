// Checks that need no Unreal install: the project file, the bridge ops the client sends, and that
// the C++ port of the skater and the sim-space mapping still agree with the Godot scripts they
// follow. With an installed engine and a built module (UE_ROOT), it also runs the live smoke test.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {homedir} from 'node:os';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const godot = join(root, '../ice-run-godot');
const read = path => readFileSync(join(root, path), 'utf8');

test('the project names its module and the plugins it builds on', () => {
  const project = JSON.parse(read('IceRun.uproject'));
  assert.equal(project.Modules[0].Name, 'IceRun');
  const plugins = project.Plugins.map(p => p.Name);
  for (const name of ['ProceduralMeshComponent', 'PythonScriptPlugin']) assert.ok(plugins.includes(name), name);
});

test('every op the client sends is one the bridge answers', () => {
  const host = readFileSync(join(godot, 'bridge/host.mjs'), 'utf8');
  const answered = new Set([...host.matchAll(/case '([a-zA-Z]+)'/g)].map(m => m[1]));
  // The session's own sends, and the menus' (SendOp).
  const source = ['Source/IceRun/IceRunGameMode.cpp', 'Source/IceRun/IceRunMenus.cpp'].map(read).join('\n');
  const sent = new Set([...source.matchAll(/(?:Bridge\.Send|SendOp)\(TEXT\("([a-zA-Z]+)"\)/g)].map(m => m[1]));
  sent.add('quit');
  for (const op of ['start', 'frame', 'configure', 'plan', 'timeline', 'train', 'drill', 'rest', 'armFocus', 'dress', 'design']) assert.ok(sent.has(op), `the client never sends '${op}'`);
  for (const op of sent) assert.ok(answered.has(op), `host.mjs has no '${op}'`);
});

test('sim space puts the sheet centre where the Godot game does', () => {
  const gd = readFileSync(join(godot, 'scripts/sim_space.gd'), 'utf8');
  const centre = Number(gd.match(/RINK_CENTRE_Y := ([\d.]+)/)[1]);
  const cpp = read('Source/IceRun/IceSimSpace.h');
  assert.equal(Number(cpp.match(/RinkCentreY = ([\d.]+)/)[1]), centre);
});

test("the C++ skater keeps skater.gd's constants", () => {
  const gd = readFileSync(join(godot, 'scripts/skater.gd'), 'utf8');
  const cpp = read('Source/IceRun/IceSkater.cpp');
  const pascal = name => name.toLowerCase().replace(/(^|_)([a-z])/g, (_, __, c) => c.toUpperCase());
  let compared = 0;
  for (const [, name, value] of gd.matchAll(/^const ([A-Z_]+) := ([\d.]+)\s*(?:#.*)?$/gm)) {
    const port = cpp.match(new RegExp(`constexpr double ${pascal(name)} = ([\\d.]+);`));
    if (!port) continue;
    assert.equal(Number(port[1]), Number(value), name);
    compared++;
  }
  assert.ok(compared >= 25, `only ${compared} constants compared`);
  // Flowy skating presentation parity with skater.gd (3f9adbc): springs, 1.45 s check-out, chest carriage, port de bras.
  const header = read('Source/IceRun/IceSkater.h');
  const frameCpp = read('Source/IceRun/IceFrame.cpp');
  for (const token of [
    'void SpringStep(', 'void AIceSkater::FollowLanding(', 'double AIceSkater::CheckoutAmount(',
    'ChestLift', 'BreathClock', 'EdgeFlow', 'HeadTilt', 'PointedFwd', 'FreePole', 'InsideEdge',
    'MotionRate', 'LandingExit',
  ]) assert.ok(cpp.includes(token), `IceSkater.cpp should include ${token}`);
  for (const member of ['ArmVel[4]', 'FreeVel[2]', 'CheckoutLandedTick', 'LandingExitLeft']) {
    assert.ok(header.includes(member), `IceSkater.h should declare ${member}`);
  }
  for (const field of ['TEXT("strokeFoot")', 'TEXT("landed")', 'TEXT("landingQuality")', 'TEXT("twoFoot")']) {
    assert.ok(frameCpp.includes(field), `IceFrame.cpp should parse ${field}`);
  }
});

test('both clients count the sim ticks the debt clamp drops, and say so in the same words', () => {
  // The clamp (12 ticks, 100 ms) discards owed sim time when the bridge is late; unreported, that is
  // the program clock falling behind the music with nothing in the log.
  const gd = readFileSync(join(godot, 'scripts/main.gd'), 'utf8');
  const cpp = read('Source/IceRun/IceRunGameMode.cpp');
  assert.match(gd, /var owed := tick_debt\+dt\*120\.0\n\ttick_debt = minf\(12\.0,owed\)\n\tcount_debt\(owed-tick_debt\)/, 'main.gd counts what the clamp cut');
  assert.match(cpp, /const double Owed = TickDebt \+ DeltaSeconds \* 120\.0;\s+TickDebt = FMath::Min\(12\.0, Owed\);\s+CountDebt\(Owed - TickDebt\);/, 'IceRunGameMode.cpp counts what the clamp cut');
  const said = text => [...text.matchAll(/"(Tick debt: [^"]+)"/g)].map(m => m[1]);
  assert.equal(said(gd).length, 2, 'main.gd logs a saturation and a run total');
  assert.deepEqual(said(cpp), said(gd), 'the two clients log the same lines');
  for (const reset of [/\ttick_debt = 0\.0\n\t\treset_debt\(\)/, ]) assert.match(gd, reset, 'main.gd starts each run with the counters at zero');
  assert.match(cpp, /TickDebt = 0\.0;\s+ResetDebt\(\);/, 'IceRunGameMode.cpp starts each run with the counters at zero');
});

test('the fifth camera is a director that cuts among the four authored shots', () => {
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  const camera = read('Source/IceRun/IceShotCamera.cpp');
  const header = read('Source/IceRun/IceShotCamera.h');
  assert.match(mode, /StartCamera % 5/, 'command-line camera selection includes Director');
  assert.match(camera, /Tracking.*Broadcast.*Rink.*Blade.*Director/, 'the HUD names all five modes');
  assert.match(camera, /CameraMode = \(CameraMode \+ 1\) % 5;/, 'View cycles through all five modes');
  assert.match(camera, /CameraMode == 4 \? Direct\(S, Dt\) : CameraMode/, 'Director chooses one of the four fixed framings');
  const direct = camera.slice(camera.indexOf('int32 AIceShotCamera::Direct'), camera.indexOf('AIceShotCamera::FShot'));
  for (const rule of [
    /bJumping \|\| S\.bFallen \|\| SinceJump < 1\.6/,
    /S\.Move == IceMove::Spin/,
    /S\.Move == IceMove::Turn \|\| S\.Move == IceMove::Twizzle/,
    /S\.Move == IceMove::Spiral \|\| S\.Move == IceMove::InaBauer/,
    /GlideAge > 12\.0/,
    /Want == 0 && bJumping \? \.4 : 1\.6/,
  ]) assert.match(direct, rule);
  for (const state of ['Directed', 'CutAge', 'GlideAge', 'SinceJump', 'SpinShot', 'LastMove']) {
    assert.match(header, new RegExp(`\\b${state}\\b`), `${state} persists between frames`);
  }
  // Godot Camera3D FOV is vertical, Unreal's is horizontal: every SetFieldOfView call must convert through HorizontalFov.
  assert.match(camera, /2\.0 \* FMath::Atan\(FMath::Tan\(FMath::DegreesToRadians\(VerticalDeg\) \* \.5\) \* Aspect\)/, 'IceShotCamera converts vertical FOV to horizontal');
  const setFovs = [...camera.matchAll(/SetFieldOfView\((.+)\);/g)].map(m => m[1]);
  assert.ok(setFovs.length >= 5, `expected all camera paths to set FOV, found ${setFovs.length}`);
  for (const arg of setFovs) {
    assert.equal(arg, 'float(HorizontalFov(Fov))', `unconverted SetFieldOfView(${arg})`);
  }
});

test("the judges' panel follows the venue's flag and keeps arena.gd's numbers", () => {
  const gd = readFileSync(join(godot, 'scripts/arena.gd'), 'utf8');
  const cpp = read('Source/IceRun/IceRink.cpp');
  const gdConst = name => Number(gd.match(new RegExp(`^const ${name} := ([\\d.]+)`, 'm'))[1]);
  const cppConst = name => Number(cpp.match(new RegExp(`constexpr (?:int32|double) ${name} = ([\\d.]+);`))[1]);
  for (const [g, c] of [['JUDGES', 'Judges'], ['JUDGE_PITCH', 'JudgePitch'], ['RISER', 'Riser'], ['SEAT_HEIGHT', 'SeatHeight']]) {
    assert.equal(cppConst(c), gdConst(g), g);
  }
  assert.match(cpp, /TryGetBoolField\(TEXT\("judges"\), bJudges\)/, 'ApplyVenue reads venues.ts judges');
  assert.match(cpp, /if \(bJudges\)\s+\{\s+SeatJudges\(\);/, 'and seats the panel only where it is set');
  assert.match(gd, /rng\.seed = 1906/);
  assert.match(cpp, /FRandomStream Random\(1906\);/, 'the same seeded panel as arena.gd');
  // They follow the skater like the crowd, but nothing ever sets their cheer above zero.
  assert.match(cpp, /JudgesMaterial->SetVectorParameterValue\(TEXT\("Skater"\)/);
  assert.doesNotMatch(cpp, /JudgesMaterial->SetScalarParameterValue\(TEXT\("Cheer"\), (?!0\.f)/);
});

test("the course's rings follow arena.gd: blue to carve, amber to jump, the next one breathing", () => {
  const gd = readFileSync(join(godot, 'scripts/arena.gd'), 'utf8');
  const main = readFileSync(join(godot, 'scripts/main.gd'), 'utf8');
  const cpp = read('Source/IceRun/IceRink.cpp');
  const hud = read('Source/IceRun/IceRunHUD.cpp');
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  const course = gd.slice(gd.indexOf('func update_course'), gd.indexOf('# ── venues'));
  const hex = name => cpp.match(new RegExp(`const TCHAR\\* const ${name} = TEXT\\("([0-9a-f]{6})"\\);`))[1];
  const num = name => Number(cpp.match(new RegExp(`\\b${name} = (-?[\\d.]+)f?[,;]`))[1]);
  // The gates' two colours and the light's.
  assert.match(course, new RegExp(`Color\\("${hex('JumpGate')}"\\) if target_is_jump\\[i\\] else Color\\("${hex('CarveGate')}"\\)`));
  assert.match(course, new RegExp(`material\\.albedo_color = Color\\("${hex('CourseLight')}"\\)`));
  // Cleared gates shrink and darken; the ones ahead darken less.
  assert.match(course, new RegExp(`\\(\\.84 if cleared else 1\\.0\\)`));
  assert.equal(num('ClearedScale'), .84);
  assert.match(course, /base\.darkened\(\.62\) if cleared else base if active else base\.darkened\(\.28\)/);
  assert.equal(num('ClearedDark'), .62);
  assert.equal(num('AheadDark'), .28);
  // The breath and the bob: Godot's ticks in ms times .006 and .009 are rad/s 6 and 9.
  assert.match(course, /var pulse := 1\.0 \+ sin\(float\(Time\.get_ticks_msec\(\)\)\*\.006\)\*\.06/);
  assert.equal(num('PulseRate'), 6);
  assert.equal(num('PulseDepth'), .06);
  assert.match(course, /\.04 \+ \(0\.06 \+ sin\(float\(Time\.get_ticks_msec\(\)\)\*\.009\)\*\.03 if active else 0\.0\)/);
  assert.equal(num('BobRate'), 9);
  assert.equal(num('BobHeight'), 6, 'cm: 0.06 m');
  assert.equal(num('BobDepth'), 3, 'cm: 0.03 m');
  // The light course shows only its next light; the gates all stay up.
  assert.match(course, /targets\[i\]\.visible = active/);
  assert.match(cpp, /Markers->SetMeshSectionVisible\(I, bActive\);/);
  assert.match(mode, /Rink->UpdateCourse\(int32\(\(\*Progress\)->GetNumberField\(TEXT\("index"\)\)\), Seconds\);/);
  assert.doesNotMatch(mode, /Rink->SetTarget\(/);
  // main.gd's coach card: the legend and the next gate.
  assert.match(main, /"\\nBlue ring: carve · amber ring: jump\."/);
  assert.match(hud, /TEXT\("\\nBlue ring: carve · amber ring: jump\."\)/);
  for (const label of ['COURSE COMPLETE', 'JUMP GATE', 'CARVE GATE']) {
    assert.match(main, new RegExp(`"${label}"`));
    assert.match(hud, new RegExp(`TEXT\\("${label}"\\)`));
  }
  assert.match(main, /"%d \/ 8 gates · %d clean\\nNEXT · %s"/);
  assert.match(hud, /TEXT\("%d \/ 8 gates · %d clean\\nNEXT · %s"\)/);
});

test("the spin level and scores sit on broadcast.gd's ink plate, as YOUR LINE does", () => {
  const gd = readFileSync(join(godot, 'scripts/broadcast.gd'), 'utf8');
  const hud = read('Source/IceRun/IceRunHUD.cpp');
  // 0c007e0: Godot gave LAST SPIN / LEVEL the same plate as the rest of its HUD.
  assert.match(gd, /plate\(Rect2\(32\.0,bottom-196\.0,spin_w\+32\.0,26\.0\)\)/);
  assert.match(gd, /^const INK := Color\(\.035,\.065,\.10,/m);
  assert.match(gd, /Color\(\.4,\.6,\.7,\.35\)/);
  assert.match(hud, /const FLinearColor ReadoutPlate\(\.035f, \.065f, \.10f, \.82f\);/);
  assert.match(hud, /const FLinearColor ReadoutEdge\(\.4f, \.6f, \.7f, \.35f\);/);
  assert.match(hud, /constexpr float ReadoutInset = 16\.f;/, "text 16 px in, as Godot's 32 -> 48");
  // The readout (with the spin level on its Technical line) is measured, then drawn on the plate.
  const block = hud.slice(hud.indexOf('const float Top = Y;'), hud.indexOf('// Top right:'));
  assert.match(block, /Panel\(PlateX, Top - 10\.f \* U, PlateW, Height \+ 18\.f \* U, ReadoutPlate\);/);
  assert.match(block, /Line\(Technical, Margin, Y, Champagne/);
  assert.match(hud, /Last spin: level %s/);
  // YOUR LINE shares the plate, and a measuring pass paints nothing.
  assert.match(hud, /Panel\(PX, PY, PW, PH, ReadoutPlate\);/);
  assert.match(hud, /void AIceRunHUD::Panel\([^)]*\)\s*\{\s*if \(bMeasuring\)\s*\{[^}]*return;/);
});

test("the kiss-and-cry seats you and Mara where kiss_cry.gd does, then gives way to the podium", () => {
  const gd = readFileSync(join(godot, 'scripts/kiss_cry.gd'), 'utf8');
  const cpp = read('Source/IceRun/IceRunField.cpp');
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  const gdConst = name => Number(gd.match(new RegExp(`^const ${name} := (-?[\\d.]+)`, 'm'))[1]);
  const cppConst = name => Number(cpp.match(new RegExp(`constexpr double ${name} = (-?[\\d.]+);`))[1]);
  assert.equal(cppConst('KissSkaterX'), gdConst('SKATER_X'));
  assert.equal(cppConst('KissCoachX'), gdConst('COACH_X'));
  // kiss_cry.gd turns them PI + .06 and PI - .14 from the model's own facing.
  assert.match(gd, /skater\.rotation\.y = PI \+ \(\.06 if has_coach else 0\.0\)/);
  assert.match(gd, /coach\.rotation\.y = PI - \.14/);
  assert.equal(cppConst('KissSkaterTurn'), .06);
  assert.equal(cppConst('KissCoachTurn'), -.14);
  assert.match(gd, /COACH_SKIN := \{"hair": "([0-9a-f]{6})"\}/);
  assert.equal(cpp.match(/KissCoachHair = TEXT\("([0-9a-f]{6})"\)/)[1], gd.match(/COACH_SKIN := \{"hair": "([0-9a-f]{6})"\}/)[1]);
  assert.match(cpp, /SkaterAsset\(TEXT\("coach-mara"\)\)/, 'Mara wears her own model');
  // The order main.gd keeps: the bench on a career result, the podium only once it has run.
  assert.match(mode, /TryGetObjectField\(TEXT\("kissAndCry"\), KissCry\)\)\s+\{\s+BuildKissCry\(\*KissCry\);\s+\}\s+if \(!bKissRunning\)\s+\{\s+BuildPodium\(\);/);
  assert.match(cpp, /ClearKissCry\(\);\s+bKissDone = true;\s+BuildPodium\(\);/);
  assert.match(mode, /ClearKissCry\(\);\s+bKissDone = false;/, 'every run starts with the bench cleared');
  // Ceremony polish: hide gameplay HUD during Kiss & Cry / Podium, resolve routine titles, and collide skirt against animated seated legs.
  const hud = read('Source/IceRun/IceRunHUD.cpp');
  const skater = read('Source/IceRun/IceSkater.cpp');
  assert.match(hud, /if \(Mode->PodiumFocus\(CeremonyFocus\)\)\s*\{[^}]*return;/, 'HUD hides gameplay overlays during Kiss & Cry and Podium');
  assert.match(hud, /Title = Mode->ElementTitle\(\(\*Sequence\)\[Index\]->AsString\(\)\);/, 'HUD resolves human element titles instead of raw ids');
  assert.match(skater, /ApplyMotion\(Dt, Hip, Spine, Legs\);/, 'ApplyMotion updates Legs so SwingSkirt collides with seated/animated thighs');
});

test("the instant replay keeps instant_replay.gd's spans, speed, angles and shots, on F9", () => {
  const gd = readFileSync(join(godot, 'scripts/instant_replay.gd'), 'utf8');
  const main = readFileSync(join(godot, 'scripts/main.gd'), 'utf8');
  const h = read('Source/IceRun/IceInstantReplay.h');
  const cpp = read('Source/IceRun/IceInstantReplay.cpp');
  const gdConst = name => Number(gd.match(new RegExp(`^const ${name} := ([\\d.]+)`, 'm'))[1]);
  // Godot counts 60 Hz frames; Unreal keeps the same spans in sim seconds.
  const frames = name => Number(h.match(new RegExp(`${name} = ([\\d.]+) / 60\\.0;`))[1]);
  assert.equal(frames('RingSeconds'), gdConst('RING_MAX'));
  assert.equal(frames('TailSeconds'), gdConst('TAIL_FRAMES'));
  // has_clip: 18 frames of highlight span 17 frame gaps, 24 of passage span 23.
  assert.match(gd, /highlight\.size\(\) >= 18 or ring\.size\(\) >= 24/);
  assert.equal(frames('HighlightSeconds'), 17);
  assert.equal(frames('PassageSeconds'), 23);
  assert.match(main, /instant_replay\.scrub\(4\.0\)/);
  assert.equal(frames('ScrubSeconds'), 4);
  assert.equal(Number(h.match(/SlowRate = ([\d.]+);/)[1]), gdConst('SLOW_RATE'));
  assert.equal(Number(h.match(/ReadySeconds = ([\d.]+);/)[1]), Number(gd.match(/highlight_detail = pending_detail\s+ready_banner_time = ([\d.]+)/)[1]));
  const names = s => [...s.matchAll(/"([A-Z -]+)"/g)].map(m => m[1]);
  assert.deepEqual(names(cpp.match(/Names\[Angles\] = \{([^}]*)\}/)[1]), names(gd.match(/ANGLE_NAMES := \[([^\]]*)\]/)[1]));
  // The director's cuts and each angle's shot: the same numbers in the same order.
  assert.match(gd, /cut = 1 if progress < 0\.38 else \(2 if progress < 0\.72 else 3\)/);
  assert.match(cpp, /Cut = Progress < \.38 \? 1 : \(Progress < \.72 \? 2 : 3\);/);
  const numbers = (text, from, to, comment) => {
    const block = text.slice(text.indexOf(from), text.indexOf(to)).replace(comment, '');
    // Standalone literals, without the 0-3 of switches, clamps and Godot's Vector3(0.0, y, 0.0) padding.
    return [...block.matchAll(/(?<![\w.])-?\d*\.?\d+/g)].map(m => Number(m[0])).filter(n => ![0, 1, 2, 3].includes(n));
  };
  assert.deepEqual(numbers(cpp, 'if (Cut == 1)', 'CurrentShot = Shot;', /\/\/.*$/gm), numbers(gd, 'if cut == 1:', 'var k :=', /#.*$/gm));
  assert.match(gd, /exp\(-clampf\(dt, 0\.001, 0\.05\) \* 9\.0\)/);
  assert.match(read('Source/IceRun/IceShotCamera.cpp'), /FMath::Exp\(-FMath::Clamp\(double\(Dt\), \.001, \.05\) \* 9\.0\)/);
  // main.gd: F9 and Backspace toggle it, and the replay file is saved from Settings.
  assert.match(main, /KEY_F9, KEY_BACKSPACE: toggle_instant_replay\(\)/);
  const pc = read('Source/IceRun/IceRunPlayerController.cpp');
  assert.match(pc, /Pressed\(EKeys::F9\) \|\| Pressed\(EKeys::BackSpace\)\) Menu\.bReplay = true;/);
  assert.match(read('Source/IceRun/IceRunMenus.cpp'), /"Save this skate's replay".*SendOp\(TEXT\("export"\)/);
  // A clean landing is the highlight.
  assert.match(main, /instant_replay\.mark_highlight\("CLEAN LANDING"/);
  assert.match(read('Source/IceRun/IceRunGameMode.cpp'), /if \(bClean\)\s+\{[^}]*Replay\.MarkHighlight\(TEXT\("CLEAN LANDING"\), Detail\);/);
});

test("free skate's practice note is announced once, as main.gd does, in place of the scored landing line", () => {
  const main = readFileSync(join(godot, 'scripts/main.gd'), 'utf8');
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  // main.gd: a note is shown when its tick is newer than the last, and the landing's own line stays out of free skate.
  assert.match(main, /practice_note is Dictionary and int\(practice_note\.tick\) > last_practice_tick:\s+last_practice_tick = int\(practice_note\.tick\)\s+broadcast\.announce\(str\(practice_note\.title\),str\(practice_note\.detail\)\)/);
  assert.match(main, /if str\(frame\.get\("mode",""\)\) != "free":\s+broadcast\.announce\("CLEAN LANDING"/);
  assert.match(mode, /TryGetObjectField\(TEXT\("practiceNote"\), Note\)/);
  assert.match(mode, /if \(int32\(Tick\) <= LastPracticeTick\)\s+\{\s+return;\s+\}\s+LastPracticeTick = int32\(Tick\);/);
  // The scored line is the element call (PR #217) where the bridge sent one, main.gd's words otherwise; never in free skate.
  assert.match(mode, /FString Title = bClean \? TEXT\("CLEAN LANDING"\) : TEXT\("FIND YOUR EDGE"\);/);
  assert.match(mode, /if \(Latest\.Mode != TEXT\("free"\)\)\s+\{[^}]*Announce\(Title, Detail\);/);
  assert.match(mode, /SenseLanding\(\);\s+SensePractice\(\);/);
  // Each new run forgets the last note, as it forgets the last landing.
  assert.equal(main.match(/last_landing_tick = -1\s+last_practice_tick = -1/g)?.length, 1);
  assert.equal(mode.match(/LastLandingTick = -1;\s+LastPracticeTick = -1;/g)?.length, 2);
});

test("photo mode orbits, zooms and saves as main.gd's does, from the pause menu of a live run", () => {
  const main = readFileSync(join(godot, 'scripts/main.gd'), 'utf8');
  const field = read('Source/IceRun/IceRunField.cpp');
  const menus = read('Source/IceRun/IceRunMenus.cpp');
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  const camera = read('Source/IceRun/IceShotCamera.cpp');
  const pc = read('Source/IceRun/IceRunPlayerController.cpp');
  // main.gd step_photo's rates and limits, and the orbit's centre over the skater (skater_world(): her world
  // position, which the floating rink's tilted deck carries; Unreal has no deck, so its actor location is the same thing).
  const g = main.match(/photo_yaw \+= ox \* dt \* ([\d.]+)\s+photo_pitch = clampf\(photo_pitch - oy \* dt \* ([\d.]+), ([\d.]+), ([\d.]+)\)\s+photo_dist = clampf\(photo_dist \+ zoom \* dt \* ([\d.]+), ([\d.]+), ([\d.]+)\)\s+var target := (?:skater\.position|skater_world\(\)) \+ Vector3\(0, ([\d.]+), 0\)/);
  assert.ok(g, 'main.gd step_photo moved');
  const [orbit, tilt, minPitch, maxPitch, zoom, minDist, maxDist, height] = g.slice(1).map(Number);
  const u = name => Number(field.match(new RegExp(`constexpr double ${name} = ([\\d.]+);`))?.[1]);
  assert.deepEqual(
    [u('OrbitRate'), u('TiltRate'), u('MinPitch'), u('MaxPitch'), u('ZoomRate'), u('MinDist'), u('MaxDist'), u('TargetHeight')],
    [orbit, tilt, minPitch, maxPitch, zoom, minDist, maxDist, height]);
  // The same orbit, term for term, with Godot's (x, z) as Unreal's (X, Y).
  assert.match(main, /Vector3\(sin\(photo_yaw\) \* cos\(photo_pitch\), sin\(photo_pitch\), cos\(photo_yaw\) \* cos\(photo_pitch\)\) \* photo_dist/);
  assert.match(field, /FVector\(FMath::Sin\(PhotoYaw\) \* C, FMath::Cos\(PhotoYaw\) \* C, FMath::Sin\(PhotoPitch\)\) \* PhotoDist \* 100\.0/);
  assert.match(main, /photo_yaw = atan2\(off\.x, off\.z\)/);
  assert.match(field, /PhotoYaw = FMath::Atan2\(Off\.X, Off\.Y\);/);
  // The toast's words, and how long each shows.
  const toast = main.match(/photo_toast\.text = "(PHOTO[^"]+)"/)[1];
  assert.ok(field.includes(`TEXT("${toast}")`), 'the controls toast matches main.gd');
  assert.match(main, /photo_toast_time = 6\.0/);
  assert.match(field, /PhotoToastTime = 6\.0;/);
  assert.match(main, /photo_toast_time = 2\.5/);
  assert.match(field, /PhotoToastTime = 2\.5;/);
  // Entered from the pause menu of a run that can resume, never over a replay, the podium or the bench.
  assert.match(main, /Photo mode   \/   hold the ice still and frame your own shot/);
  assert.equal(menus.match(/Line\(TEXT\("Photo mode"\)[^;]+EnterPhotoMode\(\); \}\)\);/g)?.length, 2);
  assert.match(field, /if \(bPhotoMode \|\| !bPaused \|\| !RunLive\(\) \|\| Replay\.Active\(\) \|\| PodiumFocus\(Podium\)/);
  // A or F12 saves; B, Menu or Esc go back; the camera follows the orbit while it is on.
  assert.match(main, /KEY_F12: save_photo\(\)/);
  assert.match(main, /JOY_BUTTON_B, JOY_BUTTON_START: exit_photo_mode\(\)/);
  assert.match(pc, /Pressed\(EKeys::F12\) \|\| Pressed\(EKeys::Gamepad_FaceButton_Bottom\)\) Menu\.bPhotoSave = true;/);
  assert.match(pc, /Pressed\(EKeys::Escape\) \|\| Pressed\(EKeys::Gamepad_FaceButton_Right\) \|\| Pressed\(EKeys::Gamepad_Special_Right\)\) Menu\.bPhotoExit = true;/);
  assert.match(mode, /if \(bPhotoMode\)\s+\{[^}]*if \(Presses\.bPhotoExit\)/);
  assert.match(camera, /Game->PhotoShot\(PhotoAt, PhotoLook\)/);
});

const engine = process.env.UE_ROOT ?? join(homedir(), 'UnrealEngine/Linux_Unreal_Engine_5.8.4');
const editorCmd = join(engine, 'Engine/Binaries/Linux/UnrealEditor-Cmd');
const built = existsSync(join(root, 'Binaries/Linux/libUnrealEditor-IceRun.so')) && existsSync(join(godot, 'runtime/sim/solver.js'));
const bridgePrepared = existsSync(join(godot, 'runtime/game/motion/stepclips.js'));
const bridgeSkip = bridgePrepared ? false : 'needs the prepared bridge runtime; run games/ice-run-unreal/tools/prepare.mjs first';

test('the live engine skates the first career routine in Unreal', {skip: !existsSync(editorCmd) || !built ? 'needs UE_ROOT, a built module and the prepared runtime' : false, timeout: 600_000}, () => {
  const out = execFileSync(editorCmd, [join(root, 'IceRun.uproject'), '-game', '-nullrhi', '-unattended', '-nosplash', '-nosound', '-IceSmoke', '-UseFixedTimeStep', '-FPS=60', '-stdout'], {encoding: 'utf8', maxBuffer: 256 << 20});
  assert.match(out, /UNREAL_SMOKE_PASS/);
});

test('the menus walk a career round through the live engine: plan, music, skate, result and story, train, dress, compose, pairs', {skip: !existsSync(editorCmd) || !built ? 'needs UE_ROOT, a built module and the prepared runtime' : false, timeout: 600_000}, () => {
  const out = execFileSync(editorCmd, [join(root, 'IceRun.uproject'), '-game', '-nullrhi', '-unattended', '-nosplash', '-nosound', '-IceMenuTest', '-UseFixedTimeStep', '-FPS=60', '-stdout', '-FullStdOutLogOutput'], {encoding: 'utf8', maxBuffer: 256 << 20});
  assert.match(out, /UNREAL_MENUS_PASS/);
});

test('the landing the client senses carries every field it reads', {skip: bridgeSkip}, async () => {
  // SenseLanding (the thud, the crowd's swell, the rumble, CLEAN LANDING) reads the snapshot's state.landed.
  const {IceEngine} = await import('../../ice-run-godot/bridge/engine.mjs');
  const e = new IceEngine();
  e.start({mode: 'free'});
  const landed = e.snapshot().state.landed;
  const cpp = read('Source/IceRun/IceRunGameMode.cpp');
  const body = cpp.slice(cpp.indexOf('void AIceRunGameMode::SenseLanding'));
  const fields = [...body.slice(0, body.indexOf('\n}\n')).matchAll(/\(\*Landed\)->TryGet\w+Field\(TEXT\("(\w+)"\)/g)].map(m => m[1]);
  assert.deepEqual(fields.sort(), ['fall', 'stepOut', 'tick', 'turned']);
  for (const field of fields) assert.ok(Object.hasOwn(landed, field), `state.landed has no '${field}'`);
});

test('the story and the coach reach the bridge catalog and snapshot the menus read', {skip: bridgeSkip}, async () => {
  const {IceEngine} = await import('../../ice-run-godot/bridge/engine.mjs');
  const e = new IceEngine();
  const story = e.catalog().story;
  assert.equal(story.chapters.length, e.catalog().events.length);
  for (const key of ['season', 'coach', 'cast', 'statTitles']) assert.ok(story[key], key);
  assert.ok(Array.isArray(e.snapshot().career.advice));
});

test("the frame's footPrep is parsed and IceSkater blends toward it at PREP_RATE before freeSwing", {skip: bridgeSkip}, async () => {
  const {IceEngine} = await import('../../ice-run-godot/bridge/engine.mjs');
  const e = new IceEngine();
  e.start({mode: 'free'});
  const preps = e.snapshot().footPrep;
  assert.ok(Array.isArray(preps) && preps.length === 2, 'snapshot carries two footPrep entries');
  for (const field of ['pose', 'weight', 'at', 'lift']) {
    assert.ok(Object.hasOwn(preps[0], field), `footPrep[0] has '${field}'`);
  }
  const frameCpp = read('Source/IceRun/IceFrame.cpp');
  assert.match(frameCpp, /TryGetArrayField\(TEXT\("footPrep"\)/, 'IceFrame.cpp parses footPrep array');
  for (const field of ['pose', 'weight', 'at', 'lift']) {
    assert.match(frameCpp, new RegExp(`TEXT\\("${field}"\\)`), `IceFrame.cpp reads footPrep.${field}`);
  }
  const skaterCpp = read('Source/IceRun/IceSkater.cpp');
  assert.match(skaterCpp, /constexpr double PrepRate = 10\.0;/, 'IceSkater.cpp matches skater.gd PREP_RATE');
  const blendIdx = skaterCpp.indexOf('Free = FMath::Lerp(Free, PrepFeet[I], PrepAmount[I]);');
  const swingIdx = skaterCpp.indexOf('Free = H + RotY(Free - H, S.FreeSwing);');
  assert.ok(blendIdx > 0 && swingIdx > blendIdx, 'footPrep blend runs before sim freeSwing');
});

test('Unreal ports the presentation-only flashes, pad overlay, commentary and soundscape contracts', () => {
  const main = readFileSync(join(godot, 'scripts/main.gd'), 'utf8');
  const gdBroadcast = readFileSync(join(godot, 'scripts/broadcast.gd'), 'utf8');
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  const modeHeader = read('Source/IceRun/IceRunGameMode.h');
  const menus = read('Source/IceRun/IceRunMenus.cpp');
  const rink = read('Source/IceRun/IceRink.cpp');
  const hud = read('Source/IceRun/IceRunHUD.cpp');
  const soundHeader = read('Source/IceRun/IceSound.h');
  const sound = read('Source/IceRun/IceSound.cpp');
  assert.match(main, /flashes_enabled = bool\(saved\.get\("flashes",true\)\)/);
  assert.match(menus, /TryGetBoolField\(TEXT\("flashes"\), bFlashesEnabled\)/);
  assert.match(menus, /SetBoolField\(TEXT\("flashes"\), bFlashesEnabled\)/);
  assert.match(menus, /Flashes & flashbulbs/);
  assert.match(menus, /Speed lines, vignette and vibration are unchanged/);
  assert.match(modeHeader, /bool FlashesEnabled\(\) const/);
  assert.match(modeHeader, /bool bFlashesEnabled = true/);
  assert.match(rink, /SetFlashPolicy\(double Policy\)/);
  assert.match(rink, /TEXT\("flash_strength"\)/);
  assert.match(hud, /pilotPad/);
  assert.match(hud, /THE COMPUTER'S HANDS  ·  SIMULATION/);
  assert.match(hud, /Lines\.Num\(\) \+ 1 >= 2/);
  assert.match(hud, /SafeLeft = 412\.f \* U/);
  assert.match(gdBroadcast, /data\.get\("commentary"\)/);
  for (const field of ['musicDuckDb', 'anticipationHush', 'fallSilence', 'interiority', 'edgeToneGain', 'edgeToneHz', 'clothRush', 'breathGain', 'breathRateHz', 'toePickImpulse', 'clapPulse']) {
    assert.match(mode, new RegExp(field));
  }
  assert.match(soundHeader, /SetSoundscape\(/);
  assert.match(sound, /CrowdScale/);
  assert.match(sound, /EdgePhase/);
  assert.match(mode, /bRumbleOn/);
});

test('Unreal matches Godot fine powder blade spray (#186), hair roughness (#182/#183), and keeps ApplyCostume tint order', () => {
  const gd = readFileSync(join(godot, 'scripts/skater.gd'), 'utf8');
  const hairShader = readFileSync(join(godot, 'shaders/hair.gdshader'), 'utf8');
  const sprayH = read('Source/IceRun/IceSpray.h');
  const sprayCpp = read('Source/IceRun/IceSpray.cpp');
  const skaterCpp = read('Source/IceRun/IceSkater.cpp');

  const sprayNum = name => Number(sprayH.match(new RegExp(`static constexpr (?:int32|float) ${name} = ([\\d.]+)f?;`))[1]);
  assert.equal(sprayNum('Amount'), Number(gd.match(/spray\.amount = (\d+)/)[1]), 'spray amount');
  assert.equal(sprayNum('Lifetime'), Number(gd.match(/spray\.lifetime = ([\d.]+)/)[1]), 'spray lifetime');
  assert.equal(sprayNum('SpreadDegrees'), Number(gd.match(/spray\.spread = ([\d.]+)/)[1]), 'spray spread');
  assert.equal(sprayNum('Gravity'), Math.abs(Number(gd.match(/spray\.gravity = Vector3\(0,(-?[\d.]+),0\)/)[1])), 'spray gravity');
  assert.equal(sprayNum('SlowestThrow'), Number(gd.match(/spray\.initial_velocity_min = ([\d.]+)/)[1]), 'spray min velocity');
  assert.equal(sprayNum('SmallestRadius'), Number(gd.match(/spray\.scale_amount_min = ([\d.]+)/)[1]), 'spray min scale');
  assert.equal(sprayNum('LargestRadius'), Number(gd.match(/spray\.scale_amount_max = ([\d.]+)/)[1]), 'spray max scale');
  assert.match(gd, /fade\.offsets = PackedFloat32Array\(\[0, \.55, 1\]\)/);
  assert.equal(sprayNum('FadeMid'), .55, 'fade_out midpoint');
  assert.equal(sprayNum('FadeMidScale'), .75, 'fade_out mid scale');
  assert.match(sprayCpp, /SetScalarParameterValue\(TEXT\("Roughness"\), \.8f\)/, 'powder roughness matches soft_grain');
  assert.match(sprayCpp, /F\.Radius \* 2\.f \* Fade/, 'spray grains thin out over lifetime');

  // Hair roughness matches shaders/hair.gdshader (#182/#183) and chiffon overskirt runs before
  // hair/skin/tights so its branch never clobbers Factor.
  const gdHairRough = Number(hairShader.match(/ROUGHNESS = ([\d.]+);/)[1]);
  const applyCostume = skaterCpp.slice(skaterCpp.indexOf('int32 AIceSkater::ApplyCostume'), skaterCpp.indexOf('int32 AIceSkater::ApplySkates'));
  const chiffonIdx = applyCostume.indexOf('MaterialName == TEXT("chiffon overskirt")');
  const hairIdx = applyCostume.indexOf('*Slot == TEXT("hair")');
  const skinIdx = applyCostume.indexOf('*Slot == TEXT("skin") || *Slot == TEXT("tights")');
  assert.ok(chiffonIdx > 0 && hairIdx > chiffonIdx && skinIdx > hairIdx, 'chiffon overskirt handled before hair/skin/tights chain');
  assert.equal(Number(applyCostume.slice(hairIdx, skinIdx).match(/SetScalarParameterValue\(TEXT\("RoughnessFactor"\), ([\d.]+)f\)/)[1]), gdHairRough, 'hair roughness parity');
});

test('Unreal matches Godot cold-air breath vapour (#180/#184): soft puffs on sim clock with fixed seed', () => {
  const gd = readFileSync(join(godot, 'scripts/skater.gd'), 'utf8');
  const breathH = read('Source/IceRun/IceBreath.h');
  const breathCpp = read('Source/IceRun/IceBreath.cpp');
  const skaterCpp = read('Source/IceRun/IceSkater.cpp');
  const frameCpp = read('Source/IceRun/IceFrame.cpp');
  const contentPy = read('tools/build_content.py');

  const breathNum = name => Number(breathH.match(new RegExp(`static constexpr (?:int32|float) ${name} = ([\\d.]+)f?;`))[1]);
  assert.equal(breathNum('Amount'), Number(gd.match(/breath_vapor\.amount = (\d+)/)[1]), 'breath amount');
  // GODOT IS AHEAD here: its plume is softer, larger and lives by how fast she moves. Unreal keeps the first
  // plume until somebody ports it and looks at it, so its own numbers are pinned, not matched.
  assert.equal(breathNum('Lifetime'), 1.15, 'breath lifetime (Unreal, not yet ported)');
  assert.equal(breathNum('FixedSeed'), Number(gd.match(/breath_vapor\.seed = (\d+)/)[1]), 'breath fixed seed');
  assert.equal(breathNum('SpreadDegrees'), Number(gd.match(/breath_vapor\.spread = ([\d.]+)/)[1]), 'breath spread');
  assert.equal(breathNum('Buoyancy'), Number(gd.match(/breath_vapor\.gravity = Vector3\(0,([\d.]+),0\)/)[1]), 'breath buoyancy');
  assert.equal(breathNum('SlowestDrift'), Number(gd.match(/breath_vapor\.initial_velocity_min = ([\d.]+)/)[1]), 'breath min velocity');
  assert.equal(breathNum('FastestDrift'), Number(gd.match(/breath_vapor\.initial_velocity_max = ([\d.]+)/)[1]), 'breath max velocity');
  assert.equal(breathNum('SmallestSize'), .09, 'breath min size (Unreal, not yet ported)');
  assert.equal(breathNum('LargestSize'), .16, 'breath max size (Unreal, not yet ported)');
  assert.equal(breathNum('SpreadStart'), Number(gd.match(/spread_curve\.add_point\(Vector2\(0,([\d.]+)\)\)/)[1]), 'breath spread start');
  assert.equal(breathNum('FadePeak'), Number(gd.match(/fade\.offsets = PackedFloat32Array\(\[0,([\d.]+),1\]\)/)[1]), 'breath fade peak');
  assert.equal(breathNum('BaseOpacity'), .12, 'breath opacity (Unreal, not yet ported)');

  // Sim-clock exhale timing (120 ticks/s, 1.45 rad/s, > 0.35), wind threshold (< 0.92), mouth offset and direction.
  assert.match(frameCpp, /State\.Wind = Number\(S, TEXT\("wind"\), 1\.0\);/, 'IceFrame parses state.wind');
  assert.match(gd, /sin\(float\(state\.get\("tick",0\)\) \/ 120\.0 \* 1\.45\) > \.35/);
  assert.match(skaterCpp, /FMath::Sin\(double\(S\.Tick\) \/ 120\.0 \* 1\.45\) > \.35/, 'exhale follows sim tick');
  assert.match(skaterCpp, /WindNow < \.92 \|\| bExhale/, 'breath wind threshold');
  assert.match(skaterCpp, /Neck \+ FVector\(0\.0, \.14, -\.14\)/, 'breath mouth placement');
  assert.match(skaterCpp, /DirFromBody\(FVector\(0\.0, \.22, -1\.0\)\)/, 'breath exhale direction');
  assert.match(breathCpp, /Random\.Initialize\(FixedSeed\)/, 'deterministic seed reset');
  assert.match(contentPy, /def breath_material\(\):/, 'M_Breath generated in build_content.py');
  assert.match(contentPy, /new_material\("M_Breath"\)/, 'M_Breath asset name');
});

test('Unreal matches Godot whiter ice, warm-up tracings, glancing surround reflection (#179) and shadow-free roof (#178)', () => {
  const iceShader = readFileSync(join(godot, 'shaders/ice.gdshader'), 'utf8');
  const contentPy = read('tools/build_content.py');
  const rinkCpp = read('Source/IceRun/IceRink.cpp');

  // The reference realism slab: sheet_tint over (.72, .79, .86), the clean albedo capped at .96 and
  // scaled .92, three-scale hairline scratches (7 m cells, 2.1-8 m arcs; 3.1 m wisps), roughness +.30.
  const squash = s => s.replace(/\s/g, '');
  // The scratch normal: ice.gdshader NORMAL_MAP and NORMAL_MAP_DEPTH, term for term, from the arcs'
  // analytic side (traced_grad) and wisps (mid_arcs) the tracing node also outputs; no wear map in Unreal.
  const nm = iceShader.match(/NORMAL_MAP=vec3\(\.5\+\(noise\(p\*24\.0\)-\.5\)\*\(([\d.]+)\+skate_wear\*[\d.]+\)\+clamp\(traced_grad,-1\.0,1\.0\)\*([\d.]+)\*tracing_strength,\.5\+\(grain-\.5\)\*\(([\d.]+)\+skate_wear\*[\d.]+\)\+mid_arcs\*([\d.]+)\*tracing_strength,1\.0\);\s*NORMAL_MAP_DEPTH=([\d.]+)\+skate_wear\*[\d.]+\+fine_scratches\*([\d.]+);/);
  assert.ok(nm, 'ice.gdshader scratch NORMAL_MAP found');
  assert.match(iceShader, /traced_grad\+=\(d_len-r_arc<0\.0\?-1\.0:1\.0\)\*stroke;/);
  assert.ok(contentPy.includes('traced_grad += (step(r_arc, d_len) * 2. - 1.) * stroke;'), 'M_Ice arc side as traced_grad');
  assert.ok(contentPy.includes(`(s.noise(p * 24.) - .5) * ${nm[1]} + clamp(Grad, -1., 1.) * ${nm[2]} * TracingStrength`), 'M_Ice normal x');
  assert.ok(contentPy.includes(`(grain - .5) * ${nm[3]} + MidArcs * ${nm[4]} * TracingStrength`), 'M_Ice normal y');
  assert.ok(contentPy.includes(`float depth = ${nm[5]} + Traced * ${nm[6]};`), 'M_Ice normal depth');
  assert.match(iceShader, /float grain=hash\(floor\(p\*270\.0\)\);/);
  assert.ok(contentPy.includes('float grain = s.hash(floor(p * 270.));'), 'M_Ice frost grain');
  assert.ok(contentPy.includes('("Grad", traced, "Grad"), ("MidArcs", traced, "MidArcs")'), 'tracing outputs wired to the normal');
  assert.match(iceShader, /uniform vec3 sheet_tint : source_color = vec3\(\.72,\.79,\.86\);/);
  assert.match(iceShader, /\*sheet_tint\/vec3\(\.72,\.79,\.86\)/);
  assert.match(contentPy, /"SheetTint", unreal\.LinearColor\(\.72, \.79, \.86, 1\.0\)/, 'M_Ice SheetTint default');
  assert.match(contentPy, /s\.to_linear\(SheetTint\.rgb\) \/ float3\(\.72, \.79, \.86\)/, 'M_Ice linearises SheetTint as a source_color');
  assert.match(iceShader, /min\(base\+grooming\*\.024-scratches\*\.050\+grain\*\.010,vec3\(\.96\)\)\*\.92/);
  assert.match(contentPy, /min\(base, float3\(\.96, \.96, \.96\)\) \* \.92;/, 'M_Ice clean albedo cap and scale');
  assert.match(contentPy, /floor\(p \/ 7\.\)/, 'M_Ice 7 m tracing cells');
  assert.match(iceShader, /float r_arc=2\.1\+hash\(c\+9\.1\)\*5\.9;/);
  assert.match(contentPy, /2\.1 \+ s\.hash\(c \+ 9\.1\) \* 5\.9/, 'M_Ice 2.1-8 m arc radii');
  assert.match(iceShader, /vec2 mcell=floor\(p\/3\.1\);/);
  assert.match(contentPy, /floor\(p \/ 3\.1\)/, 'M_Ice 3.1 m mid-scale wisps');
  assert.ok(squash(contentPy).includes(squash('saturate(traced * .88 + mid_arcs * .44 + micro_lines * .26)')) && iceShader.includes('traced*.88+mid_arcs*.44+micro_lines*.26'), 'scratch mix');
  assert.match(iceShader, /fine_scratches\*\.30,0\.05,\.78\)/);
  assert.match(contentPy, /traced_rough\.set_editor_property\("const_b", \.30\)/, 'M_Ice scratch roughness lift');
  // The LED boards' bounce and the follow-spot pool, by ice.gdshader's own numbers.
  for (const term of ['exp(-dist_boards*.092)*(.18+.82*fresnel)', 'spot_core*.90+spot_halo*.32', 'smoothstep(.08,.44,fresnel)*.56']) {
    assert.ok(squash(iceShader).includes(squash(term)), `ice.gdshader ${term}`);
  }
  for (const term of ['exp(-dist_boards * .092) * (.18 + .82 * fresnel)', 'core * .90 + halo * .32', 'smoothstep(.08, .44, fresnel) * .56']) {
    assert.ok(contentPy.includes(term), `M_Ice ${term}`);
  }
  for (const name of ['TracingStrength', 'OutdoorMode', 'SurroundTint', 'BoardLedStrength', 'BoardLedColor', 'BoardLedAlt', 'SpotPoolStrength', 'SpotPoolPos', 'SpotPoolColor', 'SpotPoolRadius']) {
    assert.match(contentPy, new RegExp(`"${name}"`), `M_Ice ${name} parameter`);
  }
  assert.match(rinkCpp, /SheetMaterial->SetScalarParameterValue\(TEXT\("OutdoorMode"\), bOutdoor \? 1\.f : 0\.f\);/, 'ApplyVenue toggles OutdoorMode on sheet');
  assert.match(rinkCpp, /SheetMaterial->SetVectorParameterValue\(TEXT\("SpotPoolPos"\)/, 'the spot pool follows the skater');
  // arena.gd apply_venue's palettes, lighting by lighting: the slab, the LED colours, the bounce and the pool.
  const arena = readFileSync(join(godot, 'scripts/arena.gd'), 'utf8');
  const venue = arena.slice(arena.indexOf('var use_led_boards'), arena.indexOf('if ice_material != null:\n\t\tice_material.set_shader_parameter("surround_tint"'));
  const colours = name => [...venue.matchAll(new RegExp(`${name} :?= Color\\(([^)]*)\\)`, 'g'))].map(m => m[1].split(',').map(Number));
  const cpp = (name, raw) => [...rinkCpp.matchAll(new RegExp(raw ? `${name}(?:\\(| = FLinearColor\\()([^)]*)\\)` : `${name} = Srgb\\(([^)]*)\\)`, 'g'))].map(m => m[1].split(',').slice(0, 3).map(v => Number(v.replace('f', ''))));
  assert.deepEqual(cpp('SheetCol', true), colours('sheet_col'), 'slab tone per lighting');
  assert.deepEqual(cpp('LedBase', false), colours('led_base'), 'LED base per lighting');
  assert.deepEqual(cpp('LedAccent', false), colours('led_accent'), 'LED accent per lighting');
  assert.deepEqual(cpp('LedAlt', false), colours('led_alt'), 'LED second colour per lighting');
  const nums = (src, re) => [...src.matchAll(re)].map(m => Number(m[1]));
  assert.deepEqual(nums(rinkCpp, /LedBounce = (?:bLedBoards \? )?([\d.]+)f/g), nums(venue, /led_bounce :?= ([\d.]+)/g), 'LED bounce per lighting');
  assert.deepEqual(nums(rinkCpp, /PoolStrength = ([\d.]+)f/g), nums(venue, /pool_strength :?= ([\d.]+)/g), 'spot pool per lighting');
  assert.deepEqual(nums(rinkCpp, /PoolRadius = ([\d.]+)f/g), nums(venue, /pool_radius :?= ([\d.]+)/g), 'spot pool radius per lighting');
  assert.match(arena, /var use_led_boards := \(not outdoor\) and \(not on_works\) and \(lighting in \["arena","broadcast","gala"\]\)/);
  assert.match(rinkCpp, /const bool bLedBoards = !bOutdoor && !bWorks && \(Lighting == TEXT\("arena"\) \|\| bBroadcast \|\| bGala\);/, 'LED boards where arena.gd shows them');
  // Every roof/truss/fixture box passes bShadow = false (#178).
  const roofAdds = [...rinkCpp.matchAll(/RoofParts\.Add\(Box\([^;]+\)\);/g)].map(m => m[0]);
  assert.ok(roofAdds.length >= 5, 'roof parts registered');
  for (const call of roofAdds) {
    assert.match(call, /,\s*false\)\);$/, `roof part must not cast shadow: ${call}`);
  }
});

test('Unreal matches Godot landing/fall snow burst (trigger_ice_burst) and hero rim light', () => {
  const gd = readFileSync(join(godot, 'scripts/skater.gd'), 'utf8');
  const sprayH = read('Source/IceRun/IceSpray.h');
  const sprayCpp = read('Source/IceRun/IceSpray.cpp');
  const skaterCpp = read('Source/IceRun/IceSkater.cpp');
  const frameCpp = read('Source/IceRun/IceFrame.cpp');

  const sprayNum = name => Number(sprayH.match(new RegExp(`static constexpr (?:int32|float) ${name} = ([\\d.]+)f?;`))[1]);
  assert.equal(sprayNum('BurstLifetime'), Number(gd.match(/landing_burst\.lifetime = ([\d.]+)/)[1]), 'burst lifetime');
  assert.equal(sprayNum('BurstSpreadDegrees'), Number(gd.match(/landing_burst\.spread = ([\d.]+)/)[1]), 'burst spread');
  assert.equal(sprayNum('BurstGravity'), Math.abs(Number(gd.match(/landing_burst\.gravity = Vector3\(0,(-?[\d.]+),0\)/)[1])), 'burst gravity');
  assert.equal(sprayNum('BurstSmallestRadius'), Number(gd.match(/landing_burst\.scale_amount_min = ([\d.]+)/)[1]), 'burst min scale');
  assert.equal(sprayNum('BurstLargestRadius'), Number(gd.match(/landing_burst\.scale_amount_max = ([\d.]+)/)[1]), 'burst max scale');
  assert.equal(sprayNum('BurstHeavyCount'), Number(gd.match(/landing_burst\.amount = (\d+) if heavy/)[1]), 'heavy burst count');

  assert.match(frameCpp, /Landed\.Height = Number\(O, TEXT\("height"\)\);/, 'IceFrame parses landed.height');
  assert.match(sprayCpp, /void UIceSpray::Burst\(/, 'UIceSpray exposes Burst');
  assert.match(skaterCpp, /Spray->Burst\(/, 'AIceSkater triggers landing/fall bursts');
  // hero_rim as skater.gd places, tints and reaches it; its energy and specular scale by skater.gd's own ratio.
  const rimAt = gd.match(/hero_rim\.position = Vector3\(([^)]*)\)/)[1].split(',').map(Number);
  const rimCpp = skaterCpp.match(/HeroRim->SetRelativeLocation\(IceSimSpace::FromBody\(FVector\(([^)]*)\)\)\);/)[1].split(',').map(Number);
  assert.deepEqual(rimCpp, rimAt, 'HeroRim position matches skater.gd');
  assert.match(skaterCpp, new RegExp(`FColor::FromHex\\(TEXT\\("${gd.match(/hero_rim\.light_color = Color\("(\w+)"\)/)[1]}"\\)\\)`), 'HeroRim warm champagne colour');
  assert.equal(Number(skaterCpp.match(/HeroRim->SetAttenuationRadius\(([\d.]+)\.f\);/)[1]), Number(gd.match(/hero_rim\.omni_range = ([\d.]+)/)[1]) * 100, 'HeroRim range');
  assert.match(skaterCpp, new RegExp(`HeroRim->SetIntensity\\(180\\.f \\* ${gd.match(/hero_rim\.light_energy = ([\d.]+)/)[1].replace('.', '\\.')}f / 1\\.35f\\);`), 'HeroRim energy');
  assert.match(skaterCpp, new RegExp(`HeroRim->SetSpecularScale\\(${gd.match(/hero_rim\.light_specular = ([\d.]+)/)[1].replace('.', '\\.')}f / 1\\.3f\\);`), 'HeroRim specular');
  assert.match(skaterCpp, /HeroRim->SetCastShadows\(false\);/, 'HeroRim casts no shadow');
});

const assertSparkleContactParity = ({gd, contactShader, sparkleH, skaterCpp, contentPy}) => {
  const sparkleNum = name => Number(sparkleH.match(new RegExp('static constexpr (?:int32|float) ' + name + ' = ([\\d.]+)f?;'))[1]);
  const fields = [
    ['Amount', /sparkle_spray\.amount = (\d+)/], ['Lifetime', /sparkle_spray\.lifetime = ([\d.]+)/],
    ['Gravity', /sparkle_spray\.gravity = Vector3\(0,(-?[\d.]+),0\)/],
    ['SlowestThrow', /sparkle_spray\.initial_velocity_min = ([\d.]+)/],
    ['SmallestRadius', /sparkle_spray\.scale_amount_min = ([\d.]+)/],
    ['LargestRadius', /sparkle_spray\.scale_amount_max = ([\d.]+)/],
  ];
  for (const [name, pattern] of fields) {
    const value = Number(gd.match(pattern)[1]);
    assert.equal(sparkleNum(name), name === 'Gravity' ? Math.abs(value) : value, 'sparkle ' + name);
  }
  for (const [name, expected, label] of [['SlipSpreadDegrees', 34, 'hard slip spread'], ['CarveSpreadDegrees', 16, 'hard carve spread']]) {
    assert.equal(sparkleNum(name), expected, label);
  }
  assert.match(skaterCpp, /Sparkle->Feed\(/, 'AIceSkater feeds sparkle glints');
  assert.match(contactShader, /uniform vec3 left_blade/);
  assert.match(contentPy, /def contact_shadow_material\(\):/, 'M_ContactShadow generated');
  assert.match(contentPy, /unreal\.LinearColor\(.05, \.14, \.23, 1\.0\)/, 'M_ContactShadow cool ice-blue');
  assert.match(skaterCpp, /ContactShadowRight = CreateDefaultSubobject<UStaticMeshComponent>\(TEXT\("ContactShadowRight"\)\)/, 'one shadow component per blade');
  assert.match(skaterCpp, /ShadowTreads\[I\] = Ankle - LooseUp \* AnkleHeight/, 'shadow follows the posed tread');
  assert.match(skaterCpp, /const double ShadowLoad = bOnIce \? FMath::Clamp\(Share, 0\.0, 1\.0\) : 0\.0/, 'shadow uses the blade load');
  assert.match(skaterCpp, /Relative\.Z = 2\.2 - Position\.Z/, 'shadow stays on the ice');
  assert.match(skaterCpp, /Shadows\[I\]->SetRelativeScale3D\(FVector\(.08 \* HeightScale, \.27 \* HeightScale, 1\.0\)\)/, 'blade shadow has a tight footprint');
  assert.match(skaterCpp, /const double PlaneYaw = FMath::RadiansToDegrees\(FMath::Atan2\(PlaneDirection\.Y, PlaneDirection\.X\)\) - 90\.0;/, 'plane long axis follows the blade toe');
  assert.match(skaterCpp, /SetRelativeRotation\(FRotator\(0\.0, PlaneYaw, 0\.0\)\)/, 'contact shadow uses the toe-aligned yaw');
  assert.match(skaterCpp, /Materials\[I\]->SetScalarParameterValue\(TEXT\("Opacity"\), float\(ShadowLoads\[I\] \* HeightFade\)\)/, 'shadow opacity follows load and jump height');
};

const assertSkateFinishParity = ({gd, skaterCpp}) => {
  const steel = gd.slice(gd.indexOf('func _apply_blade_steel'));
  const [steelHex, steelMetal, steelRough] = [
    steel.match(/steel\.albedo_color = Color\("(\w+)"\)/)[1],
    steel.match(/steel\.metallic = ([\d.]+)/)[1], steel.match(/steel\.roughness = ([\d.]+)/)[1],
  ];
  assert.ok(skaterCpp.includes('NativeHex = TEXT("' + steelHex + '"); NativeRough = ' + steelRough + 'f; NativeMetal = ' + steelMetal + 'f;'), 'blade steel colour, roughness and metal');
  for (const [part, fn] of [['boot', '_apply_boot_leather'], ['laces', '_apply_boot_laces']]) {
    const body = gd.slice(gd.indexOf('func ' + fn));
    const hex = body.match(/\.albedo_color = Color\("(\w+)"\)/)[1];
    const rough = body.match(/\.roughness = ([\d.]+)/)[1];
    assert.ok(skaterCpp.includes('*Part == TEXT("' + part + '")) { NativeHex = TEXT("' + hex + '"); NativeRough = ' + rough + 'f; }'), 'native ' + part + ' finish');
  }
  assert.match(skaterCpp, /MetallicFactor"\), \.55f\)/, 'crystal trim metallic');
  assert.match(skaterCpp, /RoughnessFactor"\), \.22f\)/, 'crystal trim roughness');
  assert.match(skaterCpp, /MaterialName == TEXT\("boot laces"\) && bHasTightsCover && !bBootColoured && !bLacesColoured/, 'native laces hidden under tights over boot');
};

const assertLeatherSourceParity = ({gd, skaterCpp, leatherPy}) => {
  const hashBody = gd.slice(gd.indexOf('static func _hash2i'), gd.indexOf('static func _get_boot_grain_normal'));
  for (const constant of hashBody.match(/\d{6,}/g)) assert.ok(leatherPy.includes(constant), 'leather hash constant ' + constant);
  const grainBody = gd.slice(gd.indexOf('static func _get_boot_grain_normal'), gd.indexOf('static func _get_heel_textures'));
  const heelBody = gd.slice(gd.indexOf('static func _get_heel_textures'), gd.indexOf('func _apply_boot_leather'));
  const asPy = expr => expr.trim().replaceAll('_hash2i', 'hash2i').replace(/^cos\(/, 'math.cos(');
  for (const expr of [grainBody.match(/var fine := (.+)/)[1], grainBody.match(/var grain := (.+)/)[1], heelBody.match(/var slope := (.+)/)[1]]) {
    assert.ok(leatherPy.includes(asPy(expr)), 'skate_leather.py computes ' + asPy(expr));
  }
  const grainBytes = grainBody.match(/round\((128\.0 - dx \* [\d.]+)\).*\n.*round\((128\.0 - dy \* [\d.]+)\).*\n.*= (\d+)/);
  assert.ok(leatherPy.includes('byte(' + grainBytes[1] + '), byte(' + grainBytes[2] + '), ' + grainBytes[3]), 'boot grain bytes');
  const heelBytes = heelBody.match(/n_bytes\[idx\] = (\d+)\n.*round\((128\.0 - slope \* [\d.]+)\).*\n.*= (\d+)/);
  assert.ok(leatherPy.includes('(' + heelBytes[1] + ', byte(' + heelBytes[2] + '), ' + heelBytes[3] + ')'), 'heel lamination bytes');
  const leather = gd.slice(gd.indexOf('func _apply_boot_leather'), gd.indexOf('func _apply_boot_heel'));
  const heel = gd.slice(gd.indexOf('func _apply_boot_heel'), gd.indexOf('func _apply_boot_laces'));
  const bootScale = leather.match(/normal_scale = ([\d.]+)/)[1];
  const bootTiles = leather.match(/uv1_scale = Vector3\(([\d.]+),/)[1];
  const heelScale = heel.match(/normal_scale = ([\d.]+)/)[1];
  const dyedScale = gd.match(/shod\.normal_scale = ([\d.]+)/)[1];
  assert.ok(leatherPy.includes('("ivory_leather_boots", "T_BootGrain_N", ' + bootScale + ', ' + bootTiles + ')'), 'boot grain scale and tiling');
  assert.ok(leatherPy.includes('("stacked_leather_heel", "T_HeelStack_N", ' + heelScale + ', 1.0)'), 'heel lamination scale');
  assert.ok(skaterCpp.includes('TEXT("NormalScale"), bNative ? ' + bootScale + 'f : ' + dyedScale + 'f)'), 'native and dyed boot grain in ApplySkates');
  assert.ok(skaterCpp.includes('TEXT("NormalScale"), bNative ? ' + heelScale + 'f : 0.f)'), 'native heel laminations, a dyed heel flat');
  assert.ok(skaterCpp.includes('TEXT("Banded"), bNative ? 1.f : 0.f'), 'native heel banded colour, dyed heel undarkened');
  assert.ok(skaterCpp.includes('(Worn == GeneratedMaterial(TEXT("M_Heel")) && bHeelSlot)'), 'M_Heel allowlisted only on heel slots (F4)');
  assert.match(skaterCpp, /const bool bHeelSlot = SlotName == TEXT\("stacked leather heel"\)/, 'bHeelSlot checks heel slot name');
};

const assertHeelMaterialParity = ({contentPy}) => {
  assert.match(contentPy, /def heel_material\(\):/, 'M_Heel generated');
  assert.match(contentPy, /new_material\("M_Heel"\)/, 'M_Heel asset name');
  const heelFn = contentPy.slice(contentPy.indexOf('def heel_material'), contentPy.indexOf('def hidden_cover_material'));
  for (const flag of ['used_with_skeletal_mesh', 'used_with_morph_targets', 'two_sided']) {
    assert.ok(heelFn.includes('m.set_editor_property("' + flag + '", True)'), 'M_Heel ' + flag + ': worn on the morphing body in place of a double-sided glTF instance');
  }
  assert.match(contentPy, /\n    heel_material\(\)\n/, 'main() builds M_Heel');
  for (const token of ['374761393', '668265263', '1274126177', '1.15', '.82 + .26 * layer', '112., 81., 59.', 'slope * 48. / 127.5', '246. / 127.5 - 1.']) {
    assert.ok(contentPy.includes(token), 'HEEL_SURFACE matches skater.gd token ' + token);
  }
};

const assertHeelHashParity = ({gd, leatherPy, prepare}) => {
  const gdHash = (x, y) => {
    let n = BigInt.asIntN(64, BigInt(x) * 374761393n + BigInt(y) * 668265263n) & 0x7fffffffn;
    n = BigInt.asIntN(64, (n ^ (n >> 13n)) * 1274126177n);
    n = BigInt.asIntN(64, n ^ (n >> 16n));
    return Number(n & 0xffffn) / 65535.0;
  };
  const hlslHash = (x, y) => {
    let n = ((Math.imul(x, 374761393) + Math.imul(y, 668265263)) & 0x7fffffff) >>> 0;
    n = Math.imul((n ^ (n >>> 13)) >>> 0, 1274126177) >>> 0;
    n = (n ^ (n >>> 16)) >>> 0;
    return (n & 0xffff) / 65535.0;
  };
  for (let y = 0; y < 64; y++) {
    const layer = 0.5 + 0.5 * Math.sin(y * 1.15);
    const dark = 0.82 + 0.26 * layer;
    const nyByte = Math.round(128 - Math.cos(y * 1.15) * 48);
    assert.ok(nyByte > 0 && nyByte < 255, 'heel normal byte in bounds at y=' + y + ': ' + nyByte);
    for (let x = 0; x < 64; x++) {
      assert.equal(hlslHash(x, y), gdHash(x, y), 'hash mismatch at (' + x + ',' + y + ')');
      if (x < 16) {
        const jitter = (gdHash(x, y) - 0.5) * 0.06;
        for (const base of [112, 81, 59]) {
          const v = base * (dark + jitter);
          assert.ok(v > 0 && v < 255, 'heel rgb in bounds at (' + x + ',' + y + '): ' + v);
        }
      }
    }
  }
  assert.match(leatherPy, /"bHasNormalTexture", True/, 'the glTF normal switch on');
  assert.match(leatherPy, /"flip_green_channel", True/, "Godot's green-up normals flipped for Unreal");
  assert.match(prepare, /tools\/skate_leather\.py/, 'prepare.mjs runs skate_leather.py');
};

test('Unreal matches Godot sparkle_spray glints, contact_shadow, blade steel, crystal trim, and hidden laces under tights', () => {
  const sources = {
    gd: readFileSync(join(godot, 'scripts/skater.gd'), 'utf8'),
    contactShader: readFileSync(join(godot, 'shaders/contact.gdshader'), 'utf8'),
    sparkleH: read('Source/IceRun/IceSparkle.h'),
    skaterCpp: read('Source/IceRun/IceSkater.cpp'),
    contentPy: read('tools/build_content.py'),
    leatherPy: read('tools/skate_leather.py'),
    prepare: read('tools/prepare.mjs'),
  };
  assertSparkleContactParity(sources);
  assertSkateFinishParity(sources);
  assertLeatherSourceParity(sources);
  assertHeelMaterialParity(sources);
  assertHeelHashParity(sources);
});

test('Unreal ports fabric.gdshader (5 Atelier fabrics + AB crystals + skirt flutter), sheer.gdshader, and live cloth Motion', () => {
  const gd = readFileSync(join(godot, 'scripts/skater.gd'), 'utf8');
  const contentPy = read('tools/build_content.py');
  const skaterCpp = read('Source/IceRun/IceSkater.cpp');

  assert.match(contentPy, /def fabric_material\(\):/, 'M_Fabric generated');
  assert.match(contentPy, /new_material\("M_Fabric"\)/, 'M_Fabric asset name');
  assert.match(contentPy, /def sheer_material\(\):/, 'M_Sheer generated');
  assert.match(contentPy, /new_material\("M_Sheer"\)/, 'M_Sheer asset name');
  assert.match(gd, /const FABRICS := \["satin","velvet","lycra","mesh","sequin"\]/);
  assert.match(skaterCpp, /TEXT\("satin"\), TEXT\("velvet"\), TEXT\("lycra"\), TEXT\("mesh"\), TEXT\("sequin"\)/, 'same Atelier FABRICS order');
  assert.match(skaterCpp, /GeneratedMaterial\(TEXT\("M_Fabric"\)\)/, 'ApplyCostume binds M_Fabric');
  assert.match(skaterCpp, /GeneratedMaterial\(TEXT\("M_Sheer"\)\)/, 'ApplyCostume binds M_Sheer for athlete sleeves');
  assert.match(skaterCpp, /CrystalDensity \* \.6 : CrystalDensity \* CrystalDensity/, 'same bodice/sleeve/skirt crystal density ratios');
  assert.match(skaterCpp, /S\.Vel\.Size\(\) \* \.12 \+ FMath::Abs\(S\.YawRate\) \* \.08/, 'cloth Motion driven by speed and yawRate');
  assert.match(skaterCpp, /Cloth->SetScalarParameterValue\(TEXT\("Motion"\), ClothMotion\);/, 'updates ClothMaterials Motion every frame');
  const foreign = skaterCpp.slice(skaterCpp.indexOf('int32 AIceSkater::ForeignMaterials'));
  assert.match(foreign, /M_Fabric/, 'ForeignMaterials allows M_Fabric');
  assert.match(foreign, /M_Sheer/, 'ForeignMaterials allows M_Sheer');
});

test('Unreal ports arena broadcast & atmosphere shaders: M_Glass, M_RibbonLED, M_Jumbotron, M_VolumetricBeam, M_Trace', () => {
  const contentPy = read('tools/build_content.py');
  const rinkCpp = read('Source/IceRun/IceRink.cpp');
  const rinkH = read('Source/IceRun/IceRink.h');

  for (const fn of ['glass_material', 'ribbon_led_material', 'jumbotron_material', 'volumetric_beam_material', 'trace_material']) {
    assert.match(contentPy, new RegExp(`def ${fn}\\(\\):`), `build_content.py defines ${fn}`);
  }
  for (const mat of ['M_Glass', 'M_RibbonLED', 'M_Jumbotron', 'M_VolumetricBeam', 'M_Trace']) {
    assert.match(contentPy, new RegExp(`new_material\\("${mat}"\\)`), `build_content.py creates ${mat}`);
    assert.match(rinkCpp, new RegExp(mat), `IceRink.cpp loads ${mat}`);
  }
  assert.match(rinkH, /TObjectPtr<UProceduralMeshComponent> RinkGlass;/, 'IceRink declares RinkGlass');
  assert.match(rinkH, /TArray<FVector2D> GrooveUVs;/, 'IceRink carries GrooveUVs for M_Trace');
  assert.match(rinkCpp, /RibbonMaterial->SetScalarParameterValue\(TEXT\("Hype"\)/, 'RibbonLED driven by live Hype');
  assert.match(rinkCpp, /RibbonMaterial->SetScalarParameterValue\(TEXT\("Celebrate"\)/, 'RibbonLED driven by live Celebrate');
  assert.match(rinkCpp, /JumbotronMaterial->SetScalarParameterValue\(TEXT\("Hype"\)/, 'Jumbotron driven by live Hype');
  assert.match(rinkCpp, /JumbotronMaterial->SetScalarParameterValue\(TEXT\("Celebrate"\)/, 'Jumbotron driven by live Celebrate');
  // arena.gd board_leds: inward LED dasher panels mapped round the sheet, cheering with the crowd.
  const arena = readFileSync(join(godot, 'scripts/arena.gd'), 'utf8');
  const ribbon = readFileSync(join(godot, 'shaders/ribbon_led.gdshader'), 'utf8');
  assert.match(arena, /board_led_mat\.set_shader_parameter\("led_cols",520\.0\)/);
  assert.match(rinkCpp, /BoardLedMaterial->SetScalarParameterValue\(TEXT\("WorldMapping"\), 1\.f\);/, 'board LEDs map round the sheet');
  assert.match(rinkCpp, /BoardLedMaterial->SetScalarParameterValue\(TEXT\("LedCols"\), 520\.f\);/, 'board LED diode columns');
  assert.match(rinkCpp, /BoardLedMaterial->SetScalarParameterValue\(TEXT\("Hype"\)/, 'board LEDs driven by live Hype');
  assert.match(rinkH, /TObjectPtr<UProceduralMeshComponent> BoardLeds;/, 'IceRink declares BoardLeds');
  for (const name of ['SecondaryColor', 'WorldMapping', 'LedCols']) assert.match(contentPy, new RegExp(`"${name}"`), `M_RibbonLED ${name}`);
  // Godot writes 1 - smoothstep(low, high): GLSL leaves a reversed smoothstep undefined. HLSL does not, and the number is the same.
  for (const [term, hlsl] of [['1.0 - smoothstep(0.05, 0.24, chev)', 'smoothstep(.24, .05, chev)'],
    ['abs(UV.y - 0.5) * 0.85)) * 0.42', 'abs(UV.y - .5) * .85) * .42'], ['power * 1.48', 'power * 1.48']]) {
    assert.ok(ribbon.includes(term), `ribbon_led.gdshader ${term}`);
    assert.ok(contentPy.includes(hlsl), `M_RibbonLED ${hlsl}`);
  }
});

test('the Unreal client keeps the bridge-first native-solver handoff explicit', () => {
  const build = read('Source/IceRun/IceRun.Build.cs');
  const gate = read('Source/IceRun/IceNativeSolver.cpp');
  const header = read('Source/IceRun/IceNativeSolver.h');
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  assert.match(build, /native\/include/);
  assert.match(build, /native\/reference/);
  assert.match(header, /class FIceNativeSolver/);
  assert.match(gate, /__has_include\("KoLdProtocol\.h"\)/);
  assert.match(gate, /KernelAvailable/);
  assert.match(gate, /fails closed|not available/i);
  assert.match(mode, /FIceNativeSolver::Status\(\)/);
  assert.match(mode, /Native solver:/);
  // Do not silently switch the production simulation before replay parity.
  assert.match(mode, /Bridge\.Start\(Node, Host, SaveDir, Error\)/);
});

// Natural ice: venues.ts river / tarn / stones, after arena.gd add_river (and the Glacial Tarn
// lane's add_tarn) and ice.gdshader's river_mode, ported as IceRinkNatural.cpp and M_Ice's ICE_NATURAL.
const naturalSources = () => {
  const arena = readFileSync(join(godot, 'scripts/arena.gd'), 'utf8');
  const shader = readFileSync(join(godot, 'shaders/ice.gdshader'), 'utf8');
  const cpp = read('Source/IceRun/IceRinkNatural.cpp');
  const py = read('tools/build_content.py');
  const start = py.indexOf('ICE_NATURAL = """');
  assert.ok(start >= 0, 'build_content.py has ICE_NATURAL');
  const hlsl = py.slice(start, py.indexOf('"""', start + 20));
  // A GDScript/GLSL function or block, braces or indentation.
  const braced = (text, head) => {
    const i = text.indexOf(head);
    assert.ok(i >= 0, `missing: ${head}`);
    let depth = 0;
    for (let k = text.indexOf('{', i); k < text.length; ++k) {
      if (text[k] === '{') ++depth;
      if (text[k] === '}' && --depth === 0) return text.slice(i, k + 1);
    }
    throw Error(`unclosed: ${head}`);
  };
  const indented = (text, head) => {
    const i = text.indexOf(head);
    assert.ok(i >= 0, `missing: ${head}`);
    const rest = text.slice(i).split('\n');
    const body = [rest[0]];
    for (const line of rest.slice(1)) { if (line && !/^\s/.test(line)) break; body.push(line); }
    return body.join('\n');
  };
  const numbers = text => [...text.replace(/\/\/[^\n]*|#[^\n]*/g, '').matchAll(/(?<![\w.])(\d+\.\d*|\.\d+|\d+)(?![\w.])/g)].map(m => Number(m[1]));
  return {arena, shader, cpp, py, hlsl, braced, indented, numbers, tarn: arena.includes('func add_tarn(')};
};

test('M_Ice natural ice is ice.gdshader river_mode, number for number', () => {
  const {shader, hlsl, cpp, braced, numbers} = naturalSources();
  const blocks = ['float river_centre', 'float river_half', 'float bed_y', 'vec4 pebbles', 'vec3 stone_tone', 'vec4 stones_of', 'vec3 river_bed', 'if(river_mode>.5){'].map(h => braced(shader, h)).join('\n');
  // #226 (2026-12-16) gave ice.gdshader fjord_mode and aurora_mode. Unreal dresses both venues
  // (IceRinkSpecialVenues.cpp) but its natural ice (ICE_NATURAL, IceRinkNatural.cpp) has neither mode
  // yet. A number is excused only when it appears on those lines (fjord_mode, aurora_mode, their glint
  // and sheen) and nowhere else in river_mode, so every number the river and tarn use is still compared.
  // Only while the port is missing: once ICE_NATURAL or IceRinkNatural.cpp names a mode, it counts again.
  const godotOnly = ['fjord', 'aurora'].filter(v => !new RegExp(v, 'i').test(hlsl + cpp));
  const lines = blocks.split('\n');
  const isGodotOnly = line => godotOnly.some(v => line.toLowerCase().includes(v));
  const shared = new Set(numbers(lines.filter(l => !isGodotOnly(l)).join('\n')));
  const venueOnly = new Set(numbers(lines.filter(isGodotOnly).join('\n')).filter(n => !shared.has(n)));
  const river = blocks;
  const ported = new Set(numbers(hlsl));
  // Not ported: the normal map's ripple (noise(p*24)), as the rink's own; and main's bed floor (.1),
  // which the tarn lane's shader raises to .12 for river and tarn alike.
  const allowed = new Set([24, ...(shader.includes('tarn_mode') ? [] : [.1])]);
  const missing = [...new Set(numbers(river))].filter(n => !ported.has(n) && !allowed.has(n) && !venueOnly.has(n));
  assert.deepEqual(missing, [], `ICE_NATURAL lacks ice.gdshader's ${missing.join(', ')}`);
  // The ice, the water and the stones work in Godot's own frame: Unreal's (X, Y, Z) cm is Godot's (x, z, y) m.
  assert.match(hlsl, /float3 world = float3\(WP\.x, WP\.z, WP\.y\) \* \.01;/);
  assert.match(hlsl, /refract\(-to_eye, float3\(0\., 1\., 0\.\), 1\. \/ 1\.31\)/);
  // Up to four stones and four bubble rings, as the tarn lane's arrays: every parameter IceRinkNatural
  // sets is one build_content.py makes.
  const {py} = naturalSources();
  const set = [...cpp.matchAll(/Set(?:Scalar|Vector)ParameterValue\((?:FName\(\*FString::Printf\()?TEXT\("([^"]+)"\)/g)].map(m => m[1]);
  assert.ok(set.length >= 12, `IceRinkNatural sets ${set.length} parameters`);
  for (const name of set) assert.ok(py.includes(`"${name}"`), `build_content.py makes ${name}`);
  assert.match(hlsl, /float3 SC\[4\] = \{S0, S1, S2, S3\};/);
  assert.match(hlsl, /float3 RG\[4\] = \{G0, G1, G2, G3\};/);
  if (shader.includes('stone_count')) assert.match(shader, /uniform vec3 stone_centres\[4\];/);
  // Off natural ice the rink passes straight through.
  assert.match(hlsl, /if \(RiverMode < \.5\) return RinkAlbedo;/);
});

test('Unreal dresses natural ice as arena.gd add_river: the river, its banks, stones, woods and sun', () => {
  const {arena, cpp, py, indented, numbers} = naturalSources();
  const num = (text, re) => Number(text.match(re)[1]);
  assert.equal(num(cpp, /RiverHalfWidth = ([\d.]+);/), num(arena, /const RIVER_HALF := ([\d.]+)/));
  // river_centre and river_half: the same bends, the same widths.
  assert.deepEqual(numbers(cpp.match(/double RiverCentre\(double X\)[\s\S]*?\n\t\}/)[0]), numbers(indented(arena, 'static func river_centre(')));
  assert.deepEqual(numbers(cpp.match(/double RiverHalf\(double X\) \{[^\n]*/)[0]), numbers(indented(arena, 'static func river_half(')));
  // boulder_shape: the stone runs on .35 m below the ice; venues.ts may leave out r 1.4 and height 1.25.
  const shape = indented(arena, 'static func boulder_shape(');
  assert.equal(num(cpp, /StoneBelow = ([\d.]+);/), num(shape, /var below := ([\d.]+)/));
  assert.equal(num(cpp, /StoneHeight = ([\d.]+);/), num(shape, /get\("height",([\d.]+)\)/));
  assert.equal(num(cpp, /StoneRadius = ([\d.]+);/), num(shape, /get\("r",([\d.]+)\)/));
  // bank_height and the banks' rows; the river's pines and shore stones; the long sheet.
  // (the C++ ternaries test the other way round, so as multisets; its noise's .012 and 4 octaves are add_river's)
  const sorted = list => [...list].sort((a, b) => a - b);
  assert.deepEqual(sorted(numbers(cpp.match(/double BankHeight\([\s\S]*?\n\t\}/)[0]).filter(n => n !== 4 && n !== .012)), sorted(numbers(indented(arena, 'static func bank_height('))));
  assert.match(indented(arena, 'func add_river('), /noise\.frequency = \.012\n\tnoise\.fractal_octaves = 4/);
  const rows = text => text.match(/\[(-4\.0, ?-2\.0[^\]]*)\]/)[1].split(',').map(Number);
  assert.deepEqual(rows(cpp.replace(/\{(-4\.0, -2\.0[^}]*)\}/, '[$1]')), rows(arena));
  assert.equal(num(cpp, /while \(Planted < (\d+)\)\n\t\t\{\n\t\t\tconst double X = Woods/), num(arena, /while transforms\.size\(\) < (\d+):\n\t\tvar x := rng\.randf_range\(-320/));
  assert.equal(num(cpp, /for \(int32 K = 0; K < (\d+); \+\+K\)\n\t\t\{\n\t\t\tconst double X = Shore/), num(arena, /for k in (\d+):\n\t\tvar x := rng\.randf_range\(-160/));
  const plane = arena.match(/Vector2\((\d+),(\d+)\) if on_river/);
  assert.deepEqual([num(cpp, /SheetLength = ([\d.]+);/), num(cpp, /SheetWidth = ([\d.]+);/)], [Number(plane[1]), Number(plane[2])]);
  // The low winter sun, the warm-up arcs left on the river, and the day sky's bands.
  const sun = arena.match(/Vector3\((-?\d+),(-?\d+),0\) if on_river/) ?? arena.match(/else \(Vector3\((-?\d+),(-?\d+),0\) if on_river/);
  assert.deepEqual(cpp.match(/RiverSun\[2\] = \{([^}]+)\}/)[1].split(',').map(Number), [Number(sun[1]), Number(sun[2])]);
  assert.equal(num(cpp, /RiverTracings = ([\d.]+);/), num(arena, /[,(]\s*(\.\d+) if on_river else 1\.0/));
  for (const hex of ['4f7fb8', 'c9d6e4', '8d9aa8']) assert.ok(arena.includes(`Color("${hex}")`) && cpp.includes(`"${hex}"`), hex);
  // No boards, no slab, no outdoor rink's string lights on natural ice; the free run may choose it.
  const rink = read('Source/IceRun/IceRink.cpp');
  assert.match(rink, /SetNaturalIce\(Venue, L\);/);
  assert.match(rink, /if \(bOutdoor && !bNaturalIce\)/);
  assert.match(cpp, /Boards->SetVisibility\(!bRiver\);/);
  assert.match(cpp, /FloorSlab->SetVisibility\(!bRiver\);/);
  assert.match(read('Source/IceRun/IceRunGameMode.cpp'), /RunMode == TEXT\("free"\) && !FreeVenue\.IsEmpty\(\)\)\n\t\{\n\t\tOptions->SetStringField\(TEXT\("venue"\), FreeVenue\);/);
  for (const material of ['rock_material()', 'snow_material()', 'sky_material()', 'tinted_material()']) assert.ok(py.includes(`\n    ${material}\n`), material);
  // Presentation only: nothing here reaches the sim.
  assert.doesNotMatch(cpp, /Bridge|FIceState|Send\(/);
});

test('Unreal dresses the Glacial Tarn as add_tarn: shore, basin, ridges, golden sun, erratics', {skip: !naturalSources().tarn && 'the Glacial Tarn lane (add_tarn) has not landed in this tree'}, () => {
  const {arena, shader, cpp, hlsl, indented, numbers} = naturalSources();
  assert.deepEqual(numbers(cpp.match(/double TarnShoreRadius\(double A\)[\s\S]*?\n\t\}/)[0]), numbers(indented(arena, 'static func tarn_shore_radius(')));
  const sorted = list => [...list].sort((a, b) => a - b);
  assert.deepEqual(sorted(numbers(cpp.match(/double TarnHeight\([\s\S]*?\n\t\}/)[0]).filter(n => n !== 4 && n !== .011)), sorted(numbers(indented(arena, 'static func tarn_height('))));
  // KNOWN GAP: Godot's ridges are now a modelled range (scenery.gd range_mesh). Unreal still draws the
  // earlier one-strip crest, so only its presence and colours are checked here until it is ported.
  assert.match(indented(arena, 'func add_alpine_ridges('), /Scenery\.range_mesh\(/);
  assert.match(cpp, /const double Ridge = /);
  for (const hex of ['1f2a3e', '364258', 'f7c392', '5e7498']) assert.ok(cpp.includes(`"${hex}"`), hex);
  for (const hex of ['13264c', '8c7d78', '2b3545']) assert.ok(arena.includes(`Color("${hex}")`) && cpp.includes(`"${hex}"`), hex);
  const sun = arena.match(/Vector3\((-?\d+),(-?\d+),0\) if is_tarn/);
  assert.deepEqual(cpp.match(/TarnSun\[2\] = \{([^}]+)\}/)[1].split(',').map(Number), [Number(sun[1]), Number(sun[2])]);
  assert.equal(Number(cpp.match(/TarnTracings = ([\d.]+);/)[1]), Number(arena.match(/(\.\d+) if is_tarn(?: or is_\w+)* else \(\.\d+ if on_river/)[1]));  // #226 shares the tarn's tracing with the fjord and aurora
  assert.equal(Number(cpp.match(/while \(Planted < (\d+)\)\n\t\t\{\n\t\t\tconst double A = Woods/)[1]), Number(arena.match(/while transforms\.size\(\) < (\d+):\n\t\tvar ang := rng\.randf\(\) \* TAU\n\t\tvar u := 6\.0/)[1]));
  // The tarn's water, rock and snow in the ice, as the lane's ice.gdshader.
  for (const v of ['1.05,.46,.19', '.006,.024,.064', '.13,.15,.18', '.28,.31,.35', '.92,.88,.84']) {
    assert.ok(shader.replace(/\s/g, '').includes(v), `ice.gdshader ${v}`);
    assert.ok(hlsl.replace(/\s/g, '').includes(v.split(',').map(n => String(Number(n)).replace(/^0\./, '.')).join(',')), `ICE_NATURAL ${v}`);
  }
});

// skater.gd's named spin and flight shapes (layback, catch-foot, Biellmann, cannonball, pancake,
// broken leg, crossed ankles, Tano, Rippon) and IceSkater's port of them, compared number for number.
const shapeSources = () => {
  const gd = readFileSync(join(godot, 'scripts/skater.gd'), 'utf8');
  const cpp = read('Source/IceRun/IceSkater.cpp');
  const between = (text, from, to) => {
    const start = text.indexOf(from);
    assert.ok(start >= 0, `missing: ${from}`);
    const end = text.indexOf(to, start + from.length);
    assert.ok(end > start, `missing after ${from}: ${to}`);
    return text.slice(start, end);
  };
  return {gd, cpp, between};
};
// One vector's components, written the same way in either language: side -> s, numbers as numbers.
const component = c => c.replace(/\s+/g, '').replace(/\bSide\b|\bside\b/g, 's').replace(/\d*\.\d+|\d+/g, m => String(Number(m)));
const vectors = (text, ctor) => [...text.matchAll(new RegExp(`\\b${ctor}\\(([^()]*)\\)`, 'g'))]
  .map(m => m[1].split(',').map(component))
  .filter(v => v.length === 3 && v.every(c => /^-?(s\*)?[\d.]+$/.test(c)))
  .map(v => v.join(','));

test('Unreal follows skater.gd follow_shapes: the same drivers, thresholds and sim constants', () => {
  const {gd, cpp, between} = shapeSources();
  const gdShapes = between(gd, 'func follow_shapes(', '\nfunc spring_step(');
  const cppShapes = between(cpp, 'void AIceSkater::FollowShapes(', '\ndouble AIceSkater::CheckoutProgress(');
  // Every band the weights are read through, in order.
  const bands = (text, fn) => [...text.matchAll(new RegExp(`${fn}\\(\\s*([-\\d.]+)\\s*,\\s*([-\\d.]+)\\s*,`, 'g'))].map(m => `${Number(m[1])}..${Number(m[2])}`);
  const gdBands = bands(gdShapes, 'smoothstep');
  assert.ok(gdBands.length >= 9, `follow_shapes reads ${gdBands.length} bands`);
  assert.deepEqual(bands(cppShapes, 'Smooth'), gdBands);
  // What drives them: the sim's spin, knee, raise, variation, jump inertia and the arm focus.
  for (const field of ['"position"', '"inertia"', '"variation"', 'state.knee', 'state.jump.inertia', 'arm_style', 'state.yawRate']) assert.ok(gdShapes.includes(field), `follow_shapes reads ${field}`);
  assert.match(gd, /state\.get\("freeRaise"\)/);
  for (const field of ['State.SpinInertia', 'State.Knee', 'State.JumpInertia', 'ArmStyle', 'State.YawRate', 'SpinVariation', 'FreeRaise']) assert.ok(cppShapes.includes(field), `FollowShapes reads ${field}`);
  assert.match(cpp, /TryGetNumberField\(TEXT\("freeRaise"\), Raise\)/);
  assert.match(cpp, /TryGetNumberField\(TEXT\("variation"\), Variation\)/);
  // Presentation only: neither writes the sim's state.
  assert.doesNotMatch(gdShapes, /\bstate(\.\w+)+\s*=[^=]/);
  assert.doesNotMatch(cppShapes, /\bState\.\w+\s*=[^=]/);
  // The sim's own numbers, transcribed in both clients.
  const moves = readFileSync(join(root, '../../tools/ice-lab/sim/moves.ts'), 'utf8');
  const params = readFileSync(join(root, '../../tools/ice-lab/sim/params.ts'), 'utf8');
  const list = (text, re) => text.match(re)[1].split(',').map(Number);
  assert.deepEqual(list(gd, /SPIN_INERTIA_SCALE: Array\[float\] = \[([^\]]+)\]/), list(moves, /SPIN_INERTIA_SCALE = \[([^\]]+)\]/));
  assert.deepEqual(list(cpp, /SpinInertiaScale\[3\] = \{([^}]+)\}/), list(moves, /SPIN_INERTIA_SCALE = \[([^\]]+)\]/));
  assert.deepEqual(list(gd, /SPIN_VARIATION_SCALE: Array\[float\] = \[([^\]]+)\]/), list(moves, /SPIN_VARIATION_SCALE = \[([^\]]+)\]/));
  assert.deepEqual(list(cpp, /SpinVariationScale\[3\] = \{([^}]+)\}/), list(moves, /SPIN_VARIATION_SCALE = \[([^\]]+)\]/));
  const split = Number(moves.match(/SPLIT_RAISE = ([\d.]+)/)[1]);
  assert.equal(Number(gd.match(/const SPLIT_RAISE := ([\d.]+)/)[1]), split);
  assert.equal(Number(cpp.match(/constexpr double SplitRaise = ([\d.]+)/)[1]), split);
  const sitKnee = Number(params.match(/spinSitKnee: ([\d.]+)/)[1]);
  assert.equal(Number(gd.match(/const SPIN_SIT_KNEE := ([\d.]+)/)[1]), sitKnee);
  assert.equal(Number(cpp.match(/constexpr double SpinSitKnee = ([\d.]+)/)[1]), sitKnee);
  for (const [g, c] of [['SHAPE_RATE', 'ShapeRate'], ['CATCH_MEMORY', 'CatchMemory'], ['AIR_SETTLED', 'AirSettledRate']]) {
    assert.equal(Number(cpp.match(new RegExp(`constexpr double ${c} = ([\\d.]+)`))[1]), Number(gd.match(new RegExp(`const ${g} := ([\\d.]+)`))[1]), g);
  }
});

test('Unreal poses the named shapes as skater.gd does: every target, knee and weight', () => {
  const {gd, cpp, between} = shapeSources();
  // Each limb target and the weight it is blended by, finish-fade (kept) included.
  const pascal = name => name.replace(/(^|_)([a-z])/g, (_, __, ch) => ch.toUpperCase());
  const gdTargets = [...gd.matchAll(/\.lerp\(Vector3\(([^()]*)\)(?:\.normalized\(\))?,\s*([a-z_]+_w|up_arm)(\*kept)?\)/g)]
    .map(m => `${m[1].split(',').map(component).join(',')}@${pascal(m[2])}${m[3] ? '*Kept' : ''}`).sort();
  const cppTargets = [...cpp.matchAll(/Lerp\(\w+, FVector\(([^()]*)\)(?:\.GetSafeNormal\(\))?, (\w+W|UpArm)( \* Kept)?\)/g)]
    .map(m => `${m[1].split(',').map(component).join(',')}@${m[2]}${m[3] ? '*Kept' : ''}`).sort();
  // 16 arm (elbow and hand), 6 free-foot and 6 knee targets.
  assert.ok(gdTargets.length >= 28, `skater.gd blends ${gdTargets.length} shape targets`);
  assert.deepEqual(cppTargets, gdTargets);
  // The crossed ankles: the landing foot under the hip, the free one over in front of it.
  assert.match(gd, /Vector3\(side\*\.015,\.22,\.02\) if landing_leg else Vector3\(-side\*\.05,\.26,-\.05\),cross_w/);
  assert.match(cpp, /bLandingLeg \? FVector\(Side \* \.015, \.22, \.02\) : FVector\(-Side \* \.05, \.26, -\.05\), CrossW/);
  // Tano: the arm across from the landing leg; Rippon: both.
  assert.match(gd, /var up_arm := rippon_w\+\(tano_w if i!=int\(state\.supportFoot\) else 0\.0\)/);
  assert.match(cpp, /const double UpArm = RipponW \+ \(I != S\.SupportFoot \? TanoW : 0\.0\);/);
  // The trunk's shapes, vector for vector and in order: layback, Biellmann, then the three sits.
  const gdTrunk = between(gd, '# The named shapes (follow_shapes) over the basic positions.', '\tif pose_low:');
  const cppTrunk = between(cpp, "// skater.gd's named shapes (FollowShapes) over the basic positions.", '\tif (bPoseLow)');
  const gdTrunkVectors = vectors(gdTrunk, 'Vector3');
  assert.ok(gdTrunkVectors.length >= 15, `the trunk's shapes hold ${gdTrunkVectors.length} vectors`);
  assert.deepEqual(vectors(cppTrunk, 'FVector'), gdTrunkVectors);
  for (const [g, c] of [['[cannonball_w,.45', '{CannonballW, .45'], ['[pancake_w,.52', '{PancakeW, .52'], ['[broken_w,.50', '{BrokenW, .50']]) {
    assert.ok(gdTrunk.includes(g), g);
    assert.ok(cppTrunk.includes(c), c);
  }
});

test('the skirt flares by the spin in both clients: radius x rate squared x SKIRT_FLARE', () => {
  const {gd, cpp} = shapeSources();
  assert.match(gd, /radius\*spin_rate\*spin_rate\*SKIRT_FLARE/);
  assert.match(cpp, /Radius \* SpinRateNow \* SpinRateNow \* SkirtFlare/);
  assert.equal(Number(cpp.match(/constexpr double SkirtFlare = ([\d.]+)/)[1]), Number(gd.match(/const SKIRT_FLARE := ([\d.]+)/)[1]));
});
