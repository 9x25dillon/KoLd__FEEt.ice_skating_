extends Node3D
const SimSpace = preload("res://scripts/sim_space.gd")
const TreatmentWorks = preload("res://scripts/treatment_works.gd")
var trace_mesh: MultiMesh
var trace_node: MultiMeshInstance3D
var trace_shader_mat: ShaderMaterial
var circuit_trace_mat: StandardMaterial3D
var ice_material: ShaderMaterial
var arena_environment: Environment
var crowd_material: ShaderMaterial
var crowd_mood := 0.0
# Photosensitivity policy: 1 full house, 0 flashes off. The venue's own base is kept
# so toggling mid-event restores exactly the lighting the venue authored.
var flash_policy := 1.0
var flash_base := 0.0

func refresh_flashes() -> void:
	if crowd_material != null:
		crowd_material.set_shader_parameter("flash_strength",flash_base*flash_policy)
	if ice_material != null:
		ice_material.set_shader_parameter("circuit_pulse",flash_policy)
# tools/build_spectator.py: the height under a seated thigh, so a body sits on its seat.
const SEAT_HEIGHT := .36
const SEAT_PITCH := .6
const SEATS_PER_ROW := 113
const AISLE_EVERY := 28
# A second, smaller view of the skaters alone, from the camera's mirror image
# under the ice. The ice shader lays it over itself by its own fresnel.
const MIRROR_LAYER := 4
var mirror_view: SubViewport
var mirror_camera: Camera3D
var trace_count := 0
var previous: Array = [null, null]
var trace_heading: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var trace_steps := 0
# A blade the presentation has lifted off the ice leaves no line (skater.gd lifted_blade).
var trace_lifted := -1
# One it has set down while the solver has her on the other alone leaves that one's line (skater.gd borne_blade).
var trace_borne := -1
# Metres from where the solver has each blade to where a stroke draws it (skater.gd trace_shift): its line goes with it.
var trace_shift: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
# Metres sideways off a blade's own line, between two trace samples, that no edge can carve.
const TRACE_STEP := .05
var markers: Node3D
var targets: Array[Node3D] = []
var target_materials: Array[StandardMaterial3D] = []
var target_is_jump: Array[bool] = []
const CAPACITY := 18000
# tools/ice-lab/game/venues.ts: the room around the ice, rebuilt per venue by apply_venue().
# Everything that changes between venues is grouped here; the ice and boards never change.
var venue_id := "grand-prix"
var roof: Node3D          # ceiling, trusses, fixture housings, the centre-hung board
var hall: Node3D          # stands, seats, back walls, fascia, columns
var banner_nodes: Array[Node3D] = []
var banner_signs: Array[Label3D] = []
var fascia_signs: Array[Label3D] = []
var board_signs: Array[Label3D] = []
var key_lights: Array = []          # [DirectionalLight3D, base energy]
var fixtures: Array[SpotLight3D] = []
var crowd_batch: MultiMesh
var crowd_base: Array[Transform3D] = []
var crowd_fill: Array[float] = []   # each body's draw: shown when it is over 1 - crowd
var concrete_mat: StandardMaterial3D
var dressing: Node3D      # per-venue extras: washes, string lights, pines, stars, the Kiss & Cry, the judges
var rink_glass: Node3D    # tempered acrylic boards glass & stanchions (hidden outdoors)
var boards: Node3D        # the boards themselves (hidden on the frozen river, where snow is banked instead)
var board_leds: Node3D    # illuminated rinkside broadcast LED perimeter ribbon (arenas/broadcast/gala)
var rink_board_labels: Array[Label3D] = []
var floor_slab: MeshInstance3D
var ice_sheet: MeshInstance3D
var key_rotation := Vector3(-68,-32,0)
var day_sky: Sky
var tarn_sky: Sky
var dusk_sky: Sky
var circuit_sky: Sky
var fjord_sky: Sky
var aurora_sky: Sky
var caldera_sky: Sky
var circus_sky: Sky
var ai_sky: Sky
var charge_sparks: GPUParticles3D
var on_natural_ice := false
var glass_material: ShaderMaterial
var stanchion_mat: StandardMaterial3D
var glass_corner_idx := 0
var follow_spot: SpotLight3D
var follow_beam: MeshInstance3D
var follow_aim := Vector3.ZERO
var follow_base_energy := 7.0
var show_active := false
var show_applied_down := -1.0
var show_saved_ambient := .16
var show_saved_key: Array[float] = []
var show_saved_fix_vis: Array[bool] = []
var show_saved_fix_energy: Array[float] = []
var show_saved_spot_vis := true
var show_saved_spot_energy := 7.0
var show_saved_spot_angle := 21.0
var show_saved_spot_fog := 1.65
var show_saved_spot_color := Color("f6f9ff")
var celebrate_pulse := 0.0
var ovation_strength := 0.0
var ovation_phase := 0.0
var ribbon_led_mat: ShaderMaterial
var board_led_mat: ShaderMaterial
var jumbotron_mat: ShaderMaterial
var beam_mat: ShaderMaterial
var venue_title := "GRAND PRIX"
var jumbotron_last := ""
var jumbotron_clock := 0.0
const WEAR_RES := 128
var wear_image: Image
var wear_texture: ImageTexture
var wear_dirty := false
var wear_upload_clock := 0.0
var blade_loads: Array[float] = [0.65, 0.65]
var blade_skids: Array[float] = [0.0, 0.0]
var blade_edges: Array[float] = [0.5, 0.5]
# Spectators for the seats today's arena leaves empty draw from their own stream,
# so the Grand Prix house is the same people in the same seats as before venues.
var spare_rng := RandomNumberGenerator.new()

func mat(color: Color, metal: float = 0.0, rough: float = 0.5, emission: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metal
	m.roughness = rough
	if emission > 0.0:
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = emission
	return m

func box(size: Vector3, pos: Vector3, material: Material, parent: Node3D = null) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.position = pos
	(parent if parent != null else self).add_child(node)
	return node

func cylinder(radius: float, height: float, pos: Vector3, material: Material, parent: Node3D = null) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 24
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.position = pos
	(parent if parent != null else self).add_child(node)
	return node

# The architecture is built once. Repeated seats, audience and lights are instanced.
var scoreboard: Label3D
var audience_rng := RandomNumberGenerator.new()

func beam(a: Vector3, b: Vector3, radius: float, material: Material, parent: Node3D = null) -> void:
	var node := box(Vector3(radius, radius, a.distance_to(b)), (a+b)*.5, material, parent)
	node.look_at(b, Vector3.FORWARD if absf((b-a).normalized().y) > .99 else Vector3.UP)

func board_sign(sign: Label3D) -> void:
	sign.layers = 1|MIRROR_LAYER

func sign_text(text: String, pos: Vector3, scale_factor: float, color: Color, yaw: float = 0.0, parent: Node3D = null) -> Label3D:
	var sign := Label3D.new()
	sign.text = text
	sign.font = load("res://assets/fonts/title.ttf")
	sign.font_size = 64
	sign.pixel_size = scale_factor
	sign.position = pos
	sign.rotation.y = yaw
	sign.modulate = color
	sign.outline_size = 0
	sign.no_depth_test = false
	(parent if parent != null else self).add_child(sign)
	return sign

func crowd(transforms: Array[Transform3D], colors: Array[Color], skins: Array[Color], today: int) -> void:
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_colors = true
	batch.use_custom_data = true
	var scene: Node = load("res://assets/generated/spectator.glb").instantiate()
	batch.mesh = scene.find_children("*","MeshInstance3D",true,false)[0].mesh
	scene.free()
	batch.instance_count = transforms.size()
	for i in transforms.size():
		batch.set_instance_transform(i,transforms[i])
		batch.set_instance_color(i,colors[i])
		# Alpha is this person's own timing (shaders/crowd.gdshader). The extra seats draw from their own stream.
		var timing := audience_rng.randf() if i < today else spare_rng.randf()
		batch.set_instance_custom_data(i,Color(skins[i].r,skins[i].g,skins[i].b,timing))
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	crowd_material = ShaderMaterial.new()
	crowd_material.shader = load("res://shaders/crowd.gdshader")
	node.material_override = crowd_material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)
	crowd_batch = batch
	crowd_base = transforms

func instances(mesh: Mesh, transforms: Array[Transform3D], colors: Array[Color], material: Material, parent: Node3D = null) -> void:
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_colors = true
	batch.mesh = mesh
	batch.instance_count = transforms.size()
	for i in transforms.size():
		batch.set_instance_transform(i, transforms[i])
		batch.set_instance_color(i, colors[i])
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	(parent if parent != null else self).add_child(node)

