extends RefCounted
class_name SoundscapeAudio
# Design Bible §5.3–§5.5: blade-first soundscape DSP helper driven by `frame.soundscape`.
# Pure presentation audio layer: computes music ducking, room high-pass filter, singing edge
# partial, skid grit, fatigue breath, toe-pick transient, and earned beat-grid clap-along
# without mutating any simulation or score state.

const SAMPLE_RATE := 22050.0
const AP_L := 227
const AP_R := 277
const AP_GAIN := 0.55
const DELAY_L := 1487
const DELAY_R := 1873
const PARAM_SMOOTH := 0.015
const DC_R := 0.995

var rng := RandomNumberGenerator.new()
var edge_phase := 0.0
var sub_phase := 0.0
var bus_phase := 0.0
var ice_ping_phase := 0.0
var breath_phase := 0.0
var wind_phase := 0.0
var clap_lp := 0.0
var room_lp := 0.0
var skid_lp := 0.0
var arc_lp := 0.0
var wind_lp := 0.0
var breath_lp := 0.0
var toe_lp := 0.0
# Per-sample parameter smoothers (prevent zipper noise on sudden gain/state changes).
var sm_edge := 0.0
var sm_skid := 0.0
var sm_cloth := 0.0
var sm_breath := 0.0
var sm_wet := 0.0
# Pre-allocated Schroeder allpass diffuser + cross-coupled stereo delay tail (zero per-sample alloc).
var ap_buf_l := PackedFloat32Array()
var ap_buf_r := PackedFloat32Array()
var ap_idx_l := 0
var ap_idx_r := 0
var delay_buf_l := PackedFloat32Array()
var delay_buf_r := PackedFloat32Array()
var delay_idx_l := 0
var delay_idx_r := 0
var tail_lp_l := 0.0
var tail_lp_r := 0.0
# 1st-order DC-blocking filter state on stereo output.
var dc_x_l := 0.0
var dc_y_l := 0.0
var dc_x_r := 0.0
var dc_y_r := 0.0

func _init() -> void:
	rng.seed = 0x5EED1CE
	ap_buf_l.resize(AP_L)
	ap_buf_r.resize(AP_R)
	delay_buf_l.resize(DELAY_L)
	delay_buf_r.resize(DELAY_R)
	reset()

## Zero all delay, diffuser, filter, and smoother states (e.g. on venue switch or restart).
func reset() -> void:
	ap_buf_l.fill(0.0)
	ap_buf_r.fill(0.0)
	delay_buf_l.fill(0.0)
	delay_buf_r.fill(0.0)
	ap_idx_l = 0
	ap_idx_r = 0
	delay_idx_l = 0
	delay_idx_r = 0
	tail_lp_l = 0.0
	tail_lp_r = 0.0
	clap_lp = 0.0
	room_lp = 0.0
	skid_lp = 0.0
	arc_lp = 0.0
	wind_lp = 0.0
	breath_lp = 0.0
	toe_lp = 0.0
	sm_edge = 0.0
	sm_skid = 0.0
	sm_cloth = 0.0
	sm_breath = 0.0
	sm_wet = 0.0
	dc_x_l = 0.0
	dc_y_l = 0.0
	dc_x_r = 0.0
	dc_y_r = 0.0

## Compute target music volume in dB from `frame.soundscape` (normal -12 dB, down to -21 dB in jump interiority).
func target_music_db(frame: Dictionary, fallback_crowd_swell: float = 0.0) -> float:
	var sc = frame.get("soundscape")
	if sc is Dictionary:
		var duck := clampf(float(sc.get("musicDuckDb", 0.0)), -10.5, 0.0)
		return -12.0 + duck
	return -12.0 - clampf(fallback_crowd_swell, 0.0, 1.0) * 3.5

## Return crowd bed scale multiplier combining anticipation hush, post-fall silence, and airborne interiority.
func crowd_bed_scale(frame: Dictionary) -> float:
	var sc = frame.get("soundscape")
	if not (sc is Dictionary):
		return 1.0
	var hush := clampf(float(sc.get("anticipationHush", 0.0)), 0.0, 1.0)
	var fall_sil := clampf(float(sc.get("fallSilence", 0.0)), 0.0, 1.0)
	var inter := clampf(float(sc.get("interiority", 0.0)), 0.0, 1.0)
	return clampf((1.0 - hush * 0.72) * (1.0 - fall_sil * 0.88) * (1.0 - inter * 0.65), 0.0, 1.0)

