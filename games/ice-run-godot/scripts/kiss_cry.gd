extends Node3D
# The kiss-and-cry after a career program (game/kisscry.ts): the skater and her
# coach Mara Ellison (game/story.ts COACH) on the bench in front of the board,
# waiting for the marks, then their reaction, then a wave, before the podium.
# Each clip of result.kissAndCry.sequence (and coachSequence) arrives baked
# (motionTrack) and plays for its seconds; `finished` turns true when the last
# one has. Presentation only.
const Skater = preload("res://scripts/skater.gd")
const COACH_MODEL := "res://assets/generated/coach-mara.glb"
# Facing +Z toward the camera, the skater's left is +X (ceremony.ts kc.listen: "coach on her left").
const SKATER_X := -.32
const COACH_X := .34
# Hair tint only; Mara's Coach jacket and Trouser wool are not costume slots, so she stays in rink attire.
const COACH_SKIN := {"hair": "4a3528"}
var skater: Node3D
var coach: Node3D
var sequence: Array = []
var coach_sequence: Array = []
var tracks := {}
var clock := 0.0
var playing := -1
var coach_playing := -1
var total := 0.0
var running := false
var finished := false
var track_wait := 0.0
const TRACK_WAIT_LIMIT := 2.0

# Read the wait from the authored sequence, so marks and reactions share one clock.
func marks_at() -> float:
	var wait := 0.0
	for clip in sequence:
		if str(clip.get("clip", "")) != "kc.wait":
			break
		wait += maxf(0.0, float(clip.get("seconds", 0.0)))
	return wait

# A quiet two-shot leaves the lower third clear for marks. Never targets the hidden rink actor.
func frame_camera(camera: Camera3D) -> Vector3:
	var u := smoothstep(0.0, maxf(total, .001), clock)
	var focus := to_global(Vector3(0.0, .95, 0.0))
	camera.global_position = to_global(Vector3(lerpf(.28, .08, u), 1.38, lerpf(4.6, 4.15, u)))
	camera.fov = 36.0
	camera.look_at(focus, Vector3.UP)
	return focus