func _ready() -> void:
	audience_rng.seed = 20260927
	spare_rng.seed = 20261114
	roof = Node3D.new()
	add_child(roof)
	hall = Node3D.new()
	add_child(hall)
	dressing = Node3D.new()
	add_child(dressing)
	rink_glass = Node3D.new()
	add_child(rink_glass)
	boards = Node3D.new()
	add_child(boards)
	glass_material = ShaderMaterial.new()
	glass_material.shader = load("res://shaders/glass.gdshader")
	stanchion_mat = mat(Color("8ea4b5"),.82,.22)
	var world := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("101724")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("bacddd")
	env.ambient_light_energy = .16
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.12
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.22
	env.adjustment_contrast = 1.09
	env.glow_enabled = true
	env.glow_intensity = .55
	env.glow_bloom = .085
	env.glow_hdr_threshold = 1.05
	env.glow_hdr_luminance_cap = 12.0
	env.ssao_enabled = true
	env.ssao_radius = .95
	env.ssao_intensity = 1.9
	env.ssao_power = 1.6
	env.ssao_detail = .7
	env.ssil_enabled = true
	env.ssil_radius = 6.0
	env.ssil_intensity = .95
	env.ssr_enabled = true
	env.ssr_max_steps = 64
	env.ssr_fade_in = .15
	env.ssr_fade_out = 2.0
	env.ssr_depth_tolerance = .2
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = .00085
	env.volumetric_fog_albedo = Color("d0e2f5")
	env.volumetric_fog_anisotropy = .48
	env.volumetric_fog_length = 90
	env.volumetric_fog_detail_spread = 1.6
	arena_environment = env
	env.fog_enabled = true
	env.fog_light_color = Color("34465b")
	env.fog_density = .0016
	world.environment = env
	add_child(world)
	ribbon_led_mat = ShaderMaterial.new()
	ribbon_led_mat.shader = load("res://shaders/ribbon_led.gdshader")
	board_led_mat = ShaderMaterial.new()
	board_led_mat.shader = load("res://shaders/ribbon_led.gdshader")
	board_led_mat.set_shader_parameter("world_mapping",1.0)
	board_led_mat.set_shader_parameter("led_cols",520.0)
	board_led_mat.set_shader_parameter("base_color",Color(.03,.08,.22))
	board_led_mat.set_shader_parameter("accent_color",Color(.14,.56,.98))
	board_led_mat.set_shader_parameter("secondary_color",Color(.28,.30,.90))
	ribbon_led_mat.set_shader_parameter("base_color",Color(.03,.08,.22))
	ribbon_led_mat.set_shader_parameter("accent_color",Color(.14,.56,.98))
	ribbon_led_mat.set_shader_parameter("secondary_color",Color(.28,.30,.90))
	board_leds = Node3D.new()
	boards.add_child(board_leds)
	jumbotron_mat = ShaderMaterial.new()
	jumbotron_mat.shader = load("res://shaders/jumbotron.gdshader")
	beam_mat = ShaderMaterial.new()
	beam_mat.shader = load("res://shaders/volumetric_beam.gdshader")
	var ice := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(56,56)
	ice.mesh = plane
	var ice_mat := ShaderMaterial.new()
	ice_mat.shader = load("res://shaders/ice.gdshader")
	ice.material_override = ice_mat
	ice_material = ice_mat
	wear_image = Image.create(WEAR_RES,WEAR_RES,false,Image.FORMAT_R8)
	wear_image.fill(Color(0,0,0,1))
	wear_texture = ImageTexture.create_from_image(wear_image)
	ice_material.set_shader_parameter("wear_map",wear_texture)
	ice_material.set_shader_parameter("wear_strength",1.0)
	add_child(ice)
	ice_sheet = ice
	var dark := mat(Color("131e2b"),.25,.6)
	var concrete := mat(Color("273644"),0,.88)
	concrete_mat = concrete
	var board := mat(Color("d8e5e9"),.12,.35)
	var rail := mat(Color("173b51"),.65,.23)
	var strip := mat(Color("daedff"),0,.24,2.2)
	var gold := mat(Color("bea775"),.6,.35)
	floor_slab = box(Vector3(105,.5,105),Vector3(0,-.32,0),concrete)
	var ceiling := box(Vector3(100,.4,100),Vector3(0,20,0),dark,roof)
	# The arena's main light stands in for its fixtures, which sit under this roof.
	ceiling.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# The high rink camera uses a roof cutaway; ice-level cameras see the ceiling.
	ceiling.layers = 2
	for corner in 4:
		var center := Vector2(19 if corner in [0,3] else -19,19 if corner<2 else -19)
		for segment in 24:
			var a := deg_to_rad(float(corner)*90+float(segment)*3.75)
			wall_segment(center+Vector2(cos(a),sin(a))*9,center+Vector2(cos(a+PI/48),sin(a+PI/48))*9,board,rail)
	for pair in [[Vector2(-19,-28),Vector2(19,-28)],[Vector2(-19,28),Vector2(19,28)],[Vector2(-28,-19),Vector2(-28,19)],[Vector2(28,-19),Vector2(28,19)]]:
		wall_segment(pair[0],pair[1],board,rail)
	# Four raked spectator banks with aisles and a lit concourse.
	var seats: Array[Transform3D] = []
	var seat_colors: Array[Color] = []
	var seat_backs: Array[Transform3D] = []
	var back_colors: Array[Color] = []
	var bodies: Array[Transform3D] = []
	var skins: Array[Color] = []
	var body_colors: Array[Color] = []
	var coats := [Color("35475e"),Color("5f5064"),Color("939495"),Color("9e7465"),Color("233342"),Color("4d6670")]
	var fills: Array[float] = []
	var extra_bodies: Array[Transform3D] = []
	var extra_colors: Array[Color] = []
	var extra_skins: Array[Color] = []
	var extra_fills: Array[float] = []
	for side in 4:
		var angle := float(side)*PI*.5
		var basis := Basis(Vector3.UP,angle)
		for row in 9:
			var depth := 31.5+float(row)*1.35
			var height := .5+float(row)*.72
			var stand := box(Vector3(69,.6,1.35),basis*Vector3(0,height-.3,depth),concrete,hall)
			stand.rotation.y = angle
			# Real seats: a pan and a back at a real pitch, in blocks with aisles between.
			for seat in SEATS_PER_ROW:
				if seat%AISLE_EVERY < 3: continue
				var x := -33.8+float(seat)*SEAT_PITCH
				var tone := Color("121f33") if row%3 else Color("16273d")
				seats.append(Transform3D(basis,basis*Vector3(x,height+SEAT_HEIGHT-.04,depth+.08)))
				seat_colors.append(tone)
				seat_backs.append(Transform3D(basis*Basis(Vector3.RIGHT,-.14),basis*Vector3(x,height+SEAT_HEIGHT+.27,depth+.33)))
				back_colors.append(tone.darkened(.1))
				var draw := audience_rng.randf()
				# Today's arena seats everyone who draws over .14 (venues.ts grand-prix crowd .86).
				# The rest are seated too, from their own stream, for a fuller house; apply_venue shows them.
				var r: RandomNumberGenerator = audience_rng if draw > .14 else spare_rng
				var size := r.randf_range(.94,1.06)
				# The model faces its +Z; turned to the ice, and settled a little each their own way.
				var facing := basis*Basis(Vector3.UP,PI+r.randf_range(-.14,.14))
				var at := Transform3D(facing.scaled(Vector3.ONE*size),basis*Vector3(x,height,depth+.1))
				var coat: Color = coats[r.randi()%coats.size()].darkened(.5)
				var skin := Color("a07a62").lerp(Color("47332a"),pow(r.randf(),1.5))
				if draw > .14:
					bodies.append(at); body_colors.append(coat); skins.append(skin); fills.append(draw)
				else:
					extra_bodies.append(at); extra_colors.append(coat); extra_skins.append(skin); extra_fills.append(draw)
		var back := box(Vector3(91,12,.5),basis*Vector3(0,8,45),dark,hall)
		back.rotation.y = angle
		var fascia := box(Vector3(72,1.4,.3),basis*Vector3(0,8.2,43),rail,hall)
		fascia.rotation.y = angle
		var led_quad := QuadMesh.new()
		led_quad.size = Vector2(72.0,.62)
		var led := MeshInstance3D.new()
		led.mesh = led_quad
		led.material_override = ribbon_led_mat
		led.position = basis*Vector3(0,7.22,42.82)
		led.rotation.y = angle+PI
		led.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		hall.add_child(led)
		# In front of the columns' ice-side face (42.75), or a column hides the sign's middle.
		fascia_signs.append(sign_text("E D G E W O R K     /     GRAND PRIX",basis*Vector3(0,8.32,42.70),.018,Color("d8ebfa"),angle+PI,hall))
		# Event banners, rigging and structural columns.
		for x in [-34,-17,0,17,34]:
			box(Vector3(.5,19,.5),basis*Vector3(x,9.5,43),rail,hall)
			# Hung on the ice side of the column, or the column hides the banner's middle.
			var banner := box(Vector3(3.8,5,.08),basis*Vector3(x,12.8,42.68),rail,hall)
			banner.rotation.y = angle
			banner_nodes.append(banner)
			banner_signs.append(sign_text("GRAND\nPRIX",basis*Vector3(x,13,42.6),.014,Color("d8c295"),angle+PI,hall))
		# Board typography faces the ice (shown on practice/club rinks when LED dashers are off).
		for x in [-13,0,13]:
			var lbl := sign_text("EDGEWORK" if x==0 else "THE ICE REMEMBERS",basis*Vector3(x,.63,27.8),.007,Color("294b60"),angle+PI,boards)
			board_sign(lbl)
			lbl.visible = false
			rink_board_labels.append(lbl)
	var seat_mesh := BoxMesh.new()
	seat_mesh.size = Vector3(.5,.07,.46)
	var vertex_mat := mat(Color.WHITE,0,.85)
	vertex_mat.vertex_color_use_as_albedo = true
	instances(seat_mesh,seats,seat_colors,vertex_mat,hall)
	var back_mesh := BoxMesh.new()
	back_mesh.size = Vector3(.5,.56,.06)
	instances(back_mesh,seat_backs,back_colors,vertex_mat,hall)
	# Today's house first, in today's order, so their timings draw as before; the extra seats after.
	var today := bodies.size()
	bodies.append_array(extra_bodies); body_colors.append_array(extra_colors); skins.append_array(extra_skins)
	fills.append_array(extra_fills)
	crowd_fill = fills
	crowd(bodies,body_colors,skins,today)
	set_crowd(.86)
	# Triangulated roof trusses and banks of luminaires.
	for z in [-32,-16,0,16,32]:
		beam(Vector3(-43,16,z),Vector3(43,16,z),.14,rail,roof)
		beam(Vector3(-43,18,z),Vector3(43,18,z),.14,rail,roof)
		for x in range(-42,42,4):
			beam(Vector3(x,16,z),Vector3(x+4,18,z),.09,rail,roof)
			beam(Vector3(x,18,z),Vector3(x+4,16,z),.09,rail,roof)
		for x in [-24,-12,0,12,24]:
			box(Vector3(3,.18,.8),Vector3(x,15.65,z),dark,roof)
			box(Vector3(2.7,.035,.62),Vector3(x,15.53,z),strip,roof)
	# A centre-hung, four-sided live micro-LED Jumbotron gives the venue broadcast presence.
	box(Vector3(6.4,3.4,6.4),Vector3(0,11.5,0),dark,roof)
	for side in 4:
		var angle := side*PI*.5
		var basis := Basis(Vector3.UP,angle)
		var screen_quad := QuadMesh.new()
		screen_quad.size = Vector2(5.9,2.85)
		var screen := MeshInstance3D.new()
		screen.mesh = screen_quad
		screen.material_override = jumbotron_mat
		screen.position = Vector3(0,11.5,0)+basis*Vector3(0,0,3.22)
		screen.rotation.y = angle
		screen.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		roof.add_child(screen)
		var sign := sign_text("EDGEWORK\nGRAND PRIX  /  01",Vector3(0,11.5,0)+basis*Vector3(0,0,3.26),.0074,Color("f0f7ff"),angle,roof)
		board_signs.append(sign)
		if side==0: scoreboard=sign
		beam(Vector3(-2+side%2*4,13, -2+side/2*4),Vector3(-2+side%2*4,20,-2+side/2*4),.045,gold,roof)
	# Four atmospheric volumetric corner light shafts descending from the arena trusses.
	var corner_cone := CylinderMesh.new()
	corner_cone.top_radius = .55
	corner_cone.bottom_radius = 4.6
	corner_cone.height = 17.5
	corner_cone.radial_segments = 24
	corner_cone.cap_top = false
	corner_cone.cap_bottom = false
	for corner_pt: Vector3 in [Vector3(-24,15.5,-22),Vector3(24,15.5,-22),Vector3(-24,15.5,22),Vector3(24,15.5,22)]:
		var shaft := MeshInstance3D.new()
		shaft.mesh = corner_cone
		shaft.material_override = beam_mat
		shaft.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		shaft.layers = 2
		roof.add_child(shaft)
		var target_pt := Vector3(corner_pt.x*.32,0.0,corner_pt.z*.32)
		shaft.position = (corner_pt+target_pt)*.5
		var dir_down: Vector3 = (target_pt-corner_pt).normalized()
		var up_axis: Vector3 = -dir_down
		var right_axis: Vector3 = Vector3.FORWARD.cross(up_axis).normalized()
		shaft.basis = Basis(right_axis,up_axis,right_axis.cross(up_axis).normalized())
	# Nothing hung from the roof throws a shadow on the ice. Under the one shadowed key light below, the
	# centre-hung board laid a 6.4 m grey parallelogram beside centre ice and the trusses drew long
	# straight double lines across it. A real rink is lit by many roof fixtures, so they throw none.
	for hung in roof.find_children("*","GeometryInstance3D",true,false):
		(hung as GeometryInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var light_setups := [[Vector3(-68,-32,0),Color("e5efff"),.65],[Vector3(-30,135,0),Color("ffe2bc"),.52],[Vector3(-48,60,0),Color("aecde9"),.34]]
	for setup_idx in light_setups.size():
		var setup: Array = light_setups[setup_idx]
		var light := DirectionalLight3D.new()
		light.rotation_degrees = setup[0]
		light.light_color = setup[1]
		light.light_energy = setup[2]
		light.shadow_enabled = setup_idx == 0
		light.directional_shadow_max_distance = 58
		light.shadow_bias = .025
		light.shadow_normal_bias = 1.2
		light.shadow_blur = 1.35
		light.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
		add_child(light)
		key_lights.append([light,setup[2]])
	# Rows of roof fixtures: what lights a real rink, and what the haze catches.
	for row in range(-2,3):
		for column in range(-2,3):
			var fixture := SpotLight3D.new()
			fixture.position = Vector3(column*12,14.5,row*11)
			fixture.rotation_degrees = Vector3(-90,0,0)
			fixture.spot_range = 22
			fixture.spot_angle = 46
			fixture.spot_attenuation = 1.0
			fixture.spot_angle_attenuation = 2.2
			fixture.light_color = Color("eaf2ff")
			fixture.light_energy = 6.5
			fixture.light_volumetric_fog_energy = 1.2
			fixture.light_specular = .9
			add_child(fixture)
			fixtures.append(fixture)
	var probe := ReflectionProbe.new()
	probe.position = Vector3(0,4,0)
	probe.size = Vector3(94,40,94)
	probe.interior = true
	probe.box_projection = true
	probe.intensity = .65
	add_child(probe)
	follow_spot = SpotLight3D.new()
	follow_spot.position = Vector3(0,15.2,5.0)
	follow_spot.spot_range = 38.0
	follow_spot.spot_angle = 21.0
	follow_spot.spot_attenuation = .85
	follow_spot.spot_angle_attenuation = 1.8
	follow_spot.light_color = Color("f6f9ff")
	follow_spot.light_energy = follow_base_energy
	follow_spot.light_volumetric_fog_energy = 1.65
	follow_spot.light_specular = 1.25
	follow_spot.shadow_enabled = true
	follow_spot.shadow_bias = .03
	follow_spot.shadow_blur = 1.8
	add_child(follow_spot)
	follow_spot.look_at(Vector3.ZERO,Vector3.UP)
	var spot_cone := CylinderMesh.new()
	spot_cone.top_radius = .35
	spot_cone.bottom_radius = 3.2
	spot_cone.height = 16.0
	spot_cone.radial_segments = 24
	spot_cone.cap_top = false
	spot_cone.cap_bottom = false
	follow_beam = MeshInstance3D.new()
	follow_beam.mesh = spot_cone
	follow_beam.material_override = beam_mat
	follow_beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	follow_beam.layers = 2
	follow_beam.position = Vector3(0,0,-8.0)
	follow_beam.rotation.x = PI*.5
	follow_spot.add_child(follow_beam)
	if crowd_material != null:
		flash_base = .78
		refresh_flashes()
	trace_node = MultiMeshInstance3D.new()
	trace_mesh = MultiMesh.new()
	trace_mesh.transform_format = MultiMesh.TRANSFORM_3D
	trace_mesh.use_custom_data = true
	var groove := PlaneMesh.new()
	groove.size = Vector2(.015,1)
	trace_mesh.mesh = groove
	trace_mesh.instance_count = CAPACITY
	trace_mesh.visible_instance_count = 0
	trace_node.multimesh = trace_mesh
	# A cut in bright ice reads darker than the ice around it, in shadow along its wall.
	trace_shader_mat = ShaderMaterial.new()
	trace_shader_mat.shader = load("res://shaders/trace.gdshader")
	circuit_trace_mat = mat(Color("4cf6ff"),.1,.15,2.2)
	circuit_trace_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	circuit_trace_mat.albedo_color = Color(.32,.96,1.0,.88)
	trace_node.material_override = trace_shader_mat
	trace_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(trace_node)
	markers = Node3D.new()
	add_child(markers)

func wall_segment(a: Vector2, b: Vector2, board: Material, rail: Material) -> void:
	var center := (a+b)*.5
	var seg_len := a.distance_to(b)
	var yaw := atan2(b.x-a.x,b.y-a.y)
	var node := box(Vector3(.22,1.05,seg_len+.04),Vector3(center.x,.525,center.y),board,boards)
	node.rotation.y = yaw
	var top := box(Vector3(.30,.075,seg_len+.07),Vector3(center.x,1.10,center.y),rail,boards)
	top.rotation.y = yaw
	var kick := box(Vector3(.24,.13,seg_len+.05),Vector3(center.x,.075,center.y),rail,boards)
	# The boards stand on the ice, so the ice shows them too.
	node.layers = 1|MIRROR_LAYER
	top.layers = 1|MIRROR_LAYER
	kick.layers = 1|MIRROR_LAYER
	kick.rotation.y = yaw
	# Illuminated rinkside LED ribbon face pointing strictly inward onto the ice sheet.
	if board_leds != null and board_led_mat != null:
		var inward := Vector2(-(b.y-a.y),b.x-a.x).normalized()
		if inward.dot(-center) < 0.0:
			inward = -inward
		var led_pane := MeshInstance3D.new()
		var led_mesh := QuadMesh.new()
		led_mesh.size = Vector2(seg_len+.02,.84)
		led_pane.mesh = led_mesh
		led_pane.material_override = board_led_mat
		led_pane.position = Vector3(center.x+inward.x*.118,.59,center.y+inward.y*.118)
		led_pane.rotation.y = atan2(inward.x,inward.y)
		led_pane.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		led_pane.layers = 1|MIRROR_LAYER
		board_leds.add_child(led_pane)
	# Tempered competition glass and brushed-steel stanchions rising cleanly off the dasher rail.
	var pane_mesh := QuadMesh.new()
	pane_mesh.size = Vector2(seg_len+.02,1.14)
	var pane := MeshInstance3D.new()
	pane.mesh = pane_mesh
	pane.material_override = glass_material
	pane.position = Vector3(center.x,1.71,center.y)
	pane.rotation.y = yaw+PI*.5
	pane.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pane.layers = 1|MIRROR_LAYER
	rink_glass.add_child(pane)
	if seg_len > 4.0:
		var posts := maxi(2,int(floor(seg_len/3.8)))
		for p in range(1,posts):
			var pt := a.lerp(b,float(p)/float(posts))
			var post := box(Vector3(.032,1.15,.032),Vector3(pt.x,1.71,pt.y),stanchion_mat,rink_glass)
			post.rotation.y = yaw
			post.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	else:
		if glass_corner_idx % 6 == 0:
			var post := box(Vector3(.032,1.15,.032),Vector3(a.x,1.71,a.y),stanchion_mat,rink_glass)
			post.rotation.y = yaw
			post.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		glass_corner_idx += 1

func clear_traces() -> void:
	trace_count = 0
	trace_mesh.visible_instance_count = 0
	previous = [null,null]
	trace_heading = [Vector3.ZERO,Vector3.ZERO]
	if wear_image != null and wear_texture != null:
		wear_image.fill(Color(0,0,0,1))
		wear_texture.update(wear_image)
		wear_dirty = false

func stamp_wear(world_pt: Vector3, amount: float) -> void:
	if wear_image == null:
		return
	var cx := clampi(int(round(((world_pt.x + 28.0) / 56.0) * float(WEAR_RES - 1))), 1, WEAR_RES - 2)
	var cy := clampi(int(round(((world_pt.z + 28.0) / 56.0) * float(WEAR_RES - 1))), 1, WEAR_RES - 2)
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var w := 1.0 if (dx == 0 and dy == 0) else (.52 if (dx == 0 or dy == 0) else .24)
			var prev := wear_image.get_pixel(cx + dx, cy + dy).r
			var next_v := clampf(prev + amount * w, 0.0, 1.0)
			if next_v > prev + .003:
				wear_image.set_pixel(cx + dx, cy + dy, Color(next_v, 0.0, 0.0, 1.0))
				wear_dirty = true

func stamp_landing_wear(at: Vector3, heavy: bool) -> void:
	var strength := .34 if heavy else .18
	stamp_wear(at, strength)
	for off in [Vector3(.22,0,.18),Vector3(-.22,0,.18),Vector3(.22,0,-.18),Vector3(-.22,0,-.18)]:
		stamp_wear(at + off, strength * .55)

# A reaction rises fast and takes a few seconds to die away.
func react(amount: float) -> void:
	crowd_mood = maxf(crowd_mood,amount)

func celebrate(amount: float) -> void:
	celebrate_pulse = maxf(celebrate_pulse,clampf(amount,0.0,1.0))
	ovation_strength = maxf(ovation_strength,clampf(amount,0.0,1.0))
	react(amount)

func update_crowd(skater_at: Vector3, dt: float) -> void:
	crowd_mood = maxf(0,crowd_mood-dt/3.5)
	celebrate_pulse = maxf(0.0,celebrate_pulse-dt/2.2)
	ovation_strength = maxf(0.0,ovation_strength-dt/4.2)
	if ovation_strength > .01:
		ovation_phase = fmod(ovation_phase + dt * 2.4, TAU)
	crowd_material.set_shader_parameter("skater",skater_at)
	crowd_material.set_shader_parameter("cheer",crowd_mood)
	crowd_material.set_shader_parameter("ovation",ovation_strength)
	crowd_material.set_shader_parameter("ovation_phase",ovation_phase)
	if judges_material != null:
		judges_material.set_shader_parameter("skater",skater_at)
	if ribbon_led_mat != null:
		ribbon_led_mat.set_shader_parameter("hype",crowd_mood)
		ribbon_led_mat.set_shader_parameter("celebrate",celebrate_pulse)
	if board_led_mat != null:
		board_led_mat.set_shader_parameter("hype",crowd_mood)
		board_led_mat.set_shader_parameter("celebrate",celebrate_pulse)
	if ice_material != null:
		ice_material.set_shader_parameter("spot_pool_pos",Vector2(skater_at.x,skater_at.z))
	if jumbotron_mat != null:
		jumbotron_mat.set_shader_parameter("hype",crowd_mood)
		jumbotron_mat.set_shader_parameter("celebrate",celebrate_pulse)
	if follow_spot != null and follow_spot.visible:
		follow_aim = follow_aim.lerp(Vector3(skater_at.x,.85,skater_at.z),1.0-exp(-dt*5.5))
		follow_spot.look_at(follow_aim,Vector3.UP)
		follow_spot.light_energy = follow_base_energy*(1.0+celebrate_pulse*.42*flash_policy)
	if wear_dirty and wear_texture != null:
		wear_upload_clock += dt
		if wear_upload_clock >= .05:
			wear_upload_clock = 0.0
			wear_texture.update(wear_image)
			wear_dirty = false

func update_jumbotron(frame: Dictionary, dt: float) -> void:
	if board_signs.is_empty():
		return
	jumbotron_clock += dt
	if jumbotron_clock < .24 and celebrate_pulse < .85:
		return
	jumbotron_clock = 0.0
	var s = frame.get("state")
	if not (s is Dictionary):
		return
	var speed_kmh := Vector2(float(s.vel.x),float(s.vel.y)).length()*3.6
	var score := float(frame.get("score",0.0))
	var tech := float(frame.get("technical",0.0))
	var call_str := ""
	var card = frame.get("elementCard")
	if card is Dictionary:
		call_str = str(card.get("title","")).to_upper()
	if call_str.is_empty():
		var move_names := ["GLIDE","EDGE","FOOTWORK","SPIN","SPIRAL","INA BAUER"]
		var m_idx := clampi(int(s.get("move",0)),0,move_names.size()-1)
		call_str = move_names[m_idx]
	var tail := "ICE SHOW" if str(frame.get("mode","")) == "iceshow" else ("SCORE %.1f" % (score if score > 0.0 else tech))
	var headline := "%s  /  %s\n%.1f KM/H   ·   %s" % [venue_title,call_str,speed_kmh,tail]
	if headline == jumbotron_last:
		return
	jumbotron_last = headline
	for sign in board_signs:
		sign.text = headline

# scripts/graphics_quality.gd: the ice mirror is a second render of the scene, so its size matters most on a small GPU.
var mirror_width := 1280
var mirror_msaa := Viewport.MSAA_2X

func set_mirror_quality(width: int, msaa: Viewport.MSAA) -> void:
	mirror_width = width
	mirror_msaa = msaa
	if mirror_view != null:
		mirror_view.msaa_3d = msaa

func add_mirror() -> void:
	mirror_view = SubViewport.new()
	mirror_view.size = Vector2i(1280,720)
	mirror_view.transparent_bg = true
	mirror_view.msaa_3d = mirror_msaa
	mirror_view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	mirror_view.world_3d = get_world_3d()
	add_child(mirror_view)
	mirror_camera = Camera3D.new()
	mirror_camera.cull_mask = MIRROR_LAYER
	# High-res planar ice mirror for RTX 2080 SUPER Ultra showcase.
	var plain := arena_environment.duplicate() as Environment
	plain.ssao_enabled = false
	plain.ssil_enabled = false
	plain.ssr_enabled = false
	plain.volumetric_fog_enabled = false
	plain.glow_enabled = false
	mirror_camera.environment = plain
	mirror_view.add_child(mirror_camera)
	ice_material.set_shader_parameter("mirror",mirror_view.get_texture())
	ice_material.set_shader_parameter("mirror_strength",1.0)

func update_mirror(camera: Camera3D) -> void:
	if mirror_camera == null:
		add_mirror()
	var eye := camera.global_position
	var forward := -camera.global_basis.z
	mirror_camera.global_position = Vector3(eye.x,-eye.y,eye.z)
	mirror_camera.look_at(mirror_camera.global_position+Vector3(forward.x,-forward.y,forward.z))
	mirror_camera.fov = camera.fov
	mirror_camera.near = camera.near
	mirror_camera.far = camera.far
	var window := camera.get_viewport().get_visible_rect().size
	mirror_view.size = Vector2i(mirror_width,maxi(1,int(float(mirror_width)*window.y/window.x)))

func add_traces(frames: Array) -> void:
	for pair in frames:
		for i in range(2):
			var b: Dictionary = pair[i]
			var point := SimSpace.point(b.x,b.y,.016)+trace_shift[i]
			var by := 1-i if i == trace_borne and not b.contact else i
			var cutting: bool = pair[by].contact and i != trace_lifted
			if cutting and previous[i] != null:
				var delta: Vector3 = point-previous[i]
				var length := delta.length()
				# A real blade cannot step sideways on the ice, but the solver moves a
				# contact in one tick when the support changes, two feet to one. That is
				# a foot set down, not a cut, so the line ends and a new one starts.
				var stepped: bool = trace_heading[i] != Vector3.ZERO and absf(delta.cross(trace_heading[i]).y)>TRACE_STEP
				if stepped:
					trace_heading[i] = Vector3.ZERO
					trace_steps += 1
				elif length > .015 and length < 1.5:
					var slot := trace_count % CAPACITY
					var transform := Transform3D(Basis(Vector3.UP,atan2(delta.x,delta.z))*Basis.from_scale(Vector3(1,1,length)),(point+previous[i])*.5)
					trace_mesh.set_instance_transform(slot,transform)
					trace_mesh.set_instance_custom_data(slot,Color(blade_loads[by],blade_skids[by],blade_edges[by],1.0))
					trace_count += 1
					trace_mesh.visible_instance_count = mini(trace_count,CAPACITY)
					trace_heading[i] = delta/length
					stamp_wear(point,.035 + blade_skids[by]*.055)
			if not cutting:
				trace_heading[i] = Vector3.ZERO
			previous[i] = point if cutting else null

func set_course(mode: String, catalog: Dictionary) -> void:
	for child in markers.get_children():
		child.queue_free()
	targets.clear()
	target_materials.clear()
	target_is_jump.clear()
	var points: Array = catalog.get("gates",[]) if mode == "rookie" else catalog.get("lights",[]) if mode == "timed" else catalog.get("circuitNodes",[]) if mode == "circuit" else catalog.get("glacierGates",[]) if mode == "glacier" else catalog.get("floatingBeacons",[]) if mode == "floating" else catalog.get("carveCircles",[]) if mode == "carvefeel" else []
	for p in points:
		var node := MeshInstance3D.new()
		var torus := TorusMesh.new()
		var sized := mode == "circuit" or mode == "floating" or mode == "carvefeel"
		var rad := float(p.get("r",1.83)) if sized else 1.83
		# The figure eight is a line to trace: a thin ring at the circle itself.
		torus.inner_radius = rad - .06 if mode == "carvefeel" else rad - .16 if sized else 1.7
		torus.outer_radius = rad + .06 if mode == "carvefeel" else rad
		torus.rings = 32
		torus.ring_segments = 8
		node.mesh = torus
		node.position = SimSpace.point(p.x,p.y,.04)
		var kind := str(p.get("kind",""))
		var is_jump := bool(p.get("jump",false)) or kind == "jump"
		var base_col := Color("ffbe42") if is_jump else Color("3ef2ff") if mode == "circuit" else Color("ffb347") if mode == "floating" else Color("7fd3ff") if mode == "carvefeel" else Color("9fc7d5")
		var target_material := mat(base_col,.1,.4,0.35)
		node.material_override = target_material
		markers.add_child(node)
		targets.append(node)
		target_materials.append(target_material)
		target_is_jump.append(is_jump)
	if mode == "glacier":
		add_glacier_course(points,catalog.get("glacierHazards",[]),catalog.get("glacierZones",[]))

# game/glacier.ts: the painted half of the course. The patches, cracks and crevasses change nothing under
# her; the iceberg on the route is the venue's own (add_fjord), so it is not drawn again here. Flat shapes
# lie a few mm apart, so none of them flickers through another. Colours and heights are AUTHORED.
func add_glacier_course(gates: Array, hazards: Array, zones: Array) -> void:
	var tints := {"hard":Color(.86,.96,1.0,.16),"soft":Color(.62,.80,.90,.34),"electric":Color(.10,.86,1.0,.30)}
	for zone in zones:
		var tint: Color = tints.get(str(zone.kind),tints["hard"])
		var patch := cylinder(float(zone.radius),.004,SimSpace.point(zone.x,zone.y,.008),glacier_paint(tint,1.1 if str(zone.kind) == "electric" else .15),markers)
		patch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var deep := glacier_paint(Color(.01,.06,.16,.94),0.0)
	var lip := mat(Color("54eaff"),.05,.3,1.6)
	var shelf := mat(Color("bfe9f7"),.02,.35,.25)
	for hazard in hazards:
		var kind := str(hazard.kind)
		if kind == "boulder": continue
		var node := Node3D.new()
		node.position = SimSpace.point(hazard.x,hazard.y)
		# Anticlockwise from +x in the sim is anticlockwise from +x here too (sim_space.gd).
		node.rotation.y = float(hazard.angle)
		markers.add_child(node)
		var length := float(hazard.length)
		var width := float(hazard.width)
		if kind == "crack":
			# Four straight pieces, each turned a little from the last.
			for k in 4:
				var piece := box(Vector3(length*.27,.006,width*.6),Vector3((float(k)-1.5)*length*.25,.014,.16 if k%2 == 0 else -.16),deep,node)
				piece.rotation.y = .32 if k%2 == 0 else -.32
		else:
			box(Vector3(length,.006,width),Vector3(0,.014,0),shelf if kind == "ledge" else deep,node)
			for side in [-1.0,1.0]:
				box(Vector3(length,.03,.07),Vector3(0,.018,side*width*.5),lip,node)
	# Snow markers either side of each gate, where game/glacier.ts judges them: 2.4 m from its middle.
	var snow := mat(Color("eef7ff"),0,.8)
	for gate in gates:
		var across := Vector2(-sin(float(gate.angle)),cos(float(gate.angle)))*2.4
		for side in [-1.0,1.0]:
			cylinder(.24,.5,SimSpace.point(float(gate.x)+across.x*side,float(gate.y)+across.y*side,.25),snow,markers)

func glacier_paint(color: Color, glow: float) -> StandardMaterial3D:
	var paint := mat(color,.0,.25,glow)
	paint.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	paint.albedo_color = color
	return paint

# A lesson's travel targets (game/tutorial.ts TutorialTarget): a ring at each reach, a cone to round;
# the next one glows. Rebuilt only when the step's targets change.
var lesson_markers: Node3D
var lesson_key := ""
var lesson_next := -2
var lesson_nodes: Array[MeshInstance3D] = []
var lesson_node_indices: Array[int] = []
func set_lesson_targets(list: Array, next: int) -> void:
	if lesson_markers == null:
		lesson_markers = Node3D.new()
		add_child(lesson_markers)
	var use_bubble_shader := ice_material != null and on_natural_ice
	var key := "%s:%d:%s" % [venue_id, 1 if use_bubble_shader else 0, JSON.stringify(list)]
	if key == lesson_key and next == lesson_next:
		return
	lesson_next = next
	# Diegetic frozen methane bubble rings under clear glass ice (zero neon HUD toruses on natural ice).
	var rings: Array[Vector4] = [Vector4.ZERO, Vector4.ZERO, Vector4.ZERO, Vector4.ZERO]
	var ring_count := 0
	if use_bubble_shader:
		for i in list.size():
			var t: Dictionary = list[i]
			if str(t.get("kind","")) == "bubble" and ring_count < 4:
				var pt := SimSpace.point(t.x, t.y, 0.0)
				rings[ring_count] = Vector4(pt.x, pt.z, float(t.r), 1.0 if i == next else 0.0)
				ring_count += 1
		ice_material.set_shader_parameter("bubble_ring_count", ring_count)
		ice_material.set_shader_parameter("bubble_rings", rings)
	elif ice_material != null:
		ice_material.set_shader_parameter("bubble_ring_count", 0)
	if key != lesson_key:
		lesson_key = key
		for child in lesson_markers.get_children():
			child.queue_free()
		lesson_nodes.clear()
		lesson_node_indices.clear()
		for i in list.size():
			var t: Dictionary = list[i]
			var kind := str(t.get("kind","marker"))
			if kind == "bubble" and use_bubble_shader:
				continue
			var node := MeshInstance3D.new()
			if kind == "cone":
				var cone := CylinderMesh.new()
				cone.top_radius = 0.0
				cone.bottom_radius = .25
				cone.height = .7
				node.mesh = cone
				node.position = SimSpace.point(t.x,t.y,.35)
			else:
				var torus := TorusMesh.new()
				torus.inner_radius = float(t.r)-.12
				torus.outer_radius = float(t.r)
				torus.rings = 48
				torus.ring_segments = 8
				node.mesh = torus
				node.position = SimSpace.point(t.x,t.y,.04)
			lesson_markers.add_child(node)
			lesson_nodes.append(node)
			lesson_node_indices.append(i)
	for j in lesson_nodes.size():
		var idx := lesson_node_indices[j]
		var kind := str(list[idx].get("kind","marker"))
		var color := Color("ff7a2f") if kind == "cone" else Color("9fe0b8") if kind == "checkpoint" else Color("b7d9eb") if kind == "bubble" else Color("d8c295")
		lesson_nodes[j].material_override = mat(color,.1,.4,2.5 if idx == next else .3)

func update_course(frame: Dictionary) -> void:
	var s = frame.get("state")
	if s is Dictionary:
		var blades = s.get("blade")
		if blades is Array and blades.size() >= 2:
			for i in 2:
				var bl = blades[i]
				if bl is Dictionary:
					blade_loads[i] = clampf(float(bl.get("normalLoad",350.0))/540.0,0.0,1.4)
					blade_skids[i] = clampf((float(bl.get("latSlipAccel",0.0))-.22)/2.4,0.0,1.0)
					blade_edges[i] = clampf(absf(float(bl.get("tilt",0.0)))/.85,0.0,1.0)
	var index := int(frame.rookie.index) if frame.mode == "rookie" else int(frame.run.collected)%12
	var pulse := 1.0 + sin(float(Time.get_ticks_msec())*.006)*.06
	if charge_sparks != null and is_instance_valid(charge_sparks) and s is Dictionary:
		var pos = s.get("pos")
		var vel = s.get("vel")
		if pos is Dictionary and vel is Dictionary:
			charge_sparks.position = SimSpace.point(float(pos.get("x",0.0)), float(pos.get("y",0.0)), .08)
			var spd := Vector2(float(vel.get("x",0.0)), float(vel.get("y",0.0))).length()
			var deep := maxf(blade_edges[0], blade_edges[1])
			var skid := maxf(blade_skids[0], blade_skids[1])
			charge_sparks.emitting = not bool(s.get("fallen",false)) and spd > 2.2 and (deep > .28 or skid > .18)
	# game/carvefeel.ts: the lobe being traced glows; the other waits faint.
	if frame.mode == "carvefeel":
		var cv = frame.get("carve")
		var lobe := int(cv.get("lobe",0)) if cv is Dictionary else 0
		for i in targets.size():
			var on := i == lobe
			targets[i].visible = true
			targets[i].position.y = .02
			var cm := target_materials[i]
			cm.albedo_color = Color("7fd3ff") if on else Color("3d5a6a")
			cm.emission = Color("7fd3ff")
			cm.emission_energy_multiplier = 1.6 if on else .1
			cm.emission_enabled = true
		return
	# game/floating.ts: the next beacon glows and bobs, reached ones go gold, the rest wait dim.
	if frame.mode == "floating":
		var fl = frame.get("floating")
		var fidx := int(fl.get("index",0)) if fl is Dictionary else 0
		for i in targets.size():
			var active := i == fidx
			var reached := i < fidx
			targets[i].visible = true
			targets[i].position.y = .05 + (0.05 + sin(float(Time.get_ticks_msec())*.006)*.03 if active else 0.0)
			targets[i].scale = Vector3.ONE * (pulse if active else (.85 if reached else 1.0))
			var fm := target_materials[i]
			var col := Color("f0c250") if reached else Color("ffb347") if active else Color("6b5a44")
			fm.albedo_color = col
			fm.emission = col
			fm.emission_energy_multiplier = 2.2 if active else (.7 if reached else .15)
			fm.emission_enabled = true
		return
	if frame.mode == "circuit":
		var c = frame.get("circuit")
		var cidx := int(c.get("index",0)) if c is Dictionary else 0
		var charge_norm := clampf(float(c.get("charge",25.0))/100.0,0.0,1.0) if c is Dictionary else .25
		if ice_material != null:
			ice_material.set_shader_parameter("circuit_charge",charge_norm)
		for i in targets.size():
			var active := i == cidx
			var cleared := i < cidx
			targets[i].visible = true
			targets[i].position.y = .05 + (0.04 + sin(float(Time.get_ticks_msec())*.007)*.025 if active else 0.0)
			targets[i].scale = Vector3.ONE * (pulse if active else (.9 if cleared else 1.0))
			var material := target_materials[i]
			var active_col := Color("ffbe42") if target_is_jump[i] else Color("44f5ff")
			var done_col := Color("f0c250")
			material.albedo_color = done_col if cleared else active_col if active else Color("2a7a78")
			material.emission = done_col if cleared else active_col
			material.emission_energy_multiplier = 2.1 if active else (.75 if cleared else .25)
			material.emission_enabled = true
		return
	if frame.mode == "glacier":
		var gl = frame.get("glacier")
		index = int(gl.get("index",0)) if gl is Dictionary else 0
	elif frame.mode != "rookie":
		for i in targets.size():
			var active := i == index
			targets[i].visible = active
			targets[i].position.y = .04 + (0.06 + sin(float(Time.get_ticks_msec())*.009)*.03 if active else 0.0)
			targets[i].scale = Vector3.ONE * (pulse if active else 1.0)
			var material := target_materials[i]
			material.albedo_color = Color("d5c29a")
			material.emission = Color("d5c29a")
			material.emission_energy_multiplier = 1.8 if active else 0.0
			material.emission_enabled = active
		return
	for i in targets.size():
		var active := i == index
		var cleared := i < index
		targets[i].visible = true
		targets[i].scale = Vector3.ONE * (pulse if active else (.84 if cleared else 1.0))
		var material := target_materials[i]
		var base := Color("e5b06d") if target_is_jump[i] else Color("9fc7d5")
		material.albedo_color = base.darkened(.62) if cleared else base if active else base.darkened(.28)
		material.emission = base if active else base.darkened(.35)
		material.emission_energy_multiplier = 1.5 if active else .18
		material.emission_enabled = true

# ── venues (tools/ice-lab/game/venues.ts) ───────────────────────────────────
# Presentation only: the ice, the boards and every sim number are the same in every venue.
# Light levels arrive as multipliers on the values _ready() builds, which ARE the Grand Prix
# arena, so apply_venue(grand-prix) changes nothing. Every number below is AUTHORED.

# Show the seats whose draw is over 1 - fraction. At .86 that is exactly today's house.
func set_crowd(fraction: float) -> void:
	if crowd_batch == null:
		return
	for i in crowd_base.size():
		var t: Transform3D = crowd_base[i]
		crowd_batch.set_instance_transform(i, t if crowd_fill[i] > 1.0-fraction else Transform3D(Basis().scaled(Vector3.ZERO),t.origin))

func apply_venue(v: Dictionary) -> void:
	venue_id = str(v.get("id","grand-prix"))
	var l: Dictionary = v.get("light",{})
	var lighting := str(v.get("lighting","arena"))
	var outdoor := bool(v.get("outdoor",false))
	roof.visible = not outdoor
	hall.visible = not outdoor
	if rink_glass != null:
		rink_glass.visible = not outdoor
	set_crowd(0.0 if outdoor else float(v.get("crowd",.86)))
	var banner := str(v.get("banner",""))
	for b in banner_nodes: b.visible = banner != ""
	for s in banner_signs:
		s.text = banner
		s.visible = banner != ""
	for s in fascia_signs: s.text = str(v.get("fascia",""))
	# The centre-hung board: today's own text at the Grand Prix, else the venue's name.
	venue_title = "GRAND PRIX" if venue_id == "grand-prix" else str(v.get("name","")).to_upper()
	jumbotron_last = ""
	for s in board_signs: s.text = "EDGEWORK\nGRAND PRIX  /  01" if venue_id == "grand-prix" else "EDGEWORK\n%s" % venue_title
	var env := arena_environment
	env.background_color = Color(str(l.get("sky","101724")))
	env.ambient_light_color = Color(str(l.get("ambient","bacddd")))
	env.ambient_light_energy = .16*float(l.get("ambientScale",1))
	env.fog_light_color = Color(str(l.get("fog","34465b")))
	env.fog_density = .0016*float(l.get("fogScale",1))
	env.volumetric_fog_density = .00085*float(l.get("fogScale",1))
	env.tonemap_exposure = 1.12*float(l.get("exposure",1))
	for k in key_lights.size():
		var light: DirectionalLight3D = key_lights[k][0]
		light.light_energy = float(key_lights[k][1])*float(l.get("keyScale",1))
		if k == 0: light.light_color = Color(str(l.get("key","e5efff")))
	# Only a fraction of the roof grid lit, spread evenly: the grid's 25 ranked by a stride of 7.
	var lit := float(l.get("fixtures",1))
	var fixture_scale := float(l.get("fixtureScale",1))
	var fixture_color := Color(str(l.get("fixtureColor","eaf2ff")))
	var string_lights := float(l.get("stringLights",0))
	for i in fixtures.size():
		var f := fixtures[i]
		f.visible = not outdoor and (float((i*7)%fixtures.size())+.5)/float(fixtures.size()) < lit
		f.light_color = fixture_color
		f.light_energy = 6.5*fixture_scale
	concrete_mat.albedo_color = Color("dfe8f2") if outdoor else Color("273644")
	charge_sparks = null
	for child in dressing.get_children():
		child.queue_free()
	var wash: Array = l.get("wash",[])
	var wash_sum := Vector3.ZERO
	for k in wash.size():
		var wc := Color(str(wash[k]))
		wash_sum += Vector3(wc.r,wc.g,wc.b)
		add_wash(wc, k, wash.size())
	if string_lights > 0:
		add_string_lights(fixture_color, string_lights)
	# The frozen river, alpine tarn, water treatment works, Silicon Bus, glacier fjord, aurora lake, obsidian caldera, circus & AI on Ice.
	var river: Dictionary = v.get("river",{})
	var on_river := not river.is_empty()
	var is_tarn := bool(v.get("tarn",false))
	var on_works := bool(v.get("works",false))
	var is_circuit := bool(v.get("circuit",false))
	var is_fjord := bool(v.get("fjord",false))
	var is_aurora := bool(v.get("aurora",false))
	var is_caldera := bool(v.get("caldera",false))
	var is_circus := bool(v.get("circus",false))
	var is_ai := bool(v.get("aiSpecial",false))
	on_natural_ice = on_river or is_fjord or is_aurora or is_caldera or is_circus or is_ai
	boards.visible = not on_river and not on_works and not is_circuit and not is_fjord and not is_aurora and not is_caldera and not is_circus and not is_ai
	floor_slab.visible = not on_river and not is_circuit and not is_fjord and not is_aurora and not is_caldera and not is_circus and not is_ai
	(ice_sheet.mesh as PlaneMesh).size = Vector2(640,300) if on_river or is_fjord else (Vector2(380,380) if is_circuit else Vector2(56,56))
	(key_lights[0][0] as DirectionalLight3D).rotation_degrees = Vector3(-11,-52,0) if is_tarn else (Vector3(-21,-38,0) if on_river else (Vector3(-48,-24,0) if is_circuit else (Vector3(-17,-125,0) if on_works else (Vector3(-16,-34,0) if is_fjord else (Vector3(-24,42,0) if is_aurora else (Vector3(-18,-142,0) if is_caldera else (Vector3(-54,-28,0) if is_circus else (Vector3(-42,30,0) if is_ai else key_rotation))))))))
	if trace_node != null:
		trace_node.material_override = circuit_trace_mat if is_circuit else trace_shader_mat
	if on_river:
		if is_tarn:
			if tarn_sky == null:
				var t_sky_mat := ProceduralSkyMaterial.new()
				t_sky_mat.sky_top_color = Color("13264c")
				t_sky_mat.sky_horizon_color = Color("e09160")
				t_sky_mat.ground_horizon_color = Color("8c7d78")
				t_sky_mat.ground_bottom_color = Color("2b3545")
				t_sky_mat.sky_curve = .22
				t_sky_mat.sun_angle_max = 16.0
				tarn_sky = Sky.new()
				tarn_sky.sky_material = t_sky_mat
			env.sky = tarn_sky
		else:
			if day_sky == null:
				var sky_mat := ProceduralSkyMaterial.new()
				sky_mat.sky_top_color = Color("4f7fb8")
				sky_mat.sky_horizon_color = Color(str(l.get("sky","a9c1dc")))
				sky_mat.ground_horizon_color = Color("c9d6e4")
				sky_mat.ground_bottom_color = Color("8d9aa8")
				sky_mat.sun_angle_max = 24.0
				day_sky = Sky.new()
				day_sky.sky_material = sky_mat
			env.sky = day_sky
		env.background_mode = Environment.BG_SKY
		# Haze on the far banks/peaks, with clear sky above them.
		env.fog_sky_affect = .25
		if is_tarn:
			add_tarn(v.get("stones",[]))
		else:
			add_river(v.get("stones",[]))
	elif on_works:
		if dusk_sky == null:
			var dusk_mat := ProceduralSkyMaterial.new()
			dusk_mat.sky_top_color = Color("0d1a28")
			dusk_mat.sky_horizon_color = Color("d9854a")
			dusk_mat.ground_horizon_color = Color("3a4a52")
			dusk_mat.ground_bottom_color = Color("1a2328")
			dusk_mat.sky_curve = .12
			dusk_mat.sun_angle_max = 6.0
			dusk_sky = Sky.new()
			dusk_sky.sky_material = dusk_mat
		env.sky = dusk_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .35
		TreatmentWorks.new(self,dressing).build(v.get("stones",[]))
	elif is_circuit:
		if circuit_sky == null:
			var c_sky := ProceduralSkyMaterial.new()
			c_sky.sky_top_color = Color("071828")
			c_sky.sky_horizon_color = Color("196b75")
			c_sky.ground_horizon_color = Color("104642")
			c_sky.ground_bottom_color = Color("071f1d")
			c_sky.sky_curve = .20
			c_sky.sun_angle_max = 14.0
			circuit_sky = Sky.new()
			circuit_sky.sky_material = c_sky
		env.sky = circuit_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .35
		add_circuit_board(v.get("stones",[]))
	elif is_fjord:
		if fjord_sky == null:
			var f_mat := ProceduralSkyMaterial.new()
			f_mat.sky_top_color = Color("1b4875")
			f_mat.sky_horizon_color = Color("9dc4e0")
			f_mat.ground_horizon_color = Color("26394d")
			f_mat.ground_bottom_color = Color("141f2b")   # AUTHORED
			f_mat.sky_curve = .22   # AUTHORED
			f_mat.sun_angle_max = 24.0
			fjord_sky = Sky.new()
			fjord_sky.sky_material = f_mat
		env.sky = fjord_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .25
		add_fjord(v.get("stones",[]))
	elif is_aurora:
		if aurora_sky == null:
			var a_mat := ProceduralSkyMaterial.new()
			a_mat.sky_top_color = Color("020611")
			a_mat.sky_horizon_color = Color("0b233a")
			a_mat.ground_horizon_color = Color("030913")
			a_mat.ground_bottom_color = Color("01040a")   # AUTHORED
			a_mat.sky_curve = .22   # AUTHORED
			a_mat.sun_angle_max = 6.0   # AUTHORED
			aurora_sky = Sky.new()
			aurora_sky.sky_material = a_mat
		env.sky = aurora_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .25
		add_aurora_lake()
	elif is_caldera:
		if caldera_sky == null:
			var cal_mat := ProceduralSkyMaterial.new()
			cal_mat.sky_top_color = Color("080e1d")
			cal_mat.sky_horizon_color = Color("8f3c26")
			cal_mat.ground_horizon_color = Color("28181b")
			cal_mat.ground_bottom_color = Color("120d12")   # AUTHORED
			cal_mat.sky_curve = .18   # AUTHORED
			cal_mat.sun_angle_max = 12.0   # AUTHORED
			caldera_sky = Sky.new()
			caldera_sky.sky_material = cal_mat
		env.sky = caldera_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .28
		add_caldera(v.get("stones",[]))
	elif is_circus:
		if circus_sky == null:
			var cir_mat := ProceduralSkyMaterial.new()
			cir_mat.sky_top_color = Color("14070d")
			cir_mat.sky_horizon_color = Color("5a1c28")
			cir_mat.ground_horizon_color = Color("261015")
			cir_mat.ground_bottom_color = Color("12070a")   # AUTHORED
			cir_mat.sky_curve = .24   # AUTHORED
			cir_mat.sun_angle_max = 8.0
			circus_sky = Sky.new()
			circus_sky.sky_material = cir_mat
		env.sky = circus_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .22
		add_circus(v.get("stones",[]))
	elif is_ai:
		if ai_sky == null:
			var ai_mat := ProceduralSkyMaterial.new()
			ai_mat.sky_top_color = Color("040614")
			ai_mat.sky_horizon_color = Color("181d4a")
			ai_mat.ground_horizon_color = Color("0a0d24")
			ai_mat.ground_bottom_color = Color("040510")   # AUTHORED
			ai_mat.sky_curve = .22   # AUTHORED
			ai_mat.sun_angle_max = 8.0
			ai_sky = Sky.new()
			ai_sky.sky_material = ai_mat
		env.sky = ai_sky
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = .26
		add_ai_special(v.get("stones",[]))
	else:
		env.background_mode = Environment.BG_COLOR
		env.fog_sky_affect = 1.0
	if outdoor and not on_river and not on_works and not is_circuit and not is_fjord and not is_aurora and not is_caldera and not is_circus and not is_ai and not v.has("pack"):
		add_pines()
		add_stars()
	if bool(v.get("kissAndCry",false)):
		add_kiss_and_cry()
	judges_material = null
	if bool(v.get("judges",false)):
		add_judges()
	if glass_material != null:
		glass_material.set_shader_parameter("sheen",clampf(lit*fixture_scale,.18,1.35))
	if ice_material != null:
		ice_material.set_shader_parameter("roof_strength",0.0 if outdoor else clampf(lit*fixture_scale,.15,1.35))
		ice_material.set_shader_parameter("fixture_tint",fixture_color)
		ice_material.set_shader_parameter("outdoor_mode",1.0 if outdoor else 0.0)
		ice_material.set_shader_parameter("river_mode",1.0 if on_river or is_fjord or is_aurora else 0.0)
		ice_material.set_shader_parameter("tarn_mode",1.0 if is_tarn or is_fjord else 0.0)
		ice_material.set_shader_parameter("fjord_mode",1.0 if is_fjord else 0.0)
		ice_material.set_shader_parameter("aurora_mode",1.0 if is_aurora else 0.0)
		ice_material.set_shader_parameter("circuit_mode",1.0 if is_circuit else 0.0)
		ice_material.set_shader_parameter("circuit_pulse",flash_policy)
		ice_material.set_shader_parameter("circuit_charge",0.25)
		ice_material.set_shader_parameter("caldera_mode",1.0 if is_caldera else 0.0)
		ice_material.set_shader_parameter("circus_mode",1.0 if is_circus else 0.0)
		ice_material.set_shader_parameter("ai_mode",1.0 if is_ai else 0.0)
		ice_material.set_shader_parameter("river_depth",3.4 if is_fjord else (2.0 if is_aurora else float(river.get("depth",1.1))))   # 3.4 m Unreal fjord parity; 2.0 m AUTHORED boreal lake
		ice_material.set_shader_parameter("sky_tint",Color(str(l.get("sky","a9c1dc"))))
		# A few old skaters' arcs on natural ice, a warm-up's worth in a rink.
		ice_material.set_shader_parameter("tracing_strength",.08 if is_tarn or is_fjord or is_aurora or is_caldera or is_circus or is_ai else (.1 if on_river else 1.0))
		var stones: Array = v.get("stones",[])
		var centres: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO, Vector3.ZERO, Vector3.ZERO]
		var radii: Array[Vector3] = [Vector3.ONE, Vector3.ONE, Vector3.ONE, Vector3.ONE]
		var count := mini(stones.size(), 4) if on_river or is_fjord or is_caldera or is_ai else 0
		for i in count:
			var rock := boulder_shape(stones[i])
			centres[i] = rock[0]
			radii[i] = rock[1]
		ice_material.set_shader_parameter("stone_count",count)
		ice_material.set_shader_parameter("stone_centres",centres)
		ice_material.set_shader_parameter("stone_radii",radii)
		ice_material.set_shader_parameter("bubble_ring_count",0)
		ice_material.set_shader_parameter("bubble_rings",[Vector4.ZERO,Vector4.ZERO,Vector4.ZERO,Vector4.ZERO])
		ice_material.set_shader_parameter("string_light_strength",clampf(string_lights,0.0,1.5))
		ice_material.set_shader_parameter("string_light_tint",fixture_color)
		var wash_avg := Color(.35,.52,1.0) if wash.is_empty() else Color(wash_sum.x/float(wash.size()),wash_sum.y/float(wash.size()),wash_sum.z/float(wash.size()))
		ice_material.set_shader_parameter("wash_tint",wash_avg)
		ice_material.set_shader_parameter("wash_strength",0.0 if wash.is_empty() else (1.0 if lighting == "gala" else .55))
	var use_led_boards := (not outdoor) and (not on_works) and (lighting in ["arena","broadcast","gala"])
	if board_leds != null:
		board_leds.visible = use_led_boards
	for lbl in rink_board_labels:
		lbl.visible = not use_led_boards
	var sheet_col := Color(.71,.78,.85)
	var led_base := Color(.03,.08,.22)
	var led_accent := Color(.14,.56,.98)
	var led_alt := Color(.28,.30,.90)
	var led_bounce := .78 if use_led_boards else 0.0
	var pool_strength := .18
	var pool_radius := 6.5
	var beam_col := Color(.86,.93,1.0)
	if lighting == "broadcast":
		sheet_col = Color(.68,.75,.83)
		led_base = Color(.08,.04,.20)
		led_accent = Color(.95,.20,.62)
		led_alt = Color(.22,.44,1.0)
		led_bounce = 1.05
		pool_strength = .24
		pool_radius = 6.2
	elif lighting == "gala":
		sheet_col = Color(.08,.22,.56)
		led_base = Color(.015,.035,.14)
		led_accent = Color(.16,.48,1.0)
		led_alt = Color(.46,.22,.92)
		led_bounce = .62
		pool_strength = 1.0
		pool_radius = 4.8
		beam_col = Color(.86,.94,1.0)
	elif lighting in ["club","dawn"]:
		sheet_col = Color(.80,.86,.90)
		pool_strength = 0.0
	elif outdoor:
		sheet_col = Color(.60,.68,.78)
		pool_strength = 0.0
	if ice_material != null:
		ice_material.set_shader_parameter("surround_tint",Color(.025,.075,.22) if lighting == "gala" else Color(.09,.13,.19))
		ice_material.set_shader_parameter("sheet_tint",sheet_col)
		ice_material.set_shader_parameter("board_led_strength",led_bounce)
		ice_material.set_shader_parameter("board_led_color",led_accent)
		ice_material.set_shader_parameter("board_led_alt",led_alt)
		ice_material.set_shader_parameter("spot_pool_strength",pool_strength)
		ice_material.set_shader_parameter("spot_pool_color",Color(.82,.93,1.0) if lighting == "gala" else Color(.96,.98,1.0))
		ice_material.set_shader_parameter("spot_pool_radius",pool_radius)
	if lighting == "gala":
		env.ambient_light_energy = .10*float(l.get("ambientScale",1))
	if follow_spot != null:
		if lighting == "gala":
			follow_spot.visible = true
			follow_base_energy = 42.0
			follow_spot.spot_angle = 13.0
			follow_spot.light_volumetric_fog_energy = 4.2
			follow_spot.light_color = Color("fff6e8")
		elif lighting == "broadcast":
			follow_spot.visible = true
			follow_base_energy = 10.5
			follow_spot.spot_angle = 20.0
			follow_spot.light_volumetric_fog_energy = 2.0
			follow_spot.light_color = Color("f6f9ff")
		elif lighting == "arena":
			follow_spot.visible = true
			follow_base_energy = 8.0
			follow_spot.spot_angle = 21.0
			follow_spot.light_volumetric_fog_energy = 1.75
			follow_spot.light_color = Color("f4f8ff")
		elif lighting == "club":
			follow_spot.visible = true
			follow_base_energy = 3.2
			follow_spot.spot_angle = 26.0
			follow_spot.light_volumetric_fog_energy = .75
			follow_spot.light_color = Color("fff0d8")
		else:
			follow_spot.visible = false
		follow_spot.light_energy = follow_base_energy
	if beam_mat != null:
		beam_mat.set_shader_parameter("beam_color",beam_col)
		beam_mat.set_shader_parameter("intensity",0.0 if outdoor else (.28 if lighting == "gala" else (.16 if lighting in ["arena","broadcast"] else .07)))
	if ribbon_led_mat != null:
		ribbon_led_mat.set_shader_parameter("base_color",led_base)
		ribbon_led_mat.set_shader_parameter("accent_color",led_accent)
		ribbon_led_mat.set_shader_parameter("secondary_color",led_alt)
		ribbon_led_mat.set_shader_parameter("brightness",0.0 if outdoor else (.60 if lighting == "gala" else (1.28 if lighting == "broadcast" else 1.05)))
	if board_led_mat != null:
		board_led_mat.set_shader_parameter("base_color",led_base)
		board_led_mat.set_shader_parameter("accent_color",led_accent)
		board_led_mat.set_shader_parameter("secondary_color",led_alt)
		board_led_mat.set_shader_parameter("brightness",0.0 if not use_led_boards else (.55 if lighting == "gala" else (1.25 if lighting == "broadcast" else 1.02)))
	if jumbotron_mat != null:
		jumbotron_mat.set_shader_parameter("brightness",0.0 if outdoor else (1.15 if lighting in ["broadcast","gala"] else .95))
	if crowd_material != null:
		flash_base = 0.0 if outdoor else (1.0 if lighting == "broadcast" else (.78 if lighting == "arena" else (.55 if lighting == "gala" else 0.0)))
		refresh_flashes()
	show_saved_ambient = env.ambient_light_energy
	show_saved_key.clear()
	for pair in key_lights:
		show_saved_key.append(float((pair[0] as DirectionalLight3D).light_energy))
	show_saved_fix_vis.clear()
	show_saved_fix_energy.clear()
	for fx_light in fixtures:
		show_saved_fix_vis.append(fx_light.visible)
		show_saved_fix_energy.append(fx_light.light_energy)
	if follow_spot != null:
		show_saved_spot_vis = follow_spot.visible
		show_saved_spot_energy = follow_base_energy
		show_saved_spot_angle = follow_spot.spot_angle
		show_saved_spot_fog = follow_spot.light_volumetric_fog_energy
		show_saved_spot_color = follow_spot.light_color
	show_applied_down = -1.0
	# fx/venues: a rink from the venue pack builds over what the table described. Without it the table stands.
	if v.has("pack"):
		dress_from_pack(v)

