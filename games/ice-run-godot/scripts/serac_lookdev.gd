extends Node3D
# The Serac Descent — Phase 0 five-act shader look-dev showcase (zero sim/ dependency).
# Stages glacier_serac.gdshader, crevasse_mist.gdshader, and calving_plume.gdshader alongside
# existing ice, snow, rock, and volumetric_beam shaders under each act's §4 Color Script.

const ACTS := [
	{
		"name": "Act I - Alpenglow Cornice",
		"sky_horizon": Color("e8a882"), "sky_zenith": Color("1b355c"),
		"key_col": Color("ffd1a4"), "key_energy": 2.4, "key_rot": Vector3(-11.0, -38.0, 0.0),
		"shallow": Color("fff0dc"), "deep": Color("2a5688"), "sss": 0.95,
		"ice_tint": Color("dce9f5"), "fog_col": Color("c8b4a8"), "fog_dens": 0.008,
		"mist_on": false, "plume_progress": 0.0, "beam_on": true, "beam_col": Color("ffd8b0"),
	},
	{
		"name": "Act II - Blue Serac Slalom",
		"sky_horizon": Color("8ab8de"), "sky_zenith": Color("0d2342"),
		"key_col": Color("fff4e2"), "key_energy": 2.2, "key_rot": Vector3(-18.0, -68.0, 0.0),
		"shallow": Color("5ae4ff"), "deep": Color("0e3e72"), "sss": 1.25,
		"ice_tint": Color("b8d7f0"), "fog_col": Color("6898be"), "fog_dens": 0.011,
		"mist_on": false, "plume_progress": 0.0, "beam_on": false, "beam_col": Color("8adfff"),
	},
	{
		"name": "Act III - Crevasse Cathedrals",
		"sky_horizon": Color("4672a0"), "sky_zenith": Color("071326"),
		"key_col": Color("d8eeff"), "key_energy": 1.8, "key_rot": Vector3(-32.0, -45.0, 0.0),
		"shallow": Color("38c4ff"), "deep": Color("041432"), "sss": 1.15,
		"ice_tint": Color("92c0e6"), "fog_col": Color("0b2144"), "fog_dens": 0.015,
		"mist_on": true, "plume_progress": 0.0, "beam_on": true, "beam_col": Color("b6e4ff"),
	},
	{
		"name": "Act IV - Mirror Melt-Shelf",
		"sky_horizon": Color("dfa06c"), "sky_zenith": Color("1a2e4c"),
		"key_col": Color("ffca8c"), "key_energy": 2.5, "key_rot": Vector3(-7.0, -25.0, 0.0),
		"shallow": Color("ffd8a6"), "deep": Color("1d4a6e"), "sss": 0.8,
		"ice_tint": Color("1a3650"), "fog_col": Color("b89378"), "fog_dens": 0.007,
		"mist_on": false, "plume_progress": 0.0, "beam_on": false, "beam_col": Color("ffd8a6"),
	},
	{
		"name": "Act V - Calving Gate & Fjord Basin",
		"sky_horizon": Color("2c4e74"), "sky_zenith": Color("060d1c"),
		"key_col": Color("9fd8ff"), "key_energy": 1.4, "key_rot": Vector3(-16.0, -120.0, 0.0),
		"shallow": Color("52d8ff"), "deep": Color("0c283e"), "sss": 1.0,
		"ice_tint": Color("244a64"), "fog_col": Color("284966"), "fog_dens": 0.011,
		"mist_on": true, "plume_progress": 0.48, "beam_on": true, "beam_col": Color("6ef0d2"),
	},
]

var initial_act := 1
var serac_mat: ShaderMaterial
var mist_mat: ShaderMaterial
var plume_mat: ShaderMaterial
var ice_mat: ShaderMaterial
var beam_mat: ShaderMaterial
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
	cam.fov = 54.0
	cam.position = Vector3(0.0, 2.8, 15.0)
	cam.look_at_from_position(cam.position, Vector3(0.0, 5.2, -22.0))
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

func _build_spire(pos: Vector3, bottom_r: float, top_r: float, height: float, sides: int, rot: Vector3) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.bottom_radius = bottom_r
	cyl.top_radius = top_r
	cyl.height = height
	cyl.radial_segments = sides
	cyl.rings = 2
	n.mesh = cyl
	n.material_override = serac_mat
	n.position = pos
	n.rotation = rot
	add_child(n)
	return n

