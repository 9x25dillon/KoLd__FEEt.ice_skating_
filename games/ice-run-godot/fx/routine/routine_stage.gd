extends Control
# Skated from video: a real skater's routine, measured frame by frame (docs/video-routine.md) and skated again on
# the black ice. The game character does it in wireframe first, then rendered, on the same frames.
#
# The recording is not here and never was in the game: only the joint angles measured from it are.
# PRESENTATION ONLY: it borrows the rink while it is up and gives it back as it was.

const Kit = preload("res://fx/ui/ui_kit.gd")
const Body = preload("res://fx/routine/routine_body.gd")
const RINK := "black-ice"
const SEGS := ["trunk","head","upperArmL","forearmL","upperArmR","forearmR","thighL","shinL","footL","thighR","shinR","footR"]
const LOOKS := ["Wireframe","Rendered","Side by side"]
const SPEEDS: Array[float] = [1.0,.5,.25]
const APART := .95            # m each way, side by side
const SPINNING := 5.5         # rad/s: faster than this she is in a spin, and the light winds round her
const WOUND := .62            # m up a spin the light climbs
const TURNS := 1.5            # full turns at that speed before it is a spin and not a three-turn
const CLEAR := .02            # m: more than this off the ice is a jump
const FOLLOWS := .3           # how much of a jump the camera goes up with: the rest is seen
const FIRST := 4              # numbers in a frame before its directions: x, z, yaw, pelvis height

signal done(result: Dictionary)
signal cancelled

var main
var message: Label
var shelf: Array = []         # the files there are, and their names
var names: Array[String] = []
var shelf_at := 0
var data: Dictionary = {}
var frames: Array = []
var fps := 30.0
var clock := 0.0              # s into the routine
var playing := true
var speed_at := 0
var look := 0
var toured := false           # the first time through, the wire gives way to the render by itself
var video_eye := false        # the camera held where the video's was
var wire
var real
var ink
var lens_turn := 0.0
var lens_at := Vector3.ZERO
var lens_aim := Vector3.ZERO
var lens_new := true
var kept: Dictionary = {}
var curtains: Array = []
var grips: Array = []         # for each frame, how much each hand has hold of each skate: LL, LR, RL, RR
var air: Array = []           # m off the ice in each frame
var flights: Array[Dictionary] = []  # frame numbers of takeoff, first highest sample and landing
var pad_hints := false
var look_tween: Tween
var spins: Array[bool] = []   # frames that belong to a spin
var last_frame := -1.0
var wound := false

# ── coming and going ────────────────────────────────────────────────────────

func open(options: Dictionary) -> bool:
	main = options.main
	for file in options.get("files",[]):
		var got := read(str(file))
		if not got.is_empty():
			shelf.append(str(file))
			names.append(str(got.get("name","Skated from video")))
	if shelf.is_empty():
		return false
	take(read(shelf[0]))
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	focus_mode = Control.FOCUS_ALL
	message = Label.new()
	message.visible = false
	add_child(message)
	kept = {"venue":main.arena.venue_id,"hold":main.venue_hold,"skater":main.skater.visible,
		"partner":main.partner.visible,"place":main.skater.transform,"fov":main.camera.fov}
	main.venue_hold = true
	dress(RINK)
	# Everything else on the glass steps aside, without being told it is hidden: main.gd shows and hides its own.
	for other in main.root.get_children():
		if other is CanvasItem and other != self:
			curtains.append([other,other.modulate])
			other.modulate = Color(1,1,1,0)
	main.skater.visible = false
	main.partner.visible = false
	wire = body(true)
	real = body(false)
	ink = find_ink()
	if ink != null:
		ink.clear()
	grab_focus.call_deferred()
	put_look(0,true)
	return true

func take(got: Dictionary) -> void:
	data = got
	frames = data.frames
	fps = float(data.fps)
	air = data.get("air",[])
	if air.size()!=frames.size():
		air = []
		air.resize(frames.size())
		air.fill(0.0)
	find_grips()
	find_flights()
	find_spins()

## Another routine from the shelf, from its first frame.
func choose(k: int) -> void:
	shelf_at = posmod(k,shelf.size())
	take(read(shelf[shelf_at]))
	restart()

func restart() -> void:
	clock = 0.0
	wound = false
	last_frame = -1.0
	playing = true
	lens_new = true
	if ink != null:
		ink.clear()

func read(path: String) -> Dictionary:
	if path.is_empty() or not FileAccess.file_exists(path):
		return {}
	var got = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not got is Dictionary or got.get("schema","") != "edgework-routine/1" or not got.get("frames") is Array or got.frames.size()<2:
		return {}
	return got

