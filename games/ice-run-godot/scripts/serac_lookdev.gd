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
		"ice_tint": Color("b8d7f0"), "fog_col": Color("6898be"), "fog_dens": 0.012,
		"mist_on": false, "plume_progress": 0.0, "beam_on": false, "beam_col": Color("8adfff"),
	},
	{
		"name": "Act III - Crevasse Cathedrals",
		"sky_horizon": Color("4672a0"), "sky_zenith": Color("071326"),
		"key_col": Color("d8eeff"), "key_energy": 1.8, "key_rot": Vector3(-32.0, -45.0, 0.0),
		"shallow": Color("38c4ff"), "deep": Color("041432"), "sss": 1.1,
		"ice_tint": Color("92c0e6"), "fog_col": Color("0b2144"), "fog_dens": 0.016,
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
		"shallow": Color("52d8ff"), "deep": Color("0c283e"), "sss": 0.9,
		"ice_tint": Color("244a64"), "fog_col": Color("284966"), "fog_dens": 0.011,
		"mist_on": true, "plume_progress": 0.48, "beam_on": true, "beam_col": Color("6ef0d2"),
	},
]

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
	apply_act(1)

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
	cam.position = Vector3(0.0, 3.6, 18.0)
	cam.look_at_from_position(cam.position, Vector3(0.0, 4.5, -18.0))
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

func _build_stage() -> void:
	# Running bridge / glacier ice floor strip (flat showcase surface).
	var deck := MeshInstance3D.new()
	var deck_mesh := PlaneMesh.new()
	deck_mesh.size = Vector2(12.0, 90.0)
	deck.mesh = deck_mesh
	deck.material_override = ice_mat
	deck.position = Vector3(0.0, 0.0, -20.0)
	add_child(deck)

	# Snow-lip shoulders along both sides of the bridge/corridor.
	var snow_mat := ShaderMaterial.new()
	snow_mat.shader = load("res://shaders/snow.gdshader")
	snow_mat.set_shader_parameter("earth_shows", 0.0)
	for side in [-1.0, 1.0]:
		var lip := MeshInstance3D.new()
		var lip_box := BoxMesh.new()
		lip_box.size = Vector3(1.8, 0.35, 90.0)
		lip.mesh = lip_box
		lip.material_override = snow_mat
		lip.position = Vector3(side * 6.4, 0.08, -20.0)
		add_child(lip)

	# Towering leaning serac spires framing the canyon.
	var spires := [
		[Vector3(-11.0, 12.0, -10.0), Vector3(6.0, 26.0, 8.0), Vector3(0.0, 0.3, -0.14)],
		[Vector3(11.5, 14.0, -16.0), Vector3(7.0, 30.0, 9.0), Vector3(0.0, -0.25, 0.16)],
		[Vector3(-13.0, 18.0, -34.0), Vector3(9.0, 38.0, 11.0), Vector3(0.05, 0.2, -0.12)],
		[Vector3(13.5, 16.0, -38.0), Vector3(8.5, 34.0, 10.0), Vector3(-0.04, -0.4, 0.14)],
	]
	for s in spires:
		var node := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = s[1]
		node.mesh = box
		node.material_override = serac_mat
		node.position = s[0]
		node.rotation = s[2]
		add_child(node)

	# Granite erratics grounded along the edges.
	var rock_mat := ShaderMaterial.new()
	rock_mat.shader = load("res://shaders/rock.gdshader")
	for p in [Vector3(-4.2, 0.4, -4.0), Vector3(4.5, 0.5, -18.0)]:
		var r := MeshInstance3D.new()
		var sph := SphereMesh.new()
		sph.radius = 1.1
		sph.height = 1.8
		r.mesh = sph
		r.material_override = rock_mat
		r.position = p
		add_child(r)

	# Layered abyssal mist cards beneath bridge deck (max 3 layers per §7.2).
	mist_group = Node3D.new()
	for h in [-3.0, -8.0, -15.0]:
		var card := MeshInstance3D.new()
		var quad := PlaneMesh.new()
		quad.size = Vector2(56.0, 90.0)
		card.mesh = quad
		card.material_override = mist_mat
		card.position = Vector3(0.0, h, -20.0)
		mist_group.add_child(card)
	add_child(mist_group)

	# Calving avalanche veil on the right cliff lane.
	plume_mesh = MeshInstance3D.new()
	var pq := QuadMesh.new()
	pq.size = Vector2(12.0, 26.0)
	plume_mesh.mesh = pq
	plume_mesh.material_override = plume_mat
	plume_mesh.position = Vector3(5.2, 12.0, -24.0)
	plume_mesh.rotation.y = -0.35
	add_child(plume_mesh)

	# Diagonal sun shafts (max 2 overlapping per §7.4).
	beam_group = Node3D.new()
	for x in [-3.0, 2.5]:
		var b := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 1.6
		cyl.bottom_radius = 4.2
		cyl.height = 38.0
		b.mesh = cyl
		b.material_override = beam_mat
		b.position = Vector3(x, 12.0, -18.0)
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

	mist_group.visible = bool(a["mist_on"])
	mist_mat.set_shader_parameter("mist_lit", a["shallow"])

	var pp := float(a["plume_progress"])
	plume_mesh.visible = pp > 0.0
	plume_mat.set_shader_parameter("progress", pp)
	plume_mat.set_shader_parameter("sun_rim", a["shallow"])

	beam_group.visible = bool(a["beam_on"])
	beam_mat.set_shader_parameter("beam_color", a["beam_col"])
	beam_mat.set_shader_parameter("intensity", 0.14)