func set_show_lighting(active: bool, lights_down: float) -> void:
	var d := clampf(lights_down, 0.0, 1.0)
	if active == show_active and (not active or absf(d - show_applied_down) < .005):
		return
	show_active = active
	show_applied_down = d if active else -1.0
	if arena_environment == null:
		return
	if not active:
		arena_environment.ambient_light_energy = show_saved_ambient
		for k in mini(key_lights.size(), show_saved_key.size()):
			(key_lights[k][0] as DirectionalLight3D).light_energy = show_saved_key[k]
		for i in mini(fixtures.size(), show_saved_fix_energy.size()):
			fixtures[i].visible = show_saved_fix_vis[i]
			fixtures[i].light_energy = show_saved_fix_energy[i]
		if follow_spot != null:
			follow_spot.visible = show_saved_spot_vis
			follow_base_energy = show_saved_spot_energy
			follow_spot.spot_angle = show_saved_spot_angle
			follow_spot.light_volumetric_fog_energy = show_saved_spot_fog
			follow_spot.light_color = show_saved_spot_color
			follow_spot.light_energy = follow_base_energy
		return
	arena_environment.ambient_light_energy = lerpf(show_saved_ambient, minf(show_saved_ambient, .045), d)
	for k in mini(key_lights.size(), show_saved_key.size()):
		(key_lights[k][0] as DirectionalLight3D).light_energy = show_saved_key[k] * (1.0 - .80 * d)
	for i in mini(fixtures.size(), show_saved_fix_energy.size()):
		fixtures[i].light_energy = show_saved_fix_energy[i] * (1.0 - .85 * d)
	if follow_spot != null:
		follow_spot.visible = true
		follow_base_energy = lerpf(show_saved_spot_energy, maxf(show_saved_spot_energy, 38.0), d)
		follow_spot.spot_angle = lerpf(show_saved_spot_angle, 13.5, d)
		follow_spot.light_volumetric_fog_energy = lerpf(show_saved_spot_fog, 4.2, d)
		follow_spot.light_color = show_saved_spot_color.lerp(Color("fff6e8"), d)
		follow_spot.light_energy = follow_base_energy * (1.0 + celebrate_pulse * .42 * flash_policy)