func _mat(color: Color, metallic := 0.0, roughness := 0.5, emission := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = roughness
	if emission > 0.0:
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = emission
	return m

func _box(size_v: Vector3, pos: Vector3, material: Material, parent: Node3D = self) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size_v
	n.mesh = b
	n.material_override = material
	n.position = pos
	parent.add_child(n)
	return n

func _cyl(rad: float, h: float, pos: Vector3, material: Material, parent: Node3D = self) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = rad
	c.bottom_radius = rad
	c.height = h
	c.radial_segments = 18
	n.mesh = c
	n.material_override = material
	n.position = pos
	parent.add_child(n)
	return n

func _sphere(rad: float, pos: Vector3, material: Material, parent: Node3D = self) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = rad
	s.height = rad * 2.0
	s.radial_segments = 12
	s.rings = 8
	n.mesh = s
	n.material_override = material
	n.position = pos
	parent.add_child(n)
	return n

func _ready() -> void:
	var carpet := _mat(Color("162030"), 0.04, 0.88)
	var velvet := _mat(Color("1d2a3f"), 0.05, 0.78)
	var velvet_dark := _mat(Color("141d2c"), 0.06, 0.82)
	var navy_wall := _mat(Color("223352"), 0.08, 0.46)
	var slate := _mat(Color("1a222f"), 0.25, 0.42)
	var brass := _mat(Color("cfb072"), 0.86, 0.24)
	var glass_pylon := _mat(Color("9ad8ff"), 0.12, 0.18, 1.35)
	var warm_rail := _mat(Color("ffe2b2"), 0.05, 0.25, 1.65)
	var screen_glow := _mat(Color("66d4f2"), 0.05, 0.20, 1.45)
	var foliage := _mat(Color("184632"), 0.0, 0.72)

	# 1. Ceremonial carpeted dais flush under feet (top at y = 0.0 so seated height is untouched).
	_box(Vector3(3.6, 0.03, 1.7), Vector3(0.0, -0.015, -0.15), carpet)
	_box(Vector3(3.66, 0.016, 0.04), Vector3(0.0, 0.004, 0.70), brass)
	_box(Vector3(3.66, 0.016, 0.04), Vector3(0.0, 0.004, -1.00), brass)
	_box(Vector3(0.04, 0.016, 1.72), Vector3(-1.81, 0.004, -0.15), brass)
	_box(Vector3(0.04, 0.016, 1.72), Vector3(1.81, 0.004, -0.15), brass)

	# 2. Plush tufted velvet championship bench (seat top stays at y = 0.42, z = -0.14).
	_box(Vector3(1.74, 0.14, 0.52), Vector3(0.0, 0.35, -0.14), velvet)
	_box(Vector3(1.70, 0.06, 0.48), Vector3(0.0, 0.25, -0.14), velvet_dark)
	_box(Vector3(1.66, 0.03, 0.44), Vector3(0.0, 0.21, -0.14), brass)
	_box(Vector3(1.52, 0.025, 0.04), Vector3(0.0, 0.05, 0.07), warm_rail)
	# Sculpted velvet backrest with vertical channel tufts & brushed-brass top rail.
	_box(Vector3(1.78, 0.54, 0.12), Vector3(0.0, 0.65, -0.42), velvet)
	_box(Vector3(1.80, 0.035, 0.14), Vector3(0.0, 0.935, -0.42), brass)
	for tuft in 5:
		var tx := (float(tuft) - 2.0) * 0.32
		_box(Vector3(0.018, 0.46, 0.02), Vector3(tx, 0.65, -0.355), velvet_dark)
	# Twin padded armrests and tapered brass bench legs.
	for sgn: float in [-1.0, 1.0]:
		_box(Vector3(0.14, 0.42, 0.56), Vector3(sgn * 0.93, 0.44, -0.16), velvet)
		_box(Vector3(0.16, 0.03, 0.58), Vector3(sgn * 0.93, 0.66, -0.16), brass)
		_cyl(0.026, 0.22, Vector3(sgn * 0.80, 0.11, 0.06), brass)
		_cyl(0.026, 0.22, Vector3(sgn * 0.80, 0.11, -0.34), brass)

	# 3. Championship sponsor backdrop with champagne-gold frame, horizontal louvers & illuminated ice pylons.
	_box(Vector3(3.32, 1.92, 0.07), Vector3(0.0, 0.96, -0.78), navy_wall)
	_box(Vector3(3.42, 0.06, 0.11), Vector3(0.0, 1.94, -0.77), brass)
	_box(Vector3(3.42, 0.06, 0.11), Vector3(0.0, 0.03, -0.77), brass)
	for rib in 4:
		var ry := 0.34 + float(rib) * 0.34
		_box(Vector3(3.16, 0.014, 0.02), Vector3(0.0, ry, -0.735), slate)
	for sgn: float in [-1.0, 1.0]:
		_box(Vector3(0.14, 1.96, 0.14), Vector3(sgn * 1.72, 0.98, -0.76), slate)
		_box(Vector3(0.045, 1.82, 0.045), Vector3(sgn * 1.67, 0.98, -0.69), glass_pylon)
		_box(Vector3(0.18, 0.05, 0.18), Vector3(sgn * 1.72, 1.98, -0.76), brass)
	var title := Label3D.new()
	title.text = "KISS & CRY"
	title.font_size = 124
	title.pixel_size = .0025
	title.modulate = Color("f2f5fa")
	title.position = Vector3(0.0, 1.56, -0.735)
	add_child(title)
	var subtitle := Label3D.new()
	subtitle.text = "EDGEWORK  ·  CHAMPIONSHIP"
	subtitle.font_size = 54
	subtitle.pixel_size = .0022
	subtitle.modulate = Color("d9bc84")
	subtitle.position = Vector3(0.0, 1.32, -0.735)
	add_child(subtitle)

	# 4. Left acrylic plinth: championship floral bouquet & skater's tissue box (classic Kiss & Cry detail).
	var bouquet_root := Node3D.new()
	bouquet_root.position = Vector3(-1.32, 0.0, -0.10)
	add_child(bouquet_root)
	_cyl(0.20, 0.56, Vector3(0.0, 0.28, 0.0), slate, bouquet_root)
	_cyl(0.215, 0.03, Vector3(0.0, 0.565, 0.0), brass, bouquet_root)
	_cyl(0.215, 0.03, Vector3(0.0, 0.015, 0.0), brass, bouquet_root)
	_cyl(0.085, 0.18, Vector3(-0.04, 0.67, -0.02), brass, bouquet_root)
	var bloom_cols := [Color("e65678"), Color("f5e9dc"), Color("e8b954"), Color("d94c6c"), Color("fff4ea")]
	for b in 9:
		var ang := TAU * float(b) / 9.0
		var r_off := 0.095 if b > 0 else 0.0
		var y_off := 0.80 + (0.045 if b == 0 else (float(b % 3) * 0.02))
		_sphere(0.044, Vector3(-0.04 + cos(ang) * r_off, y_off, -0.02 + sin(ang) * r_off), _mat(bloom_cols[b % bloom_cols.size()], 0.0, 0.55), bouquet_root)
		if b > 0:
			_sphere(0.038, Vector3(-0.04 + cos(ang + 0.35) * (r_off * 1.15), 0.74, -0.02 + sin(ang + 0.35) * (r_off * 1.15)), foliage, bouquet_root)
	# Compact plush-trimmed tissue box resting beside the vase.
	_box(Vector3(0.14, 0.08, 0.11), Vector3(0.09, 0.62, 0.07), velvet, bouquet_root)
	_box(Vector3(0.145, 0.015, 0.115), Vector3(0.09, 0.665, 0.07), brass, bouquet_root)

	# 5. Right angled live-scores broadcast monitor stand.
	var mon_root := Node3D.new()
	mon_root.position = Vector3(1.32, 0.0, 0.02)
	mon_root.rotation.y = -0.45
	add_child(mon_root)
	_cyl(0.18, 0.04, Vector3(0.0, 0.02, 0.0), brass, mon_root)
	_cyl(0.03, 0.72, Vector3(0.0, 0.38, 0.0), slate, mon_root)
	var panel := Node3D.new()
	panel.position = Vector3(0.0, 0.78, 0.02)
	panel.rotation.x = -0.26
	mon_root.add_child(panel)
	_box(Vector3(0.54, 0.34, 0.035), Vector3.ZERO, slate, panel)
	_box(Vector3(0.56, 0.02, 0.04), Vector3(0.0, 0.175, 0.0), brass, panel)
	_box(Vector3(0.48, 0.28, 0.008), Vector3(0.0, 0.0, 0.018), screen_glow, panel)
	var live_lbl := Label3D.new()
	live_lbl.text = "LIVE SCORES"
	live_lbl.font_size = 42
	live_lbl.pixel_size = .0016
	live_lbl.modulate = Color("0a1824")
	live_lbl.position = Vector3(0.0, 0.0, 0.026)
	panel.add_child(live_lbl)

	# 6. Warm three-point broadcast lighting rig so skater & coach sparkle on camera.
	for side: float in [-1.0, 1.0]:
		var key := SpotLight3D.new()
		key.position = Vector3(side * 1.55, 2.55, 1.65)
		key.spot_range = 6.5
		key.spot_angle = 36.0
		key.light_color = Color("fff3e0") if side < 0.0 else Color("eef6ff")
		key.light_energy = 3.6 if side < 0.0 else 2.6
		key.shadow_enabled = false
		add_child(key)
		key.look_at_from_position(key.position, Vector3(0.0, 0.85, -0.15), Vector3.UP)
	var back_rim := OmniLight3D.new()
	back_rim.position = Vector3(0.0, 1.75, -0.58)
	back_rim.omni_range = 4.2
	back_rim.light_color = Color("a6dcff")
	back_rim.light_energy = 1.45
	back_rim.shadow_enabled = false
	add_child(back_rim)

	visible = false

# Seats the skater (`model`, `costume`) and coach Mara, and starts the sequence. Returns the clip ids to bake.
func present(model: String, costume: Dictionary, kc: Dictionary) -> Array:
	clear()
	var seq_val = kc.get("sequence",[])
	sequence = seq_val if seq_val is Array else []
	var coach_val = kc.get("coachSequence",[])
	coach_sequence = coach_val if coach_val is Array else []
	total = 0.0
	for x in sequence: total += float(x.seconds)
	skater = Skater.new()
	skater.model_path = model
	add_child(skater)
	skater.effects_active = false
	skater.apply_skin(costume)
	var has_coach := ResourceLoader.exists(COACH_MODEL)
	skater.position = Vector3(SKATER_X if has_coach else 0.0, 0.0, 0.0)
	skater.rotation.y = PI + (.06 if has_coach else 0.0)
	if has_coach:
		coach = Skater.new()
		coach.model_path = COACH_MODEL
		add_child(coach)
		coach.effects_active = false
		coach.apply_skin(COACH_SKIN)
		coach.position = Vector3(COACH_X, 0.0, 0.0)
		coach.rotation.y = PI - .14
	visible = true
	running = true
	var ids: Array = []
	for x in sequence:
		if not ids.has(str(x.clip)): ids.append(str(x.clip))
	if coach:
		for x in coach_sequence:
			if not ids.has(str(x.clip)): ids.append(str(x.clip))
	return ids

func play_track(track: Dictionary) -> void:
	# Every baked clip reaches here, the podium's too (main.gd routes motionTrack to both), so keep
	# only this sequence's own, and only while it runs: a cleared bench must stay empty.
	var id := str(track.get("id",""))
	var wanted := sequence.any(func(x): return str(x.clip) == id) or (coach != null and coach_sequence.any(func(x): return str(x.clip) == id))
	if not running or not wanted:
		return
	# A clip that was due before its track arrived starts as soon as _process sees it.
	tracks[id] = track

func _process(dt: float) -> void:
	if not running:
		return
	# Start poses and marks together once the baked clips arrive. A missing reply must not trap
	# the player at the bench: after this short grace period, the presentation still completes.
	if clock == 0.0 and track_wait < TRACK_WAIT_LIMIT:
		var tracks_ready := sequence.all(func(x): return tracks.has(str(x.clip)))
		if coach != null:
			tracks_ready = tracks_ready and coach_sequence.all(func(x): return tracks.has(str(x.clip)))
		if not tracks_ready:
			track_wait += maxf(0.0, dt)
			return
	clock += dt
	var at := 0.0
	var active := false
	for i in sequence.size():
		at += float(sequence[i].seconds)
		if clock < at:
			if i != playing and tracks.has(str(sequence[i].clip)):
				playing = i
				skater.play_track(tracks[str(sequence[i].clip)])
			active = true
			break
	if coach and not coach_sequence.is_empty():
		var coach_at := 0.0
		for i in coach_sequence.size():
			coach_at += float(coach_sequence[i].seconds)
			if clock < coach_at:
				if i != coach_playing and tracks.has(str(coach_sequence[i].clip)):
					coach_playing = i
					coach.play_track(tracks[str(coach_sequence[i].clip)])
				break
	if active:
		return
	running = false
	finished = true

func clear() -> void:
	if skater:
		skater.queue_free()
		skater = null
	if coach:
		coach.queue_free()
		coach = null
	sequence = []
	coach_sequence = []
	tracks.clear()
	clock = 0.0
	track_wait = 0.0
	playing = -1
	coach_playing = -1
	running = false
	finished = false
	visible = false
