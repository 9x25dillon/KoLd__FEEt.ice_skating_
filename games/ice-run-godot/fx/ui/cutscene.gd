extends Control
# In-engine story cutscene overlay for EDGEWORK (reads fx/ui/cutscenes.json).
# Shows letterbox bars over the live rink, a location slate, speaker nameplate with accent colour,
# typewriter dialogue reveal, optional stage direction, backlog view, auto-advance, and skip.
#
#   var cs := preload("res://fx/ui/cutscene.gd").new()
#   add_child(cs)
#   cs.play("season1_open")
#   await cs.finished
#
# Respects reduced_motion (instant line reveal, no pulsing) and uses ui_kit.gd glyphs.

const Kit = preload("res://fx/ui/ui_kit.gd")
const MenuFeel = preload("res://fx/ui/menu_feel.gd")
const SCENES_PATH := "res://fx/ui/cutscenes.json"

const CHARS_PER_SEC := 48.0
const AUTO_HOLD_SEC := 2.4
const LETTERBOX_H := 92.0
const BLIP_EVERY := 3

signal finished(scene_id: String)
signal skipped(scene_id: String)

var reduced_motion := false
var sound_enabled := false
var rumble_enabled := true

var _book: Dictionary = {}
var _feel
var _scene_id := ""
var _scene: Dictionary = {}
var _lines: Array = []
var _index := -1
var _shown_chars := 0.0
var _last_blip_char := 0
var _auto := false
var _auto_wait := 0.0
var _log_open := false
var _clock := 0.0
var _letterbox := 0.0
var _panel_alpha := 0.0
var _mood_tint := Color(0.03, 0.06, 0.11, 0.34)
var _seen_log: Array[Dictionary] = []

const MOOD_TINTS := {
	"dawn": Color(0.05, 0.09, 0.16, 0.28),
	"arena": Color(0.03, 0.05, 0.09, 0.32),
	"spotlight": Color(0.02, 0.04, 0.08, 0.42),
	"gala": Color(0.05, 0.04, 0.09, 0.44),
	"dusk": Color(0.06, 0.05, 0.10, 0.40),
}

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	focus_mode = Control.FOCUS_ALL
	visible = false
	_feel = MenuFeel.new()
	add_child(_feel)
	_load_book()

func _load_book() -> void:
	if not FileAccess.file_exists(SCENES_PATH):
		push_warning("cutscene: missing " + SCENES_PATH)
		return
	var text := FileAccess.get_file_as_string(SCENES_PATH)
	var parsed = JSON.parse_string(text)
	if parsed is Dictionary:
		_book = parsed

func has_scene(scene_id: String) -> bool:
	var scenes = _book.get("scenes")
	return scenes is Dictionary and scenes.has(scene_id)

func play(scene_id: String) -> bool:
	if _book.is_empty():
		_load_book()
	var scenes = _book.get("scenes")
	if not scenes is Dictionary or not scenes.has(scene_id):
		return false
	_scene_id = scene_id
	return play_data(scenes[scene_id], scene_id)

func play_data(scene: Dictionary, scene_id: String = "") -> bool:
	var raw_lines = scene.get("lines")
	if not raw_lines is Array or raw_lines.is_empty():
		return false
	_scene_id = scene_id
	_scene = scene
	_lines = raw_lines
	_seen_log.clear()
	_log_open = false
	_auto = false
	_auto_wait = 0.0
	_index = 0
	_shown_chars = 0.0
	_last_blip_char = 0
	_mood_tint = MOOD_TINTS.get(str(scene.get("mood", "arena")), MOOD_TINTS["arena"])
	_letterbox = 1.0 if reduced_motion else 0.0
	_panel_alpha = 1.0 if reduced_motion else 0.0
	if _feel != null:
		_feel.sound_enabled = sound_enabled
		_feel.rumble_enabled = rumble_enabled
		_feel.reduced_motion = reduced_motion
	visible = true
	grab_focus()
	_push_current_to_log()
	queue_redraw()
	return true

func stop(was_skip: bool = false) -> void:
	var done_id := _scene_id
	visible = false
	_scene_id = ""
	_scene = {}
	_lines = []
	_index = -1
	_log_open = false
	if was_skip:
		skipped.emit(done_id)
	else:
		finished.emit(done_id)

func _current_line() -> Dictionary:
	if _index < 0 or _index >= _lines.size():
		return {}
	var item = _lines[_index]
	return item if item is Dictionary else {}

func _speaker_of(id: String) -> Dictionary:
	var speakers = _book.get("speakers")
	if speakers is Dictionary and speakers.has(id):
		var s = speakers[id]
		if s is Dictionary:
			return s
	return { "name": id.capitalize(), "role": "", "color": "#93a6b3", "pitch": 1.0 }

func _full_text() -> String:
	return str(_current_line().get("text", ""))

