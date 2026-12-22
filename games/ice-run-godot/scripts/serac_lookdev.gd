extends Node3D
# The Serac Descent — Phase 0 five-act shader look-dev showcase (zero sim/ dependency).
# Stages vertical fluted glacier ice curtains (glacier_serac.gdshader) framed against dark
# granite cliffs (rock.gdshader), pillowy snowbanks (snow.gdshader), glossy glacial ice
# (ice.gdshader), crevasse mist (crevasse_mist.gdshader), and calving plumes (calving_plume.gdshader)
# under each act's §4 Color Script.

const ACTS := [
	{
		"name": "Act I - Alpenglow Cornice",
		"sky_horizon": Color("f0bc8f"), "sky_zenith": Color("1b355c"),
		"key_col": Color("ffd8ae"), "key_energy": 2.4, "key_rot": Vector3(-11.0, -18.0, 0.0),
		"shallow": Color("a6e6f5"), "deep": Color("214e74"), "sss": 0.90,
		"ice_tint": Color("dce9f5"), "fog_col": Color("d6bca8"), "fog_dens": 0.007,
		"mist_on": true, "mist_dens": 0.28, "plume_progress": 0.0, "beam_on": true, "beam_col": Color("ffe0ba"),
	},
	{
		"name": "Act II - Blue Serac Slalom",
		"sky_horizon": Color("f4dec2"), "sky_zenith": Color("29547d"),
		"key_col": Color("fff1dc"), "key_energy": 2.3, "key_rot": Vector3(-15.0, -8.0, 0.0),
		"shallow": Color("44d4ec"), "deep": Color("0a3554"), "sss": 1.15,
		"ice_tint": Color("325c78"), "fog_col": Color("a8cce0"), "fog_dens": 0.009,
		"mist_on": true, "mist_dens": 0.36, "plume_progress": 0.0, "beam_on": true, "beam_col": Color("b8ecff"),
	},
	{
		"name": "Act III - Crevasse Cathedrals",
		"sky_horizon": Color("4a78a8"), "sky_zenith": Color("071326"),
		"key_col": Color("d8eeff"), "key_energy": 1.9, "key_rot": Vector3(-28.0, -32.0, 0.0),
		"shallow": Color("34c6f5"), "deep": Color("051c3a"), "sss": 1.18,
		"ice_tint": Color("264c6e"), "fog_col": Color("0c2344"), "fog_dens": 0.013,
		"mist_on": true, "mist_dens": 0.58, "plume_progress": 0.0, "beam_on": true, "beam_col": Color("aee4ff"),
	},
	{
		"name": "Act IV - Mirror Melt-Shelf",
		"sky_horizon": Color("e6a66e"), "sky_zenith": Color("1a2e4c"),
		"key_col": Color("ffca8c"), "key_energy": 2.5, "key_rot": Vector3(-7.0, -14.0, 0.0),
		"shallow": Color("ffd8a6"), "deep": Color("1a4466"), "sss": 0.78,
		"ice_tint": Color("18344c"), "fog_col": Color("c49b7c"), "fog_dens": 0.006,
		"mist_on": false, "mist_dens": 0.0, "plume_progress": 0.0, "beam_on": false, "beam_col": Color("ffd8a6"),
	},
	{
		"name": "Act V - Calving Gate & Fjord Basin",
		"sky_horizon": Color("32567c"), "sky_zenith": Color("060d1c"),
		"key_col": Color("9fd8ff"), "key_energy": 1.5, "key_rot": Vector3(-16.0, -110.0, 0.0),
		"shallow": Color("46daf4"), "deep": Color("0a263e"), "sss": 1.0,
		"ice_tint": Color("1c3d58"), "fog_col": Color("244460"), "fog_dens": 0.010,
		"mist_on": true, "mist_dens": 0.45, "plume_progress": 0.48, "beam_on": true, "beam_col": Color("6ef0d2"),
	},
]

var initial_act := 1
var serac_mat: ShaderMaterial
var mist_mat: ShaderMaterial
var plume_mat: ShaderMaterial
var ice_mat: ShaderMaterial
var beam_mat: ShaderMaterial
var rock_mat: ShaderMaterial
var snow_mat: ShaderMaterial
var sky_mat: ProceduralSkyMaterial
var env: Environment
var key_light: DirectionalLight3D
var mist_group: Node3D
var plume_mesh: MeshInstance3D
var beam_group: Node3D
var cam: Camera3D

func _ready() -> void:
	_build_environment()
	_build_materials()
	_build_stage()
	apply_act(initial_act)

func _build_environment() -> void:
	sky_mat = ProceduralSkyMaterial.new()
	var sky := Sky.new()
	sky.sky_material = sky_mat
	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.fog_enabled = true
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	key_light = DirectionalLight3D.new()
	key_light.shadow_enabled = true
	add_child(key_light)

	cam = Camera3D.new()
	cam.fov = 52.0
	cam.position = Vector3(0.0, 2.6, 16.0)
	cam.look_at_from_position(cam.position, Vector3(0.0, 5.4, -26.0))
	add_child(cam)

