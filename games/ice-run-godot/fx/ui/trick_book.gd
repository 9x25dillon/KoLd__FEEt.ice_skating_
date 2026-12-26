extends "res://fx/ui/screen.gd"
const Preview = preload("res://fx/ui/book_preview.gd")
var entries: Array = []
var shown: Array = []
var clips: Dictionary = {}
var records: Dictionary = {}
var pick: ItemList
var family: OptionButton
var details: Label
var preview
var practise: Button

func open(data: Dictionary) -> void:
	begin("The figure book","Entries, spins, steps and historical lines. Choose a figure to see its cues.")
	entries = data.get("tricks",[])
	clips = data.get("clips",{})
	records = data.get("records",{})
	family = OptionButton.new()
	for name in ["all","jump","combination","spin","step","turn","field","choreography","historic"]:
		family.add_item(name.capitalize())
		family.set_item_metadata(family.item_count-1,name)
	body.add_child(family)
	family.item_selected.connect(func(_i): populate())
	pick = ItemList.new()
	pick.custom_minimum_size.y = 220
	pick.add_theme_font_size_override("font_size",22)
	body.add_child(pick)
	pick.item_selected.connect(select)
	preview = Preview.new()
	body.add_child(preview)
	details = text("")
	practise = action("Lay this entry on the ice",choose)
	back_button()
	populate()
	pick.grab_focus()

func populate() -> void:
	pick.clear()
	shown.clear()
	var filter := str(family.get_selected_metadata())
	for entry: Dictionary in entries:
		if filter!="all" and str(entry.get("family",""))!=filter:
			continue
		shown.append(entry)
		var record: Dictionary = records.get(str(entry.id),{})
		pick.add_item("%s  %s%s" % [entry.get("code",""),entry.get("name",""),"  · clean" if int(record.get("clean",0))>0 else ""])
	if not shown.is_empty():
		pick.select(0)
		select(0)

func select(index: int) -> void:
	if index<0 or index>=shown.size():
		return
	var entry: Dictionary = shown[index]
	details.text = "%s\n\n%s\n\n%s" % [entry.get("how",""),entry.get("judged",""),entry.get("history","")]
	preview.clip = clips.get(str(entry.get("clip","")),{})
	preview.clock = 0.0
	practise.disabled = not (entry.get("route") is Dictionary)

func choose() -> void:
	var chosen := pick.get_selected_items()
	if not chosen.is_empty():
		done.emit({"practise":shown[chosen[0]].id})