func dress_from_pack(v: Dictionary) -> void:
	if not ResourceLoader.exists("res://fx/venues/venue_pack.gd"):
		return
	var venue_pack = load("res://fx/venues/venue_pack.gd")
	if venue_pack is GDScript and venue_pack.can_instantiate():
		venue_pack.dress(self,v)

# A coloured spot on the ice from high in the roof, one of `count` around the sheet.
func add_wash(color: Color, k: int, count: int) -> void:
	var a := TAU*float(k)/float(maxi(1,count)) + .4
	var spot := SpotLight3D.new()
	spot.position = Vector3(cos(a)*16,14,sin(a)*12)
	dressing.add_child(spot)
	spot.look_at(Vector3(cos(a+1.6)*6,0,sin(a+1.6)*5),Vector3.UP)
	spot.spot_range = 34
	spot.spot_angle = 17
	spot.spot_angle_attenuation = 1.4
	spot.light_color = color
	spot.light_energy = 22.0
	spot.light_volumetric_fog_energy = 2.2

# The outdoor rink: posts round the boards, bulbs strung between them, and warm pools of light.
func add_string_lights(color: Color, strength: float) -> void:
	var points: Array[Vector3] = []
	var path: Array[Vector2] = []
	for corner in 4:
		var centre := Vector2(19 if corner in [0,3] else -19,19 if corner<2 else -19)
		for segment in 7:
			var a := deg_to_rad(float(corner)*90+float(segment)*15)
			path.append(centre+Vector2(cos(a),sin(a))*10.2)
	# Walk the loop, a bulb every 0.9 m, sagging between posts every 6 m.
	var post := mat(Color("1a1d24"),.3,.6)
	var since := 0.0
	for i in path.size():
		var a2: Vector2 = path[i]
		var b2: Vector2 = path[(i+1)%path.size()]
		var n := int(ceil(a2.distance_to(b2)/.9))
		for j in n:
			var p2 := a2.lerp(b2,float(j)/float(n))
			var s := fmod(since,6.0)/6.0
			points.append(Vector3(p2.x,2.25-.35*sin(PI*s),p2.y))
			if fmod(since,6.0) < .9:
				box(Vector3(.08,2.3,.08),Vector3(p2.x,1.15,p2.y),post,dressing)
			since += a2.distance_to(b2)/float(n)
	var bulb := SphereMesh.new()
	bulb.radius = .05
	bulb.height = .1
	var glow := mat(color,0,.4,4.0*strength)
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.mesh = bulb
	batch.instance_count = points.size()
	for i in points.size():
		batch.set_instance_transform(i,Transform3D(Basis(),points[i]))
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	node.material_override = glow
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dressing.add_child(node)
	for i in range(0,points.size(),maxi(1,points.size()/14)):
		var omni := OmniLight3D.new()
		omni.position = points[i]-Vector3(0,.2,0)
		omni.omni_range = 9
		omni.light_color = color
		omni.light_energy = 1.1*strength
		omni.shadow_enabled = false
		dressing.add_child(omni)

# A ring of pines past the snow, seeded so the treeline is the same every night.
func add_pines() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 1214
	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 1.0
	cone.height = 1.0
	cone.radial_segments = 8
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for i in 90:
		var a := rng.randf()*TAU
		var r := rng.randf_range(40,62)
		var h := rng.randf_range(6,12)
		var w := h*rng.randf_range(.28,.36)
		transforms.append(Transform3D(Basis().scaled(Vector3(w,h,w)),Vector3(cos(a)*r,h*.5-.1,sin(a)*r)))
		colors.append(Color("0f2a22").lerp(Color("1d3b30"),rng.randf()))
	var tree := mat(Color.WHITE,0,.9)
	tree.vertex_color_use_as_albedo = true
	instances(cone,transforms,colors,tree,dressing)

func add_stars() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 1115
	var dot := SphereMesh.new()
	dot.radius = .18
	dot.height = .36
	dot.radial_segments = 4
	dot.rings = 2
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.mesh = dot
	batch.instance_count = 320
	for i in 320:
		var a := rng.randf()*TAU
		var up := rng.randf_range(.25,1.4)
		var d := 110.0
		batch.set_instance_transform(i,Transform3D(Basis().scaled(Vector3.ONE*rng.randf_range(.5,1.3)),Vector3(cos(a)*d*cos(up),d*sin(up),sin(a)*d*cos(up))))
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	node.material_override = mat(Color("dfe8ff"),0,1,3.0)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dressing.add_child(node)

# The Kiss & Cry, dressed rinkside behind the -z boards: a backdrop, a bench, flowers, two lamps.
func add_kiss_and_cry() -> void:
	var at := Vector3(13,0,-29.9)
	box(Vector3(3.4,2.6,.08),at+Vector3(0,1.3,-.55),mat(Color("2b3d5c"),.1,.45),dressing)
	box(Vector3(3.6,.1,.12),at+Vector3(0,2.62,-.53),mat(Color("bea775"),.6,.35),dressing)
	box(Vector3(1.9,.45,.5),at+Vector3(0,.22,0),mat(Color("1f2a3a"),0,.7),dressing)
	var title := sign_text("KISS & CRY",at+Vector3(0,2.05,-.5),.012,Color("e9eef6"),0.0,dressing)
	title.layers = 1
	for k in 7:
		var flower := MeshInstance3D.new()
		var ball := SphereMesh.new()
		ball.radius = .07
		ball.height = .14
		flower.mesh = ball
		flower.material_override = mat([Color("e8577a"),Color("f2c94c"),Color("f7f1e8")][k%3],0,.6)
		flower.position = at+Vector3(-.75+k*.04,.5,.12+k*.02)
		dressing.add_child(flower)
	for side in [-1,1]:
		var lamp := SpotLight3D.new()
		lamp.position = at+Vector3(side*1.9,3.2,1.2)
		dressing.add_child(lamp)
		lamp.look_at(at+Vector3(0,.8,-.3),Vector3.UP)
		lamp.spot_range = 7
		lamp.spot_angle = 32
		lamp.light_color = Color("fff1dc")
		lamp.light_energy = 4.0

# The judges' panel (venues.ts judges): nine judges at a draped table on a low riser, rinkside at
# centre ice behind the -z boards, in the 2.7 m between the boards (back face z -28.11) and the
# first row of stands (z -30.8); the Kiss & Cry is further along the same side, x 11.2 to 14.8.
# The judges are the crowd's seated body (tools/build_spectator.py) on their own crowd material:
# they watch the skater but never cheer (update_crowd gives them only her position).
const JUDGES := 9
const JUDGE_PITCH := 1.05
const RISER := .6
var judges_material: ShaderMaterial

func add_judges() -> void:
	var z_seat := -29.75
	var span := float(JUDGES)*JUDGE_PITCH+.4
	box(Vector3(span+.6,RISER,2.3),Vector3(0,RISER*.5,-29.55),mat(Color("1a222e"),0,.85),dressing)
	# A draped divider behind the chairs, against the first row: from the ice it sets the panel
	# apart from the stands (without it the judges read as more crowd at eye height).
	var drape := mat(Color("1f2d48"),0,.8)
	box(Vector3(span+.6,1.7,.06),Vector3(0,RISER+.85,-30.68),drape,dressing)
	box(Vector3(span+.6,.05,.08),Vector3(0,RISER+1.72,-30.68),mat(Color("bea775"),.6,.35),dressing)
	# The table, its skirt toward the ice and a brass rail along the skirt's top.
	var desk := RISER+.74
	box(Vector3(span,.05,.75),Vector3(0,desk,-28.95),mat(Color("2b3442"),.1,.45),dressing)
	box(Vector3(span,.72,.03),Vector3(0,RISER+.37,-28.6),mat(Color("1f2d48"),0,.75),dressing)
	box(Vector3(span,.035,.04),Vector3(0,desk-.07,-28.585),mat(Color("bea775"),.6,.35),dressing)
	var chair := mat(Color("161b24"),.2,.6)
	var bezel := mat(Color("0c0f14"),.3,.4)
	var glow := mat(Color("a9c8ff"),0,.3,1.1)
	var rng := RandomNumberGenerator.new()
	rng.seed = 1906   # the same panel every time, so the stills are repeatable
	var suits := [Color("1b2230"),Color("26272b"),Color("353b47"),Color("1d2c45"),Color("3d3238")]
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_colors = true
	batch.use_custom_data = true
	var scene: Node = load("res://assets/generated/spectator.glb").instantiate()
	batch.mesh = scene.find_children("*","MeshInstance3D",true,false)[0].mesh
	scene.free()
	batch.instance_count = JUDGES
	for i in JUDGES:
		var x := (float(i)-float(JUDGES-1)*.5)*JUDGE_PITCH
		box(Vector3(.46,.06,.44),Vector3(x,RISER+SEAT_HEIGHT-.04,z_seat),chair,dressing)
		box(Vector3(.46,.5,.05),Vector3(x,RISER+SEAT_HEIGHT+.27,z_seat-.25),chair,dressing)
		# The model faces its +Z, which is the ice from here; each settled a little their own way.
		var size := rng.randf_range(.95,1.05)
		var facing := Basis(Vector3.UP,rng.randf_range(-.08,.08)).scaled(Vector3.ONE*size)
		batch.set_instance_transform(i,Transform3D(facing,Vector3(x,RISER,z_seat-.02)))
		batch.set_instance_color(i,(suits[rng.randi()%suits.size()] as Color).darkened(.35))
		var skin := Color("a07a62").lerp(Color("47332a"),pow(rng.randf(),1.5))
		batch.set_instance_custom_data(i,Color(skin.r,skin.g,skin.b,rng.randf()))
		# A scoring screen on the desk, tipped back, lit toward its judge.
		var screen := Node3D.new()
		screen.position = Vector3(x+.18,desk+.14,-28.98)
		screen.rotation.x = .22
		dressing.add_child(screen)
		box(Vector3(.36,.24,.03),Vector3.ZERO,bezel,screen)
		box(Vector3(.32,.2,.004),Vector3(0,0,-.017),glow,screen)
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	judges_material = ShaderMaterial.new()
	judges_material.shader = load("res://shaders/crowd.gdshader")
	node.material_override = judges_material
	dressing.add_child(node)

# ---- The frozen river (game/venues.ts "frozen-river") ----
# The river runs along x, about 84 m between its banks, and bends away at both ends so the view down
# it closes on a bank. shaders/ice.gdshader draws its bed from the same centreline and width.
const RIVER_HALF := 42.0

static func river_centre(x: float) -> float:
	if x > 50.0: return .0012*(x-50.0)*(x-50.0)
	if x < -50.0: return -.0012*(x+50.0)*(x+50.0)
	return 0.0

static func river_half(x: float) -> float:
	return RIVER_HALF+2.5*sin(x*.031+1.3)+1.5*sin(x*.083)

# A stone (sim metres) as the ellipsoid its boulder is built on: [centre, radii], world metres. It
# stands `height` above the ice and meets the ice at radius r; below, it runs on into the bed.
static func boulder_shape(stone: Dictionary) -> Array:
	var height := float(stone.get("height",1.25))
	var below := .35
	var b := height+below
	var a := float(stone.get("r",1.4))/sqrt(1.0-pow(below/b,2.0))
	return [SimSpace.point(stone.x,stone.y,-below),Vector3(a,b,a)]

# Ground height across the banks: the shore runs on down under the ice, then rises through snow to
# wooded slopes 6 m and more above the river.
static func bank_height(x: float, z: float, noise: FastNoiseLite) -> float:
	var d := absf(z-river_centre(x))-river_half(x)
	var rise := d*.15 if d < 0.0 else 5.5*smoothstep(0.0,22.0,d)+.05*d
	return -.35+rise+noise.get_noise_2d(x,z)*(.3+3.0*smoothstep(0.0,30.0,maxf(d,0.0)))

func add_river(stones: Array) -> void:
	var snow := ShaderMaterial.new()
	snow.shader = load("res://shaders/snow.gdshader")
	var noise := FastNoiseLite.new()
	noise.seed = 1211
	noise.frequency = .012
	noise.fractal_octaves = 4
	add_banks(snow,noise)
	var shovelled := snow.duplicate() as ShaderMaterial
	shovelled.set_shader_parameter("earth_shows",0.0)
	add_snowbank(shovelled)
	add_river_pines(noise)
	var rock := ShaderMaterial.new()
	rock.shader = load("res://shaders/rock.gdshader")
	for i in stones.size():
		var shape := boulder_shape(stones[i])
		var node := MeshInstance3D.new()
		node.mesh = boulder_mesh(shape[1],77+i,48)
		node.material_override = rock
		node.position = shape[0]
		node.rotation.y = .7+float(i)
		# The ice mirrors it, as it mirrors the boards in a rink.
		node.layers = 1|MIRROR_LAYER
		dressing.add_child(node)
	# Smaller stones along both shores, half in the snow.
	var rng := RandomNumberGenerator.new()
	rng.seed = 1212
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for k in 46:
		var x := rng.randf_range(-160,160)
		var side := -1.0 if k%2 else 1.0
		var z := river_centre(x)+side*(river_half(x)+rng.randf_range(-1.0,9.0))
		var s := rng.randf_range(.25,1.1)
		transforms.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(s*rng.randf_range(1,1.5),s*.7,s)),Vector3(x,bank_height(x,z,noise)-s*.25,z)))
		colors.append(Color.WHITE)
	instances(boulder_mesh(Vector3.ONE,91,20),transforms,colors,rock,dressing)

# Both banks, each a strip lofted along the river: rows at set distances from the shore, finest
# at the waterline, so the shore follows a row and never zigzags across the grid.
func add_banks(snow: Material, noise: FastNoiseLite) -> void:
	var rows := [-4.0,-2.0,-1.0,-.4,0.0,.5,1.0,1.8,2.8,4.0,5.5,7.5,10.0,13.0,17.0,22.0,28.0,36.0,46.0,58.0,72.0,90.0,115.0]
	var n := rows.size()
	for side: float in [-1.0,1.0]:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var columns := 0
		var x := -330.0
		while x <= 330.0:
			for u: float in rows:
				var z := river_centre(x)+side*(river_half(x)+u)
				st.add_vertex(Vector3(x,bank_height(x,z,noise),z))
			columns += 1
			x += 3.0
		for i in columns-1:
			for j in n-1:
				var a := i*n+j
				var b := a+n
				st.add_index(a); st.add_index(b); st.add_index(a+1)
				st.add_index(b); st.add_index(b+1); st.add_index(a+1)
		st.generate_normals()
		var node := MeshInstance3D.new()
		node.mesh = st.commit()
		node.material_override = snow
		dressing.add_child(node)

# Where the boards would stand, the snow shovelled off the sheet: a lumpy bank, waist-low, round
# the sheet's rounded edge. Its inner foot lies on the boards' line, where the skater stops.
func add_snowbank(snow: Material) -> void:
	var path: Array[Vector2] = []
	var normals: Array[Vector2] = []
	var corners := [Vector2(19,19),Vector2(-19,19),Vector2(-19,-19),Vector2(19,-19)]
	for c in 4:
		var start := float(c)*PI*.5
		for k in 13:
			var a := start+PI*.5*float(k)/12.0
			normals.append(Vector2(cos(a),sin(a)))
			path.append(corners[c]+Vector2(cos(a),sin(a))*9.0)
		var out := Vector2(cos(start+PI*.5),sin(start+PI*.5))
		var from: Vector2 = corners[c]+out*9.0
		var to: Vector2 = corners[(c+1)%4]+out*9.0
		for k in range(1,26):
			path.append(from.lerp(to,float(k)/26.0))
			normals.append(out)
	var noise := FastNoiseLite.new()
	noise.seed = 77
	noise.frequency = .18
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var J := 10
	var n := path.size()
	for i in n:
		var lump := .75+.5*(noise.get_noise_1d(float(i)*1.3)*.5+.5)
		var width := 1.9*(.85+.3*(noise.get_noise_1d(float(i)*.7+40.0)*.5+.5))
		for j in J+1:
			var s := -1.0+2.0*float(j)/float(J)
			var h := .62*lump*pow(maxf(0.0,1.0-s*s),.6)+noise.get_noise_2d(float(i)*2.0,s*3.0)*.06-.03
			var p2: Vector2 = path[i]+normals[i]*(s*width*.5+width*.5-.35)
			st.add_vertex(Vector3(p2.x,h,p2.y))
	for i in n:
		var i2 := (i+1)%n
		for j in J:
			var a := i*(J+1)+j
			var b := i2*(J+1)+j
			st.add_index(a); st.add_index(b); st.add_index(a+1)
			st.add_index(b); st.add_index(b+1); st.add_index(a+1)
	st.generate_normals()
	var node := MeshInstance3D.new()
	node.mesh = st.commit()
	node.material_override = snow
	node.layers = 1|MIRROR_LAYER
	dressing.add_child(node)