func body(as_wire: bool):
	var made = Body.new()
	main.deck.add_child(made)
	made.build(main.skater.model_path,main.current_skin(),as_wire)
	return made

func dress(id: String) -> void:
	for v in main.catalog.get("venues",[]):
		if str(v.get("id","")) == id and main.arena.venue_id != id:
			main.arena.apply_venue(v)

# The black ice draws in light where a blade has been; here it is lent this skater's blades.
func find_ink():
	for node in main.arena.dressing.get_children():
		var rink = node.get("rink")
		if rink != null and rink.get("ink") != null:
			return rink.ink
	return null

func _exit_tree() -> void:
	if kept.is_empty() or not is_instance_valid(main.arena) or not main.arena.is_inside_tree():
		return   # the game itself is closing
	for made in [wire,real]:
		if made != null:
			made.queue_free()
	if ink != null and is_instance_valid(ink):
		ink.clear()
	for pair in curtains:
		if is_instance_valid(pair[0]):
			pair[0].modulate = pair[1]
	curtains.clear()
	main.skater.visible = kept.skater
	main.skater.transform = kept.place
	main.partner.visible = kept.partner
	main.camera.fov = kept.fov
	dress(kept.venue)
	main.venue_hold = kept.hold
	kept = {}

# ── the routine ─────────────────────────────────────────────────────────────

func long() -> float:
	return float(frames.size()-1)/fps

func _process(dt: float) -> void:
	if frames.is_empty():
		return
	var step := clampf(dt,0.0,.1)
	if playing:
		clock += step*SPEEDS[speed_at]
		if clock>=long():
			start_over()
		lens_turn += step*.16
	strike(step*SPEEDS[speed_at] if playing else 0.0)
	film(step)
	queue_redraw()

func start_over() -> void:
	restart()
	if not toured:
		toured = true
		put_look(1)

## To frame `at` of the recording, exactly: a still for the arm check, or a step while it is paused.
func seek(at: float) -> void:
	var was := clock
	clock = clampf(at/fps,0.0,long())
	last_frame = -1.0
	if ink != null and clock<was-.5:
		ink.clear()
	for made in [wire,real]:
		made.stepped = clock-was if made.visible and clock-was<.1 else 0.0
	strike(0.0)

# A hand closes on a skate over a few frames, not in one.
func find_grips() -> void:
	grips.clear()
	for i in frames.size():
		var here := [0.0,0.0,0.0,0.0]
		for k in range(maxi(0,i-3),mini(frames.size()-1,i+3)+1):
			for bit in 4:
				if int(frames[k][-1])&(1<<bit): here[bit] += 1.0
		for bit in 4:
			here[bit] = smoothstep(0.0,1.0,here[bit]/float(mini(frames.size()-1,i+3)-maxi(0,i-3)+1))
		grips.append(here)

func find_flights() -> void:
	flights.clear()
	for i in frames.size():
		if air[i]<=0.0:
			continue
		if i==0 or air[i-1]<=0.0:
			flights.append({"takeoff":maxi(0,i-1),"peak":i,"landing":i})
		var flight := flights[-1]
		flight.landing = mini(i+1,frames.size()-1)
		if air[i]>air[flight.peak]:
			flight.peak = i

# Fast turning is a spin when it goes on, and never when there is a jump in it.
func find_spins() -> void:
	spins.clear()
	spins.resize(frames.size())
	spins.fill(false)
	var from := 0
	var turned := 0.0
	var flew := false
	for i in frames.size():
		var by: float = absf(frames[mini(i+1,frames.size()-1)][2]-frames[i][2])
		if by*fps>SPINNING:
			turned += by
			flew = flew or air[i]>0.0
			if i<frames.size()-1:
				continue
		if turned>TURNS*TAU and not flew:
			for k in range(from,i):
				spins[k] = true
		from = i+1
		turned = 0.0
		flew = false

# About to leave the ice, off it, or only just back.
func springing(i: int) -> bool:
	for flight in flights:
		if i>=flight.takeoff-4 and i<=flight.landing+6:
			return true
	return false

func frame_now() -> float:
	return clampf(clock*fps,0.0,float(frames.size()-1))

