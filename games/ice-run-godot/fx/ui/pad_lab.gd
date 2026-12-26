extends "res://fx/ui/screen.gd"
const Art = preload("res://fx/ui/pad_art.gd")
var pads
var chooser: OptionButton
var picture
var deadzone: HSlider
var curve: HSlider
var trigger: HSlider
var rumble: HSlider
var centre: Array = [0,0,0,0]
var devices: Array = []

func open(data: Dictionary) -> void:
	pads = data.pads
	begin("Controller workshop","Move each stick and trigger. Centre calibration is saved only when you choose Save.")
	devices = pads.devices()
	chooser = OptionButton.new()
	for item: Dictionary in devices:
		chooser.add_item(str(item.name))
	body.add_child(chooser)
	picture = Art.new()
	body.add_child(picture)
	deadzone = slider("Stick deadzone",.03,.4,.01)
	curve = slider("Stick response",1,2,.05)
	trigger = slider("Trigger deadzone",0,.3,.01)
	rumble = slider("Vibration",0,1,.05)
	chooser.item_selected.connect(load_device)
	action("Use current stick centres",calibrate)
	action("Feel vibration",func():
		if not devices.is_empty(): pads.buzz(int(devices[chooser.selected].device),.25))
	var save_button := action("Save",save)
	save_button.disabled = devices.is_empty()
	back_button()
	if devices.is_empty():
		message.text = "No gamepad is connected. Keyboard controls are still available."
	else:
		load_device(0)
	chooser.grab_focus()

func slider(caption: String, low: float, high: float, tick: float) -> HSlider:
	text(caption)
	var control := HSlider.new()
	control.min_value = low
	control.max_value = high
	control.step = tick
	control.custom_minimum_size.y = 36
	body.add_child(control)
	return control

func load_device(index: int) -> void:
	var s: Dictionary = pads.settings(int(devices[index].device))
	deadzone.value = float(s.get("deadzone",.14))
	curve.value = float(s.get("curve",1.35))
	trigger.value = float(s.get("triggerDeadzone",.04))
	rumble.value = float(s.get("rumble",.65))
	centre = s.get("centre",[0,0,0,0]).duplicate()
	message.text = "Independent paddles available." if bool(devices[index].paddles) else "Rear paddles may mirror face buttons; only reported inputs are shown."

func calibrate() -> void:
	if devices.is_empty(): return
	var raw: Dictionary = pads.sample(int(devices[chooser.selected].device))
	var axes: Array = raw.get("axes",[0,0,0,0])
	for value in axes:
		if absf(float(value))>.2:
			message.text = "Release both sticks before calibrating."
			return
	centre = axes.duplicate()
	message.text = "Centres captured. Choose Save to keep them."

func save() -> void:
	if devices.is_empty(): return
	var result: int = pads.save_settings(int(devices[chooser.selected].device),{"deadzone":deadzone.value,"outer":.98,"curve":curve.value,"triggerDeadzone":trigger.value,"rumble":rumble.value,"centre":centre})
	if result!=OK:
		message.text = "Could not save controller settings."
		return
	done.emit({"saved":true})

func _process(_dt: float) -> void:
	if devices.is_empty() or picture==null: return
	picture.reading = pads.sample(int(devices[chooser.selected].device))
	picture.title = str(devices[chooser.selected].name)
	picture.queue_redraw()