func add_river_pines(noise: FastNoiseLite) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 1213
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	while transforms.size() < 520:
		var x := rng.randf_range(-320,320)
		var side := -1.0 if rng.randf() < .5 else 1.0
		var u := 5.0+pow(rng.randf(),1.6)*100.0
		var z := river_centre(x)+side*(river_half(x)+u)
		# Open ground here and there along each bank.
		if noise.get_noise_2d(x*.6,z*.6) < -.25: continue
		var h := rng.randf_range(8,18)*(.7 if u < 9.0 else 1.0)
		var w := h*rng.randf_range(.30,.40)
		transforms.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(w,h,w)),Vector3(x,bank_height(x,z,noise)-.3,z)))
		var tone := rng.randf_range(.8,1.05)
		colors.append(Color(tone,tone,tone))
	var tree := mat(Color.WHITE,0,.92)
	tree.vertex_color_use_as_albedo = true
	# pine_mesh's colours are sRGB hex; read as linear they lift the dark needles to mint.
	tree.vertex_color_is_srgb = true
	tree.cull_mode = BaseMaterial3D.CULL_DISABLED
	instances(pine_mesh(),transforms,colors,tree,dressing)

# A spruce a metre tall, scaled per tree: a trunk and six drooping tiers, dark needles beneath and
# snow lying on each tier (vertex colours, which the tree material takes).
func pine_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var bark := Color("3a2b20")
	ring_band(st,9,0.0,.035,.2,.02,bark,bark,0)
	for t in 6:
		var f := float(t)/6.0
		var low := .1+f*.74
		var rad := .5*(1.0-f*.8)
		var top := low+.28-.06*f
		# Spruce greens, saturated: a warm noon sun through AgX greys a dull dark green to khaki.
		var needle := Color("04281a").lerp(Color("0c3a22"),f)
		var dusting := Color("dfe7ee").lerp(needle,.88)
		ring_band(st,9,low-.05,rad,low+.12,rad*.5,needle,needle,t+1)
		ring_band(st,9,low+.12,rad*.5,top,0.0,dusting,Color("e6edf3"),t+1)
	st.index()
	st.generate_normals()
	return st.commit()

func ring_band(st: SurfaceTool, seg: int, y0: float, r0: float, y1: float, r1: float, c0: Color, c1: Color, tier: int) -> void:
	for k in seg:
		var a0 := TAU*float(k)/float(seg)+float(tier)*.7
		var a1 := TAU*float(k+1)/float(seg)+float(tier)*.7
		var w0 := 1.0+.16*sin(float(k)*2.3+float(tier)*1.7)
		var w1 := 1.0+.16*sin(float((k+1)%seg)*2.3+float(tier)*1.7)
		var b0 := Vector3(cos(a0)*r0*w0,y0,sin(a0)*r0*w0)
		var b1 := Vector3(cos(a1)*r0*w1,y0,sin(a1)*r0*w1)
		var t0 := Vector3(cos(a0)*r1*w0,y1,sin(a0)*r1*w0)
		var t1 := Vector3(cos(a1)*r1*w1,y1,sin(a1)*r1*w1)
		st.set_color(c0); st.add_vertex(b0)
		st.set_color(c1); st.add_vertex(t0)
		st.set_color(c0); st.add_vertex(b1)
		st.set_color(c0); st.add_vertex(b1)
		st.set_color(c1); st.add_vertex(t0)
		st.set_color(c1); st.add_vertex(t1)

# A boulder on an ellipsoid of these radii: rounded by the river, lumpy where it split.
func boulder_mesh(radii: Vector3, seed: int, detail: int) -> ArrayMesh:
	var sphere := SphereMesh.new()
	sphere.radial_segments = detail
	sphere.rings = detail/2
	var arrays := sphere.get_mesh_arrays()
	var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var index: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	var noise := FastNoiseLite.new()
	noise.seed = seed
	noise.frequency = .8
	noise.fractal_octaves = 4
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in index:
		var n := verts[i].normalized()
		st.add_vertex(n*(1.0+.14*noise.get_noise_3dv(n*1.6)+.04*noise.get_noise_3dv(n*5.0))*radii)
	st.index()
	st.generate_normals()
	return st.commit()

# ── The Glacial Tarn (game/venues.ts "alpine-tarn") ──────────────────────────
# A high-altitude glacial basin surrounded by snow slopes, spruce coves, and a 360° golden-hour
# alpine ridge silhouette. Three granite erratics stand up through the black glass ice.

static func tarn_shore_radius(angle: float) -> float:
	return 56.0 + 7.5 * cos(angle * 2.0 - .4) + 4.0 * sin(angle * 3.0 + 1.1) + 2.5 * cos(angle * 5.0 + .6)

static func tarn_height(x: float, z: float, noise: FastNoiseLite) -> float:
	var ang := atan2(z, x)
	var dist := Vector2(x, z).length() - tarn_shore_radius(ang)
	var rise := dist * .14 if dist < 0.0 else 7.0 * smoothstep(0.0, 26.0, dist) + .14 * dist
	return -.45 + rise + noise.get_noise_2d(x, z) * (.35 + 4.5 * smoothstep(0.0, 35.0, maxf(dist, 0.0)))

func add_tarn(stones: Array) -> void:
	var snow := ShaderMaterial.new()
	snow.shader = load("res://shaders/snow.gdshader")
	var noise := FastNoiseLite.new()
	noise.seed = 2026
	noise.frequency = .011
	noise.fractal_octaves = 4
	add_tarn_basin(snow, noise)
	var shovelled := snow.duplicate() as ShaderMaterial
	shovelled.set_shader_parameter("earth_shows", 0.0)
	add_snowbank(shovelled)
	add_tarn_pines(noise)
	add_alpine_ridges()
	add_tarn_diamond_dust()
	var rock := ShaderMaterial.new()
	rock.shader = load("res://shaders/rock.gdshader")
	add_tarn_outcrops(rock, noise)
	for i in stones.size():
		var shape := boulder_shape(stones[i])
		var node := MeshInstance3D.new()
		node.mesh = boulder_mesh(shape[1], 131 + i * 17, 48)
		node.material_override = rock
		node.position = shape[0]
		node.rotation.y = .45 + float(i) * 1.35
		# The black glass ice mirrors every granite erratic.
		node.layers = 1 | MIRROR_LAYER
		dressing.add_child(node)
	# Shoreline granite talus around the basin's edge.
	var rng := RandomNumberGenerator.new()
	rng.seed = 2027
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for k in 56:
		var ang := rng.randf() * TAU
		var r := tarn_shore_radius(ang) + rng.randf_range(-1.5, 11.0)
		var x := cos(ang) * r
		var z := sin(ang) * r
		var s := rng.randf_range(.35, 1.45)
		transforms.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s * rng.randf_range(1.0, 1.55), s * .75, s)), Vector3(x, tarn_height(x, z, noise) - s * .25, z)))
		colors.append(Color.WHITE)
	instances(boulder_mesh(Vector3.ONE, 151, 20), transforms, colors, rock, dressing)

func add_tarn_basin(snow: Material, noise: FastNoiseLite) -> void:
	var rings := [-4.0, -1.5, 0.0, 1.0, 2.5, 5.0, 9.0, 15.0, 24.0, 36.0, 52.0, 74.0, 102.0, 138.0]
	var segs := 96
	var n := rings.size()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in segs + 1:
		var ang := TAU * float(i) / float(segs)
		var base_r := tarn_shore_radius(ang)
		var ca := cos(ang)
		var sa := sin(ang)
		for u: float in rings:
			var r := base_r + u
			var x := ca * r
			var z := sa * r
			st.add_vertex(Vector3(x, tarn_height(x, z, noise), z))
	for i in segs:
		for j in n - 1:
			var a := i * n + j
			var b := a + n
			st.add_index(a); st.add_index(a + 1); st.add_index(b)
			st.add_index(b); st.add_index(a + 1); st.add_index(b + 1)
	st.generate_normals()
	var node := MeshInstance3D.new()
	node.mesh = st.commit()
	node.material_override = snow
	dressing.add_child(node)

func add_tarn_pines(noise: FastNoiseLite) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 2028
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	while transforms.size() < 280:
		var ang := rng.randf() * TAU
		var u := 6.0 + pow(rng.randf(), 1.5) * 68.0
		var r := tarn_shore_radius(ang) + u
		var x := cos(ang) * r
		var z := sin(ang) * r
		# Keep open rocky gullies and golden-hour sightlines clear.
		if noise.get_noise_2d(x * .55, z * .55) < -.15: continue
		var h := rng.randf_range(7.0, 15.0) * (.75 if u < 12.0 else 1.0)
		var w := h * rng.randf_range(.28, .38)
		transforms.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(w, h, w)), Vector3(x, tarn_height(x, z, noise) - .3, z)))
		var tone := rng.randf_range(.75, 1.0)
		colors.append(Color(tone, tone, tone))
	var tree := mat(Color.WHITE, 0, .92)
	tree.vertex_color_use_as_albedo = true
	tree.vertex_color_is_srgb = true
	tree.cull_mode = BaseMaterial3D.CULL_DISABLED
	instances(tarn_pine_mesh(), transforms, colors, tree, dressing)

# Saturated cool-emerald alpine spruces so warm golden-hour sunlight keeps them deep evergreen.
func tarn_pine_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var bark := Color("2e2219")
	ring_band(st,9,0.0,.035,.2,.02,bark,bark,0)
	for t in 6:
		var f := float(t)/6.0
		var low := .1+f*.74
		var rad := .5*(1.0-f*.8)
		var top := low+.28-.06*f
		var needle := Color("021814").lerp(Color("082e24"),f)
		var dusting := Color("d8e5f2").lerp(needle,.84)
		ring_band(st,9,low-.05,rad,low+.12,rad*.5,needle,needle,t+1)
		ring_band(st,9,low+.12,rad*.5,top,0.0,dusting,Color("e8f0f8"),t+1)
	st.index()
	st.generate_normals()
	return st.commit()

# Exposed dark alpine granite cliff outcrops breaking through the snow apron around the tarn.
func add_tarn_outcrops(rock: Material, noise: FastNoiseLite) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 2031
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for k in 32:
		var ang := TAU * float(k) / 32.0 + rng.randf_range(-.08, .08)
		var u := rng.randf_range(2.5, 22.0)
		var r := tarn_shore_radius(ang) + u
		var x := cos(ang) * r
		var z := sin(ang) * r
		var sx := rng.randf_range(2.8, 6.2)
		var sy := rng.randf_range(1.6, 4.4)
		var sz := rng.randf_range(2.2, 4.8)
		transforms.append(Transform3D(Basis(Vector3.UP, ang + rng.randf_range(-.5, .5)).scaled(Vector3(sx, sy, sz)), Vector3(x, tarn_height(x, z, noise) - sy * .35, z)))
		colors.append(Color.WHITE)
	instances(boulder_mesh(Vector3.ONE, 173, 18), transforms, colors, rock, dressing)

# Golden-hour alpine mountain range encircling the tarn: jagged granite crags & alpenglow snow peaks
# positioned at 92..158 m so towering summits frame the horizon clearly in both chase and high views.
func add_alpine_ridges() -> void:
	var segs := 160
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var foot_col := Color("1f2a3e")
	var crag_col := Color("364258")
	var shadow_snow := Color("5e7498")
	var glow_snow := Color("f7c392")
	var inner_r := 88.0
	var shoulder_r := 106.0
	var crest_r := 128.0
	var outer_r := 160.0
	for i in segs + 1:
		var ang := TAU * float(i) / float(segs)
		var ca := cos(ang)
		var sa := sin(ang)
		# Multi-harmonic jagged alpine summits (26..68 m) with dramatic glacial cirques and saddles.
		var peaks := 28.0 + 18.0 * pow(absf(sin(ang * 3.0 + .4)), .85) + 14.0 * absf(cos(ang * 5.0 - 1.1)) + 9.0 * absf(sin(ang * 9.0 + .7)) + 5.5 * sin(ang * 15.0 + 2.3)
		var shoulder := peaks * (.46 + .12 * sin(ang * 11.0 + 1.4))
		var sun_face := clampf(.5 + .5 * cos(ang + .85), 0.0, 1.0)
		var snow_col := shadow_snow.lerp(glow_snow, pow(sun_face, 1.25))
		var mid_col := crag_col.lerp(snow_col, .42)
		var v_in := Vector3(ca * inner_r, 4.0, sa * inner_r)
		var v_sh := Vector3(ca * shoulder_r, shoulder, sa * shoulder_r)
		var v_top := Vector3(ca * crest_r, peaks, sa * crest_r)
		var v_out := Vector3(ca * outer_r, 2.0, sa * outer_r)
		st.set_color(foot_col); st.add_vertex(v_in)
		st.set_color(mid_col); st.add_vertex(v_sh)
		st.set_color(snow_col); st.add_vertex(v_top)
		st.set_color(foot_col); st.add_vertex(v_out)
	for i in segs:
		var a := i * 4
		var b := a + 4
		for j in 3:
			st.add_index(a + j); st.add_index(a + j + 1); st.add_index(b + j)
			st.add_index(b + j); st.add_index(a + j + 1); st.add_index(b + j + 1)
	st.generate_normals()
	var m := mat(Color.WHITE, 0, .94)
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var node := MeshInstance3D.new()
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | MIRROR_LAYER
	dressing.add_child(node)

# Sunlit alpine diamond-dust motes drifting slowly over the glacial sheet in the golden-hour light.
func add_tarn_diamond_dust() -> void:
	var particles := GPUParticles3D.new()
	particles.amount = 96
	particles.lifetime = 9.0
	particles.preprocess = 4.5
	particles.visibility_aabb = AABB(Vector3(-34, 0, -34), Vector3(68, 12, 68))
	var proc := ParticleProcessMaterial.new()
	proc.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	proc.emission_box_extents = Vector3(26.0, 4.0, 26.0)
	proc.direction = Vector3(.4, -.12, .25)
	proc.spread = 22.0
	proc.initial_velocity_min = .22
	proc.initial_velocity_max = .55
	proc.gravity = Vector3(0.0, -.03, 0.0)
	proc.scale_min = .45
	proc.scale_max = 1.15
	proc.color = Color(1.0, .94, .82, .65)
	particles.process_material = proc
	var grad := Gradient.new()
	grad.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	grad.colors = PackedColorArray([Color(1.0, .96, .86, .85), Color(1.0, .92, .76, .25), Color(1.0, .90, .72, 0.0)])
	var tex := GradientTexture2D.new()
	tex.gradient = grad
	tex.width = 32
	tex.height = 32
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(0.5, 0.0)
	var quad := QuadMesh.new()
	quad.size = Vector2(0.045, 0.045)
	var mote_mat := StandardMaterial3D.new()
	mote_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mote_mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	mote_mat.billboard_keep_scale = true
	mote_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mote_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mote_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	mote_mat.albedo_texture = tex
	mote_mat.albedo_color = Color(1.0, .94, .82, .7)
	mote_mat.no_depth_test = false
	quad.material = mote_mat
	particles.draw_pass_1 = quad
	particles.position = Vector3(0.0, 3.8, 0.0)
	dressing.add_child(particles)

# ── The Silicon Bus (game/venues.ts "silicon-bus") ───────────────────────────
# A giant emerald-and-gold motherboard around the sheet: physical IC chips, electrolytic
# capacitors, crystal oscillator & toroid inductor at Venue.stones, plus PCIe gold fingers,
# aluminum VRM heatsinks, SMD rows, and corner copper bus pylons around the perimeter.

