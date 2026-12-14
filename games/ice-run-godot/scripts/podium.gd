extends Node3D
# The podium after a career result: the event's top three (the bridge's
# result.standings, game/rivals.ts), standing on three blocks at centre ice,
# each in their own model and costume (game/cast.ts via the catalog's
# story.cast[].look). You stand in your own character and costume. A rival
# without a model of their own yet wears the athlete's, in their costume.
# Presentation only: the places are the standings', nothing here scores.
const Skater = preload("res://scripts/skater.gd")
const GENERATED := "res://assets/generated/%s.glb"
const FALLBACK := "res://assets/generated/skater-athlete.glb"
# Gold in the middle, silver to its left as the camera sees it, bronze to its right.
const BLOCKS := [
	{"x": 0.0, "height": .46, "color": Color("d8b25a"), "label": "GOLD"},
	{"x": -1.05, "height": .32, "color": Color("c4ccd4"), "label": "SILVER"},
	{"x": 1.05, "height": .22, "color": Color("b98250"), "label": "BRONZE"},
]
const ARM_OUT := 14.0 # degrees from hanging straight down, as tools/render_cast.py poses them
var standing: Array[Node3D] = []
var places: Array = []
# game/podium.ts PODIUM_CLIPS: each place's clip, from the bridge's result.podium. The tracks
# themselves arrive baked (the bridge's motionTrack) and play over the standing pose.
var clips := {}
var celebration_motes: GPUParticles3D

func _mat(color: Color, metallic := 0.0, roughness := 0.4, emission := 0.0) -> StandardMaterial3D:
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

func _build_celebration_motes() -> void:
	var p := GPUParticles3D.new()
	p.amount = 64
	p.lifetime = 3.2
	p.emitting = false
	p.position = Vector3(0.0, 2.8, 0.0)
	p.visibility_aabb = AABB(Vector3(-3.2, -3.2, -2.0), Vector3(6.4, 4.2, 4.0))
	var proc := ParticleProcessMaterial.new()
	proc.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	proc.emission_box_extents = Vector3(2.2, 0.35, 0.9)
	proc.direction = Vector3(0.0, -1.0, 0.0)
	proc.spread = 28.0
	proc.initial_velocity_min = 0.25
	proc.initial_velocity_max = 0.65
	proc.gravity = Vector3(0.0, -0.35, 0.0)
	proc.scale_min = 0.65
	proc.scale_max = 1.25
	proc.color = Color(1.0, 0.89, 0.58, 0.88)
	p.process_material = proc
	var grad := Gradient.new()
	grad.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	grad.colors = PackedColorArray([Color(1.0, 0.95, 0.78, 0.95), Color(0.95, 0.82, 0.45, 0.55), Color(0.95, 0.82, 0.45, 0.0)])
	var tex := GradientTexture2D.new()
	tex.gradient = grad
	tex.width = 24
	tex.height = 24
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(0.5, 0.0)
	var quad := QuadMesh.new()
	quad.size = Vector2(0.028, 0.028)
	var mote_mat := StandardMaterial3D.new()
	mote_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mote_mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	mote_mat.billboard_keep_scale = true
	mote_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mote_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mote_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	mote_mat.albedo_texture = tex
	mote_mat.albedo_color = Color(1.0, 1.0, 1.0, 0.92)
	quad.material = mote_mat
	p.draw_pass_1 = quad
	add_child(p)
	celebration_motes = p