func _build_materials() -> void:
	serac_mat = ShaderMaterial.new()
	serac_mat.shader = load("res://shaders/glacier_serac.gdshader")
	mist_mat = ShaderMaterial.new()
	mist_mat.shader = load("res://shaders/crevasse_mist.gdshader")
	plume_mat = ShaderMaterial.new()
	plume_mat.shader = load("res://shaders/calving_plume.gdshader")
	ice_mat = ShaderMaterial.new()
	ice_mat.shader = load("res://shaders/ice.gdshader")
	beam_mat = ShaderMaterial.new()
	beam_mat.shader = load("res://shaders/volumetric_beam.gdshader")
	rock_mat = ShaderMaterial.new()
	rock_mat.shader = load("res://shaders/rock.gdshader")
	snow_mat = ShaderMaterial.new()
	snow_mat.shader = load("res://shaders/snow.gdshader")
	snow_mat.set_shader_parameter("earth_shows", 0.0)

func _add_cyl(pos: Vector3, bot_r: float, top_r: float, height: float, sides: int, mat: Material, rot: Vector3 = Vector3.ZERO) -> void:
	var n := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.bottom_radius = bot_r
	c.top_radius = top_r
	c.height = height
	c.radial_segments = sides
	c.rings = 1
	n.mesh = c
	n.material_override = mat
	n.position = pos
	n.rotation = rot
	add_child(n)

func _add_pillow(pos: Vector3, scale_v: Vector3) -> void:
	var n := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = 1.0
	s.height = 1.4
	s.radial_segments = 16
	s.rings = 8
	n.mesh = s
	n.material_override = snow_mat
	n.position = pos
	n.scale = scale_v
	add_child(n)

func _build_stage() -> void:
	# Deep abyssal indigo floor beneath the gorge so mist glows over true dark depth.
	var abyss := MeshInstance3D.new()
	var abyss_mesh := PlaneMesh.new()
	abyss_mesh.size = Vector2(240.0, 280.0)
	abyss.mesh = abyss_mesh
	var abyss_mat := StandardMaterial3D.new()
	abyss_mat.albedo_color = Color("040e1f")
	abyss_mat.roughness = 0.96
	abyss.material_override = abyss_mat
	abyss.position = Vector3(0.0, -18.0, -32.0)
	add_child(abyss)

	# Narrow glossy dark-ice canyon floor ribbon catching warm sky light from the far gap.
	var deck := MeshInstance3D.new()
	var deck_mesh := PlaneMesh.new()
	deck_mesh.size = Vector2(11.0, 110.0)
	deck.mesh = deck_mesh
	deck.material_override = ice_mat
	deck.position = Vector3(0.0, 0.0, -24.0)
	add_child(deck)

	# Dark charcoal-slate rock canyon cliffs framing the glowing aqua ice curtains (pulled inward ±14–16.5 m).
	var cliffs := [
		[Vector3(-14.2, 10.0, -8.0), 8.2, 5.6, 58.0, 9, Vector3(0.03, 0.4, -0.06)],
		[Vector3(14.6, 11.0, -12.0), 8.6, 6.0, 62.0, 8, Vector3(-0.02, -0.5, 0.05)],
		[Vector3(-15.5, 14.0, -34.0), 9.6, 6.6, 72.0, 9, Vector3(0.02, 0.2, -0.05)],
		[Vector3(15.4, 15.0, -38.0), 9.4, 6.4, 70.0, 9, Vector3(-0.03, -0.3, 0.06)],
		[Vector3(-16.5, 16.0, -64.0), 10.8, 7.2, 78.0, 8, Vector3(0.01, 0.7, -0.04)],
		[Vector3(16.5, 16.0, -66.0), 10.8, 7.2, 78.0, 8, Vector3(-0.01, -0.6, 0.04)],
	]
	for cf in cliffs:
		_add_cyl(cf[0], float(cf[1]), float(cf[2]), float(cf[3]), int(cf[4]), rock_mat, cf[5])

	# Towering vertical fluted frozen-waterfall ice curtains lining both canyon walls.
	for i in 12:
		var z := 4.0 - float(i) * 5.8
		var jitter := sin(float(i) * 2.13) * 1.4
		for side in [-1.0, 1.0]:
			var s := float(side)
			var h := 19.0 + float((i * 7 + (0 if s < 0.0 else 3)) % 11) * 1.6
			var x := s * (9.2 + jitter * s * 0.5 + float(i % 3) * 0.9)
			var r_bot := 2.6 + float(i % 3) * 0.75
			var r_top := 1.4 + float((i + 1) % 3) * 0.65
			_add_cyl(Vector3(x, h * 0.36 - 4.0, z), r_bot, r_top, h, 10, serac_mat, Vector3(0.02 * s, float(i) * 0.4, -0.04 * s))
			# Hanging icicle organ-pipe buttress with razor-tapered tip (r_bot = 0.02).
			var ih := h * 0.62
			_add_cyl(Vector3(x - s * 1.75, ih * 0.55 + 1.5, z + 1.4), 0.02, 1.55, ih, 8, serac_mat)

	# Pillowy rounded snowbanks curving organically along both sides of the ice ribbon.
	for i in 14:
		var z := 8.0 - float(i) * 5.2
		var wobble := cos(float(i) * 1.65) * 0.65
		for side in [-1.0, 1.0]:
			var s := float(side)
			_add_pillow(Vector3(s * (6.2 + wobble * s), 0.28 + float(i % 2) * 0.14, z), Vector3(2.8, 0.9 + float(i % 3) * 0.2, 3.8))

	# Granite erratics grounded along the snowbank shoulders.
	for p in [Vector3(-4.8, 0.35, -3.5), Vector3(5.0, 0.42, -20.0)]:
		var r := MeshInstance3D.new()
		var sph := SphereMesh.new()
		sph.radius = 0.9
		sph.height = 1.4
		r.mesh = sph
		r.material_override = rock_mat
		r.position = p
		add_child(r)

	# Soft translucent frost mist pooling where ice curtains meet the canyon floor (max 3 layers).
	mist_group = Node3D.new()
	for h in [0.65, -3.2, -10.0]:
		var card := MeshInstance3D.new()
		var quad := PlaneMesh.new()
		quad.size = Vector2(54.0, 106.0)
		card.mesh = quad
		card.material_override = mist_mat
		card.position = Vector3(0.0, h, -28.0)
		mist_group.add_child(card)
	add_child(mist_group)

	# Calving avalanche veil descending across the right canyon wall.
	plume_mesh = MeshInstance3D.new()
	var pq := QuadMesh.new()
	pq.size = Vector2(14.0, 32.0)
	plume_mesh.mesh = pq
	plume_mesh.material_override = plume_mat
	plume_mesh.position = Vector3(5.6, 15.0, -24.0)
	plume_mesh.rotation.y = -0.35
	add_child(plume_mesh)

	# Diagonal sun shafts cutting through the narrow far canyon pass (max 2 overlapping).
	beam_group = Node3D.new()
	for x in [-2.4, 2.2]:
		var b := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 1.6
		cyl.bottom_radius = 4.6
		cyl.height = 46.0
		b.mesh = cyl
		b.material_override = beam_mat
		b.position = Vector3(x, 14.0, -28.0)
		b.rotation = Vector3(0.0, 0.0, -0.32)
		beam_group.add_child(b)
	add_child(beam_group)

