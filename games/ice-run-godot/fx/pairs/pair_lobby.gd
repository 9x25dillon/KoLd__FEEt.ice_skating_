extends "res://fx/ui/screen.gd"
# Complete continuation of the paused lobby: seats, programme, discipline and venue.
signal studio(program: Dictionary)
var pads
var data: Dictionary = {}
var seats: Dictionary = {}
var discipline: OptionButton
var programmes: OptionButton
var venues: OptionButton
var saved_programmes: Array = []

func open(book: Dictionary) -> void:
	data = book
	pads = book.pads
	begin("Together on the ice","One player can skate with an assisted partner. A second player takes the partner; a third calls and cheers.")
	var connected: Array = pads.devices()
	for role in ["lead","partner","coach"]:
		text(str(role).capitalize())
		var picker := OptionButton.new()
		if role!="lead":
			picker.add_item("Assisted partner" if role=="partner" else "No coach")
			picker.set_item_metadata(0,-2)
		picker.add_item("Keyboard")
		picker.set_item_metadata(picker.item_count-1,-1)
		for device: Dictionary in connected:
			picker.add_item(str(device.name)+" · "+str(device.device))
			picker.set_item_metadata(picker.item_count-1,int(device.device))
		body.add_child(picker)
		seats[role] = picker
		if role=="lead" and not connected.is_empty():
			picker.select(1)
	text("Discipline")
	discipline = OptionButton.new()
	discipline.add_item("Pairs")
	discipline.add_item("Ice dance")
	body.add_child(discipline)
	discipline.item_selected.connect(func(_i): refresh_programmes())
	text("Programme")
	programmes = OptionButton.new()
	body.add_child(programmes)
	text("Rink")
	venues = OptionButton.new()
	for venue: Dictionary in book.get("venues",[]):
		venues.add_item(str(venue.name))
		venues.set_item_metadata(venues.item_count-1,str(venue.id))
	body.add_child(venues)
	action("Build a programme",func(): studio.emit({"discipline":"pairs" if discipline.selected==0 else "dance"}))
	action("Skate together",start)
	back_button()
	refresh_programmes()
	(seats.lead as OptionButton).grab_focus()

func refresh_programmes() -> void:
	programmes.clear()
	programmes.add_item("Open rehearsal")
	saved_programmes = []
	var selected := "pairs" if discipline.selected==0 else "dance"
	for programme: Dictionary in data.get("programs",[]):
		if str(programme.get("discipline",""))!=selected:
			continue
		saved_programmes.append(programme)
		programmes.add_item(str(programme.get("name","Programme")))

func start() -> void:
	var assignments := {}
	var used: Array[int] = []
	for role in seats:
		var picker: OptionButton = seats[role]
		var device := int(picker.get_selected_metadata())
		if device!=-2:
			if used.has(device):
				message.text = "Each player needs a separate controller or keyboard."
				return
			if device>=0 and not Input.get_connected_joypads().has(device):
				message.text = "A selected controller disconnected. Reopen the lobby to select it again."
				return
			used.append(device)
		assignments[role] = device
	var options := {"mode":"pairevent","discipline":"pairs" if discipline.selected==0 else "dance","intro":false}
	if venues.item_count>0: options.venue = venues.get_selected_metadata()
	if programmes.selected>0:
		options.pairProgram = saved_programmes[programmes.selected-1]
	done.emit({"seats":assignments,"options":options})