func strike(dt: float) -> void:
	var at := frame_now()
	var i := mini(int(at),frames.size()-2)
	var u := at-float(i)
	var a: Array = frames[i]
	var b: Array = frames[i+1]
	var pose := between(a,b,u)
	var place := Vector3(lerpf(a[0],b[0],u),0.0,lerpf(a[1],b[1],u))
	var yaw := lerp_angle(a[2],b[2],u)
	var up := lerpf(air[i],air[i+1],u)
	var ride := riding(i,yaw)
	var cut := last_frame<0.0 or absf(at-last_frame)>3.0
	last_frame = at
	var side := Vector3.ZERO
	if look==2:
		side = Vector3(cos(turn_now()),0,-sin(turn_now()))*APART   # across the picture, so neither stands nearer
	for made in [wire,real]:
		if made.visible:
			made.strike(pose,place+(side if made==real else -side),yaw,ride,grips[i] if u<.5 else grips[i+1],up,dt,cut)
			place_shadow(made,up)
	var lead = real if real.visible and look!=0 else wire
	# The rink lights the ice under main.skater, so the one who is not drawn goes along with her.
	main.skater.position = lead.position+Vector3(0,up,0)
	main.skater.rotation = Vector3(0,yaw,0)
	if ink != null and dt>0.0:
		if cut:
			# The light does not draw the way between two places she was put down at.
			for pen in ink.pens+ink.strands:
				ink.lift(pen)
			ink.place_was = main.skater.global_position
			ink.yaw_was = yaw
		draw_light(lead,dt,up,spins[i])

# The routine poses the body directly, so the normal skater update never lowers its shadow.
# Here we have blade heights from the recording, but no force readings.
func place_shadow(made, up: float) -> void:
	var shade_plane: MeshInstance3D = made.her.contact_shadow
	shade_plane.position.y = .022-made.her.position.y
	shade_plane.scale = Vector3.ONE*(1.0+up*.3)
	var surface: ShaderMaterial = shade_plane.material_override
	for i in 2:
		var blade: Vector3 = made.blades[i]
		var strength := 1.0-smoothstep(.0,.05,blade.y+made.her.position.y)
		surface.set_shader_parameter("left_blade" if i==0 else "right_blade",Vector3(blade.x,blade.z,strength))

static func between(a: Array, b: Array, u: float) -> Dictionary:
	var seg := {}
	for k in SEGS.size():
		seg[SEGS[k]] = aim(a,b,u,FIRST+k*3)
	var after := FIRST+SEGS.size()*3
	return {"pelvis":lerpf(a[3],b[3],u),"seg":seg,"pelvisRight":aim(a,b,u,after),"twist":lerpf(a[after+3],b[after+3],u)}

static func aim(a: Array, b: Array, u: float, at: int) -> Array:
	var way := Vector3(a[at],a[at+1],a[at+2]).lerp(Vector3(b[at],b[at+1],b[at+2]),u)
	way = way.normalized() if way.length()>.05 else Vector3(a[at],a[at+1],a[at+2]).normalized()
	return [way.x,way.y,way.z]

# How she is going over the ice, for the skirt.
func riding(i: int, yaw: float) -> Dictionary:
	var before: Array = frames[maxi(0,i-2)]
	var after: Array = frames[mini(frames.size()-1,i+3)]
	var span := float(mini(frames.size()-1,i+3)-maxi(0,i-2))/fps
	return {"vel":Vector3(after[0]-before[0],0,after[1]-before[1])/span,"heading":Vector3(-sin(yaw),0,-cos(yaw)),"side":0.0,"springing":springing(i)}

func draw_light(lead, dt: float, up: float, spinning: bool) -> void:
	ink.clock += dt
	for foot in 2:
		var p: Vector3 = lead.blade_world(foot)
		if p.y>.06 or up>CLEAR:
			ink.lift(ink.pens[foot])
			continue
		ink.cut(ink.pens[foot],Vector3(p.x,.02,p.z),ink.clock,foot,.85,.30)
	# Round a spin the light winds up as far as her hips and stops: what her arms do is what this is for.
	if not spinning:
		wound = false
	elif ink.spinning and ink.spin_high>WOUND:
		wound = true
	# In the air it winds round her once a turn, so the turns can be counted, and the landing sends a ring out.
	ink.follow({"jump":{"phase":ink.AIR if up>CLEAR else 0},"move":ink.SPIN if spinning and not wound else 0,"fallen":false,"vel":{"x":0,"y":0}})

# ── what is seen ────────────────────────────────────────────────────────────

