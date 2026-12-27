extends Node
# The client side of the EDGEWORK fx pack: it loads every effect, HUD and screen under fx/, feeds them the
# bridge's frame, and adds their menu entries. scripts/main.gd makes one and calls these:
#
#   setup(main)                   after the engine link is made
#   page_built(page)              deferred from show_page(): entries on books, play, settings, exhibition, result
#   add_controls(c)               before each frame is sent: the pairs event's three pads
#   start_options(mode, extra)    so restarting a pairs event keeps its programme and rink
#   screen_open()                 while one of the pack's screens is up, the game's own input waits
#
# `--no-fx` leaves the pack out; smoke tests and captures skip it unless `--fx` is given.
#
# GUARDED, like bridge/pack.mjs: each part is loaded on its own. One that will not load simply does not
# appear, and `problems` says which.
#
# PRESENTATION ONLY: it reads main's frame and writes nothing back to the solver but the pairs event's pad
# readings. A child of main, so its _process runs after the arena and the skaters have had theirs.

const ROUTINES := "res://fx/routines"
const SETTINGS := "user://fx-settings.cfg"
const DESIGN := Vector2(1920,1080)
## Along the bottom, between the game's score card (to x 400) and its lean panel (from x 805), and under the
## coach's dial (to y 930). In 1920 x 1080.
const METER_AT := Vector2(456,988)
const METER_SIZE := Vector2(300,54)

var main
var problems := PackedStringArray()

# In the world (top_level, so the floating rink's deck does not carry them twice).
var plume
var boost_fx
var route_fx
var cut_fx
var character_fx
var hair: Array = []          # the swinging hair of everyone who stands still when the run does
var boards_fx
var pair_fx
# Layers over the skater's pose.
var pose_layer
var body_layer
var pair_hands
# On the glass.
var meter
var coach
var pair_hud
# Services, and the screen that is up.
var pads
var quality
var panel

var config := ConfigFile.new()
var soft_contact := false   # tools/ice-lab/game/contact.ts, asked for at the start of a run
var pair_book: Dictionary = {}
var pair_options: Dictionary = {}
var waiting := ""           # the book asked for and not yet answered: "tricks", "cast", "pairs" or ""
var venue_seen := ""
var replay_seen := -1
var place_weight := 0.0
var missing_told := false

# ── setting up ──────────────────────────────────────────────────────────────

func setup(host) -> void:
	main = host
	plume = make("res://fx/breath_plume.gd")
	boost_fx = make("res://fx/boost_fx.gd")
	route_fx = make("res://fx/blade_route.gd")
	cut_fx = make("res://fx/deep_cut.gd")
	character_fx = make("res://fx/character_fx.gd")
	boards_fx = make("res://fx/boards_fx.gd")
	pair_fx = make("res://fx/pairs/pair_fx.gd")
	config.load(SETTINGS)   # no file yet is fine: nothing is changed until a choice is saved
	soft_contact = config.get_value("contact","soft",false) == true
	for node in world():
		main.deck.add_child(node)
	# Children of the skater, so they run after skater.gd has posed them, in this order.
	pose_layer = make("res://fx/pose_layer.gd")
	body_layer = make("res://fx/body_physics.gd")
	pair_hands = make("res://fx/pairs/pair_hands.gd")
	if pose_layer != null:
		main.skater.add_child(pose_layer)
	if body_layer != null:
		main.skater.add_child(body_layer)
	if pair_hands != null:
		main.skater.add_child(pair_hands)
	give_hair(main.skater,true)
	give_hair(main.partner,true)
	# The rest are made when they are wanted: rivals in the warm-up, then the bench and the podium, which move
	# on when the run is over.
	hair_for_all(main,true)
	hair_for_all(main.kiss_cry,false)
	hair_for_all(main.podium,false)
	coach = make("res://fx/ui/coach_hud.gd")
	meter = make("res://fx/breath_meter.gd")
	pair_hud = make("res://fx/pairs/pair_hud.gd")
	for hud in [coach,meter,pair_hud]:
		if hud == null:
			continue
		hud.visible = false
		main.root.add_child(hud)
		hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
		main.root.move_child(hud,main.overlay.get_index())   # under the menus
	pads = make("res://fx/ui/pads.gd")
	if pads != null:
		add_child(pads)
	quality = make("res://fx/quality.gd")
	if quality != null:
		add_child(quality)
		quality.load_from(config)
		if quality.saved:
			apply_quality()
	main.link.received.connect(on_reply)
	main.link.failed.connect(on_failed)
	if not problems.is_empty():
		push_warning("fx pack: " + "; ".join(problems))