func _build_stage() -> void:
	# Deep abyssal floor so crevasse mist glows over a real indigo void instead of bare sky.
	var abyss := MeshInstance3D.new()
	var abyss_mesh := PlaneMesh.new()
	abyss_mesh.size = Vector2(220.0, 260.0)
	abyss.mesh = abyss_mesh
	var abyss_mat := StandardMaterial3D.new()
	abyss_mat.albedo_color = Color("040e1f")
	abyss_mat.roughness = 0.95
	abyss.material_override = abyss_mat
	abyss.position = Vector3(0.0, -20.0, -30.0)
	add_child(abyss)

	# Glacier ice deck (river_mode=1 suppresses indoor rink diamond/circle markings cleanly).
	var deck := MeshInstance3D.new()
	var deck_mesh := PlaneMesh.new()
	deck_mesh.size = Vector2(12.0, 96.0)
	deck.mesh = deck_mesh
	deck.material_override = ice_mat
	deck.position = Vector3(0.0, 0.0, -22.0)
	add_child(deck)

	# Crisp wind-packed snow-lip shoulders along both edges of the bridge/corridor.
	var snow_mat := ShaderMaterial.new()
	snow_mat.shader = load("res://shaders/snow.gdshader")
	snow_mat.set_shader_parameter("earth_shows", 0.0)
	for side in [-1.0, 1.0]:
		var lip := MeshInstance3D.new()
		var lip_box := BoxMesh.new()
		lip_box.size = Vector3(1.6, 0.36, 96.0)
		lip.mesh = lip_box
		lip.material_override = snow_mat
		lip.position = Vector3(side * 6.5, 0.08, -22.0)
		add_child(lip)

	# Grounded tapered jagged glacier serac spires & canyon walls (rooted deep to y=-24 m).
	var spires := [
		[Vector3(-12.5, 4.0, -6.0), 7.5, 2.2, 56.0, 7, Vector3(0.04, 0.4, -0.14)],
		[Vector3(12.8, 5.0, -10.0), 8.2, 2.8, 58.0, 6, Vector3(-0.03, -0.2, 0.16)],
		[Vector3(-15.5, 8.0, -24.0), 10.5, 3.4, 66.0, 8, Vector3(0.06, 0.9, -0.11)],
		[Vector3(15.2, 7.5, -28.0), 9.8, 3.0, 64.0, 7, Vector3(-0.05, -0.7, 0.13)],
		[Vector3(-19.0, 11.0, -48.0), 13.0, 4.2, 72.0, 7, Vector3(0.02, 0.5, -0.09)],
		[Vector3(19.5, 10.5, -52.0), 13.5, 4.6, 70.0, 8, Vector3(-0.03, -0.4, 0.08)],
		[Vector3(0.0, 12.0, -76.0), 26.0, 12.0, 64.0, 9, Vector3(0.04, 0.3, 0.02)],
	]
	for s in spires:
		_build_spire(s[0], float(s[1]), float(s[2]), float(s[3]), int(s[4]), s[5])

	# Granite erratics grounded cleanly along outer shoulders (clear of snow lips).
	var rock_mat := ShaderMaterial.new()
	rock_mat.shader = load("res://shaders/rock.gdshader")
	for p in [Vector3(-4.6, 0.35, -3.0), Vector3(4.9, 0.42, -19.0)]:
		var r := MeshInstance3D.new()
		var sph := SphereMesh.new()
		sph.radius = 0.95
		sph.height = 1.5
		r.mesh = sph
		r.material_override = rock_mat
		r.position = p
		add_child(r)

	# Layered abyssal mist cards beneath bridge deck (max 3 layers per §7.2).
	mist_group = Node3D.new()
	for h in [-2.8, -7.8, -14.0]:
		var card := MeshInstance3D.new()
		var quad := PlaneMesh.new()
		quad.size = Vector2(72.0, 110.0)
		card.mesh = quad
		card.material_override = mist_mat
		card.position = Vector3(0.0, h, -26.0)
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

	# Diagonal sun shafts (max 2 overlapping per §7.4).
	beam_group = Node3D.new()
	for x in [-3.2, 2.8]:
		var b := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 1.6
		cyl.bottom_radius = 4.6
		cyl.height = 44.0
		b.mesh = cyl
		b.material_override = beam_mat
		b.position = Vector3(x, 14.0, -22.0)
		b.rotation = Vector3(0.0, 0.0, -0.45)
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
	ice_mat.set_shader_parameter("tracing_strength", 0.0)

	mist_group.visible = bool(a["mist_on"])
	mist_mat.set_shader_parameter("mist_lit", a["shallow"])

	var pp := float(a["plume_progress"])
	plume_mesh.visible = pp > 0.0
	plume_mat.set_shader_parameter("progress", pp)
	plume_mat.set_shader_parameter("sun_rim", a["shallow"])

	beam_group.visible = bool(a["beam_on"])
	beam_mat.set_shader_parameter("beam_color", a["beam_col"])
	beam_mat.set_shader_parameter("intensity", 0.14)