func put_look(next: int, at_once: bool = false) -> void:
	look = next
	# A second Tab can arrive before the first reveal has finished.
	if look_tween != null:
		look_tween.kill()
		look_tween = null
	var bodies := [wire,real]
	for k in bodies.size():
		var made = bodies[k]
		var there := 1.0 if look==2 or look==k else 0.0
		var from: float = made.shown if made.visible else 0.0
		if at_once or is_equal_approx(from,there):
			made.appear(there)
			continue
		if look_tween == null:
			look_tween = create_tween().set_parallel().set_trans(Tween.TRANS_SINE)
		made.visible = true
		look_tween.tween_method(made.appear,from,there,.9)
	last_frame = -1.0

# The video camera's own two angles, in degrees: down, and round. Measured in every frame, or one for the clip.
func video_lens() -> Array:
	var lens: Dictionary = data.get("lens",{})
	var track: Array = lens.get("track",[])
	if track.size()!=frames.size():
		return [float(lens.get("down",9.0)),0.0]
	var at := frame_now()
	var i := mini(int(at),track.size()-2)
	return [lerpf(track[i][0],track[i+1][0],at-i),lerpf(track[i][1],track[i+1][1],at-i)]

func turn_now() -> float:
	return -deg_to_rad(video_lens()[1]) if video_eye else sin(lens_turn)*.55

# From where the video's camera stood, round her a little and back; or held exactly there.
func film(dt: float) -> void:
	var lens: Camera3D = main.camera
	var her: Vector3 = main.skater.position*Vector3(1,FOLLOWS,1)
	if look==2 and wire.visible and real.visible:
		her = (wire.position+real.position)*.5+Vector3(0,her.y,0)
	var turn := turn_now()
	var far := 5.2 if look==2 else 4.7
	var tilt: float = video_lens()[0] if video_eye else 7.0
	# Keep the blades above the timeline even in the single-skater view.
	var aim_at := her+Vector3(0,.98 if look==2 else .92,0)
	var back := Vector3(sin(turn)*cos(deg_to_rad(tilt)),sin(deg_to_rad(tilt)),cos(turn)*cos(deg_to_rad(tilt)))
	var ease := 1.0 if lens_new or video_eye else 1.0-exp(-dt*3.2)
	lens_new = false
	lens_aim = lens_aim.lerp(aim_at,ease)
	lens_at = lens_aim+back*far
	lens.global_position = lens_at
	lens.look_at(lens_aim,Vector3.UP)
	lens.fov = 34.0
	lens.cull_mask = 3
	main.arena.update_mirror(lens)

func _draw() -> void:
	if frames.is_empty():
		return
	Kit.fit(self)
	# Leave the skater clear. The sky and the reflected light can both pass behind the type.
	shade(0,.76,280,0.0)
	shade(858,0.0,950,0.85)
	shade(950,0.85,1080,0.98)
	Kit.text(self,Vector2(96,110),str(data.get("name","Skated from video")),50,Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,1280,true)
	Kit.text(self,Vector2(96,148),str(data.get("credit","")),20,Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,1280)
	if names.size()>1:
		Kit.text(self,Vector2(1424,86),"%02d / %02d" % [shelf_at+1,names.size()],20,Kit.GOLD,HORIZONTAL_ALIGNMENT_RIGHT,380)
		var first := clampi(shelf_at-1,0,maxi(0,names.size()-3))
		for k in range(first,mini(first+3,names.size())):
			var y := 124.0+35.0*(k-first)
			Kit.text(self,Vector2(1424,y),names[k],24,Kit.INK if k==shelf_at else Kit.MUTED,HORIZONTAL_ALIGNMENT_RIGHT,380)
			if k==shelf_at:
				draw_rect(Rect2(1820,y-20,4,24),Kit.ICE)
	var x := 96.0
	for k in LOOKS.size():
		var width := Kit.width_of(LOOKS[k],24)
		Kit.text(self,Vector2(x,198),LOOKS[k],24,Kit.ICE if k==look else Kit.INK)
		if k==look:
			draw_rect(Rect2(x,208,width,3),Kit.ICE)
		x += width+42.0
	draw_timeline()
	var toggle := "Pause" if playing else "Resume"
	if pad_hints:
		Kit.hints(self,Vector2(96,1007),[["dpad","Routine / frame" if names.size()>1 else "Frame"],["a",toggle],["lb","Restart"],["y","Look"],["x","Speed"],["view","Camera"],["b","Back"]])
	else:
		var keys := [["Space",toggle],["← →","Frame"],["R","Restart"],["Tab","Look"],["S","Speed"],["C","Camera"],["Esc","Back"]]
		if names.size()>1:
			keys.push_front(["↑ ↓","Routine"])
		Kit.hints(self,Vector2(96,1007),keys)

