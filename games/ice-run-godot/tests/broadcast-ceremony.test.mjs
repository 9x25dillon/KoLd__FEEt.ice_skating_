// AAA Broadcast & Ceremony presentation pack tests:
// - Olympic Kiss & Cry set + multi-tier Medal Podium (preserving exact Unreal parity constants)
// - Frosted-glass broadcast HUD + anamorphic lens post-FX shader uniforms
// - Headless Godot behavioral checks for DirectorCam board clearance & InstantReplay peak ramping.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const PROJECT_DIR=fileURLToPath(new URL('..',import.meta.url));
const readRel=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('Kiss & Cry, Medal Podium, broadcast HUD, and cinema post-FX preserve parity contracts and avoid Godot 4.7 Variant pitfalls',()=>{
 const kc=readRel('../scripts/kiss_cry.gd');
 const podium=readRel('../scripts/podium.gd');
 const hud=readRel('../scripts/broadcast.gd');
 const fx=readRel('../shaders/speed_fx.gdshader');
 const cam=readRel('../scripts/director_cam.gd');
 const replay=readRel('../scripts/instant_replay.gd');

 // Kiss & Cry architectural set + Unreal parity invariants.
 assert.match(kc,/^const SKATER_X := -\.32/m);
 assert.match(kc,/^const COACH_X := \.34/m);
 assert.match(kc,/COACH_SKIN := \{"hair": "4a3528"\}/);
 assert.match(kc,/LIVE SCORES/);
 assert.match(kc,/SpotLight3D\.new\(\)/);

 // Medal Podium architectural dais + celebration confetti motes (safe billboard_keep_scale).
 assert.match(podium,/celebration_motes/);
 assert.match(podium,/mote_mat\.billboard_keep_scale = true/);
 assert.match(podium,/"height": \.46/);
 assert.match(podium,/"height": \.32/);
 assert.match(podium,/"height": \.22/);

 // Broadcast HUD & anamorphic cinema post-FX.
 assert.match(hud,/^const INK := Color\(\.035,\.065,\.10,/m);
 assert.match(hud,/Color\(\.4,\.6,\.7,\.35\)/);
 assert.match(hud,/plate\(Rect2\(32\.0,bottom-196\.0,spin_w\+32\.0,26\.0\)\)/);
 assert.match(hud,/func draw_live_bug\(/);
 assert.match(hud,/apex_height_m/);
 assert.match(fx,/uniform float replay_mode = 0\.0;/);
 assert.match(fx,/anamorphic_y/);

 // Replay & DirectorCam upgrades while keeping parity constants verbatim.
 assert.match(replay,/^const RING_MAX := 220/m);
 assert.match(replay,/^const SLOW_RATE := 0\.32/m);
 assert.match(replay,/func analyze_highlight\(/);
 assert.match(replay,/func playback_rate\(/);
 assert.match(cam,/func keep_inside_boards\(/);

 // Guard against Godot 4.7 Variant `:=` inference on Dictionary.get().
 for(const [name,src] of [['kiss_cry.gd',kc],['podium.gd',podium],['broadcast.gd',hud],['director_cam.gd',cam],['instant_replay.gd',replay]]){
  assert.doesNotMatch(src,/var\s+\w+\s*:=\s*\w+\.get\(/,`${name} avoids := on Dictionary.get()`);
 }
});

const godotBin=process.env.GODOT_BIN||'godot4';
function hasGodot(){
 try{execFileSync(godotBin,['--version'],{stdio:'ignore'});return true;}catch{return false;}
}

test('DirectorCam keeps tracking camera inside rink boards and InstantReplay ramps bullet-time around jump apex',{skip:!hasGodot()&&`no Godot (${godotBin})`},()=>{
 const probePath=join(tmpdir(),`ew_broadcast_probe_${process.pid}.gd`);
 const script=`extends SceneTree
const DirectorCam = preload("res://scripts/director_cam.gd")
const InstantReplay = preload("res://scripts/instant_replay.gd")

func _initialize() -> void:
	# 1. Verify DirectorCam.keep_inside_boards pulls an out-of-rink lens cleanly inside glass.
	var focus := Vector3(26.5, 0.9, 0.0)
	var outside := Vector3(31.2, 2.0, 0.0)
	var clamped := DirectorCam.keep_inside_boards(outside, focus)
	var inside := Vector3(4.0, 2.0, 0.0)
	var kept := DirectorCam.keep_inside_boards(inside, Vector3.ZERO)

	# 2. Verify InstantReplay detects jump apex and ramps bullet-time down around climax.
	var rep := InstantReplay.new()
	for i in 50:
		var t := float(i) / 49.0
		var z := maxf(0.0, 0.62 - pow((t - 0.60) * 3.0, 2.0))
		rep.record({
			"state": {
				"pos": {"x": t * 10.0, "y": 18.0},
				"vel": {"x": 6.5, "y": 0.0},
				"heading": {"x": 1.0, "y": 0.0},
				"yawRate": 14.0 if z > 0.1 else 0.5,
				"jump": {"phase": 2 if z > 0.02 else 0, "z": z},
			}
		}, Vector3(t * 10.0, z, 0.0))
	rep.highlight = rep.ring.duplicate(false)
	rep.analyze_highlight()
	var rate_entry := rep.playback_rate(0.10)
	var rate_apex := rep.playback_rate(rep.peak_progress)
	var rate_exit := rep.playback_rate(0.95)
	print("BROADCAST_PROBE ", JSON.stringify({
		"clamped_sdf": DirectorCam.rink_boundary_sdf(Vector2(clamped.x, clamped.z)),
		"clamped_y": clamped.y,
		"inside_diff": kept.distance_to(inside),
		"peak_progress": rep.peak_progress,
		"apex_height_m": rep.apex_height_m,
		"peak_yaw_deg_s": rep.peak_yaw_deg_s,
		"rate_entry": rate_entry,
		"rate_apex": rate_apex,
		"rate_exit": rate_exit,
	}))
	quit(0)
`;
 writeFileSync(probePath,script,'utf8');
 try{
  const out=execFileSync(godotBin,['--headless','--path',PROJECT_DIR,'--script',probePath],{encoding:'utf8',timeout:30000});
  const line=out.split('\n').find(l=>l.startsWith('BROADCAST_PROBE '));
  assert.ok(line,`expected BROADCAST_PROBE output, got:\n${out}`);
  const r=JSON.parse(line.slice('BROADCAST_PROBE '.length));
  assert.ok(r.clamped_sdf<=8.15,`camera pulled cleanly inside boards (sdf=${r.clamped_sdf})`);
  assert.ok(r.clamped_y>2.0,`camera gently lifted for board clearance (y=${r.clamped_y})`);
  assert.ok(r.inside_diff<1e-5,'interior camera position untouched');
  assert.ok(Math.abs(r.peak_progress-0.60)<0.05,`detected jump apex near 0.60 (got ${r.peak_progress})`);
  assert.ok(r.apex_height_m>0.58,`captured real apex height (got ${r.apex_height_m})`);
  assert.ok(r.peak_yaw_deg_s>750,`captured real spin/rotation speed (got ${r.peak_yaw_deg_s})`);
  assert.ok(r.rate_apex<0.22,`bullet-time slows near apex (got ${r.rate_apex})`);
  assert.ok(r.rate_entry>0.40&&r.rate_exit>0.40,`lead-in and check-out flow smoothly faster than apex (${r.rate_entry}, ${r.rate_exit})`);
 }finally{
  rmSync(probePath,{force:true});
 }
});

test('the bow is filmed from the front, and always from over the ice, wherever the show ends',{skip:!hasGodot()&&`no Godot (${godotBin})`},()=>{
 const probePath=join(tmpdir(),`ew_bow_probe_${process.pid}.gd`);
 writeFileSync(probePath,`extends SceneTree
const DirectorCam = preload("res://scripts/director_cam.gd")
func _initialize() -> void:
	var spots := 0
	var outside := 0
	for x in range(-27, 28, 3):
		for z in range(-27, 28, 3):
			if DirectorCam.rink_boundary_sdf(Vector2(x, z)) > 8.6: continue
			for h in 12:
				var front := Vector3.FORWARD.rotated(Vector3.UP, h * TAU / 12.0)
				var side: float = DirectorCam.bow_side(Vector3(x, 0, z), front, 0.3)
				var p: Vector3 = Vector3(x, 0, z) + front.rotated(Vector3.UP, side) * DirectorCam.BOW_AWAY
				spots += 1
				if DirectorCam.rink_boundary_sdf(Vector2(p.x, p.z)) > DirectorCam.BOW_INSIDE: outside += 1
	print("BOW_PROBE ", JSON.stringify({"spots": spots, "outside": outside, "centre": DirectorCam.bow_side(Vector3.ZERO, Vector3.FORWARD, 0.3)}))
	quit()
`);
 try{
  const out=execFileSync(godotBin,['--headless','--path',fileURLToPath(new URL('..',import.meta.url)),'--script',probePath],{encoding:'utf8',timeout:60000});
  const r=JSON.parse(out.match(/BOW_PROBE (\{.*\})/)[1]);
  assert.ok(r.spots>2000,`${r.spots} places tried`);
  assert.equal(r.outside,0);
  assert.equal(r.centre,.3);
 }finally{rmSync(probePath,{force:true});}
});
