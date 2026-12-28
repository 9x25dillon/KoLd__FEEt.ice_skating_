extends Node
# Lightweight UI game feel for menus, pack screens, and story cutscenes:
#   - Soft procedural AudioStreamWAV cues (tick, confirm, back, dialogue blip) — zero external assets
#   - Tasteful button focus nudge + press dip tweens (respects reduced_motion)
#   - Staggered container entrance fade
#   - Optional 35 ms joypad micro-rumble (gated by rumble_enabled)

const SAMPLE_RATE := 22050

var sound_enabled := false
var rumble_enabled := true
var reduced_motion := false
var volume := 0.22

var _player: AudioStreamPlayer
var _tick: AudioStreamWAV
var _confirm: AudioStreamWAV
var _back: AudioStreamWAV
var _blip: AudioStreamWAV

func _ready() -> void:
	_player = AudioStreamPlayer.new()
	_player.volume_db = -8.0
	add_child(_player)
	_tick = _tone(620.0, 480.0, 0.032, 0.35)
	_confirm = _tone(523.25, 783.99, 0.095, 0.45)
	_back = _tone(420.0, 290.0, 0.075, 0.38)
	_blip = _tone(380.0, 340.0, 0.026, 0.22)

func play_tick(pitch: float = 1.0) -> void:
	_play(_tick, pitch, 0.75)

func play_confirm() -> void:
	_play(_confirm, 1.0, 1.0)
	micro_rumble(0.14)

func play_back() -> void:
	_play(_back, 1.0, 0.85)
	micro_rumble(0.08)

func play_blip(pitch: float = 1.0) -> void:
	_play(_blip, pitch, 0.48)

func micro_rumble(strength: float = 0.12, duration: float = 0.035) -> void:
	if not rumble_enabled:
		return
	var devices := Input.get_connected_joypads()
	if devices.is_empty():
		return
	var d := int(devices[0])
	var s := clampf(strength, 0.0, 0.35)
	Input.start_joy_vibration(d, s * 0.6, s, duration)

## Adds subtle hover/focus slide + press dip + UI sound cues to a Button.
func attach_button(btn: Button, primary: bool = false) -> void:
	if btn == null or btn.has_meta("ui_feel_attached"):
		return
	btn.set_meta("ui_feel_attached", true)
	btn.pivot_offset = Vector2(0.0, btn.custom_minimum_size.y * 0.5)
	btn.focus_entered.connect(func():
		play_tick(1.08 if primary else 1.0)
		if not reduced_motion:
			# Sideways only: a taller row is cut off at the edge of the scrolling list.
			_tween_scale(btn, Vector2(1.018 if primary else 1.012, 1.0), 0.09)
	)
	btn.focus_exited.connect(func():
		if not reduced_motion:
			_tween_scale(btn, Vector2.ONE, 0.11)
	)
	btn.mouse_entered.connect(func():
		if not btn.has_focus():
			play_tick(0.96)
	)
	btn.button_down.connect(func():
		if not reduced_motion:
			_tween_scale(btn, Vector2(0.985, 0.985), 0.05)
	)
	btn.button_up.connect(func():
		if not reduced_motion:
			var s := 1.015 if btn.has_focus() else 1.0
			_tween_scale(btn, Vector2(s, 1.0), 0.09)
	)
	btn.pressed.connect(func():
		play_confirm()
	)

## Gently fades a VBoxContainer's children in with a short cascade (capped so nobody waits).
func stagger_in(container: Control, step_delay: float = 0.024, max_total: float = 0.22) -> void:
	if container == null:
		return
	if reduced_motion:
		for child in container.get_children():
			if child is CanvasItem:
				(child as CanvasItem).modulate.a = 1.0
		return
	var idx := 0
	for child in container.get_children():
		if not child is CanvasItem:
			continue
		var item := child as CanvasItem
		var delay := minf(float(idx) * step_delay, max_total)
		item.modulate.a = 0.0
		var tw := item.create_tween()
		tw.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
		tw.tween_interval(delay)
		tw.tween_property(item, "modulate:a", 1.0, 0.16)
		idx += 1

func _tween_scale(ctrl: Control, target: Vector2, duration: float) -> void:
	if not is_instance_valid(ctrl):
		return
	var tw := ctrl.create_tween()
	tw.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(ctrl, "scale", target, duration)

func _play(stream: AudioStreamWAV, pitch: float, gain: float) -> void:
	if not sound_enabled or _player == null or stream == null:
		return
	_player.stream = stream
	_player.pitch_scale = clampf(pitch, 0.65, 1.45)
	_player.volume_db = linear_to_db(maxf(0.001, volume * gain))
	_player.play()

static func _tone(freq_start: float, freq_end: float, seconds: float, amp: float) -> AudioStreamWAV:
	var count := maxi(64, int(float(SAMPLE_RATE) * seconds))
	var pcm := PackedByteArray()
	pcm.resize(count * 2)
	var phase := 0.0
	for i in count:
		var u := float(i) / float(count)
		var env := sin(minf(u / 0.12, 1.0) * PI * 0.5) * pow(1.0 - u, 1.8)
		var freq := lerpf(freq_start, freq_end, u)
		phase += TAU * freq / float(SAMPLE_RATE)
		var sample := sin(phase) * env * amp
		var s16 := clampi(int(sample * 32767.0), -32768, 32767)
		pcm.encode_s16(i * 2, s16)
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = SAMPLE_RATE
	wav.stereo = false
	wav.data = pcm
	return wav
