extends Control
# Presentation only. Marks come from the bridge; the bench owns the reveal clock.
signal continue_requested

const INK := Color("0d1825")
const WHITE := Color("e5edf0")
const GOLD := Color("d9bc84")
const MUTED := Color("9fb6c3")
const CYAN := Color("7cc5d8")

var result: Dictionary = {}
var revealed := false
var panel: PanelContainer
var status: Label
var athlete: Label
var place: Label
var scores: GridContainer
var values: Array[Label] = []
var progress: ProgressBar
var hint: Label
var continue_button: Button

func _label(value: String, font_size: int, color: Color) -> Label:
	var item := Label.new()
	item.text = value
	item.add_theme_font_size_override("font_size", font_size)
	item.add_theme_color_override("font_color", color)
	item.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	item.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return item

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	panel = PanelContainer.new()
	add_child(panel)
	panel.anchor_left = .06
	panel.anchor_right = .94
	panel.anchor_top = 1.0
	panel.anchor_bottom = 1.0
	panel.offset_top = -298.0
	panel.offset_bottom = -40.0
	panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	var style := StyleBoxFlat.new()
	style.bg_color = Color(INK, .96)
	style.border_color = GOLD
	style.border_width_top = 2
	style.content_margin_left = 24
	style.content_margin_right = 24
	style.content_margin_top = 18
	style.content_margin_bottom = 18
	panel.add_theme_stylebox_override("panel", style)
	var layout := VBoxContainer.new()
	layout.add_theme_constant_override("separation", 12)
	panel.add_child(layout)
	var heading := HBoxContainer.new()
	heading.add_theme_constant_override("separation", 24)
	layout.add_child(heading)
	var identity := VBoxContainer.new()
	identity.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	heading.add_child(identity)
	status = _label("KISS & CRY  /  AWAITING THE MARKS", 13, GOLD)
	identity.add_child(status)
	athlete = _label("", 28, WHITE)
	identity.add_child(athlete)
	place = _label("", 22, GOLD)
	place.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	heading.add_child(place)
	scores = GridContainer.new()
	scores.columns = 4
	scores.add_theme_constant_override("h_separation", 24)
	scores.add_theme_constant_override("v_separation", 12)
	layout.add_child(scores)
	for caption: String in ["TECHNICAL · TES", "COMPONENTS · PCS", "DEDUCTIONS", "SEGMENT TOTAL"]:
		var cell := VBoxContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		scores.add_child(cell)
		cell.add_child(_label(caption, 12, MUTED))
		var value := _label("—", 32, GOLD if values.size() == 3 else WHITE)
		cell.add_child(value)
		values.append(value)
	progress = ProgressBar.new()
	progress.custom_minimum_size.y = 3
	progress.max_value = 1.0
	progress.show_percentage = false
	progress.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var track := StyleBoxFlat.new()
	track.bg_color = Color("30424f")
	var fill := StyleBoxFlat.new()
	fill.bg_color = CYAN
	progress.add_theme_stylebox_override("background", track)
	progress.add_theme_stylebox_override("fill", fill)
	layout.add_child(progress)
	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 24)
	layout.add_child(footer)
	hint = _label("", 14, MUTED)
	hint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	footer.add_child(hint)
	continue_button = Button.new()
	continue_button.custom_minimum_size = Vector2(230, 44)
	continue_button.add_theme_font_size_override("font_size", 16)
	continue_button.add_theme_color_override("font_color", WHITE)
	var button_style := StyleBoxFlat.new()
	button_style.bg_color = Color("203447")
	button_style.content_margin_left = 18
	button_style.content_margin_right = 18
	continue_button.add_theme_stylebox_override("normal", button_style)
	var focus := StyleBoxFlat.new()
	focus.bg_color = Color.TRANSPARENT
	focus.border_color = GOLD
	focus.set_border_width_all(2)
	continue_button.add_theme_stylebox_override("focus", focus)
	continue_button.pressed.connect(func(): continue_requested.emit())
	footer.add_child(continue_button)
	resized.connect(_fit)
	_fit()
	clear()

func _fit() -> void:
	if scores == null:
		return
	scores.columns = 2 if size.x < 1000.0 else 4
	panel.offset_top = -390.0 if scores.columns == 2 else -298.0

func begin(next_result: Dictionary, athlete_name: String) -> void:
	result = next_result.duplicate(true)
	revealed = false
	status.text = "KISS & CRY  /  AWAITING THE MARKS"
	athlete.text = athlete_name
	place.text = ""
	for value in values:
		value.text = "—"
		value.add_theme_font_size_override("font_size", 32)
	hint.text = "With your coach · A / Enter or B / Esc to skip"
	continue_button.text = "Skip to results"
	progress.value = 0.0
	show()
	continue_button.grab_focus()

static func score_text(value: Variant) -> String:
	if not (value is float or value is int) or not is_finite(float(value)):
		return "—"
	return "%.2f" % float(value)

func update_clock(seconds: float, reveal_at: float) -> void:
	if not visible or revealed:
		return
	progress.value = clampf(seconds / maxf(reveal_at, .001), 0.0, 1.0)
	if seconds < reveal_at:
		return
	revealed = true
	progress.value = 1.0
	status.text = "KISS & CRY  /  YOUR MARKS"
	var raw_protocol: Variant = result.get("protocol")
	var protocol: Dictionary = raw_protocol if raw_protocol is Dictionary else {}
	values[0].text = score_text(protocol.get("tes"))
	values[1].text = "Not available" if protocol.get("pcs") == null else score_text(protocol.get("pcs"))
	values[1].add_theme_font_size_override("font_size", 22 if protocol.get("pcs") == null else 32)
	values[2].text = score_text(protocol.get("deductions"))
	if values[2].text != "—" and float(protocol.deductions) > 0.0:
		values[2].text = "−" + values[2].text
	values[3].text = score_text(protocol.get("total"))
	var rows: Variant = result.get("standings")
	if rows is Array:
		for row: Variant in rows:
			if row is Dictionary and bool(row.get("you", false)) and row.get("place") != null:
				place.text = "PLACE %02d" % int(row.place)
				break
	if not bool(result.get("complete", true)):
		place.text = "UNFINISHED"
	hint.text = "A / Enter · full results and jump protocol"
	continue_button.text = "Continue to results"

func clear() -> void:
	hide()
	result = {}
	revealed = false
	if continue_button != null:
		continue_button.release_focus()