func add_circuit_board(stones: Array) -> void:
	var epoxy := mat(Color("262f3b"),.20,.34)
	var pcb_green := mat(Color("0e3d2e"),.12,.32)
	var ceramic := mat(Color("cdb082"),.06,.48)
	var silver := mat(Color("dce6f0"),.92,.18)
	var gold := mat(Color("f0c250"),.95,.16)
	var copper := mat(Color("d97a3a"),.92,.20)
	var cap_sleeve := mat(Color("1b7496"),.44,.22)
	var cyan_led := mat(Color("44f6ff"),.05,.18,2.8)
	var amber_led := mat(Color("ffc64a"),.05,.18,2.5)
	var heatsink := mat(Color("4e5f72"),.78,.26)
	var res_brown := mat(Color("66381c"),.08,.45)
	var res_red := mat(Color("c92b2b"),.08,.42)
	var res_black := mat(Color("171b20"),.14,.45)
	# 1. Physical on-board electronic components at the exact Venue.stones coordinates.
	for i in stones.size():
		var st: Dictionary = stones[i]
		var r := float(st.get("r",1.4))
		var h := float(st.get("height",1.4))
		var pos := SimSpace.point(st.x, st.y, 0.0)
		var glow_base := cylinder(r * 1.06, .04, pos + Vector3(0, .02, 0), cyan_led if i % 2 == 0 else amber_led, dressing)
		glow_base.layers = 1 | MIRROR_LAYER
		if i == 0:
			# U1: Stepped LGA processor socket + satin epoxy substrate + beveled silver IHS + gold die + MLCC caps.
			var side := r * 1.48
			var socket := box(Vector3(side * 1.10, .18, side * 1.10), pos + Vector3(0, .09, 0), gold, dressing)
			socket.layers = 1 | MIRROR_LAYER
			var substrate := box(Vector3(side * 1.02, h * .42, side * 1.02), pos + Vector3(0, .18 + h * .21, 0), pcb_green, dressing)
			substrate.layers = 1 | MIRROR_LAYER
			var body := box(Vector3(side * .92, h * .56, side * .92), pos + Vector3(0, .18 + h * .42 + h * .28, 0), epoxy, dressing)
			body.layers = 1 | MIRROR_LAYER
			var ihs_base := box(Vector3(side * .78, .12, side * .78), pos + Vector3(0, h + .18, 0), silver, dressing)
			ihs_base.layers = 1 | MIRROR_LAYER
			var ihs_top := box(Vector3(side * .64, .08, side * .64), pos + Vector3(0, h + .27, 0), silver, dressing)
			ihs_top.layers = 1 | MIRROR_LAYER
			var die := box(Vector3(side * .36, .04, side * .36), pos + Vector3(0, h + .32, 0), gold, dressing)
			die.layers = 1 | MIRROR_LAYER
			var die_trace_x := box(Vector3(side * .56, .02, .06), pos + Vector3(0, h + .32, 0), cyan_led, dressing)
			die_trace_x.layers = 1 | MIRROR_LAYER
			var die_trace_z := box(Vector3(.06, .02, side * .56), pos + Vector3(0, h + .32, 0), cyan_led, dressing)
			die_trace_z.layers = 1 | MIRROR_LAYER
			var pin1 := cylinder(.14, .06, pos + Vector3(-side * .36, h + .22, -side * .36), cyan_led, dressing)
			pin1.layers = 1 | MIRROR_LAYER
			for k in 7:
				var off := (float(k) - 3.0) * (side / 7.2)
				for sgn: float in [-1.0, 1.0]:
					var px := box(Vector3(.10, .28, .42), pos + Vector3(off, .14, sgn * (side * .52 + .14)), silver, dressing)
					px.layers = 1 | MIRROR_LAYER
					var pz := box(Vector3(.42, .28, .10), pos + Vector3(sgn * (side * .52 + .14), .14, off), silver, dressing)
					pz.layers = 1 | MIRROR_LAYER
			# Miniature golden MLCC decoupling capacitors ringing the processor corners.
			for sx: float in [-1.0, 1.0]:
				for sz: float in [-1.0, 1.0]:
					var mlcc := box(Vector3(.24, .18, .14), pos + Vector3(sx * side * .58, .09, sz * side * .58), ceramic, dressing)
					mlcc.layers = 1 | MIRROR_LAYER
					var cap_l := box(Vector3(.07, .19, .15), pos + Vector3(sx * side * .58 - .11, .09, sz * side * .58), gold, dressing)
					cap_l.layers = 1 | MIRROR_LAYER
					var cap_r := box(Vector3(.07, .19, .15), pos + Vector3(sx * side * .58 + .11, .09, sz * side * .58), gold, dressing)
					cap_r.layers = 1 | MIRROR_LAYER
		elif i == 1:
			# C1: Brushed sapphire-teal electrolytic capacitor with crimp groove, K-vent top cap & polarity stripe.
			var base_ring := cylinder(r * 1.00, .18, pos + Vector3(0, .09, 0), gold, dressing)
			base_ring.layers = 1 | MIRROR_LAYER
			var crimp := cylinder(r * .84, .16, pos + Vector3(0, .24, 0), epoxy, dressing)
			crimp.layers = 1 | MIRROR_LAYER
			var body := cylinder(r * .92, h * .82, pos + Vector3(0, .30 + h * .41, 0), cap_sleeve, dressing)
			body.layers = 1 | MIRROR_LAYER
			var shoulder := cylinder(r * .86, .10, pos + Vector3(0, .30 + h * .82 + .04, 0), silver, dressing)
			shoulder.layers = 1 | MIRROR_LAYER
			var top_cap := cylinder(r * .78, .08, pos + Vector3(0, .30 + h * .82 + .11, 0), silver, dressing)
			top_cap.layers = 1 | MIRROR_LAYER
			var vent_a := box(Vector3(r * 1.18, .035, .09), pos + Vector3(0, .30 + h * .82 + .155, 0), epoxy, dressing)
			vent_a.layers = 1 | MIRROR_LAYER
			var vent_b := box(Vector3(.09, .035, r * 1.18), pos + Vector3(0, .30 + h * .82 + .155, 0), epoxy, dressing)
			vent_b.layers = 1 | MIRROR_LAYER
			var mid_ring := cylinder(r * .94, .09, pos + Vector3(0, h * .72, 0), cyan_led, dressing)
			mid_ring.layers = 1 | MIRROR_LAYER
			for sgn: float in [-1.0, 1.0]:
				var stripe := box(Vector3(.26, h * .76, .10), pos + Vector3(0, .30 + h * .40, sgn * r * .90), silver, dressing)
				stripe.layers = 1 | MIRROR_LAYER
				for dash in 3:
					var minus := box(Vector3(.16, .06, .12), pos + Vector3(0, .52 + float(dash) * (h * .22), sgn * r * .91), epoxy, dressing)
					minus.layers = 1 | MIRROR_LAYER
		elif i == 2:
			# U2: Chamfered brushed-steel crystal clock oscillator on gold ceramic substrate with corner fillets.
			var pad := box(Vector3(r * 1.82, .12, r * 1.52), pos + Vector3(0, .06, 0), gold, dressing)
			pad.layers = 1 | MIRROR_LAYER
			var carrier := box(Vector3(r * 1.66, .20, r * 1.36), pos + Vector3(0, .20, 0), epoxy, dressing)
			carrier.layers = 1 | MIRROR_LAYER
			var body := box(Vector3(r * 1.56, h * .72, r * 1.26), pos + Vector3(0, .30 + h * .36, 0), silver, dressing)
			body.layers = 1 | MIRROR_LAYER
			var lid := box(Vector3(r * 1.38, .12, r * 1.08), pos + Vector3(0, .30 + h * .72 + .06, 0), silver, dressing)
			lid.layers = 1 | MIRROR_LAYER
			var band := box(Vector3(r * 1.58, .08, r * 1.28), pos + Vector3(0, .30 + h * .45, 0), gold, dressing)
			band.layers = 1 | MIRROR_LAYER
			for sx: float in [-1.0, 1.0]:
				for sz: float in [-1.0, 1.0]:
					var fillet := cylinder(.16, .26, pos + Vector3(sx * r * .84, .13, sz * r * .68), gold, dressing)
					fillet.layers = 1 | MIRROR_LAYER
			var clk_led := box(Vector3(.32, .10, .32), pos + Vector3(-r * .32, .30 + h * .72 + .14, 0), cyan_led, dressing)
			clk_led.layers = 1 | MIRROR_LAYER
			var lock_led := box(Vector3(.24, .10, .24), pos + Vector3(r * .36, .30 + h * .72 + .14, 0), amber_led, dressing)
			lock_led.layers = 1 | MIRROR_LAYER
		else:
			# L1: True TorusMesh upright dark ferrite core wound with 16 gleaming enameled copper wire turns.
			var base_pad := box(Vector3(r * 1.72, .12, r * 1.10), pos + Vector3(0, .06, 0), gold, dressing)
			base_pad.layers = 1 | MIRROR_LAYER
			var cradle := box(Vector3(r * 1.32, .28, r * .86), pos + Vector3(0, .24, 0), epoxy, dressing)
			cradle.layers = 1 | MIRROR_LAYER
			var r_major := r * .52
			var r_minor := r * .24
			var toroid_root := Node3D.new()
			toroid_root.position = pos + Vector3(0, r_major + r_minor + .14, 0)
			toroid_root.rotation.y = .35
			dressing.add_child(toroid_root)
			var core_mesh := TorusMesh.new()
			core_mesh.inner_radius = r_major - r_minor
			core_mesh.outer_radius = r_major + r_minor
			core_mesh.rings = 32
			core_mesh.ring_segments = 16
			var core := MeshInstance3D.new()
			core.mesh = core_mesh
			core.material_override = epoxy
			core.rotation.x = PI * .5
			core.layers = 1 | MIRROR_LAYER
			toroid_root.add_child(core)
			var wire_mesh := TorusMesh.new()
			wire_mesh.inner_radius = r_minor * .94
			wire_mesh.outer_radius = r_minor * 1.24
			wire_mesh.rings = 16
			wire_mesh.ring_segments = 10
			for k in 16:
				var ang := TAU * float(k) / 16.0
				var turn := MeshInstance3D.new()
				turn.mesh = wire_mesh
				turn.material_override = copper
				turn.position = Vector3(cos(ang) * r_major, sin(ang) * r_major, 0.0)
				turn.rotation.z = ang
				turn.layers = 1 | MIRROR_LAYER
				toroid_root.add_child(turn)
			for sgn: float in [-1.0, 1.0]:
				var lead := cylinder(.08, .55, Vector3(sgn * r_major * .78, -(r_major + .05), 0.0), copper, toroid_root)
				lead.layers = 1 | MIRROR_LAYER
	# 2. Low-profile gold-and-cyan motherboard bezel framing the rounded-square skating boundary (RINK).
	add_circuit_bezel(gold, cyan_led, epoxy)
	# 3. South perimeter: PCIe gold-finger edge connector bar (outside RINK at z = 30.8).
	var pcie_bar := box(Vector3(54.0, 1.35, 2.2), Vector3(0, .68, 30.8), epoxy, dressing)
	pcie_bar.layers = 1 | MIRROR_LAYER
	var pcie_strip := box(Vector3(53.4, .16, .24), Vector3(0, 1.38, 29.8), gold, dressing)
	pcie_strip.layers = 1 | MIRROR_LAYER
	for k in 36:
		var fx := -24.5 + float(k) * 1.4
		var finger := box(Vector3(.72, .14, 1.85), Vector3(fx, .08, 29.3), gold, dressing)
		finger.layers = 1 | MIRROR_LAYER
	# 4. North perimeter: brushed gunmetal VRM heatsinks linked by gleaming copper heatpipes (z = -31.8).
	var heatpipe := box(Vector3(52.0, .42, .42), Vector3(0, 2.2, -30.3), copper, dressing)
	heatpipe.layers = 1 | MIRROR_LAYER
	for bank in 4:
		var bx := -21.0 + float(bank) * 14.0
		var base := box(Vector3(10.5, .9, 3.8), Vector3(bx, .45, -31.8), heatsink, dressing)
		base.layers = 1 | MIRROR_LAYER
		for fin in 7:
			var fx := bx - 4.5 + float(fin) * 1.5
			var blade := box(Vector3(.42, 4.6, 3.5), Vector3(fx, 2.6, -31.8), heatsink, dressing)
			blade.layers = 1 | MIRROR_LAYER
			var cap := box(Vector3(.44, .12, 3.55), Vector3(fx, 4.92, -31.8), silver, dressing)
			cap.layers = 1 | MIRROR_LAYER
		var glow := box(Vector3(9.8, .22, .26), Vector3(bx, 5.08, -30.0), cyan_led if bank % 2 == 0 else amber_led, dressing)
		glow.layers = 1 | MIRROR_LAYER
	# 5. East & West perimeters: SMD resistor banks, decoupling capacitors, and status LEDs.
	for side: float in [-1.0, 1.0]:
		var x := side * 31.2
		var rail := box(Vector3(1.8, .35, 52.0), Vector3(x, .18, 0), gold, dressing)
		rail.layers = 1 | MIRROR_LAYER
		for k in 10:
			var z := -22.5 + float(k) * 5.0
			var smd := box(Vector3(2.2, 1.25, 2.8), Vector3(x + side * 1.5, .65, z), epoxy, dressing)
			smd.layers = 1 | MIRROR_LAYER
			var cap_a := box(Vector3(2.3, 1.28, .50), Vector3(x + side * 1.5, .65, z - 1.3), silver, dressing)
			cap_a.layers = 1 | MIRROR_LAYER
			var cap_b := box(Vector3(2.3, 1.28, .50), Vector3(x + side * 1.5, .65, z + 1.3), silver, dressing)
			cap_b.layers = 1 | MIRROR_LAYER
			var led := box(Vector3(.46, .46, .46), Vector3(x - side * .3, .55, z), cyan_led if (k % 2 == 0) else amber_led, dressing)
			led.layers = 1 | MIRROR_LAYER
	# 6. Four corner copper-gold bus pylons linked by high perimeter bus bridges & macro PCB hardware skyline.
	for sx: float in [-1.0, 1.0]:
		for sz: float in [-1.0, 1.0]:
			var pylon := cylinder(1.15, 11.5, Vector3(sx * 32.5, 5.75, sz * 32.5), copper, dressing)
			pylon.layers = 1 | MIRROR_LAYER
			var ring := cylinder(1.45, .45, Vector3(sx * 32.5, 11.4, sz * 32.5), cyan_led, dressing)
			ring.layers = 1 | MIRROR_LAYER
			var collar := cylinder(1.38, .35, Vector3(sx * 32.5, 6.0, sz * 32.5), gold, dressing)
			collar.layers = 1 | MIRROR_LAYER
	for sgn: float in [-1.0, 1.0]:
		box(Vector3(64.0, .42, .72), Vector3(0.0, 10.6, sgn * 32.5), epoxy, dressing)
		box(Vector3(64.0, .14, .18), Vector3(0.0, 10.88, sgn * 32.2), cyan_led, dressing)
		box(Vector3(.72, .42, 64.0), Vector3(sgn * 32.5, 10.6, 0.0), epoxy, dressing)
		box(Vector3(.18, .14, 64.0), Vector3(sgn * 32.2, 10.88, 0.0), gold, dressing)
	add_circuit_skyline(heatsink, epoxy, pcb_green, ceramic, silver, gold, copper, cyan_led, amber_led, [res_brown, res_black, res_red, gold])
	add_circuit_charge_sparks()

# Crisp cyan-gold electrical micro-sparks spraying from the blades when carving hard across PCB traces.
func add_circuit_charge_sparks() -> void:
	var particles := GPUParticles3D.new()
	particles.amount = 72
	particles.lifetime = .42
	particles.emitting = false
	particles.visibility_aabb = AABB(Vector3(-4, -1, -4), Vector3(8, 4, 8))
	var proc := ParticleProcessMaterial.new()
	proc.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	proc.emission_sphere_radius = .18
	proc.direction = Vector3(0.0, 1.0, 0.0)
	proc.spread = 68.0
	proc.initial_velocity_min = 1.2
	proc.initial_velocity_max = 3.2
	proc.gravity = Vector3(0.0, -4.8, 0.0)
	proc.scale_min = .5
	proc.scale_max = 1.2
	proc.color = Color(.35, .96, 1.0, .9)
	particles.process_material = proc
	var grad := Gradient.new()
	grad.offsets = PackedFloat32Array([0.0, 0.4, 1.0])
	grad.colors = PackedColorArray([Color(1.0, .95, .72, .95), Color(.24, .92, 1.0, .55), Color(.1, .75, 1.0, 0.0)])
	var tex := GradientTexture2D.new()
	tex.gradient = grad
	tex.width = 24
	tex.height = 24
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(0.5, 0.0)
	var quad := QuadMesh.new()
	quad.size = Vector2(0.036, 0.036)
	var spark_mat := StandardMaterial3D.new()
	spark_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	spark_mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	spark_mat.billboard_keep_scale = true
	spark_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	spark_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	spark_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	spark_mat.albedo_texture = tex
	spark_mat.albedo_color = Color(1.0, 1.0, 1.0, .9)
	quad.material = spark_mat
	particles.draw_pass_1 = quad
	dressing.add_child(particles)
	charge_sparks = particles

# Low-profile brushed-gold & cyan fiber-optic bezel outlining the rounded-square skating boundary.
func add_circuit_bezel(gold: Material, cyan: Material, epoxy: Material) -> void:
	var pts: Array[Vector2] = []
	var corners := [Vector2(19, 19), Vector2(-19, 19), Vector2(-19, -19), Vector2(19, -19)]
	for c in 4:
		var start := float(c) * PI * .5
		for k in 9:
			var a := start + PI * .5 * float(k) / 8.0
			pts.append(corners[c] + Vector2(cos(a), sin(a)) * 9.08)
	var n := pts.size()
	for i in n:
		var a := pts[i]
		var b := pts[(i + 1) % n]
		var mid := (a + b) * .5
		var seg_len := a.distance_to(b)
		var yaw := atan2(b.x - a.x, b.y - a.y)
		var curb := box(Vector3(.26, .28, seg_len + .05), Vector3(mid.x, .14, mid.y), epoxy, dressing)
		curb.rotation.y = yaw
		curb.layers = 1 | MIRROR_LAYER
		var trim := box(Vector3(.12, .08, seg_len + .05), Vector3(mid.x, .30, mid.y), cyan if i % 3 == 0 else gold, dressing)
		trim.rotation.y = yaw
		trim.layers = 1 | MIRROR_LAYER

# Macro motherboard skyline: vertical DDR5 memory DIMM blades, finned CPU radiator towers with
# copper heatpipes, and oversized color-coded axial resistors on bent silver leads.
func add_circuit_skyline(heatsink: Material, epoxy: Material, pcb_green: Material, ceramic: Material, silver: Material, gold: Material, copper: Material, cyan: Material, amber: Material, bands: Array) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 4096
	for i in 30:
		var ang := TAU * float(i) / 30.0 + rng.randf_range(-.03, .03)
		var dist := rng.randf_range(58.0, 102.0)
		var prop_root := Node3D.new()
		prop_root.position = Vector3(cos(ang) * dist, 0.0, sin(ang) * dist)
		prop_root.rotation.y = -ang + PI * .5
		dressing.add_child(prop_root)
		var kind := i % 3
		if kind == 0:
			# DDR5 Memory DIMM blade seated in a slotted socket with rows of black DRAM ICs & gold pins.
			var w := rng.randf_range(12.0, 18.0)
			var h := rng.randf_range(16.0, 28.0)
			box(Vector3(w + 1.4, 2.2, 2.4), Vector3(0, 1.1, 0), epoxy, prop_root)
			box(Vector3(w * .94, .45, 1.3), Vector3(0, 2.35, 0), gold, prop_root)
			box(Vector3(w, h, .72), Vector3(0, 2.4 + h * .5, 0), pcb_green, prop_root)
			box(Vector3(w * 1.02, 2.4, 1.18), Vector3(0, 2.4 + h - 1.2, 0), heatsink, prop_root)
			box(Vector3(w * .98, .55, .95), Vector3(0, 2.4 + h + .25, 0), cyan if i % 6 == 0 else amber, prop_root)
			for chip in 6:
				var cx := (float(chip) - 2.5) * (w / 6.8)
				for side: float in [-1.0, 1.0]:
					box(Vector3(w / 9.2, h * .46, .35), Vector3(cx, 2.4 + h * .44, side * .50), epoxy, prop_root)
			for sgn: float in [-1.0, 1.0]:
				box(Vector3(.75, 4.2, 1.8), Vector3(sgn * (w * .5 + .55), 2.1, 0), silver, prop_root)
		elif kind == 1:
			# Finned CPU radiator tower: 9 stacked brushed-silver cooling fins pierced by copper heatpipes.
			var w := rng.randf_range(8.5, 12.5)
			var d := rng.randf_range(5.5, 8.0)
			var h := rng.randf_range(18.0, 32.0)
			box(Vector3(w * .85, 2.4, d * .85), Vector3(0, 1.2, 0), epoxy, prop_root)
			for f in 9:
				var fy := 4.4 + float(f) * ((h - 5.2) / 8.0)
				box(Vector3(w, .38, d), Vector3(0, fy, 0), silver if f % 2 == 0 else heatsink, prop_root)
			for p_idx in 4:
				var px := (float(p_idx) - 1.5) * (w * .22)
				cylinder(.48, h + 1.0, Vector3(px, (h + 1.0) * .5, 0.0), copper, prop_root)
				cylinder(.54, .32, Vector3(px, h + 1.15, 0.0), gold, prop_root)
			box(Vector3(w * .96, .34, .42), Vector3(0, h + .25, -d * .46), cyan if i % 2 == 1 else amber, prop_root)
		else:
			# Oversized color-coded axial resistor mounted horizontally on bent silver wire leads.
			var body_len := rng.randf_range(10.0, 15.0)
			var body_r := rng.randf_range(2.2, 3.2)
			var elev := rng.randf_range(8.5, 13.5)
			var body_cyl := cylinder(body_r, body_len, Vector3(0, elev, 0), ceramic, prop_root)
			body_cyl.rotation.z = PI * .5
			for sgn: float in [-1.0, 1.0]:
				var cap := cylinder(body_r * 1.10, body_len * .16, Vector3(sgn * body_len * .46, elev, 0), ceramic, prop_root)
				cap.rotation.z = PI * .5
				var h_lead := cylinder(.44, 3.6, Vector3(sgn * (body_len * .5 + 1.8), elev, 0), silver, prop_root)
				h_lead.rotation.z = PI * .5
				cylinder(.44, elev, Vector3(sgn * (body_len * .5 + 3.4), elev * .5, 0), silver, prop_root)
				cylinder(1.4, .40, Vector3(sgn * (body_len * .5 + 3.4), .20, 0), gold, prop_root)
			for b in 4:
				var bx := (-0.30 + float(b) * .20) * body_len
				var band_cyl := cylinder(body_r * 1.03, body_len * .085, Vector3(bx, elev, 0), bands[b], prop_root)
				band_cyl.rotation.z = PI * .5

# ── The Glacier Fjord (game/venues.ts "glacier-fjord") ───────────────────────
# An Arctic tidewater fjord: a calving sapphire glacier wall across the north head, sheer dark
# granite cliffs along both shores, brash floes at the waterline, and three sculpted blue
# icebergs standing at Venue.stones. Look parity with Unreal IceRinkSpecialVenues.cpp §3
# (glacier seed 7701); the sheet wears the river shader at tarn tint and 3.4 m depth.

func add_fjord(stones: Array) -> void:
	var deep := mat(Color("2b78b8"), .04, .26, .6)   # AUTHORED emission (Unreal 45 nits)
	var turq := mat(Color("62c4e8"), .04, .22, 1.0)   # AUTHORED emission (Unreal 85 nits)
	var snow := mat(Color("eef7ff"), 0, .75)
	add_fjord_glacier_wall(deep, turq, snow)
	add_fjord_cliffs()
	for i in stones.size():
		add_fjord_iceberg(stones[i], i, deep, turq, snow)

# 29 serac columns, each with a brighter calving face and a snow cap; brash floes along the
# waterline on every other column. Sizes, jitter and seed are the Unreal builder's.
func add_fjord_glacier_wall(deep: Material, turq: Material, snow: Material) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7701
	var unit := BoxMesh.new()
	unit.size = Vector3.ONE
	var deep_t: Array[Transform3D] = []
	var turq_t: Array[Transform3D] = []
	var face_t: Array[Transform3D] = []
	var cap_t: Array[Transform3D] = []
	var floe_t: Array[Transform3D] = []
	for k in range(-14, 15):
		var gx := float(k) * 8.2 + rng.randf_range(-1.4, 1.4)
		var gz := -84.0 - absf(float(k)) * 1.15 + rng.randf_range(-4.5, 4.5)
		var ht := rng.randf_range(34.0, 56.0)
		var wd := rng.randf_range(7.8, 11.5)
		var yaw := deg_to_rad(rng.randf_range(-18.0, 18.0))
		var body := Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(wd, ht, 14.0)), Vector3(gx, ht * .46, gz))
		if k % 2 == 0:
			deep_t.append(body)
		else:
			turq_t.append(body)
		face_t.append(Transform3D(Basis(Vector3.UP, yaw + deg_to_rad(12.0)).scaled(Vector3(wd * .72, ht * .82, 4.5)), Vector3(gx + 1.4, ht * .41, gz + 5.8)))
		cap_t.append(Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(wd * 1.04, 3.6, 14.4)), Vector3(gx, ht * .92, gz)))
		if k % 2 == 0:
			var floe_z := gz + rng.randf_range(11.0, 22.0)
			var floe_s := Vector3(rng.randf_range(3.2, 6.4), rng.randf_range(.45, 1.15), rng.randf_range(2.6, 5.2))
			floe_t.append(Transform3D(Basis(Vector3.UP, deg_to_rad(rng.randf_range(0.0, 180.0))).scaled(floe_s), Vector3(gx, .25, floe_z)))
	var wall := Node3D.new()
	wall.name = "GlacierWall"
	dressing.add_child(wall)
	for batch in [[deep_t, deep], [turq_t, turq], [face_t, turq], [cap_t, snow], [floe_t, snow]]:
		var ts: Array[Transform3D] = batch[0]
		var colors: Array[Color] = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
		instances(unit, ts, colors, batch[1], wall)
		(wall.get_child(wall.get_child_count() - 1) as GeometryInstance3D).layers = 1 | MIRROR_LAYER

# Sheer dark Arctic granite cliffs rising along port and starboard, snow ledges on the crests.
func add_fjord_cliffs() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var basalt := Color("1f2b3a")
	var slate := Color("3b4c61")
	var snow_ledge := Color("e4eff8")
	var rows := 36
	var base := 0
	for side: float in [-1.0, 1.0]:
		for i in rows + 1:
			var z := lerpf(-210.0, 210.0, float(i) / float(rows))
			var bend := 5.5 * sin(z * .024 + side)
			var crest := 78.0 + 36.0 * absf(sin(z * .031 + side * .7)) + 18.0 * cos(z * .073)
			st.set_color(basalt); st.add_vertex(Vector3(side * (48.0 + bend), -.5, z))
			st.set_color(slate); st.add_vertex(Vector3(side * (66.0 + bend), crest * .44, z))
			st.set_color(snow_ledge); st.add_vertex(Vector3(side * (98.0 + bend), crest, z))
			st.set_color(basalt); st.add_vertex(Vector3(side * (155.0 + bend), crest * .35, z))
		for i in rows:
			var a := base + i * 4
			var b := a + 4
			for j in 3:
				st.add_index(a + j); st.add_index(a + j + 1); st.add_index(b + j)
				st.add_index(b + j); st.add_index(a + j + 1); st.add_index(b + j + 1)
		base += (rows + 1) * 4
	st.generate_normals()
	var m := mat(Color.WHITE, 0, .92)
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var node := MeshInstance3D.new()
	node.name = "FjordCliffs"
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | MIRROR_LAYER
	dressing.add_child(node)

# A sculpted blue glacial iceberg at a Venue.stones coordinate: turq waterline collar, a deep
# main spire, a turq spur and a snow shelf. Yaws and proportions are the Unreal builder's.
func add_fjord_iceberg(stone: Dictionary, i: int, deep: Material, turq: Material, snow: Material) -> void:
	var sx := float(stone.get("x", 0.0))
	var sy := float(stone.get("y", 18.0))
	var r := float(stone.get("r", 1.4))
	var h := float(stone.get("height", 1.25))
	var yaw := deg_to_rad(24.0 + float(i) * 53.0)
	var berg := Node3D.new()
	berg.name = "Iceberg%d" % i
	dressing.add_child(berg)
	var collar := cylinder(r * 1.14, .22, SimSpace.point(sx, sy, .08), turq, berg)
	collar.layers = 1 | MIRROR_LAYER
	var spire := MeshInstance3D.new()
	spire.mesh = fjord_cone_mesh(r * .875, h * 1.05)
	spire.material_override = deep
	spire.position = SimSpace.point(sx, sy, h * .52)
	spire.rotation = Vector3(deg_to_rad(4.0), yaw, 0.0)
	spire.layers = 1 | MIRROR_LAYER
	berg.add_child(spire)
	var spur := MeshInstance3D.new()
	spur.mesh = fjord_cone_mesh(r * .625, h * .78)
	spur.material_override = turq
	spur.position = SimSpace.point(sx + r * .28, sy - r * .18, h * .38)
	spur.rotation = Vector3(deg_to_rad(6.0), yaw + deg_to_rad(48.0), 0.0)
	spur.layers = 1 | MIRROR_LAYER
	berg.add_child(spur)
	var shelf := box(Vector3(r * 1.15, h * .28, r * .92), SimSpace.point(sx - r * .18, sy + r * .12, h * .16), snow, berg)
	shelf.rotation.y = yaw - deg_to_rad(22.0)
	shelf.layers = 1 | MIRROR_LAYER

func fjord_cone_mesh(radius: float, height: float) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.top_radius = 0.0
	m.bottom_radius = radius
	m.height = height
	m.radial_segments = 20   # AUTHORED
	return m