## Synthesize one stereo frame of supplementary Design Bible §5.3–§5.5 cues
## (singing clean edge harmonic, lateral skid grit, natural-ice black-ice resonance & wind,
## cloth rush, rhythmic breath, toe-pick snap, earned clap-along, and venue-scaled stereo tail).
func sample_layer(frame: Dictionary, playing: bool) -> Vector2:
	if not playing:
		return Vector2.ZERO
	var sc = frame.get("soundscape")
	if not (sc is Dictionary):
		return Vector2.ZERO

	var edge_gain := clampf(float(sc.get("edgeToneGain", 0.0)), 0.0, 1.0)
	var edge_hz := clampf(float(sc.get("edgeToneHz", 520.0)), 280.0, 1100.0)
	var skid_gain := clampf(float(sc.get("skidGain", 0.0)), 0.0, 1.0)
	var cloth := clampf(float(sc.get("clothRush", 0.0)), 0.0, 1.0)
	var breath_gain := clampf(float(sc.get("breathGain", 0.0)), 0.0, 0.55)
	var breath_hz := clampf(float(sc.get("breathRateHz", 0.35)), 0.2, 1.2)
	var toe := clampf(float(sc.get("toePickImpulse", 0.0)), 0.0, 1.0)
	var clap_pulse := clampf(float(sc.get("clapPulse", 0.0)), 0.0, 1.0)
	var inter := clampf(float(sc.get("interiority", 0.0)), 0.0, 1.0)

	var venue_id := str(frame.get("venue", ""))
	var reverb_wet := 0.0
	var reverb_tail := 0.25
	var acoustics = sc.get("acoustics")
	if acoustics is Dictionary:
		reverb_wet = clampf(float(acoustics.get("reverbWet", 0.0)), 0.0, 0.55)
		reverb_tail = clampf(float(acoustics.get("reverbTailSec", 0.25)), 0.1, 4.5)
		if venue_id == "":
			venue_id = str(acoustics.get("id", ""))

	var target_wet := reverb_wet * (1.0 - inter * 0.7) * 0.48
	sm_edge = lerpf(sm_edge, edge_gain, PARAM_SMOOTH)
	sm_skid = lerpf(sm_skid, skid_gain, PARAM_SMOOTH)
	sm_cloth = lerpf(sm_cloth, cloth, PARAM_SMOOTH)
	sm_breath = lerpf(sm_breath, breath_gain, PARAM_SMOOTH)
	sm_wet = lerpf(sm_wet, target_wet, PARAM_SMOOTH)

	var white := rng.randf_range(-1.0, 1.0)

	# 1. Singing clean-edge partial + harmonic fifth (§5.3: emerges above ~22° lean on clean grip).
	edge_phase = fmod(edge_phase + edge_hz * TAU / SAMPLE_RATE, TAU)
	sub_phase = fmod(sub_phase + (edge_hz * 1.498) * TAU / SAMPLE_RATE, TAU)
	var edge_sing := (sin(edge_phase) * 0.72 + sin(sub_phase) * 0.28) * sm_edge * 0.055

	# 2. Lateral skid grit (§5.3: harsh mid-high scraped ice hiss when the edge slips).
	skid_lp = lerpf(skid_lp, white, 0.34)
	var skid_grit := (white - skid_lp) * (0.72 + 0.28 * absf(sin(edge_phase * 0.37))) * sm_skid * 0.14

	# 3. Natural black-ice harmonic hum & gentle alpine air whisper (alpine-tarn / frozen-river).
	var natural_ice := 0.0
	var air_whisper := 0.0
	if venue_id == "alpine-tarn" or venue_id == "frozen-river":
		var ping_hz := clampf(edge_hz * 0.42, 160.0, 360.0)
		ice_ping_phase = fmod(ice_ping_phase + ping_hz * TAU / SAMPLE_RATE, TAU)
		natural_ice = sin(ice_ping_phase) * sm_edge * (0.048 if venue_id == "alpine-tarn" else 0.032)
		wind_phase = fmod(wind_phase + 0.14 * TAU / SAMPLE_RATE, TAU)
		wind_lp = lerpf(wind_lp, white, 0.028)
		var gust := 0.65 + 0.35 * sin(wind_phase)
		air_whisper = wind_lp * gust * (0.038 if venue_id == "alpine-tarn" else 0.022) * (1.0 - inter * 0.6)

	# 3b. Silicon Bus electronic harmonic sweep & capacitor static arc crackle (venue "silicon-bus").
	var circuit_sig := 0.0
	if venue_id == "silicon-bus":
		var charge_n := 0.25
		var c = frame.get("circuit")
		if c is Dictionary:
			charge_n = clampf(float(c.get("charge", 25.0)) / 100.0, 0.0, 1.0)
		var bus_hz := clampf(110.0 + edge_hz * 0.35 + charge_n * 90.0, 110.0, 560.0)
		bus_phase = fmod(bus_phase + bus_hz * TAU / SAMPLE_RATE, TAU)
		var bus_hum := (sin(bus_phase) * 0.65 + sin(bus_phase * 2.0) * 0.35) * (0.014 + sm_edge * 0.042 + charge_n * 0.018)
		arc_lp = lerpf(arc_lp, white, 0.48)
		var arc_snap := (white - arc_lp) * clampf(sm_skid * 0.85 + toe * 0.9, 0.0, 1.0) * 0.14
		circuit_sig = bus_hum + arc_snap

	# 4. Cloth rush & air whoosh during takeoff and airborne rotation (§5.5).
	room_lp = lerpf(room_lp, white, 0.14)
	var cloth_sig := (white - room_lp) * sm_cloth * 0.11

	# 5. Rhythmic fatigue breath driven by Wind (§5.3), brought forward in jump interiority.
	breath_phase = fmod(breath_phase + breath_hz * TAU / SAMPLE_RATE, TAU)
	breath_lp = lerpf(breath_lp, white, 0.06)
	var breath_env := maxf(0.0, sin(breath_phase))
	var breath_sig := breath_lp * breath_env * sm_breath * 0.16

	# 6. Crisp toe-pick ice strike transient (§5.3 — kept unsmoothed for sharp attack).
	toe_lp = lerpf(toe_lp, white, 0.42)
	var toe_sig := (white - toe_lp) * toe * 0.22

	# 7. Earned beat-grid crowd clap-along (§5.4: band-passed bursts right on the musical beat).
	clap_lp = lerpf(clap_lp, white, 0.22)
	var clap_sig := (clap_lp - room_lp) * clap_pulse * 0.18

	var dry_l := edge_sing + natural_ice + circuit_sig + skid_grit + air_whisper + cloth_sig + breath_sig + toe_sig + clap_sig
	var dry_r := edge_sing * 0.96 + natural_ice * 1.04 + circuit_sig * 1.04 + skid_grit * 0.94 + air_whisper * 0.92 + cloth_sig * 0.92 + breath_sig + toe_sig * 0.94 + clap_sig * 1.04

	# 8. Pre-allocated Schroeder allpass diffuser + cross-coupled stereo room tail (zero alloc).
	# Feed reflective elements (blade, toe-pick, clap, black-ice ping) into the room; keep breath dry.
	var send_l := edge_sing + natural_ice + circuit_sig * 0.75 + skid_grit * 0.6 + toe_sig + clap_sig
	var send_r := edge_sing * 0.96 + natural_ice * 1.04 + circuit_sig * 0.78 + skid_grit * 0.55 + toe_sig * 0.94 + clap_sig * 1.04
	var ap_del_l := ap_buf_l[ap_idx_l]
	var diff_l := -AP_GAIN * send_l + ap_del_l
	ap_buf_l[ap_idx_l] = clampf(send_l + AP_GAIN * diff_l, -1.0, 1.0)
	ap_idx_l = (ap_idx_l + 1) % AP_L
	var ap_del_r := ap_buf_r[ap_idx_r]
	var diff_r := -AP_GAIN * send_r + ap_del_r
	ap_buf_r[ap_idx_r] = clampf(send_r + AP_GAIN * diff_r, -1.0, 1.0)
	ap_idx_r = (ap_idx_r + 1) % AP_R

	var wet_l := delay_buf_l[delay_idx_l]
	var wet_r := delay_buf_r[delay_idx_r]
	var fb := clampf(0.16 + (reverb_tail / 4.5) * 0.54, 0.12, 0.70)
	var damp := clampf(0.52 - (reverb_tail / 4.5) * 0.18, 0.28, 0.52)
	tail_lp_l = lerpf(tail_lp_l, wet_l, damp)
	tail_lp_r = lerpf(tail_lp_r, wet_r, damp)
	delay_buf_l[delay_idx_l] = clampf(diff_l + tail_lp_r * fb, -1.0, 1.0)
	delay_buf_r[delay_idx_r] = clampf(diff_r + tail_lp_l * fb, -1.0, 1.0)
	delay_idx_l = (delay_idx_l + 1) % DELAY_L
	delay_idx_r = (delay_idx_r + 1) % DELAY_R

	# 9. DC-blocking output filter + smooth tanh soft-clipper so summed layers stay clean & bounded.
	var mix_l := dry_l + wet_l * sm_wet
	var mix_r := dry_r + wet_r * sm_wet
	dc_y_l = mix_l - dc_x_l + DC_R * dc_y_l
	dc_x_l = mix_l
	dc_y_r = mix_r - dc_x_r + DC_R * dc_y_r
	dc_x_r = mix_r
	return Vector2(tanh(dc_y_l), tanh(dc_y_r))
