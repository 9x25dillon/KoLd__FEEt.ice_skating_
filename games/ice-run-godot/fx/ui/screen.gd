extends Control
# Shared keyboard, mouse and gamepad-friendly panel. Each child owns a small, explicit result.
const Kit = preload("res://fx/ui/ui_kit.gd")
const MenuFeel = preload("res://fx/ui/menu_feel.gd")
signal done(result: Dictionary)
signal cancelled
var body: VBoxContainer
var message: Label
var feel

func begin(title: String, subtitle: String = "") -> VBoxContainer:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	for child in get_children():
		if child == feel:
			continue
		remove_child(child)
		child.queue_free()
	if feel == null:
		feel = MenuFeel.new()
		add_child(feel)
	var shade := ColorRect.new()
	shade.color = Color(.015,.025,.045,.97)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(shade)
	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for edge in ["left","right","top","bottom"]:
		margin.add_theme_constant_override("margin_"+edge,48)
	add_child(margin)
	var scroll := ScrollContainer.new()
	margin.add_child(scroll)
	body = VBoxContainer.new()
	body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation",12)
	scroll.add_child(body)
	var heading := text(title,32)
	heading.add_theme_color_override("font_color",Kit.GOLD)
	text(subtitle,20)
	message = text("",20)
	message.add_theme_color_override("font_color",Kit.ROSE)
	if feel != null:
		feel.stagger_in.call_deferred(body)
	return body

func text(words: String, tall: int = 22) -> Label:
	var label := Label.new()
	label.text = words
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_font_size_override("font_size",tall)
	body.add_child(label)
	return label

func action(words: String, callback: Callable) -> Button:
	var button := Button.new()
	button.text = words
	button.custom_minimum_size.y = 46
	button.add_theme_font_size_override("font_size",22)
	button.pressed.connect(callback)
	body.add_child(button)
	if feel != null:
		feel.attach_button(button)
	return button

func back_button() -> void:
	action("Back",func():
		if feel != null: feel.play_back()
		cancelled.emit())

func _unhandled_input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		if feel != null: feel.play_back()
		cancelled.emit()
		get_viewport().set_input_as_handled()
