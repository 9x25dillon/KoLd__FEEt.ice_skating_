// SoundscapeAudio DSP contract & behavioral test: parameter smoothing, lateral skid grit,
// natural-ice black-ice resonance & alpine wind, Schroeder allpass diffuser + venue-scaled
// stereo reverb tail, DC blocker, and soft-clipped bounded output.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const PROJECT_DIR=fileURLToPath(new URL('..',import.meta.url));

test('soundscape_audio.gd wires parameter smoothing, Schroeder allpass diffuser, DC blocker, and soft clipping',()=>{
 const gd=readFileSync(new URL('../scripts/soundscape_audio.gd',import.meta.url),'utf8');
 assert.match(gd,/sc\.get\("skidGain", 0\.0\)/,'reads lateral skid grit from frame.soundscape');
 assert.match(gd,/skid_grit/,'synthesizes lateral skid grit layer');
 assert.match(gd,/alpine-tarn.*frozen-river/,'handles natural-ice acoustic venues');
 assert.match(gd,/ice_ping_phase/,'synthesizes singing black-ice harmonic resonance');
 assert.match(gd,/air_whisper/,'synthesizes gentle outdoor wind whisper');
 assert.match(gd,/acoustics\.get\("reverbWet"/,'scales stereo tail by venue reverbWet');
 assert.match(gd,/acoustics\.get\("reverbTailSec"/,'scales feedback by venue reverbTailSec');
 assert.match(gd,/ap_buf_l/,'uses pre-allocated Schroeder allpass diffuser');
 assert.match(gd,/sm_skid/,'smooths continuous parameters to avoid zipper noise');
 assert.match(gd,/dc_y_l/,'removes DC offset on stereo output');
 assert.match(gd,/tanh\(/,'soft-clips stereo output to prevent harsh digital clipping');
 assert.doesNotMatch(gd,/var\s+\w+\s*:=\s*\w+\.get\(/,'avoids Godot 4.7 Variant inference on dict.get()');
});

const godotBin=process.env.GODOT_BIN||'godot4';
function hasGodot(){
 try{execFileSync(godotBin,['--version'],{stdio:'ignore'});return true;}catch{return false;}
}

test('SoundscapeAudio produces bounded, DC-free stereo audio with active skid grit, tarn resonance, and venue-scaled reverb tail',{skip:!hasGodot()&&`no Godot (${godotBin})`},()=>{
 const probePath=join(tmpdir(),`ew_dsp_probe_${process.pid}.gd`);
 const script=`extends SceneTree
const Audio = preload("res://scripts/soundscape_audio.gd")

func measure_rms(dsp: Audio, frame: Dictionary, warmup: int, count: int) -> Dictionary:
	for _i in warmup:
		dsp.sample_layer(frame, true)
	var sum_sq := 0.0
	var sum_dc := 0.0
	var peak := 0.0
	var bad := 0
	for _i in count:
		var v: Vector2 = dsp.sample_layer(frame, true)
		if is_nan(v.x) or is_inf(v.x) or is_nan(v.y) or is_inf(v.y):
			bad += 1
			continue
		peak = maxf(peak, maxf(absf(v.x), absf(v.y)))
		sum_sq += 0.5 * (v.x * v.x + v.y * v.y)
		sum_dc += 0.5 * (v.x + v.y)
	return {"rms": sqrt(sum_sq / float(maxi(1, count))), "dc": absf(sum_dc / float(maxi(1, count))), "peak": peak, "bad": bad}

func measure_tail(dsp: Audio, venue: String, wet: float, tail_sec: float) -> float:
	dsp.reset()
	var ac := {"id": venue, "reverbWet": wet, "reverbTailSec": tail_sec}
	var hit := {"venue": venue, "soundscape": {"toePickImpulse": 1.0, "acoustics": ac}}
	var silent := {"venue": venue, "soundscape": {"toePickImpulse": 0.0, "acoustics": ac}}
	for _i in 220:
		dsp.sample_layer(hit, true)
	# Skip early reflections (first 1600 samples) and measure tail energy over samples 1600..6400.
	for _i in 1600:
		dsp.sample_layer(silent, true)
	var sum_sq := 0.0
	var n := 4800
	for _i in n:
		var v: Vector2 = dsp.sample_layer(silent, true)
		sum_sq += 0.5 * (v.x * v.x + v.y * v.y)
	return sqrt(sum_sq / float(n))

func _initialize() -> void:
	var dsp := Audio.new()
	var stopped := dsp.sample_layer({"venue": "grand-prix", "soundscape": {"skidGain": 1.0}}, false)
	var skid := measure_rms(dsp, {"venue": "grand-prix", "soundscape": {"skidGain": 0.9, "acoustics": {"id": "grand-prix", "reverbWet": 0.35, "reverbTailSec": 2.4}}}, 400, 2000)
	dsp.reset()
	var tarn := measure_rms(dsp, {"venue": "alpine-tarn", "soundscape": {"edgeToneGain": 0.75, "edgeToneHz": 540.0, "acoustics": {"id": "alpine-tarn", "reverbWet": 0.22, "reverbTailSec": 1.6}}}, 400, 2000)
	dsp.reset()
	var loud := measure_rms(dsp, {"venue": "grand-prix", "soundscape": {"edgeToneGain": 1.0, "skidGain": 1.0, "clothRush": 1.0, "breathGain": 0.55, "toePickImpulse": 1.0, "clapPulse": 1.0, "acoustics": {"id": "grand-prix", "reverbWet": 0.55, "reverbTailSec": 4.5}}}, 400, 2000)
	var gp_tail := measure_tail(dsp, "grand-prix", 0.45, 3.6)
	var out_tail := measure_tail(dsp, "outdoor-night", 0.06, 0.35)
	print("DSP_PROBE ", JSON.stringify({
		"stopped_zero": stopped == Vector2.ZERO,
		"skid": skid,
		"tarn": tarn,
		"loud": loud,
		"gp_tail": gp_tail,
		"out_tail": out_tail
	}))
	quit(0)
`;
 writeFileSync(probePath,script,'utf8');
 try{
  const out=execFileSync(godotBin,['--headless','--path',PROJECT_DIR,'--script',probePath],{encoding:'utf8',timeout:30000});
  const line=out.split('\n').find(l=>l.startsWith('DSP_PROBE '));
  assert.ok(line,`expected DSP_PROBE output, got:\n${out}`);
  const r=JSON.parse(line.slice('DSP_PROBE '.length));
  assert.equal(r.stopped_zero,true,'playing=false returns exact silence');
  assert.equal(r.skid.bad,0,'zero NaN/Inf on skid');
  assert.equal(r.tarn.bad,0,'zero NaN/Inf on alpine-tarn');
  assert.equal(r.loud.bad,0,'zero NaN/Inf under maximum simultaneous excitation');
  assert.ok(r.skid.rms>0.01,`skid grit produces audible energy (got ${r.skid.rms})`);
  assert.ok(r.tarn.rms>0.004,`alpine-tarn produces audible black-ice resonance & wind (got ${r.tarn.rms})`);
  assert.ok(r.loud.peak<1.0,`soft-clipper keeps maximum excitation strictly below 1.0 (got ${r.loud.peak})`);
  assert.ok(r.loud.dc<0.01,`DC blocker keeps mean offset near zero (got ${r.loud.dc})`);
  assert.ok(r.gp_tail>r.out_tail*4.0,`Grand Prix reverb tail (${r.gp_tail}) significantly outlasts outdoor-night (${r.out_tail})`);
 }finally{
  rmSync(probePath,{force:true});
 }
});
