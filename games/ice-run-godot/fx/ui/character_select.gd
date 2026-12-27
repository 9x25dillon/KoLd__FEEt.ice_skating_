extends "res://fx/ui/screen.gd"
const Preview = preload("res://fx/ui/book_preview.gd")
var cast: Array = []
var pick: ItemList
var preview
var details: Label
var selected := 0

func open(data: Dictionary) -> void:
	begin("A way of moving","Choose a character's gestures, air position and visual signature for the next run.")
	cast = data.get("characters",[])
	pick = ItemList.new()
	pick.custom_minimum_size.y = 220
	pick.add_theme_font_size_override("font_size",22)
	for character: Dictionary in cast:
		pick.add_item("%s · %s" % [character.name,character.title])
	body.add_child(pick)
	preview = Preview.new()
	body.add_child(preview)
	details = text("")
	pick.item_selected.connect(select)
	action("Use this style",func():
		if not cast.is_empty(): done.emit({"character":cast[selected].id}))
	action("Follow the skater's own style",func(): done.emit({"character":null}))
	back_button()
	if not cast.is_empty():
		select(0)
		pick.select(0)
	pick.grab_focus()

func select(index: int) -> void:
	selected = index
	var character: Dictionary = cast[index]
	details.text = str(character.get("note",""))
	preview.motif = str(character.get("motif","snow"))
	var palette: Dictionary = character.get("palette",{})
	preview.tint = Color(str(palette.get("main","b6d9ee")))
	preview.accent = Color(str(palette.get("accent","e3c98f")))
	var lines: Array = character.get("lines",[])
	preview.clip = lines[0].get("clip",{}) if not lines.is_empty() else {}
	preview.clock = 0.0