func _ready() -> void:
	var carpet := _mat(Color("152033"), 0.05, 0.86)
	var slate := _mat(Color("1c2636"), 0.28, 0.36)
	var pearl := _mat(Color("eef2f7"), 0.06, 0.28)
	var brass := _mat(Color("d8b25a"), 0.88, 0.22)
	var foliage := _mat(Color("174430"), 0.0, 0.74)

	# 1. Ceremonial stage carpet runner & brushed-gold edge trim flush at ice level.
	_box(Vector3(4.35, 0.028, 1.85), Vector3(0.0, -0.014, 0.0), carpet)
	_box(Vector3(4.42, 0.016, 0.045), Vector3(0.0, 0.004, 0.92), brass)
	_box(Vector3(4.42, 0.016, 0.045), Vector3(0.0, 0.004, -0.92), brass)
	_box(Vector3(0.045, 0.016, 1.88), Vector3(-2.19, 0.004, 0.0), brass)
	_box(Vector3(0.045, 0.016, 1.88), Vector3(2.19, 0.004, 0.0), brass)

	# 2. Architectural medal risers (standing surface heights preserved verbatim at b.height).
	for i in BLOCKS.size():
		var b: Dictionary = BLOCKS[i]
		var bh := float(b.height)
		var bx := float(b.x)
		var bcol: Color = b.color
		var metal := _mat(bcol, 0.82, 0.24)
		var led := _mat(bcol.lightened(0.22), 0.05, 0.2, 1.55)
		# Stepped dark-slate base plinth skirt.
		_box(Vector3(0.98, 0.05, 0.78), Vector3(bx, 0.025, 0.0), slate)
		# Satin pearl riser body.
		_box(Vector3(0.90, bh, 0.70), Vector3(bx, bh * 0.5, 0.0), pearl)
		# Brushed metallic top bevel band + recessed luminous halo stripe.
		_box(Vector3(0.93, 0.048, 0.73), Vector3(bx, bh - 0.028, 0.0), metal)
		_box(Vector3(0.915, 0.016, 0.715), Vector3(bx, bh - 0.062, 0.0), led)
		# Dark-slate front emblem plaque framing the place numeral & medal caption.
		var plaque_h := minf(bh * 0.62, 0.26)
		var plaque_y := bh * 0.44
		_box(Vector3(0.46, plaque_h, 0.018), Vector3(bx, plaque_y, 0.352), slate)
		_box(Vector3(0.48, 0.014, 0.022), Vector3(bx, plaque_y + plaque_h * 0.5, 0.352), metal)
		_box(Vector3(0.48, 0.014, 0.022), Vector3(bx, plaque_y - plaque_h * 0.5, 0.352), metal)
		var number := Label3D.new()
		number.text = str(i + 1)
		number.font_size = 96
		number.pixel_size = .0018
		number.modulate = bcol.lightened(0.25)
		number.position = Vector3(bx, plaque_y + 0.015, 0.365)
		add_child(number)
		if bh >= 0.30:
			var caption := Label3D.new()
			caption.text = str(b.label)
			caption.font_size = 34
			caption.pixel_size = .0014
			caption.modulate = Color("dce6f0")
			caption.position = Vector3(bx, plaque_y - plaque_h * 0.32, 0.365)
			add_child(caption)

	# 3. Flanking ceremonial floral stanchions framing the medalists.
	var bloom_cols := [Color("f5e9dc"), Color("e8b954"), Color("e45a78"), Color("fff5ea")]
	for sgn: float in [-1.0, 1.0]:
		var st := Node3D.new()
		st.position = Vector3(sgn * 1.88, 0.0, -0.06)
		add_child(st)
		_cyl(0.20, 0.04, Vector3(0.0, 0.02, 0.0), brass, st)
		_cyl(0.14, 0.42, Vector3(0.0, 0.23, 0.0), slate, st)
		_cyl(0.18, 0.035, Vector3(0.0, 0.455, 0.0), brass, st)
		for k in 7:
			var ang := TAU * float(k) / 7.0
			var r_off := 0.085 if k > 0 else 0.0
			var y_off := 0.56 + (0.04 if k == 0 else float(k % 2) * 0.02)
			_sphere(0.042, Vector3(cos(ang) * r_off, y_off, sin(ang) * r_off), _mat(bloom_cols[k % bloom_cols.size()], 0.0, 0.55), st)
			if k > 0:
				_sphere(0.036, Vector3(cos(ang + 0.4) * 0.11, 0.51, sin(ang + 0.4) * 0.11), foliage, st)

	# 4. Ceremonial hero three-point lighting & subtle celebratory champagne-gold shimmer motes.
	var hero_spot := SpotLight3D.new()
	hero_spot.position = Vector3(0.0, 3.8, 2.4)
	hero_spot.spot_range = 9.0
	hero_spot.spot_angle = 38.0
	hero_spot.light_color = Color("fff6e8")
	hero_spot.light_energy = 4.6
	hero_spot.shadow_enabled = false
	add_child(hero_spot)
	hero_spot.look_at_from_position(hero_spot.position, Vector3(0.0, 1.2, 0.0), Vector3.UP)
	for sgn: float in [-1.0, 1.0]:
		var rim := OmniLight3D.new()
		rim.position = Vector3(sgn * 2.1, 2.1, -1.1)
		rim.omni_range = 6.0
		rim.light_color = Color("ffe0a8") if sgn > 0.0 else Color("a8dcff")
		rim.light_energy = 1.65
		rim.shadow_enabled = false
		add_child(rim)
	_build_celebration_motes()
	visible = false

