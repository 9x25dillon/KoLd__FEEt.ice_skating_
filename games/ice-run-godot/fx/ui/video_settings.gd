extends "res://fx/ui/screen.gd"
const Quality = preload("res://fx/quality.gd")
var tier: OptionButton
var effects: HSlider
var brightness: HSlider
var flashes: CheckBox

func open(data: Dictionary) -> void:
	begin("Picture and effects","Choose a presentation target. Frame-rate and resolution targets still require hardware measurement.")
	tier = OptionButton.new()
	for id in ["handheld","console","console_quality","pc","next"]:
		tier.add_item(str(Quality.TIERS[id].title))
		tier.set_item_metadata(tier.item_count-1,id)
		if id==str(data.get("tier","pc")): tier.select(tier.item_count-1)
	body.add_child(tier)
	text("Effect density")
	effects = slider(float(data.get("effects",1)),0,1,.05)
	text("Brightness")
	brightness = slider(float(data.get("brightness",1)),.5,1.5,.05)
	flashes = CheckBox.new()
	flashes.text = "Allow animated light accents"
	flashes.button_pressed = bool(data.get("flashes",true))
	body.add_child(flashes)
	action("Apply",func(): done.emit({"tier":tier.get_selected_metadata(),"effects":effects.value,"brightness":brightness.value,"flashes":flashes.button_pressed}))
	back_button()
	tier.grab_focus()

func slider(value: float, low: float, high: float, step_size: float) -> HSlider:
	var control := HSlider.new()
	control.min_value = low
	control.max_value = high
	control.step = step_size
	control.value = value
	control.custom_minimum_size.y = 40
	body.add_child(control)
	return control
