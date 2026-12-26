extends "res://fx/ui/screen.gd"
# The bridge validates a saved programme again; this screen never substitutes its own score for that validation.
var programme: Dictionary = {}
var catalogue: Array = []
var choices: Array = []
var name_edit: LineEdit
var music: OptionButton
var duration: SpinBox
var element: OptionButton
var seconds: SpinBox
var level: SpinBox
var ice_x: SpinBox
var ice_y: SpinBox
var slots: ItemList
var tracks: Array = []

func open(data: Dictionary) -> void:
	var source: Dictionary = data.get("program",{})
	var discipline := str(source.get("discipline","pairs"))
	programme = source.duplicate(true) if source.has("version") else {"version":1,"name":"Our programme","discipline":discipline,"segment":"open","track":0,"seconds":180,"character":"","slots":[]}
	catalogue = data.get("elements",[])
	tracks = data.get("tracks",[])
	begin("Programme studio","Choose entries and leave room between them. These are game points, separate from competition scoring.")
	name_edit = LineEdit.new()
	name_edit.text = str(programme.get("name","Our programme"))
	name_edit.max_length = 80
	body.add_child(name_edit)
	text("Music")
	music = OptionButton.new()
	for i in tracks.size():
		music.add_item(str(tracks[i].get("title",tracks[i].get("name","Track "+str(i+1)))))
	music.select(clampi(int(programme.get("track",0)),0,maxi(0,tracks.size()-1)))
	body.add_child(music)
	duration = number("Duration, seconds",15,600,1,float(programme.get("seconds",180)))
	element = OptionButton.new()
	for e: Dictionary in catalogue:
		if e.get("discipline") in [discipline,"both"]:
			choices.append(e)
			element.add_item("%s · %s" % [e.get("code",""),e.get("name","")])
	body.add_child(element)
	seconds = number("Entry time, seconds",0,590,.25,8)
	level = number("Planned level",0,4,1,1)
	ice_x = number("Entry across the ice, metres",-18,18,1,0)
	ice_y = number("Entry along the ice, metres",0,36,1,18)
	action("Snap entry to the music beat",snap_entry)
	action("Add element",add_element)
	slots = ItemList.new()
	slots.custom_minimum_size.y = 180
	slots.add_theme_font_size_override("font_size",22)
	body.add_child(slots)
	action("Remove selected element",remove_element)
	action("Save programme",save_programme)
	back_button()
	refresh()
	name_edit.grab_focus()

func number(caption: String, low: float, high: float, step_size: float, value: float) -> SpinBox:
	text(caption,20)
	var box := SpinBox.new()
	box.min_value = low
	box.max_value = high
	box.step = step_size
	box.value = value
	body.add_child(box)
	return box

func snap_entry() -> void:
	if tracks.is_empty(): return
	var track: Dictionary = tracks[music.selected]
	var bpm := maxf(1,float(track.get("bpm",120)))
	var offset := float(track.get("offset",0))
	seconds.value = maxf(0,round((seconds.value-offset)*bpm/60.0)*60.0/bpm+offset)

func add_element() -> void:
	if choices.is_empty(): return
	var list: Array = programme.slots
	if list.size()>=32:
		message.text = "A programme can hold at most 32 elements."
		return
	var choice: Dictionary = choices[element.selected]
	list.append({"element":choice.id,"at":seconds.value,"level":int(level.value),"x":ice_x.value,"y":ice_y.value})
	list.sort_custom(func(a: Dictionary,b: Dictionary): return float(a.at)<float(b.at))
	var length: Dictionary = choice.seconds
	seconds.value += float(length.enter)+float(length.hold)+float(length.exit)+3
	refresh()

func remove_element() -> void:
	var selected := slots.get_selected_items()
	if selected.is_empty(): return
	programme.slots.remove_at(selected[0])
	refresh()

func refresh() -> void:
	slots.clear()
	for entry: Dictionary in programme.slots:
		var caption := str(entry.element)
		for e: Dictionary in catalogue:
			if e.id==entry.element: caption = str(e.name)
		slots.add_item("%5.1fs · %s · level %d" % [entry.at,caption,int(entry.level)])

func save_programme() -> void:
	programme.name = name_edit.text.strip_edges()
	programme.seconds = duration.value
	programme.track = maxi(0,music.selected)
	if str(programme.name).is_empty():
		message.text = "Give this programme a name."
		return
	done.emit({"program":programme.duplicate(true)})