func shade(top: float, a: float, bottom: float, b: float) -> void:
	var c := Color(Kit.NIGHT,a)
	var d := Color(Kit.NIGHT,b)
	draw_polygon(PackedVector2Array([Vector2(0,top),Vector2(1920,top),Vector2(1920,bottom),Vector2(0,bottom)]),
		PackedColorArray([c,c,d,d]))

func draw_timeline() -> void:
	var at := frame_now()
	var bar := Rect2(96,962,1728,4)
	var dx := bar.size.x/float(frames.size()-1)
	var head := Vector2(bar.position.x+at*dx,bar.get_center().y)
	draw_rect(bar,Kit.LINE)
	draw_rect(Rect2(bar.position,Vector2(at*dx,bar.size.y)),Kit.ICE)
	for s in int(long())+1:
		draw_rect(Rect2(bar.position.x+dx*fps*s-1,957,2,14),Color(Kit.INK,.65))
	# Draw the measured height samples. A jump need not be symmetric around its highest frame.
	var stats := ""
	for flight in flights:
		var peak: float = air[flight.peak]
		var arc := PackedVector2Array()
		for i in range(flight.takeoff,flight.landing+1):
			arc.append(Vector2(bar.position.x+i*dx,956.0-24.0*air[i]/peak))
		draw_polyline(arc,Kit.GOLD,2.5,true)
		var apex := arc[flight.peak-flight.takeoff]
		draw_rect(Rect2(apex-Vector2(2,5),Vector2(4,10)),Kit.GOLD)
		if at>=flight.takeoff and at<=flight.landing:
			stats = "Air time  %.2f s     Peak  %d cm" % [float(flight.landing-flight.takeoff)/fps,roundi(peak*100.0)]
	draw_circle(head,9,Kit.NIGHT)
	draw_circle(head,6,Kit.INK)
	Kit.text(self,Vector2(96,916),"Frame %d of %d" % [roundi(at)+1,frames.size()],24,Kit.INK)
	if look!=1:
		for i in 2:
			var x := 362.0+142.0*i
			draw_circle(Vector2(x,908),6,Body.TINTS[i+1])
			Kit.text(self,Vector2(x+16,916),["Left arm","Right arm"][i],22,Kit.INK)
	Kit.text(self,Vector2(705,916),stats,22,Kit.GOLD,HORIZONTAL_ALIGNMENT_CENTER,510)
	var pace: String = ["1×","½×","¼×"][speed_at] if playing else "Paused"
	var readout := "%s      %.2f / %.2f s" % [pace,clock,long()]
	Kit.text(self,Vector2(1314,916),readout,22,Kit.INK,HORIZONTAL_ALIGNMENT_RIGHT,510)

# ── keys and pads ───────────────────────────────────────────────────────────

func _input(event: InputEvent) -> void:
	if frames.is_empty() or not event.is_pressed():
		return
	var used := true
	if event.is_action_pressed("ui_cancel"):
		cancelled.emit()
	elif pressed(event,[KEY_TAB],[JOY_BUTTON_Y]):
		toured = true
		put_look((look+1)%LOOKS.size())
	elif pressed(event,[KEY_SPACE,KEY_ENTER],[JOY_BUTTON_A]) and not event.is_echo():
		playing = not playing
	elif pressed(event,[KEY_S],[JOY_BUTTON_X]):
		speed_at = (speed_at+1)%SPEEDS.size()
	elif pressed(event,[KEY_R],[JOY_BUTTON_LEFT_SHOULDER]):
		restart()
	elif pressed(event,[KEY_C],[JOY_BUTTON_BACK]):
		video_eye = not video_eye
	elif event.is_action_pressed("ui_down"):
		choose(shelf_at+1)
	elif event.is_action_pressed("ui_up"):
		choose(shelf_at-1)
	elif event.is_action_pressed("ui_left",true):
		playing = false
		seek(maxf(0.0,roundf(frame_now())-1.0))
	elif event.is_action_pressed("ui_right",true):
		playing = false
		seek(roundf(frame_now())+1.0)
	else:
		used = event is InputEventKey or event is InputEventJoypadButton   # nothing falls through to the menu behind
	if used and is_inside_tree():
		if event is InputEventKey or event is InputEventJoypadButton:
			pad_hints = event is InputEventJoypadButton
		get_viewport().set_input_as_handled()

func pressed(event: InputEvent, keys: Array, buttons: Array) -> bool:
	if event is InputEventKey:
		return event.keycode in keys
	return event is InputEventJoypadButton and event.button_index in buttons