func apply_act(idx: int) -> void:
	var a: Dictionary = ACTS[clampi(idx, 0, ACTS.size() - 1)]
	sky_mat.sky_horizon_color = a["sky_horizon"]
	sky_mat.sky_top_color = a["sky_zenith"]
	sky_mat.ground_horizon_color = a["fog_col"]
	key_light.light_color = a["key_col"]
	key_light.light_energy = float(a["key_energy"])
	key_light.rotation_degrees = a["key_rot"]
	env.fog_light_color = a["fog_col"]
	env.fog_density = float(a["fog_dens"])

	var sun_fwd := -key_light.global_basis.z if is_inside_tree() else Vector3(0.45, 0.35, -0.82)
	serac_mat.set_shader_parameter("shallow_ice", a["shallow"])
	serac_mat.set_shader_parameter("deep_ice", a["deep"])
	serac_mat.set_shader_parameter("sss_strength", float(a["sss"]))
	serac_mat.set_shader_parameter("sun_dir", -sun_fwd)

	ice_mat.set_shader_parameter("sheet_tint", a["ice_tint"])
	ice_mat.set_shader_parameter("outdoor_mode", 1.0)
	ice_mat.set_shader_parameter("river_mode", 1.0)
	ice_mat.set_shader_parameter("tarn_mode", 1.0 if idx == 3 else 0.0)
	ice_mat.set_shader_parameter("fjord_mode", 1.0 if idx == 4 else 0.0)
	ice_mat.set_shader_parameter("sky_tint", a["sky_horizon"])
	ice_mat.set_shader_parameter("tracing_strength", 0.0)

	mist_group.visible = bool(a["mist_on"])
	mist_mat.set_shader_parameter("mist_lit", a["shallow"])
	mist_mat.set_shader_parameter("density", float(a["mist_dens"]))

	var pp := float(a["plume_progress"])
	plume_mesh.visible = pp > 0.0
	plume_mat.set_shader_parameter("progress", pp)
	plume_mat.set_shader_parameter("sun_rim", a["shallow"])

	beam_group.visible = bool(a["beam_on"])
	beam_mat.set_shader_parameter("beam_color", a["beam_col"])
	beam_mat.set_shader_parameter("intensity", 0.14)