# Every skater that comes into `place` from now on, once whoever makes them has dressed them.
func hair_for_all(place: Node, with_run: bool) -> void:
	place.child_entered_tree.connect(func(node): give_hair.call_deferred(node,with_run))

# Hair that swings, for a skater: the last of their layers, when the head is where it will be. Untyped, as whoever
# came in may be gone again by the time this is called.
func give_hair(one, with_run: bool) -> void:
	if not is_instance_valid(one) or one.get_script() != main.skater.get_script():
		return
	var tail = make("res://fx/hair.gd")
	if tail == null:
		return
	one.add_child(tail)
	if with_run:
		hair.append(tail)

func make(path: String):
	if not ResourceLoader.exists(path):
		problems.append(path + " is missing")
		return null
	var loaded = load(path)
	if not loaded is GDScript or not loaded.can_instantiate():
		problems.append(path + " did not load")
		return null
	return loaded.new()

func world() -> Array:
	return [plume,boost_fx,route_fx,cut_fx,character_fx,boards_fx,pair_fx].filter(func(node): return node != null)

# ── each frame ──────────────────────────────────────────────────────────────

func _process(dt: float) -> void:
	if main == null or main.frame.is_empty():
		return
	var step := clampf(dt,0.0,.1)
	var replaying: bool = main.instant_replay.active
	var photo: bool = main.photo_mode
	var live: bool = main.playing and not main.overlay.visible and not main.result_reveal.visible and not photo and not replaying
	follow_venue()
	hair = hair.filter(func(tail): return is_instance_valid(tail))
	for tail in hair:
		tail.held = photo or (main.session_active and not main.playing and not replaying)
	if quality != null:
		quality.freeze(photo)
		if live:
			quality.watch(step)
	if main.skater.breath_vapor != null:
		main.skater.breath_vapor.visible = plume == null   # the plume is her breath now
	if photo:
		drive_huds({},step,false)
		return   # the sim holds: the still keeps what is on the ice
	var data: Dictionary = main.frame
	if replaying:
		data = replay_frame()
	elif replay_seen >= 0:
		replay_seen = -1
		clear_effects()
	var on_ice: bool = main.session_active or main.playing or replaying
	for node in world():
		if node == route_fx:
			continue
		if node == pair_fx:
			node.visible = on_ice and main.active_mode == "pairevent" and live
			continue
		node.visible = on_ice
	if route_fx != null and not on_ice:
		route_fx.visible = false
	if (live or replaying) and not data.is_empty():
		drive_world(data,step,replaying)
		drive_layers(data)
	elif not (main.session_active and main.current_page == "home"):
		rest_layers()   # a menu page shows the skater standing, not holding the run's last pose
	drive_huds(data,step,live)
	if live and main.active_mode == "pairevent":
		pair_presentation(step)
	else:
		if pair_hands != null:
			pair_hands.pair_view = {}
		if pair_fx != null:
			pair_fx.clear()

func drive_world(data: Dictionary, dt: float, replaying: bool) -> void:
	var state := part(data,"state")
	if state.is_empty():
		return
	var skater = main.skater
	var boost := part(data,"boost")
	var pack := part(data,"pack")
	var style := style_of(data)
	var flashes: float = main.arena.flash_policy
	if plume != null:
		var mouth: Vector3 = skater.global_position + Vector3(0,1.55,0)
		if skater.skeleton != null:
			mouth = skater.to_global(skater.bone_head("Head") + Vector3(0,.14,-.14))
		var ahead: Vector3 = -skater.global_basis.z
		plume.drive(part(boost,"breath"),num(boost,"level"),style,mouth,ahead,main.camera,dt,not boost.is_empty())
	if boost_fx != null:
		boost_fx.flash_policy = flashes
		boost_fx.drive(data,skater,style,dt)
	if route_fx != null:
		# A replay keeps no line: the route is for skating, not for watching.
		var route: Dictionary = {} if replaying else part(pack,"route")
		route_fx.drive(route,state,beat_of(data),dt)
	if character_fx != null:
		character_fx.flash_policy = flashes
		character_fx.drive(data,skater,dt)
	if cut_fx != null:
		cut_fx.flash_policy = flashes
		cut_fx.drive(data,skater,main.camera,dt)