# Builds the podium for `rows` (place, name, you), best first. `looks` maps a
# rival's name to its look; `you` is the player's model path and costume.
# Returns how many skaters stand on it.
func present(rows: Array, looks: Dictionary, you_model: String, you_costume: Dictionary) -> int:
	clear()
	for row in rows:
		if int(row.place) > 3:
			continue
		var i := int(row.place)-1
		var b: Dictionary = BLOCKS[i]
		var s := Skater.new()
		var costume: Dictionary = you_costume
		if bool(row.get("you",false)):
			s.model_path = you_model
		else:
			var look: Dictionary = looks.get(str(row.name),{})
			var model = look.get("model")
			s.model_path = GENERATED % model if model != null and ResourceLoader.exists(GENERATED % model) else FALLBACK
			costume = look.get("costume",{})
		add_child(s)
		s.effects_active = false
		s.apply_skin(costume)
		s.position = Vector3(b.x,b.height,0)
		# A skater faces -Z (scripts/skater.gd); the camera stands on +Z. Turned a little toward the middle.
		s.rotation.y = PI-b.x*.12
		lower_arms(s)
		standing.append(s)
		places.append({"place":int(row.place),"name":str(row.name),"you":bool(row.get("you",false)),"model":s.model_path})
	visible = not standing.is_empty()
	if celebration_motes != null:
		celebration_motes.emitting = visible
	return standing.size()

# The clips `rows` (result.podium: place, clip) ask for, each once: the ids to request.
func wanted(rows: Array) -> Array:
	clips.clear()
	for r in rows:
		clips[int(r.place)] = str(r.get("clip",""))
	var ids: Array = []
	for c in clips.values():
		if not str(c).is_empty() and not ids.has(c): ids.append(c)
	return ids

# A baked track arrived: every place that asked for it plays it.
func play_track(track: Dictionary) -> void:
	for i in standing.size():
		if str(clips.get(int(places[i].place),"")) == str(track.get("id","")):
			standing[i].play_track(track)

func clear() -> void:
	for s in standing:
		s.queue_free()
	standing.clear()
	places.clear()
	if celebration_motes != null:
		celebration_motes.emitting = false
	visible = false

# The rest pose holds the arms out; this lets them hang, a little away from the body.
func lower_arms(s: Node3D) -> void:
	var sk: Skeleton3D = s.skeleton
	if sk == null:
		return
	for side in ["L","R"]:
		var arm := sk.find_bone("Arm"+side)
		var forearm := sk.find_bone("Forearm"+side)
		if arm < 0 or forearm < 0:
			continue
		var from := sk.get_bone_global_rest(arm)
		var along := (sk.get_bone_global_rest(forearm).origin-from.origin).normalized()
		var out := signf(along.x) if absf(along.x) > .01 else (1.0 if side == "L" else -1.0)
		var a := deg_to_rad(ARM_OUT)
		var want := Vector3(out*sin(a),-cos(a),.04).normalized()
		var turn := Quaternion(along,want)
		var parent := sk.get_bone_parent(arm)
		var parent_rest := sk.get_bone_global_rest(parent) if parent >= 0 else Transform3D.IDENTITY
		var global_rot := Basis(turn)*from.basis
		var local := parent_rest.basis.inverse()*global_rot
		sk.set_bone_pose_rotation(arm,local.get_rotation_quaternion())
