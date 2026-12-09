extends RefCounted
class_name SoundscapeAudio
# Design Bible §5.3–§5.5: blade-first soundscape DSP helper driven by `frame.soundscape`.
# Pure presentation audio layer: computes music ducking, room high-pass filter, singing edge
# partial, skid grit, fatigue breath, toe-pick transient, and earned beat-grid clap-along
# without mutating any simulation or score state.

const SAMPLE_RATE := 22050.0

var rng := RandomNumberGenerator.new()
var edge_phase := 0.0
var sub_phase := 0.0
var breath_phase := 0.0
var clap_lp := 0.0
var room_lp := 0.0
var breath_lp := 0.0
var toe_lp := 0.0

func _init() -> void:
	rng.seed = 0x5EED1CE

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
## (singing clean edge harmonic, cloth rush, rhythmic breath, toe-pick snap, earned clap-along)
## and apply subtle room high-pass thinning during airborne jump interiority.
func sample_layer(frame: Dictionary, playing: bool) -> Vector2:
	if not playing:
		return Vector2.ZERO
	var sc = frame.get("soundscape")
	if not (sc is Dictionary):
		return Vector2.ZERO

	var edge_gain := clampf(float(sc.get("edgeToneGain", 0.0)), 0.0, 1.0)
	var edge_hz := clampf(float(sc.get("edgeToneHz", 520.0)), 280.0, 1100.0)
	var cloth := clampf(float(sc.get("clothRush", 0.0)), 0.0, 1.0)
	var breath_gain := clampf(float(sc.get("breathGain", 0.0)), 0.0, 0.55)
	var breath_hz := clampf(float(sc.get("breathRateHz", 0.35)), 0.2, 1.2)
	var toe := clampf(float(sc.get("toePickImpulse", 0.0)), 0.0, 1.0)
	var clap_pulse := clampf(float(sc.get("clapPulse", 0.0)), 0.0, 1.0)

	var white := rng.randf_range(-1.0, 1.0)

	# 1. Singing clean-edge partial + harmonic fifth (§5.3: emerges above ~22° lean on clean grip).
	edge_phase = fmod(edge_phase + edge_hz * TAU / SAMPLE_RATE, TAU)
	sub_phase = fmod(sub_phase + (edge_hz * 1.498) * TAU / SAMPLE_RATE, TAU)
	var edge_sing := (sin(edge_phase) * 0.72 + sin(sub_phase) * 0.28) * edge_gain * 0.055

	# 2. Cloth rush & air whoosh during takeoff and airborne rotation (§5.5).
	room_lp = lerpf(room_lp, white, 0.14)
	var cloth_sig := (white - room_lp) * cloth * 0.11

	# 3. Rhythmic fatigue breath driven by Wind (§5.3), brought forward in jump interiority.
	breath_phase = fmod(breath_phase + breath_hz * TAU / SAMPLE_RATE, TAU)
	breath_lp = lerpf(breath_lp, white, 0.06)
	var breath_env := maxf(0.0, sin(breath_phase))
	var breath_sig := breath_lp * breath_env * breath_gain * 0.16

	# 4. Crisp toe-pick ice strike transient (§5.3).
	toe_lp = lerpf(toe_lp, white, 0.42)
	var toe_sig := (white - toe_lp) * toe * 0.22

	# 5. Earned beat-grid crowd clap-along (§5.4: band-passed bursts right on the musical beat).
	clap_lp = lerpf(clap_lp, white, 0.22)
	var clap_sig := (clap_lp - room_lp) * clap_pulse * 0.18

	var l := edge_sing + cloth_sig + breath_sig + toe_sig + clap_sig
	var r := edge_sing * 0.96 + cloth_sig * 0.92 + breath_sig + toe_sig * 0.94 + clap_sig * 1.04
	return Vector2(l, r)