func drive_layers(data: Dictionary) -> void:
	var pack := part(data,"pack")
	var boost := part(data,"boost")
	if pose_layer != null:
		pose_layer.wanted = part(pack,"pose")
	if body_layer != null:
		var breath := part(boost,"breath")
		body_layer.boost = num(boost,"level")
		body_layer.reserve = num(breath,"reserve",1.0)
		body_layer.exhale = num(breath,"exhale")
		body_layer.style = style_of(data)
		body_layer.hands_held = hands_held(data)

func rest_layers() -> void:
	if pose_layer != null:
		pose_layer.wanted = {}
	if body_layer != null:
		body_layer.boost = 0.0
		body_layer.exhale = 0.0
		body_layer.reserve = 1.0
		body_layer.hands_held = false
	if pair_hands != null:
		pair_hands.pair_view = {}

func drive_huds(data: Dictionary, dt: float, live: bool) -> void:
	var pairing: bool = main.active_mode == "pairevent"
	var coached := live and not pairing
	if coach != null:
		coach.quiet = not coached
		coach.visible = coached
		if coached:
			coach.drive(data,dt)
	if meter != null:
		if coached:
			place_meter()
			meter.update_state(part(data,"boost"),style_of(data),dt)
		else:
			meter.visible = false
	if pair_hud != null:
		pair_hud.visible = live and pairing
		if live and pairing:
			pair_hud.flash_policy = main.arena.flash_policy
			pair_hud.update_state(part(data,"pairEvent"),dt)
	# The pairs screen has its own cues; main's coach card would sit on top of them.
	if live and pairing and main.coach_box != null:
		main.coach_box.visible = false

func place_meter() -> void:
	var room: Vector2 = main.root.size
	var k := minf(room.x / DESIGN.x,room.y / DESIGN.y)
	meter.size = METER_SIZE
	meter.scale = Vector2(k,k)
	meter.position = (room - DESIGN * k) * .5 + METER_AT * k

# The partner is a second skater.gd posed from the pairs event's own state (show_partner). During an element
# the choreography also says where they are from the lead: the lifts, the spins, the death spiral.
func pair_presentation(dt: float) -> void:
	var view := part(main.frame,"pairEvent")
	var element := part(view,"element")
	var place := part(part(view,"bodies"),"place")
	var carried := not place.is_empty() and not (str(element.get("phase","")) in ["","approach","cue"])
	place_weight = move_toward(place_weight,1.0 if carried else 0.0,dt * 3.0)
	if not place.is_empty() and place_weight > 0.0:
		if pair_hands != null:
			pair_hands.place_partner(main.skater,main.partner,place,place_weight)
		else:
			var lead = main.skater
			var other = main.partner
			var at: Vector3 = lead.position + lead.basis * Vector3(num(place,"x"),0.0,num(place,"z"))
			at.y = lead.position.y + num(place,"y",.95) - .95
			other.position = other.position.lerp(at,place_weight)
			other.rotation.y = lerp_angle(other.rotation.y,lead.rotation.y + deg_to_rad(num(place,"yaw")),place_weight)
	if pair_hands != null:
		pair_hands.partner = main.partner
		pair_hands.pair_view = view if carried else {}
	if pair_fx != null:
		pair_fx.flash_policy = main.arena.flash_policy
		pair_fx.particle_share = quality.density if quality != null else 1.0
		pair_fx.update_state(view,main.skater,main.partner,dt)
	if pads != null:
		if pads.missing_player():
			if not missing_told:
				missing_told = true
				main.pause_game()
				main.notice.text = "A skater's controller disconnected. Reconnect it, or choose seats again."
		else:
			missing_told = false

func show_partner(snap: bool) -> void:
	var together = main.frame.get("pairPartner")
	if not together is Dictionary:
		return
	main.partner.visible = true
	main.partner.lift_height = 0.0
	main.partner.apply_frame(together,snap)

# The arena sets its own exposure and haze for each venue, so a chosen picture tier goes on again after it.
func follow_venue() -> void:
	var id: String = main.arena.venue_id
	if id == venue_seen:
		return
	venue_seen = id
	if quality != null and quality.saved:
		apply_quality()