# ── Alaskan Aurora Borealis Night Lake (game/venues.ts "aurora-lake") ────────
# Midnight black-glass clearing on a frozen boreal lake: a snow apron with glowing shore trim,
# a 360° snow-capped Alaskan range, black-spruce shoreline, sub-arctic stars, three shimmering
# aurora curtains and their coloured glow on the ice. Look parity with Unreal
# IceRinkSpecialVenues.cpp §4 (spruce seed 2049, star seed 907); curtains are built at phase 0.

func add_aurora_lake() -> void:
	var night_snow := mat(Color("14243b"), 0, .88)
	add_aurora_apron(night_snow)
	add_aurora_shore(night_snow)
	add_aurora_peaks()
	add_aurora_spruce()
	add_aurora_stars()
	add_aurora_curtains()
	add_aurora_glow()

# Snow-rimmed midnight lake apron around the 56 m clearing (Unreal's four slabs).
func add_aurora_apron(night_snow: Material) -> void:
	var apron := Node3D.new()
	apron.name = "LakeApron"
	dressing.add_child(apron)
	box(Vector3(360.0, .28, 150.0), Vector3(0, -.12, -104.0), night_snow, apron)
	box(Vector3(360.0, .28, 150.0), Vector3(0, -.12, 104.0), night_snow, apron)
	box(Vector3(150.0, .28, 60.0), Vector3(-104.0, -.12, 0), night_snow, apron)
	box(Vector3(150.0, .28, 60.0), Vector3(104.0, -.12, 0), night_snow, apron)

# Where the boards would stand: a low snow bank round the sheet's rounded edge, every other
# segment trimmed with an emerald aurora glow line (Unreal RoundedOutline(.45)).
func add_aurora_shore(night_snow: Material) -> void:
	var trim := mat(Color("5bf2c8"), .1, .28, 1.6)   # AUTHORED emission (Unreal 220 nits)
	var shore := Node3D.new()
	shore.name = "AuroraShore"
	dressing.add_child(shore)
	var pts: Array[Vector2] = []
	var corners := [Vector2(19, 19), Vector2(-19, 19), Vector2(-19, -19), Vector2(19, -19)]
	for c in 4:
		var start := float(c) * PI * .5
		for k in 9:
			var a := start + PI * .5 * float(k) / 8.0
			pts.append(corners[c] + Vector2(cos(a), sin(a)) * 9.45)
	var n := pts.size()
	for i in n:
		var a := pts[i]
		var b := pts[(i + 1) % n]
		var mid := (a + b) * .5
		var seg_len := a.distance_to(b)
		var yaw := atan2(b.x - a.x, b.y - a.y)
		var bank := box(Vector3(1.45, .36, seg_len + .15), Vector3(mid.x, .14, mid.y), night_snow, shore)
		bank.rotation.y = yaw
		bank.layers = 1 | MIRROR_LAYER
		if i % 2 == 0:
			var glow := box(Vector3(.14, .05, seg_len * .8), Vector3(mid.x, .33, mid.y), trim, shore)
			glow.rotation.y = yaw
			glow.layers = 1 | MIRROR_LAYER

# 360° Alaskan snow-capped range (Brooks / Chugach silhouette). The outer foot is AUTHORED at
# 158 m, pulled in from Unreal's 185 m to stay inside this client's 170 m camera far plane.
func add_aurora_peaks() -> void:
	var segs := 144
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var foot_col := Color("08111f")
	var mid_col := Color("132640")
	var snow_peak := Color("7fb4dc")
	for i in segs + 1:
		var ang := TAU * float(i) / float(segs)
		var ca := cos(ang)
		var sa := sin(ang)
		var peak_h := 32.0 + 26.0 * pow(absf(sin(ang * 3.0 + .6)), .82) + 18.0 * absf(cos(ang * 6.0 - .9)) + 9.5 * absf(sin(ang * 11.0 + .3))
		st.set_color(foot_col); st.add_vertex(Vector3(ca * 92.0, 1.5, sa * 92.0))
		st.set_color(mid_col); st.add_vertex(Vector3(ca * 118.0, peak_h * .52, sa * 118.0))
		st.set_color(snow_peak); st.add_vertex(Vector3(ca * 142.0, peak_h, sa * 142.0))
		st.set_color(foot_col); st.add_vertex(Vector3(ca * 158.0, 2.0, sa * 158.0))   # AUTHORED outer radius
	for i in segs:
		var a := i * 4
		var b := a + 4
		for j in 3:
			st.add_index(a + j); st.add_index(a + j + 1); st.add_index(b + j)
			st.add_index(b + j); st.add_index(a + j + 1); st.add_index(b + j + 1)
	st.generate_normals()
	var m := mat(Color.WHITE, 0, .92)
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var node := MeshInstance3D.new()
	node.name = "AuroraPeaks"
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | MIRROR_LAYER
	dressing.add_child(node)

# 180 Alaskan boreal black-spruce ringing the snow-covered shore (Unreal seed 2049).
func add_aurora_spruce() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 2049
	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 1.0
	cone.height = 1.0
	cone.radial_segments = 8
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for i in 180:
		var a := rng.randf() * TAU
		var r := rng.randf_range(44.0, 82.0)
		var h := rng.randf_range(7.5, 16.5)
		var w := h * rng.randf_range(.22, .30)
		transforms.append(Transform3D(Basis().scaled(Vector3(w, h, w)), Vector3(cos(a) * r, h * .5 - .12, sin(a) * r)))
		colors.append(Color.WHITE)
	var tree := mat(Color("0c2026"), 0, .92)
	tree.vertex_color_use_as_albedo = true
	instances(cone, transforms, colors, tree, dressing)
	dressing.get_child(dressing.get_child_count() - 1).name = "AuroraSpruce"

# 520 sub-arctic stars (Unreal seed 907). Distance and dot size are AUTHORED for the 170 m
# camera far plane: Unreal hangs them 2400 m out, this client's sky lives at 155 m.
func add_aurora_stars() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 907
	var dot := SphereMesh.new()
	dot.radius = .5
	dot.height = 1.0
	dot.radial_segments = 4
	dot.rings = 2
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for i in 520:
		var az := rng.randf() * TAU
		var el := deg_to_rad(rng.randf_range(8.0, 86.0))
		var d := 155.0   # AUTHORED
		var s := rng.randf_range(.2, .55)   # AUTHORED
		transforms.append(Transform3D(Basis().scaled(Vector3.ONE * s), Vector3(cos(el) * cos(az) * d, sin(el) * d, cos(el) * sin(az) * d)))
		colors.append(Color.WHITE)
	var star_mat := mat(Color("e4f2ff"), 0, 1, 3.0)   # AUTHORED emission (Unreal 3400 nits)
	instances(dot, transforms, colors, star_mat, dressing)
	dressing.get_child(dressing.get_child_count() - 1).name = "AuroraStars"

# Three shimmering aurora curtains at phase 0. Span, arch, wave lengths and frequencies are
# AUTHORED adaptations of the Unreal ribbons to the 170 m far plane; heights, colours and
# phase offsets are the Unreal builder's. Additive double-sided vertex-coloured ribbons.
func add_aurora_curtains() -> void:
	var ribbons := [
		{"z": -90.0, "y": 58.0, "h": 54.0, "freq": .027, "off": 0.0, "bottom": Color("3df5c4"), "top": Color("186e8c")},   # AUTHORED z/freq
		{"z": -59.0, "y": 68.0, "h": 62.0, "freq": .034, "off": 1.9, "bottom": Color("4affd6"), "top": Color("8a7cff")},   # AUTHORED z/freq
		{"z": -121.0, "y": 52.0, "h": 48.0, "freq": .023, "off": 3.7, "bottom": Color("38d8ff"), "top": Color("b06cff")},   # AUTHORED z/freq
	]
	var cols := 56
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var base := 0
	for ribbon in ribbons:
		var base_z: float = ribbon["z"]
		var base_y: float = ribbon["y"]
		var h: float = ribbon["h"]
		var freq: float = ribbon["freq"]
		var off: float = ribbon["off"]
		var bottom: Color = ribbon["bottom"]
		var top: Color = ribbon["top"]
		for i in cols + 1:
			var u := float(i) / float(cols)
			var x := lerpf(-180.0, 180.0, u)   # AUTHORED span
			var arch := cos((u - .5) * 2.2) * 16.0   # AUTHORED
			var wave_z := sin(x * freq + off) * 11.2 + cos(x * freq * 2.3) * 5.3   # AUTHORED amplitudes, phase 0
			var wave_y := sin(x * .019 + off) * 6.5
			var shimmer := (.58 + .42 * sin(x * .045 + off)) * sin(u * PI)
			var z0 := base_z + arch + wave_z
			var y0 := base_y + wave_y
			st.set_color(bottom * (shimmer * 1.15)); st.add_vertex(Vector3(x, y0, z0))
			st.set_color(bottom.lerp(top, .5) * (shimmer * .85)); st.add_vertex(Vector3(x, y0 + h * .45, z0 + wave_z * .18))
			st.set_color(top * (shimmer * .18)); st.add_vertex(Vector3(x, y0 + h, z0 + wave_z * .34))
		for i in cols:
			var a := base + i * 3
			var b := a + 3
			for j in 2:
				st.add_index(a + j); st.add_index(b + j); st.add_index(a + j + 1)
				st.add_index(b + j); st.add_index(b + j + 1); st.add_index(a + j + 1)
		base += (cols + 1) * 3
	st.generate_normals()
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	var node := MeshInstance3D.new()
	node.name = "AuroraCurtains"
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | MIRROR_LAYER
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dressing.add_child(node)

# The curtains' coloured glow pooling on the ice. Positions and ranges are the Unreal
# builder's; energies are AUTHORED arena-scale conversions of its 24000/19000/18000 cd.
func add_aurora_glow() -> void:
	var glow := Node3D.new()
	glow.name = "AuroraGlow"
	dressing.add_child(glow)
	var lamps := [
		{"pos": Vector3(-14.0, 16.0, -18.0), "col": Color("3df5c4"), "energy": 3.2, "range": 65.0},
		{"pos": Vector3(14.0, 18.0, 12.0), "col": Color("8a7cff"), "energy": 2.6, "range": 65.0},
		{"pos": Vector3(0.0, 22.0, -4.0), "col": Color("38d8ff"), "energy": 2.4, "range": 70.0},
	]
	for lamp in lamps:
		var l := OmniLight3D.new()
		l.position = lamp["pos"]
		l.light_color = lamp["col"]
		l.light_energy = lamp["energy"]   # AUTHORED
		l.omni_range = lamp["range"]
		l.light_volumetric_fog_energy = .4   # AUTHORED
		glow.add_child(l)

# ── The Obsidian Caldera (game/venues.ts "obsidian-caldera") ──────────────────
# Frozen volcanic crater lake at polar twilight: obsidian mirror ice ringed by hexagonal
# basalt organ-pipe cliffs, distant glowing magma fissures, snow-dusted caldera peaks,
# and three sculpted hexagonal basalt spires standing at Venue.stones. Look parity with
# Unreal IceRinkSpecialVenues.cpp §5 (basalt seed 8401).

func add_caldera(stones: Array) -> void:
	var obsidian := mat(Color("151822"), .18, .38)
	var basalt := mat(Color("242a38"), .08, .72)
	var frost := mat(Color("93a4ba"), 0, .78)
	var ember := mat(Color("ff6e24"), .05, .35, 1.35)   # AUTHORED warm volcanic seam glow
	var magma := mat(Color("ff9234"), .02, .25, 2.4)   # AUTHORED distant caldera fissure core
	add_caldera_apron(basalt)
	add_caldera_shore(obsidian, ember)
	add_caldera_columns(obsidian, basalt, frost)
	add_caldera_peaks()
	add_caldera_fissures(ember, magma)
	for i in stones.size():
		add_caldera_spire(stones[i], i, obsidian, basalt, frost, ember)
	add_caldera_glow()

# Dark volcanic basalt shelf surrounding the 56 m skating clearing (inner faces at +-28.05 m).
func add_caldera_apron(basalt: Material) -> void:
	var apron := Node3D.new()
	apron.name = "CalderaApron"
	dressing.add_child(apron)
	box(Vector3(360.0, .28, 152.0), Vector3(0, -.12, -104.05), basalt, apron)
	box(Vector3(360.0, .28, 152.0), Vector3(0, -.12, 104.05), basalt, apron)
	box(Vector3(152.0, .28, 56.1), Vector3(-104.05, -.12, 0), basalt, apron)
	box(Vector3(152.0, .28, 56.1), Vector3(104.05, -.12, 0), basalt, apron)

# Low basalt curb ringing the cleared crater sheet outside +-28.35 m with subtle amber seams.
func add_caldera_shore(obsidian: Material, ember: Material) -> void:
	var shore := Node3D.new()
	shore.name = "CalderaShore"
	dressing.add_child(shore)
	var pts: Array[Vector2] = []
	var corners := [Vector2(19, 19), Vector2(-19, 19), Vector2(-19, -19), Vector2(19, -19)]
	for c in 4:
		var start := float(c) * PI * .5
		for k in 9:
			var a := start + PI * .5 * float(k) / 8.0
			pts.append(corners[c] + Vector2(cos(a), sin(a)) * 10.15)   # AUTHORED outside clearing
	var n := pts.size()
	for i in n:
		var a := pts[i]
		var b := pts[(i + 1) % n]
		var mid := (a + b) * .5
		var seg_len := a.distance_to(b)
		var yaw := atan2(b.x - a.x, b.y - a.y)
		var curb := box(Vector3(1.15, .36, seg_len + .14), Vector3(mid.x, .16, mid.y), obsidian, shore)
		curb.rotation.y = yaw
		curb.layers = 1 | MIRROR_LAYER
		if i % 3 == 0:
			var seam := box(Vector3(.12, .05, seg_len * .65), Vector3(mid.x, .35, mid.y), ember, shore)
			seam.rotation.y = yaw
			seam.layers = 1 | MIRROR_LAYER

# 144 towering hexagonal basalt organ-pipe columns rising in staggered volcanic terraces (seed 8401).
func add_caldera_columns(obsidian: Material, basalt: Material, frost: Material) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 8401
	var hex := CylinderMesh.new()
	hex.top_radius = 1.0
	hex.bottom_radius = 1.04
	hex.height = 1.0
	hex.radial_segments = 6   # hexagonal basalt prism
	var obs_t: Array[Transform3D] = []
	var bas_t: Array[Transform3D] = []
	var cap_t: Array[Transform3D] = []
	for i in 144:
		var ang := TAU * float(i) / 144.0 + rng.randf_range(-.025, .025)
		var tier := i % 3
		var rad := (45.0 + rng.randf_range(0.0, 7.5)) if tier == 0 else ((54.0 + rng.randf_range(0.0, 9.5)) if tier == 1 else (64.0 + rng.randf_range(0.0, 12.0)))
		var ht := rng.randf_range(12.0, 24.0) if tier == 0 else (rng.randf_range(22.0, 36.0) if tier == 1 else rng.randf_range(32.0, 50.0))
		var col_r := rng.randf_range(2.1, 3.4) if tier == 0 else rng.randf_range(2.6, 4.1)
		var px := cos(ang) * rad
		var pz := sin(ang) * rad
		var yaw := rng.randf_range(0.0, TAU)
		var tr := Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(col_r, ht, col_r)), Vector3(px, ht * .48, pz))
		if i % 2 == 0:
			obs_t.append(tr)
		else:
			bas_t.append(tr)
		if tier >= 1 and i % 2 == 0:
			cap_t.append(Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(col_r * .98, .75, col_r * .98)), Vector3(px, ht * .98 + .25, pz)))
	var cols := Node3D.new()
	cols.name = "BasaltColumns"
	dressing.add_child(cols)
	for batch in [[obs_t, obsidian], [bas_t, basalt], [cap_t, frost]]:
		var ts: Array[Transform3D] = batch[0]
		var colors: Array[Color] = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
		instances(hex, ts, colors, batch[1], cols)
		(cols.get_child(cols.get_child_count() - 1) as GeometryInstance3D).layers = 1 | MIRROR_LAYER

# 360° snow-dusted volcanic caldera rim peaks (outer foot 158 m inside Godot's 170 m camera far plane).
func add_caldera_peaks() -> void:
	var segs := 144
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var foot_col := Color("121016")
	var glow_flank := Color("3b1e1c")
	var mid_col := Color("242a38")
	var snow_crest := Color("a4b5c8")
	for i in segs + 1:
		var ang := TAU * float(i) / float(segs)
		var ca := cos(ang)
		var sa := sin(ang)
		var peak_h := 44.0 + 24.0 * pow(absf(sin(ang * 4.0 + .5)), .78) + 16.0 * absf(cos(ang * 7.0 - 1.1)) + 8.0 * absf(sin(ang * 13.0 + .4))
		st.set_color(foot_col); st.add_vertex(Vector3(ca * 86.0, 1.0, sa * 86.0))
		st.set_color(glow_flank); st.add_vertex(Vector3(ca * 102.0, peak_h * .36, sa * 102.0))
		st.set_color(mid_col); st.add_vertex(Vector3(ca * 124.0, peak_h * .76, sa * 124.0))
		st.set_color(snow_crest); st.add_vertex(Vector3(ca * 142.0, peak_h, sa * 142.0))
		st.set_color(foot_col); st.add_vertex(Vector3(ca * 158.0, 2.0, sa * 158.0))
	for i in segs:
		var a := i * 5
		var b := a + 5
		for j in 4:
			st.add_index(a + j); st.add_index(a + j + 1); st.add_index(b + j)
			st.add_index(b + j); st.add_index(a + j + 1); st.add_index(b + j + 1)
	st.generate_normals()
	var m := mat(Color.WHITE, 0, .92)
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var node := MeshInstance3D.new()
	node.name = "CalderaPeaks"
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | MIRROR_LAYER
	dressing.add_child(node)

# Eight glowing magma fissures recessed into the outer basalt caldera walls (radius 52..68 m).
func add_caldera_fissures(ember: Material, magma: Material) -> void:
	var fissures := Node3D.new()
	fissures.name = "LavaFissures"
	dressing.add_child(fissures)
	for k in 8:
		var ang := TAU * float(k) / 8.0 + .34
		var rad := 54.0 + float(k % 2) * 9.0
		var ht := 14.0 + float((k * 5) % 9) * 1.6
		var pos := Vector3(cos(ang) * rad, ht * .48 + 1.5, sin(ang) * rad)
		var yaw := atan2(-pos.x, -pos.z)
		var outer := box(Vector3(2.4, ht, .65), pos, ember, fissures)
		outer.rotation = Vector3(deg_to_rad(5.0), yaw, deg_to_rad(-8.0 if k % 2 == 0 else 8.0))
		outer.layers = 1 | MIRROR_LAYER
		var core := box(Vector3(.95, ht * .86, .85), pos + Vector3(-cos(ang) * .25, 0.0, -sin(ang) * .25), magma, fissures)
		core.rotation = outer.rotation
		core.layers = 1 | MIRROR_LAYER

# A clustered hexagonal basalt spire at a Venue.stones coordinate: ember waterline collar,
# main obsidian hex column, angled companion column, stepped volcanic shelf, and frost cap.
func add_caldera_spire(stone: Dictionary, i: int, obsidian: Material, basalt: Material, frost: Material, ember: Material) -> void:
	var sx := float(stone.get("x", 0.0))
	var sy := float(stone.get("y", 18.0))
	var r := float(stone.get("r", 1.4))
	var h := float(stone.get("height", 2.2))
	var yaw := deg_to_rad(18.0 + float(i) * 57.0)
	var spire := Node3D.new()
	spire.name = "BasaltSpire%d" % i
	dressing.add_child(spire)
	var collar := cylinder(r * 1.12, .18, SimSpace.point(sx, sy, .06), ember, spire)
	collar.layers = 1 | MIRROR_LAYER
	var main_col := MeshInstance3D.new()
	main_col.mesh = caldera_hex_mesh(r * .70, h * 1.04)
	main_col.material_override = obsidian
	main_col.position = SimSpace.point(sx, sy, h * .52)
	main_col.rotation = Vector3(deg_to_rad(3.0), yaw, 0.0)
	main_col.layers = 1 | MIRROR_LAYER
	spire.add_child(main_col)
	var cap := MeshInstance3D.new()
	cap.mesh = caldera_hex_mesh(r * .68, .12)
	cap.material_override = frost
	cap.position = SimSpace.point(sx, sy, h * 1.04)
	cap.rotation = Vector3(deg_to_rad(3.0), yaw, 0.0)
	cap.layers = 1 | MIRROR_LAYER
	spire.add_child(cap)
	var spur := MeshInstance3D.new()
	spur.mesh = caldera_hex_mesh(r * .48, h * .74)
	spur.material_override = basalt
	spur.position = SimSpace.point(sx + r * .34, sy - r * .22, h * .37)
	spur.rotation = Vector3(deg_to_rad(-5.0), yaw + deg_to_rad(36.0), 0.0)
	spur.layers = 1 | MIRROR_LAYER
	spire.add_child(spur)
	var shelf := MeshInstance3D.new()
	shelf.mesh = caldera_hex_mesh(r * .46, h * .42)
	shelf.material_override = obsidian
	shelf.position = SimSpace.point(sx - r * .30, sy + r * .24, h * .21)
	shelf.rotation = Vector3(0.0, yaw - deg_to_rad(28.0), 0.0)
	shelf.layers = 1 | MIRROR_LAYER
	spire.add_child(shelf)

func caldera_hex_mesh(radius: float, height: float) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.top_radius = radius * .94
	m.bottom_radius = radius
	m.height = height
	m.radial_segments = 6   # hexagonal basalt column
	return m

# Warm volcanic rim bounce from caldera magma fissures + cool polar twilight fill overhead.
func add_caldera_glow() -> void:
	var glow := Node3D.new()
	glow.name = "CalderaGlow"
	dressing.add_child(glow)
	var lamps := [
		{"pos": Vector3(-24.0, 14.0, -26.0), "col": Color("ff6a2b"), "energy": 2.8, "range": 70.0},
		{"pos": Vector3(26.0, 12.0, 10.0), "col": Color("ff8838"), "energy": 2.4, "range": 68.0},
		{"pos": Vector3(0.0, 26.0, 4.0), "col": Color("5280c4"), "energy": 2.0, "range": 76.0},
	]
	for lamp in lamps:
		var l := OmniLight3D.new()
		l.position = lamp["pos"]
		l.light_color = lamp["col"]
		l.light_energy = lamp["energy"]   # AUTHORED
		l.omni_range = lamp["range"]
		l.light_volumetric_fog_energy = .35   # AUTHORED
		glow.add_child(l)

# ── The Big Top Circus (game/venues.ts "big-top-circus") ─────────────────────
# Vintage crimson-and-cream striped Big Top circus tent over glossy three-ring show ice:
# velvet apron, padded ring curb, soaring striped canopy + gilded king-poles, stepped wooden
# bleachers, carnival bunting bulbs, and three gilded ring pedestals/hoops at Venue.stones.