func _is_line_complete() -> bool:
	return reduced_motion or _shown_chars >= float(_full_text().length())

func _push_current_to_log() -> void:
	var line := _current_line()
	if line.is_empty():
		return
	var sp := _speaker_of(str(line.get("speaker", "narrator")))
	_seen_log.append({
		"name": str(sp.get("name", "")),
		"color": Color(str(sp.get("color", "#93a6b3"))),
		"text": str(line.get("text", "")),
	})

func advance() -> void:
	if not visible or _log_open:
		return
	if not _is_line_complete():
		_shown_chars = float(_full_text().length())
		queue_redraw()
		return
	_index += 1
	if _index >= _lines.size():
		if _feel != null:
			_feel.play_confirm()
		stop(false)
		return
	_shown_chars = 0.0
	_last_blip_char = 0
	_auto_wait = 0.0
	_push_current_to_log()
	if _feel != null:
		_feel.play_tick(1.04)
	queue_redraw()

func _process(dt: float) -> void:
	if not visible:
		return
	var step := clampf(dt, 0.0, 0.08)
	_clock += step
	if reduced_motion:
		_letterbox = 1.0
		_panel_alpha = 1.0
	else:
		_letterbox = move_toward(_letterbox, 1.0, step * 4.5)
		_panel_alpha = move_toward(_panel_alpha, 1.0, step * 5.0)
	if not _log_open:
		var full := _full_text()
		if not _is_line_complete():
			_shown_chars = minf(float(full.length()), _shown_chars + CHARS_PER_SEC * step)
			var whole := int(_shown_chars)
			if whole - _last_blip_char >= BLIP_EVERY and whole < full.length():
				var ch := full.substr(whole, 1)
				if ch != " " and ch != "." and ch != "," and _feel != null:
					var sp := _speaker_of(str(_current_line().get("speaker", "narrator")))
					_feel.play_blip(float(sp.get("pitch", 1.0)))
				_last_blip_char = whole
		elif _auto:
			_auto_wait += step
			if _auto_wait >= AUTO_HOLD_SEC:
				advance()
	queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event.is_action_pressed("ui_accept"):
		advance()
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("ui_cancel"):
		if _log_open:
			_log_open = false
			if _feel != null: _feel.play_back()
		else:
			if _feel != null: _feel.play_back()
			stop(true)
		queue_redraw()
		get_viewport().set_input_as_handled()
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var key := (event as InputEventKey).physical_keycode
		if key == KEY_TAB or key == KEY_L:
			_log_open = not _log_open
			if _feel != null: _feel.play_tick(1.0)
			queue_redraw()
			get_viewport().set_input_as_handled()
		elif key == KEY_F:
			_auto = not _auto
			_auto_wait = 0.0
			if _feel != null: _feel.play_tick(1.12 if _auto else 0.9)
			queue_redraw()
			get_viewport().set_input_as_handled()
	elif event is InputEventJoypadButton and event.pressed:
		var btn := (event as InputEventJoypadButton).button_index
		if btn == JOY_BUTTON_X:
			_log_open = not _log_open
			if _feel != null: _feel.play_tick(1.0)
			queue_redraw()
			get_viewport().set_input_as_handled()
		elif btn == JOY_BUTTON_Y:
			_auto = not _auto
			_auto_wait = 0.0
			if _feel != null: _feel.play_tick(1.12 if _auto else 0.9)
			queue_redraw()
			get_viewport().set_input_as_handled()
	elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if _log_open:
			_log_open = false
			queue_redraw()
		else:
			advance()
		get_viewport().set_input_as_handled()