# instant_replay.gd's snapshots carry the boost, the pack and the style, so a replay is dressed like the run.
func replay_frame() -> Dictionary:
	var replay = main.instant_replay
	var seen: int = replay.last_applied_idx
	if seen < 0 or seen >= replay.highlight.size():
		return {}
	if seen < replay_seen:
		clear_effects()   # the loop went back to its start
	var snap: Dictionary = replay.highlight[seen]
	# instant_replay.gd poses the skater; the partner from a pairs snapshot is posed here.
	var together = snap.get("pairPartner")
	if seen != replay_seen and together is Dictionary:
		main.partner.visible = true
		main.partner.apply_frame(together,seen == 0)
	replay_seen = seen
	return snap

func clear_effects() -> void:
	for node in world():
		node.clear()
	if coach != null:
		coach.clear()
	if pair_hud != null:
		pair_hud.clear()
	if pose_layer != null:
		pose_layer.reset()
	if body_layer != null:
		body_layer.reset()
	if pair_hands != null:
		pair_hands.reset()
	for tail in hair:
		if is_instance_valid(tail):
			tail.reset()
	place_weight = 0.0

# ── what the bridge answers ─────────────────────────────────────────────────

# Connected after main's own handler, so main.frame is already this reply's frame.
func on_reply(op: String, data: Dictionary) -> void:
	match op:
		"start", "replay", "endWarmup", "arcade":
			clear_effects()
			if quality != null:
				quality.start_run()
			show_partner(true)
		"packBook":
			var shelf := str(data.get("shelf",""))
			if waiting == shelf and main.overlay.visible:
				waiting = ""
				open_book(shelf,part(data,"book"))
		"pairBook":
			if waiting == "pairs" and main.overlay.visible:
				waiting = ""
				open_lobby(data)
		"pairProgram":
			# Saved: back to the lobby, which lists it with the others.
			ask_pairs()
		"packCharacter":
			main.notice.text = "From your next run they skate that way." if data.get("character") != null else "From your next run they skate their own way."
		"frame":
			show_partner(false)
			hits(data.get("contact"))

# The boards answer what the bridge saw them take, once per reply: fx/boards_fx.gd and the skater's pad.
func hits(contact) -> void:
	if boards_fx == null or contact == null:
		return
	boards_fx.flash_policy = main.arena.flash_policy
	var hardest: float = boards_fx.burst(contact)
	if hardest > 0.0 and main.rumble_enabled:
		var joy: int = main.primary_joypad()
		if joy >= 0:
			Input.start_joy_vibration(joy,.2+.5*hardest,.1+.75*hardest,.1+.12*hardest)

func on_failed(message: String) -> void:
	waiting = ""
	if panel != null and panel.get("message") != null:
		panel.message.text = message

# ── main.gd's questions ─────────────────────────────────────────────────────

func add_controls(c: Dictionary) -> void:
	if pads != null and main.active_mode == "pairevent":
		c["seats"] = pads.readings()

func start_options(mode: String, extra: Dictionary) -> Dictionary:
	var out: Dictionary = pair_options.duplicate(true) if mode == "pairevent" and extra.is_empty() else extra
	if soft_contact and mode in ["free","pairs","pairevent"]:
		out = out.duplicate(true)
		out["contact"] = "soft"
	return out

func screen_open() -> bool:
	return panel != null

# ── menu entries ────────────────────────────────────────────────────────────

func page_built(page: String) -> void:
	if main.current_page != page or panel != null:
		return
	for child in main.menu.get_children():
		if child.has_meta("fx_entry"):
			return
	match page:
		# Home is five doors (main.gd): what the pack adds sits behind the door it belongs to.
		"books":
			var before := "← Back"
			if part(main.catalog,"fx").get("here",false) == true:
				entry("Trick book   /   Every figure, and how yours are going →",ask_book.bind("tricks"),index_of(before))
				entry("A way of moving   /   Skate like one of the cast →",ask_book.bind("cast"),index_of(before))
			if not routines().is_empty():
				entry("Skated from video   /   A real routine, in wireframe and then for real →",open_routine,index_of(before))
		"play":
			if pads != null and part(main.catalog,"pairEvent").get("available",false) == true:
				entry("Pairs event   /   Lifts, throws and ice dance for two, a third to coach →",ask_pairs,index_of("Rookie course"))
		"settings":
			if pads != null:
				entry("Controller workshop   /   Sticks, triggers and vibration →",open_pad_lab,index_of("Save settings"))
			if quality != null:
				entry("Picture and effects →",open_video,index_of("Save settings"))
			entry("Soft boards and body contact (free skate, pairs): %s" % ("On" if soft_contact else "Off"),toggle_contact,index_of("Save settings"))
		"exhibition":
			var at := index_of("Free skate   /   The Silicon Bus")
			for venue in main.catalog.get("venues",[]):
				if venue is Dictionary and venue.has("pack"):
					var id := str(venue.get("id",""))
					if at >= 0:
						at += 1
					var skate := func(): main.start_game("free",0,false,{"venue":id})
					entry("Free skate   /   %s" % str(venue.get("name",id)),skate,at)
		"result":
			# A soft-contact or assisted run keeps no replay.
			if main.frame.get("recordable",true) == false:
				take_out("Save performance replay")
			if main.active_mode == "pairevent":
				pairs_result()