func add_circus(stones: Array) -> void:
	var crimson := mat(Color("b81d2c"), .08, .58)
	var cream := mat(Color("f4e9d2"), .02, .72)
	var velvet := mat(Color("45111b"), .04, .82)
	var timber := mat(Color("5c3724"), .05, .78)
	var gold := mat(Color("f0c048"), .82, .22, .45)
	var bulb_gold := mat(Color("ffd468"), .05, .25, 2.2)   # AUTHORED carnival fairy light
	var bulb_rose := mat(Color("ff4f7a"), .05, .25, 2.0)
	var bulb_teal := mat(Color("42e3ff"), .05, .25, 2.0)
	add_circus_apron(velvet)
	add_circus_ring(crimson, gold)
	add_circus_tent(crimson, cream, gold)
	add_circus_bleachers(timber, crimson)
	add_circus_bunting(bulb_gold, bulb_rose, bulb_teal)
	for i in stones.size():
		add_circus_prop(stones[i], i, crimson, cream, gold, bulb_gold)
	add_circus_glow()

func add_circus_apron(velvet: Material) -> void:
	var apron := Node3D.new()
	apron.name = "CircusApron"
	dressing.add_child(apron)
	box(Vector3(240.0, .28, 120.0), Vector3(0, -.12, -88.05), velvet, apron)
	box(Vector3(240.0, .28, 120.0), Vector3(0, -.12, 88.05), velvet, apron)
	box(Vector3(120.0, .28, 56.1), Vector3(-88.05, -.12, 0), velvet, apron)
	box(Vector3(120.0, .28, 56.1), Vector3(88.05, -.12, 0), velvet, apron)

func add_circus_ring(crimson: Material, gold: Material) -> void:
	var ring := Node3D.new()
	ring.name = "CircusRing"
	dressing.add_child(ring)
	var pts: Array[Vector2] = []
	var corners := [Vector2(19, 19), Vector2(-19, 19), Vector2(-19, -19), Vector2(19, -19)]
	for c in 4:
		var start := float(c) * PI * .5
		for k in 9:
			var a := start + PI * .5 * float(k) / 8.0
			pts.append(corners[c] + Vector2(cos(a), sin(a)) * 10.15)
	var n := pts.size()
	for i in n:
		var a := pts[i]
		var b := pts[(i + 1) % n]
		var mid := (a + b) * .5
		var seg_len := a.distance_to(b)
		var yaw := atan2(b.x - a.x, b.y - a.y)
		var curb := box(Vector3(1.1, .52, seg_len + .14), Vector3(mid.x, .24, mid.y), crimson, ring)
		curb.rotation.y = yaw
		curb.layers = 1 | MIRROR_LAYER
		var trim := box(Vector3(.22, .10, seg_len + .12), Vector3(mid.x, .52, mid.y), gold, ring)
		trim.rotation.y = yaw
		trim.layers = 1 | MIRROR_LAYER

# Soaring 36-panel crimson-and-cream striped conical Big Top tent canopy + 4 gilded king-poles.
func add_circus_tent(crimson: Material, cream: Material, gold: Material) -> void:
	var tent := Node3D.new()
	tent.name = "CircusTent"
	dressing.add_child(tent)
	var segs := 36
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var red_c := Color("b81d2c")
	var cream_c := Color("f4e9d2")
	var dark_wall := Color("7a1220")
	for i in segs:
		var a0 := TAU * float(i) / float(segs)
		var a1 := TAU * float(i + 1) / float(segs)
		var col := red_c if i % 2 == 0 else cream_c
		var wall_col := dark_wall if i % 2 == 0 else Color("cbbda3")
		# Outer canvas wall (r = 56 m, y = 0..15 m) -> sloped canopy roof (r = 56 -> 12 m, y = 15 -> 38 m).
		var p0 := Vector3(cos(a0) * 56.0, 0.0, sin(a0) * 56.0)
		var p1 := Vector3(cos(a1) * 56.0, 0.0, sin(a1) * 56.0)
		var e0 := Vector3(cos(a0) * 56.0, 15.0, sin(a0) * 56.0)
		var e1 := Vector3(cos(a1) * 56.0, 15.0, sin(a1) * 56.0)
		var m0 := Vector3(cos(a0) * 34.0, 27.5, sin(a0) * 34.0)
		var m1 := Vector3(cos(a1) * 34.0, 27.5, sin(a1) * 34.0)
		var t0 := Vector3(cos(a0) * 10.0, 39.0, sin(a0) * 10.0)
		var t1 := Vector3(cos(a1) * 10.0, 39.0, sin(a1) * 10.0)
		for quad in [[p0, p1, e1, e0, wall_col], [e0, e1, m1, m0, col], [m0, m1, t1, t0, col]]:
			st.set_color(quad[4]); st.add_vertex(quad[0])
			st.set_color(quad[4]); st.add_vertex(quad[1])
			st.set_color(quad[4]); st.add_vertex(quad[2])
			st.set_color(quad[4]); st.add_vertex(quad[0])
			st.set_color(quad[4]); st.add_vertex(quad[2])
			st.set_color(quad[4]); st.add_vertex(quad[3])
	st.generate_normals()
	var tm := mat(Color.WHITE, 0, .82)
	tm.vertex_color_use_as_albedo = true
	tm.vertex_color_is_srgb = true
	tm.cull_mode = BaseMaterial3D.CULL_DISABLED
	var canopy := MeshInstance3D.new()
	canopy.name = "BigTopCanopy"
	canopy.mesh = st.commit()
	canopy.material_override = tm
	canopy.layers = 1 | MIRROR_LAYER
	tent.add_child(canopy)
	# Four gilded king-poles standing outside the 56 m skating sheet at (+-34, +-34).
	for px: float in [-34.0, 34.0]:
		for pz: float in [-34.0, 34.0]:
			var pole := cylinder(.58, 34.0, Vector3(px, 17.0, pz), gold, tent)
			pole.layers = 1 | MIRROR_LAYER
			var cap := cylinder(1.15, .5, Vector3(px, 34.2, pz), crimson, tent)
			cap.layers = 1 | MIRROR_LAYER
			var flag := box(Vector3(3.2, 1.4, .18), Vector3(px + (1.8 if px < 0 else -1.8), 32.5, pz), cream, tent)
			flag.layers = 1 | MIRROR_LAYER

func add_circus_bleachers(timber: Material, crimson: Material) -> void:
	var bleachers := Node3D.new()
	bleachers.name = "CircusBleachers"
	dressing.add_child(bleachers)
	var segs := 32
	for tier in 4:
		var rad := 37.5 + float(tier) * 2.4
		var h := 1.0 + float(tier) * 1.35
		for i in segs:
			var a := TAU * float(i) / float(segs)
			var pos := Vector3(cos(a) * rad, h * .5, sin(a) * rad)
			var bench := box(Vector3(TAU * rad / float(segs) * .96, h, 2.1), pos, timber if tier % 2 == 0 else crimson, bleachers)
			bench.rotation.y = atan2(-pos.x, -pos.z)
			bench.layers = 1 | MIRROR_LAYER

func add_circus_bunting(bulb_gold: Material, bulb_rose: Material, bulb_teal: Material) -> void:
	var bunting := Node3D.new()
	bunting.name = "CircusBunting"
	dressing.add_child(bunting)
	var sph := SphereMesh.new()
	sph.radius = .36
	sph.height = .72
	var mats := [bulb_gold, bulb_rose, bulb_teal]
	var buckets: Array = [[], [], []]
	for i in 48:
		var a := TAU * float(i) / 48.0
		var sag := sin(float(i % 6) / 6.0 * PI) * 1.4
		var pos := Vector3(cos(a) * 32.5, 12.6 - sag, sin(a) * 32.5)
		buckets[i % 3].append(Transform3D(Basis.IDENTITY, pos))
	for k in 3:
		var ts: Array[Transform3D] = []
		for t in buckets[k]:
			ts.append(t)
		var colors: Array[Color] = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
		instances(sph, ts, colors, mats[k], bunting)
		(bunting.get_child(bunting.get_child_count() - 1) as GeometryInstance3D).layers = 1 | MIRROR_LAYER

# Striped circus drum pedestal + upright gilded acrobatic hoop (or Ringmaster's star crown on prop 2).
func add_circus_prop(stone: Dictionary, i: int, crimson: Material, cream: Material, gold: Material, glow: Material) -> void:
	var sx := float(stone.get("x", 0.0))
	var sy := float(stone.get("y", 18.0))
	var r := float(stone.get("r", 1.45))
	var h := float(stone.get("height", 2.3))
	var prop := Node3D.new()
	prop.name = "CircusProp%d" % i
	dressing.add_child(prop)
	var base := cylinder(r * 1.02, .24, SimSpace.point(sx, sy, .10), gold, prop)
	base.layers = 1 | MIRROR_LAYER
	var drum := cylinder(r * .88, h * .48, SimSpace.point(sx, sy, h * .24 + .12), crimson, prop)
	drum.layers = 1 | MIRROR_LAYER
	var band := cylinder(r * .92, h * .14, SimSpace.point(sx, sy, h * .26 + .12), cream, prop)
	band.layers = 1 | MIRROR_LAYER
	var rim := cylinder(r * .94, .14, SimSpace.point(sx, sy, h * .50 + .12), gold, prop)
	rim.layers = 1 | MIRROR_LAYER
	if i < 2:
		var hoop := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = r * .46
		torus.outer_radius = r * .62
		hoop.mesh = torus
		hoop.material_override = glow
		hoop.position = SimSpace.point(sx, sy, h * .76)
		hoop.rotation = Vector3(PI * .5, deg_to_rad(25.0 if i == 0 else -25.0), 0.0)
		hoop.layers = 1 | MIRROR_LAYER
		prop.add_child(hoop)
	else:
		var tier2 := cylinder(r * .56, h * .30, SimSpace.point(sx, sy, h * .68), cream, prop)
		tier2.layers = 1 | MIRROR_LAYER
		var star := box(Vector3(r * .65, r * .65, .28), SimSpace.point(sx, sy, h * .95), glow, prop)
		star.rotation.z = PI * .25
		star.layers = 1 | MIRROR_LAYER

func add_circus_glow() -> void:
	var glow := Node3D.new()
	glow.name = "CircusGlow"
	dressing.add_child(glow)
	var lamps := [
		{"pos": Vector3(0.0, 22.0, 0.0), "col": Color("ffd479"), "energy": 3.4, "range": 74.0},
		{"pos": Vector3(-20.0, 15.0, -14.0), "col": Color("ff5277"), "energy": 2.4, "range": 62.0},
		{"pos": Vector3(20.0, 15.0, 14.0), "col": Color("46d9ff"), "energy": 2.4, "range": 62.0},
	]
	for lamp in lamps:
		var l := OmniLight3D.new()
		l.position = lamp["pos"]
		l.light_color = lamp["col"]
		l.light_energy = lamp["energy"]   # AUTHORED
		l.omni_range = lamp["range"]
		l.light_volumetric_fog_energy = .35   # AUTHORED
		glow.add_child(l)

# ── AI on Ice Special (game/venues.ts "ai-on-ice") ───────────────────────────
# Prime-time "AI on Ice" TV broadcast special: obsidian soundstage apron, LED stage curb,
# 24 obsidian GPU server monoliths, north broadcast stage arch with "AI ON ICE" marquee,
# overhead 3D neural-network attention lattice, and three glowing tensor beacons at Venue.stones.

func add_ai_special(stones: Array) -> void:
	var chassis := mat(Color("0d1020"), .42, .28)
	var rack := mat(Color("161c36"), .32, .38)
	var cyan := mat(Color("32f0ff"), .15, .18, 2.2)   # AUTHORED broadcast neon cyan
	var violet := mat(Color("b45cff"), .15, .18, 2.0)   # AUTHORED broadcast neon violet
	var gold := mat(Color("ffd166"), .35, .22, 1.6)
	add_ai_apron(chassis)
	add_ai_ring(rack, cyan, violet)
	add_ai_monoliths(chassis, cyan, violet, gold)
	add_ai_stage(rack, cyan, violet, gold)
	add_ai_neural_canopy(cyan, violet, gold)
	for i in stones.size():
		add_ai_beacon(stones[i], i, chassis, cyan, violet, gold)
	add_ai_glow()

func add_ai_apron(chassis: Material) -> void:
	var apron := Node3D.new()
	apron.name = "AiApron"
	dressing.add_child(apron)
	box(Vector3(260.0, .28, 120.0), Vector3(0, -.12, -88.05), chassis, apron)
	box(Vector3(260.0, .28, 120.0), Vector3(0, -.12, 88.05), chassis, apron)
	box(Vector3(120.0, .28, 56.1), Vector3(-88.05, -.12, 0), chassis, apron)
	box(Vector3(120.0, .28, 56.1), Vector3(88.05, -.12, 0), chassis, apron)

func add_ai_ring(rack: Material, cyan: Material, violet: Material) -> void:
	var ring := Node3D.new()
	ring.name = "AiRing"
	dressing.add_child(ring)
	var pts: Array[Vector2] = []
	var corners := [Vector2(19, 19), Vector2(-19, 19), Vector2(-19, -19), Vector2(19, -19)]
	for c in 4:
		var start := float(c) * PI * .5
		for k in 9:
			var a := start + PI * .5 * float(k) / 8.0
			pts.append(corners[c] + Vector2(cos(a), sin(a)) * 10.15)
	var n := pts.size()
	for i in n:
		var a := pts[i]
		var b := pts[(i + 1) % n]
		var mid := (a + b) * .5
		var seg_len := a.distance_to(b)
		var yaw := atan2(b.x - a.x, b.y - a.y)
		var curb := box(Vector3(1.0, .44, seg_len + .14), Vector3(mid.x, .20, mid.y), rack, ring)
		curb.rotation.y = yaw
		curb.layers = 1 | MIRROR_LAYER
		var led := box(Vector3(.16, .08, seg_len * .86), Vector3(mid.x, .45, mid.y), cyan if i % 2 == 0 else violet, ring)
		led.rotation.y = yaw
		led.layers = 1 | MIRROR_LAYER

# 24 towering obsidian accelerator server monoliths ringing the soundstage (radius 44..58 m, seed 9201).
func add_ai_monoliths(chassis: Material, cyan: Material, violet: Material, gold: Material) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 9201
	var unit := BoxMesh.new()
	unit.size = Vector3.ONE
	var body_t: Array[Transform3D] = []
	var cyan_t: Array[Transform3D] = []
	var viol_t: Array[Transform3D] = []
	var gold_t: Array[Transform3D] = []
	for i in 24:
		var a := TAU * float(i) / 24.0 + .12
		var rad := 45.0 + float(i % 3) * 4.5
		var ht := rng.randf_range(16.0, 32.0)
		var wd := rng.randf_range(3.6, 5.4)
		var px := cos(a) * rad
		var pz := sin(a) * rad
		var yaw := atan2(-px, -pz)
		body_t.append(Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(wd, ht, 3.2)), Vector3(px, ht * .5, pz)))
		var inward := Vector3(-cos(a), 0.0, -sin(a)) * 1.66
		for s in 3:
			var sy := ht * (.24 + float(s) * .26)
			var strip := Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(wd * .82, .38, .18)), Vector3(px, sy, pz) + inward)
			if (i + s) % 3 == 0:
				cyan_t.append(strip)
			elif (i + s) % 3 == 1:
				viol_t.append(strip)
			else:
				gold_t.append(strip)
	var mono := Node3D.new()
	mono.name = "AiMonoliths"
	dressing.add_child(mono)
	for batch in [[body_t, chassis], [cyan_t, cyan], [viol_t, violet], [gold_t, gold]]:
		var ts: Array[Transform3D] = batch[0]
		var colors: Array[Color] = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
		instances(unit, ts, colors, batch[1], mono)
		(mono.get_child(mono.get_child_count() - 1) as GeometryInstance3D).layers = 1 | MIRROR_LAYER

# North prime-time TV special broadcast proscenium arch & "AI ON ICE · LIVE SPECIAL" marquee.
func add_ai_stage(rack: Material, cyan: Material, violet: Material, gold: Material) -> void:
	var stage := Node3D.new()
	stage.name = "AiBroadcastStage"
	dressing.add_child(stage)
	var arch_z := -42.0
	for sgn: float in [-1.0, 1.0]:
		var pier := box(Vector3(3.4, 22.0, 3.4), Vector3(sgn * 20.0, 11.0, arch_z), rack, stage)
		pier.layers = 1 | MIRROR_LAYER
		var trim := box(Vector3(.45, 21.0, .45), Vector3(sgn * 18.2, 11.0, arch_z + 1.6), cyan if sgn < 0 else violet, stage)
		trim.layers = 1 | MIRROR_LAYER
	var header := box(Vector3(44.0, 4.4, 3.0), Vector3(0.0, 21.5, arch_z), rack, stage)
	header.layers = 1 | MIRROR_LAYER
	var top_bar := box(Vector3(44.4, .42, 3.2), Vector3(0.0, 23.8, arch_z), cyan, stage)
	top_bar.layers = 1 | MIRROR_LAYER
	var bot_bar := box(Vector3(44.4, .36, 3.2), Vector3(0.0, 19.2, arch_z), gold, stage)
	bot_bar.layers = 1 | MIRROR_LAYER
	var marquee := Label3D.new()
	marquee.name = "AiMarquee"
	marquee.text = "AI ON ICE  ·  LIVE SPECIAL"
	marquee.font_size = 180
	marquee.pixel_size = .016
	marquee.modulate = Color("e8f9ff")
	marquee.outline_size = 14
	marquee.outline_modulate = Color("121d42")
	marquee.position = Vector3(0.0, 21.5, arch_z + 1.65)
	marquee.layers = 1 | MIRROR_LAYER
	stage.add_child(marquee)

# Suspended 3D neural-network attention rings & token constellation floating at y = 21..34 m.
func add_ai_neural_canopy(cyan: Material, violet: Material, gold: Material) -> void:
	var canopy := Node3D.new()
	canopy.name = "NeuralCanopy"
	dressing.add_child(canopy)
	var rings := [
		{"r": 16.0, "y": 24.0, "tilt": Vector3(deg_to_rad(10.0), 0.0, deg_to_rad(-8.0)), "mat": cyan},
		{"r": 24.0, "y": 28.5, "tilt": Vector3(deg_to_rad(-9.0), 0.0, deg_to_rad(11.0)), "mat": violet},
		{"r": 10.5, "y": 32.5, "tilt": Vector3(deg_to_rad(6.0), 0.0, deg_to_rad(6.0)), "mat": gold},
	]
	for rd in rings:
		var ring := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = float(rd["r"]) - .26
		torus.outer_radius = float(rd["r"]) + .26
		torus.rings = 48
		ring.mesh = torus
		ring.material_override = rd["mat"]
		ring.position = Vector3(0.0, float(rd["y"]), 0.0)
		ring.rotation = rd["tilt"]
		ring.layers = 1 | MIRROR_LAYER
		canopy.add_child(ring)
	var sph := SphereMesh.new()
	sph.radius = .65
	sph.height = 1.3
	var node_t: Array[Transform3D] = []
	for i in 28:
		var a := TAU * float(i) / 28.0
		var rad := 11.0 + float(i % 3) * 6.8
		var ny := 22.5 + float((i * 5) % 9) * 1.25
		node_t.append(Transform3D(Basis.IDENTITY, Vector3(cos(a) * rad, ny, sin(a) * rad)))
	var colors: Array[Color] = []
	colors.resize(node_t.size())
	colors.fill(Color.WHITE)
	instances(sph, node_t, colors, cyan, canopy)
	(canopy.get_child(canopy.get_child_count() - 1) as GeometryInstance3D).layers = 1 | MIRROR_LAYER

# Glowing Attention Core / Attention Beacon / Mainframe Monolith standing at Venue.stones.
func add_ai_beacon(stone: Dictionary, i: int, chassis: Material, cyan: Material, violet: Material, gold: Material) -> void:
	var sx := float(stone.get("x", 0.0))
	var sy := float(stone.get("y", 18.0))
	var r := float(stone.get("r", 1.4))
	var h := float(stone.get("height", 2.5))
	var accent := cyan if i == 0 else (violet if i == 1 else gold)
	var beacon := Node3D.new()
	beacon.name = "AiBeacon%d" % i
	dressing.add_child(beacon)
	var collar := cylinder(r * 1.06, .18, SimSpace.point(sx, sy, .07), accent, beacon)
	collar.layers = 1 | MIRROR_LAYER
	var plinth := MeshInstance3D.new()
	var oct := CylinderMesh.new()
	oct.top_radius = r * .62
	oct.bottom_radius = r * .78
	oct.height = h * .82
	oct.radial_segments = 8
	plinth.mesh = oct
	plinth.material_override = chassis
	plinth.position = SimSpace.point(sx, sy, h * .41)
	plinth.layers = 1 | MIRROR_LAYER
	beacon.add_child(plinth)
	var core := cylinder(r * .28, h * .96, SimSpace.point(sx, sy, h * .50), accent, beacon)
	core.layers = 1 | MIRROR_LAYER
	var halo := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = r * .68
	torus.outer_radius = r * .78
	halo.mesh = torus
	halo.material_override = cyan if i == 2 else accent
	halo.position = SimSpace.point(sx, sy, h * .76)
	halo.rotation = Vector3(deg_to_rad(22.0), deg_to_rad(float(i) * 45.0), deg_to_rad(-16.0))
	halo.layers = 1 | MIRROR_LAYER
	beacon.add_child(halo)
	var crown := box(Vector3(r * .42, r * .42, r * .42), SimSpace.point(sx, sy, h * 1.02), gold if i == 2 else accent, beacon)
	crown.rotation = Vector3(PI * .25, PI * .25, 0.0)
	crown.layers = 1 | MIRROR_LAYER

func add_ai_glow() -> void:
	var glow := Node3D.new()
	glow.name = "AiGlow"
	dressing.add_child(glow)
	var lamps := [
		{"pos": Vector3(-18.0, 18.0, -22.0), "col": Color("32f0ff"), "energy": 3.0, "range": 72.0},
		{"pos": Vector3(18.0, 18.0, 14.0), "col": Color("b45cff"), "energy": 2.8, "range": 72.0},
		{"pos": Vector3(0.0, 24.0, -34.0), "col": Color("ffd166"), "energy": 2.4, "range": 68.0},
	]
	for lamp in lamps:
		var l := OmniLight3D.new()
		l.position = lamp["pos"]
		l.light_color = lamp["col"]
		l.light_energy = lamp["energy"]   # AUTHORED
		l.omni_range = lamp["range"]
		l.light_volumetric_fog_energy = .35   # AUTHORED
		glow.add_child(l)