func _draw() -> void:
	if not visible:
		return
	var r := Kit.fit(self)
	# Subtle mood wash over the live rink.
	draw_rect(r, Color(_mood_tint.r, _mood_tint.g, _mood_tint.b, _mood_tint.a * _letterbox))
	# Letterbox bars.
	var bar_h := LETTERBOX_H * _letterbox
	draw_rect(Rect2(0, 0, r.size.x, bar_h), Color(0.01, 0.02, 0.035, 0.94))
	draw_rect(Rect2(0, r.size.y - bar_h, r.size.x, bar_h), Color(0.01, 0.02, 0.035, 0.94))
	# Location & chapter slate in top bar.
	var slate_a := _panel_alpha
	var location := str(_scene.get("location", ""))
	var title := str(_scene.get("title", ""))
	if not title.is_empty():
		Kit.text(self, Vector2(96, 44), title.to_upper(), 22, Color(Kit.GOLD, slate_a), HORIZONTAL_ALIGNMENT_LEFT, -1.0, true)
	if not location.is_empty():
		Kit.text(self, Vector2(96, 72), location, 20, Color(Kit.MUTED, slate_a))
	# Progress pips top right.
	var count := _lines.size()
	if count > 0:
		var pip_x := r.size.x - 96.0 - float(count) * 18.0
		for i in count:
			var col := Kit.GOLD if i == _index else (Color(Kit.ICE, 0.7) if i < _index else Color(Kit.FAINT, 0.5))
			draw_rect(Rect2(pip_x + float(i) * 18.0, 48.0, 12.0, 4.0), Color(col, slate_a))
	# Backlog overlay if toggled.
	if _log_open:
		_draw_log(r)
		return
	# Dialogue box.
	var line := _current_line()
	var sp := _speaker_of(str(line.get("speaker", "narrator")))
	var sp_name := str(sp.get("name", ""))
	var sp_role := str(sp.get("role", ""))
	var sp_col := Color(str(sp.get("color", "#93a6b3")))
	var box := Rect2(140, 742, r.size.x - 280, 212)
	Kit.panel(self, box, Color(0.028, 0.048, 0.080, 0.92 * _panel_alpha), Color(sp_col, 0.45 * _panel_alpha), 14.0)
	# Left accent stripe tied to speaker.
	draw_rect(Rect2(box.position.x, box.position.y + 18, 6, box.size.y - 36), Color(sp_col, _panel_alpha))
	var text_y := box.position.y + 62
	if not sp_name.is_empty():
		Kit.text(self, Vector2(box.position.x + 36, box.position.y + 42), sp_name, 26, Color(sp_col, _panel_alpha))
		if not sp_role.is_empty():
			var nw := Kit.width_of(sp_name, 26)
			Kit.text(self, Vector2(box.position.x + 56 + nw, box.position.y + 42), "·  " + sp_role, 20, Color(Kit.MUTED, 0.9 * _panel_alpha))
		text_y = box.position.y + 88
	var full := _full_text()
	var shown := full if reduced_motion else full.substr(0, int(_shown_chars))
	var under_y := Kit.paragraph(self, Vector2(box.position.x + 36, text_y), shown, box.size.x - 76, 26, Color(Kit.INK, _panel_alpha), 4)
	var stage := str(line.get("stage", ""))
	if not stage.is_empty() and _is_line_complete():
		Kit.text(self, Vector2(box.position.x + 36, minf(under_y + 12.0, box.end.y - 24.0)), stage, 20, Color(Kit.MUTED, 0.85 * _panel_alpha))
	# Advance chevron when line is done.
	if _is_line_complete():
		var bob := 0.0 if reduced_motion else sin(_clock * 5.0) * 4.0
		var ax := box.end.x - 42.0
		var ay := box.end.y - 32.0 + bob
		draw_colored_polygon(PackedVector2Array([Vector2(ax - 9, ay - 6), Vector2(ax + 9, ay - 6), Vector2(ax, ay + 6)]), Color(sp_col, 0.9))
	# Bottom bar hints.
	var hint_y := r.size.y - 44.0
	var gx := 96.0
	gx = _hint(gx, hint_y, "a", "Next" if _is_line_complete() else "Reveal")
	gx = _hint(gx, hint_y, "x", "Log")
	gx = _hint(gx, hint_y, "y", "Auto: On" if _auto else "Auto")
	_hint(r.size.x - 190.0, hint_y, "b", "Skip")

func _hint(x: float, y: float, glyph_id: String, label: String) -> float:
	Kit.glyph(self, Vector2(x + 14.0, y), glyph_id, 24)
	Kit.text(self, Vector2(x + 34.0, y + 7.0), label, 20, Kit.MUTED)
	return x + 56.0 + Kit.width_of(label, 20)

func _draw_log(r: Rect2) -> void:
	var panel_r := Rect2(200, 120, r.size.x - 400, r.size.y - 240)
	Kit.panel(self, panel_r, Color(0.02, 0.036, 0.06, 0.96), Color(Kit.GOLD, 0.5), 14.0)
	Kit.text(self, Vector2(panel_r.position.x + 36, panel_r.position.y + 46), "DIALOGUE LOG", 26, Kit.GOLD, HORIZONTAL_ALIGNMENT_LEFT, -1.0, true)
	var y := panel_r.position.y + 92
	var start := maxi(0, _seen_log.size() - 6)
	for i in range(start, _seen_log.size()):
		var entry: Dictionary = _seen_log[i]
		var name_txt := str(entry.get("name", ""))
		var col: Color = entry.get("color", Kit.MUTED)
		if not name_txt.is_empty():
			Kit.text(self, Vector2(panel_r.position.x + 36, y), name_txt, 21, col)
			y += 28
		y = Kit.paragraph(self, Vector2(panel_r.position.x + 36, y), str(entry.get("text", "")), panel_r.size.x - 72, 22, Kit.INK, 3)
		y += 18
	_hint(panel_r.end.x - 200.0, r.size.y - 44.0, "b", "Close Log")