# A button in main's own style, at `at` in the menu, or at its end for -1.
func entry(words: String, action: Callable, at: int = -1, primary: bool = false) -> Button:
	var made: Button = main.button(words,action,primary)
	made.set_meta("fx_entry",true)
	main.menu.add_child(made)
	if at >= 0:
		main.menu.move_child(made,at)
	return made

func index_of(prefix: String) -> int:
	var children = main.menu.get_children()
	for i in children.size():
		if children[i] is Button and children[i].text.begins_with(prefix):
			return i
	return -1

func take_out(prefix: String) -> void:
	var at := index_of(prefix)
	if at >= 0:
		var old: Node = main.menu.get_child(at)
		main.menu.remove_child(old)
		old.queue_free()

# A pairs event has no career, no replay file and its own way of going again.
func pairs_result() -> void:
	for prefix in ["Continue your career","Skate again"]:
		take_out(prefix)
	var again := entry("Skate together again →",skate_again,index_of("Return to the rink menu"),true)
	entry("Change seats or programme",ask_pairs,index_of("Return to the rink menu"))
	again.grab_focus.call_deferred()

# ── screens ─────────────────────────────────────────────────────────────────

# `back` is what cancelling goes to; none goes back to the menu behind.
func open_panel(screen, back: Callable = Callable()) -> void:
	close_panel(false)
	panel = screen
	main.root.add_child(panel)
	# The menu behind cannot take focus while a screen is up (1 = Control.FOCUS_BEHAVIOR_DISABLED).
	main.overlay.set("focus_behavior_recursive",1)
	var leave := func():
		close_panel(not back.is_valid())
		if back.is_valid():
			back.call()
	panel.cancelled.connect(leave)

func close_panel(refocus: bool = true) -> void:
	if panel != null:
		panel.queue_free()
		panel = null
	main.overlay.set("focus_behavior_recursive",0)
	if refocus and main.overlay.visible:
		main.focus_menu.call_deferred()

func ask_book(shelf: String) -> void:
	waiting = shelf
	main.link.send("packBook",{"shelf":shelf})

func open_book(shelf: String, book: Dictionary) -> void:
	var screen = make("res://fx/ui/trick_book.gd" if shelf == "tricks" else "res://fx/ui/character_select.gd")
	if screen == null:
		return
	open_panel(screen)
	screen.open(book)
	screen.done.connect(practise if shelf == "tricks" else choose)

func practise(result: Dictionary) -> void:
	close_panel(false)
	main.start_game("free")
	# A new run lays a new line, so the request goes after the start: the bridge answers them in order.
	main.link.send("packPractise",{"id":str(result.get("practise",""))})

func choose(result: Dictionary) -> void:
	main.link.send("packCharacter",{"id":result.get("character")})
	close_panel()

func ask_pairs() -> void:
	waiting = "pairs"
	main.link.send("pairBook")

func open_lobby(book: Dictionary) -> void:
	pair_book = book
	var lobby = make("res://fx/pairs/pair_lobby.gd")
	if lobby == null or pads == null:
		return
	open_panel(lobby)
	var data := book.duplicate()
	data["pads"] = pads
	data["venues"] = main.catalog.get("venues",[])
	lobby.open(data)
	lobby.studio.connect(open_studio)
	lobby.done.connect(start_pairs)

func open_studio(choice: Dictionary) -> void:
	var studio = make("res://fx/pairs/pair_studio.gd")
	if studio == null:
		return
	open_panel(studio,ask_pairs)
	studio.open({"program":choice,"elements":pair_book.get("elements",[]),"tracks":main.catalog.get("tracks",[])})
	studio.done.connect(func(result: Dictionary): main.link.send("pairProgram",{"program":result.get("program",{})}))

func start_pairs(result: Dictionary) -> void:
	close_panel(false)
	pads.assign(part(result,"seats"))
	pair_options = part(result,"options").duplicate(true)
	main.start_game("pairevent",0,false,pair_options.duplicate(true))

func skate_again() -> void:
	main.start_game("pairevent",0,false,pair_options.duplicate(true))

# A real skater's routine, measured from video, on the black ice (docs/video-routine.md).
func routines() -> Array:
	var out: Array = []
	for file in DirAccess.get_files_at(ROUTINES):
		if file.ends_with(".json"):
			out.append(ROUTINES+"/"+file)
	out.sort()
	return out

func open_routine() -> void:
	var stage = make("res://fx/routine/routine_stage.gd")
	if stage == null:
		return
	open_panel(stage)
	if not stage.open({"main":main,"files":routines()}):
		close_panel()
		main.notice.text = "That routine could not be read."

func open_pad_lab() -> void:
	var lab = make("res://fx/ui/pad_lab.gd")
	if lab == null or pads == null:
		return
	open_panel(lab)
	lab.open({"pads":pads})
	var kept := func(_result: Dictionary):
		close_panel()
		main.notice.text = "Controller settings saved."
	lab.done.connect(kept)

func toggle_contact() -> void:
	soft_contact = not soft_contact
	config.set_value("contact","soft",soft_contact)
	config.save(SETTINGS)
	main.show_page("settings")
	main.notice.text = "Soft boards apply from your next free skate or pairs run; those runs keep no replay." if soft_contact else "The boards are as they were."

func open_video() -> void:
	var video = make("res://fx/ui/video_settings.gd")
	if video == null or quality == null:
		return
	open_panel(video)
	video.open({"tier":quality.tier_name if quality.saved else "pc","effects":quality.density,"brightness":quality.brightness,"flashes":main.flashes_enabled})
	video.done.connect(apply_video)

func apply_video(result: Dictionary) -> void:
	close_panel()
	main.flashes_enabled = result.get("flashes",true) == true
	main.apply_flash_policy()
	main.save_preferences()
	quality.apply_settings(result,main.get_viewport(),main.arena.arena_environment)
	quality.saved = true
	quality.save_to(config)
	config.save(SETTINGS)
	count_mirror()

# main.gd's Graphics button has the picture back: today's tier first, so nothing of the old one is left over.
func release_picture() -> void:
	quality.apply(quality.STANDARD,main.get_viewport(),main.arena.arena_environment)
	quality.saved = false
	if config.has_section(quality.SECTION):
		config.erase_section(quality.SECTION)
	config.save(SETTINGS)

func apply_quality() -> void:
	quality.apply(quality.tier_name,main.get_viewport(),main.arena.arena_environment)
	count_mirror()

# The ice's mirror draws the skaters a second time, so its cost counts toward the frame.
func count_mirror() -> void:
	if main.arena.mirror_view != null:
		quality.count_view(main.arena.mirror_view)

# ── reading the frame ───────────────────────────────────────────────────────

static func part(from: Dictionary, key: String) -> Dictionary:
	var value = from.get(key)
	return value if value is Dictionary else {}

static func num(from: Dictionary, key: String, other: float = 0.0) -> float:
	var value = from.get(key)
	return float(value) if value is float or value is int else other

func style_of(data: Dictionary) -> String:
	return str(part(data,"choreo").get("style","classical"))

func hands_held(data: Dictionary) -> bool:
	var pairs := part(data,"pairs")
	if not pairs.is_empty():
		return pairs.get("holding",false) == true
	var together := part(data,"pairEvent")
	return not together.is_empty() and str(together.get("hold","none")) != "none"

# Where we are in the music's beat, 0..1, for the line on the ice to breathe with.
func beat_of(data: Dictionary) -> float:
	var tracks: Array = main.catalog.get("tracks",[])
	var index := int(main.frame.get("track",0))
	if index < 0 or index >= tracks.size():
		return 0.0
	var track: Dictionary = tracks[index]
	var bpm := num(track,"bpm")
	if bpm <= 0.0:
		return 0.0
	return fposmod((num(data,"elapsed",num(main.frame,"elapsed")) - num(track,"offset")) * bpm / 60.0,1.0)
