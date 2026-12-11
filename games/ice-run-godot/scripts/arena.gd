extends Node3D
const SimSpace = preload("res://scripts/sim_space.gd")
var trace_mesh: MultiMesh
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
var floor_slab: MeshInstance3D
var ice_sheet: MeshInstance3D
var key_rotation := Vector3(-68,-32,0)
var day_sky: Sky
var glass_material: ShaderMaterial
var stanchion_mat: StandardMaterial3D
var glass_corner_idx := 0
var follow_spot: SpotLight3D
var follow_beam: MeshInstance3D
var follow_aim := Vector3.ZERO
var follow_base_energy := 7.0
var celebrate_pulse := 0.0
var ovation_strength := 0.0
var ovation_phase := 0.0
var ribbon_led_mat: ShaderMaterial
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
		# Board typography faces the ice.
		for x in [-13,0,13]:
			board_sign(sign_text("EDGEWORK" if x==0 else "THE ICE REMEMBERS",basis*Vector3(x,.63,27.8),.007,Color("294b60"),angle+PI,boards))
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
	var trace_node := MultiMeshInstance3D.new()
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
	var cut := ShaderMaterial.new()
	cut.shader = load("res://shaders/trace.gdshader")
	trace_node.material_override = cut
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
	if jumbotron_mat != null:
		jumbotron_mat.set_shader_parameter("hype",crowd_mood)
		jumbotron_mat.set_shader_parameter("celebrate",celebrate_pulse)
	if follow_spot != null and follow_spot.visible:
		follow_aim = follow_aim.lerp(Vector3(skater_at.x,.85,skater_at.z),1.0-exp(-dt*5.5))
		follow_spot.look_at(follow_aim,Vector3.UP)
		follow_spot.light_energy = follow_base_energy*(1.0+celebrate_pulse*.42)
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
	var headline := "%s  /  %s\n%.1f KM/H   ·   SCORE %.1f" % [venue_title,call_str,speed_kmh,score if score > 0.0 else tech]
	if headline == jumbotron_last:
		return
	jumbotron_last = headline
	for sign in board_signs:
		sign.text = headline

func add_mirror() -> void:
	mirror_view = SubViewport.new()
	mirror_view.size = Vector2i(1280,720)
	mirror_view.transparent_bg = true
	mirror_view.msaa_3d = Viewport.MSAA_2X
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
	mirror_view.size = Vector2i(1280,maxi(1,int(1280.0*window.y/window.x)))

func add_traces(frames: Array) -> void:
	for pair in frames:
		for i in range(2):
			var b: Dictionary = pair[i]
			var point := SimSpace.point(b.x,b.y,.016)
			var cutting: bool = b.contact and i != trace_lifted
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
					trace_mesh.set_instance_custom_data(slot,Color(blade_loads[i],blade_skids[i],blade_edges[i],1.0))
					trace_count += 1
					trace_mesh.visible_instance_count = mini(trace_count,CAPACITY)
					trace_heading[i] = delta/length
					stamp_wear(point,.035 + blade_skids[i]*.055)
			if not cutting:
				trace_heading[i] = Vector3.ZERO
			previous[i] = point if cutting else null

func set_course(mode: String, catalog: Dictionary) -> void:
	for child in markers.get_children():
		child.queue_free()
	targets.clear()
	target_materials.clear()
	target_is_jump.clear()
	var points: Array = catalog.get("gates",[]) if mode == "rookie" else catalog.get("lights",[]) if mode == "timed" else []
	for p in points:
		var node := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = 1.7
		torus.outer_radius = 1.83
		torus.rings = 32
		torus.ring_segments = 8
		node.mesh = torus
		node.position = SimSpace.point(p.x,p.y,.04)
		var is_jump := bool(p.get("jump",false))
		var target_material := mat(Color("e5b06d") if is_jump else Color("9fc7d5"),.1,.4,0.35)
		node.material_override = target_material
		markers.add_child(node)
		targets.append(node)
		target_materials.append(target_material)
		target_is_jump.append(is_jump)

# A lesson's travel targets (game/tutorial.ts TutorialTarget): a ring at each reach, a cone to round;
# the next one glows. Rebuilt only when the step's targets change.
var lesson_markers: Node3D
var lesson_key := ""
var lesson_next := -2
var lesson_nodes: Array[MeshInstance3D] = []
func set_lesson_targets(list: Array, next: int) -> void:
	if lesson_markers == null:
		lesson_markers = Node3D.new()
		add_child(lesson_markers)
	var key := JSON.stringify(list)
	if key == lesson_key and next == lesson_next:
		return
	lesson_next = next
	if key != lesson_key:
		lesson_key = key
		for child in lesson_markers.get_children():
			child.queue_free()
		lesson_nodes.clear()
		for t in list:
			var node := MeshInstance3D.new()
			if str(t.kind) == "cone":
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
	for i in lesson_nodes.size():
		var kind := str(list[i].kind)
		var color := Color("ff7a2f") if kind == "cone" else Color("9fe0b8") if kind == "checkpoint" else Color("d8c295")
		lesson_nodes[i].material_override = mat(color,.1,.4,2.5 if i == next else .3)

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
	if frame.mode != "rookie":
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
	# The frozen river (game/venues.ts river, stones): no boards and no slab; the sheet runs on as a
	# river between snowy banks, under a winter noon's low sun and a sky.
	var river: Dictionary = v.get("river",{})
	var on_river := not river.is_empty()
	boards.visible = not on_river
	floor_slab.visible = not on_river
	(ice_sheet.mesh as PlaneMesh).size = Vector2(640,300) if on_river else Vector2(56,56)
	(key_lights[0][0] as DirectionalLight3D).rotation_degrees = Vector3(-21,-38,0) if on_river else key_rotation
	if on_river:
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
		# Haze on the far banks, but a blue sky above them.
		env.fog_sky_affect = .25
		add_river(v.get("stones",[]))
	else:
		env.background_mode = Environment.BG_COLOR
		env.fog_sky_affect = 1.0
	if outdoor and not on_river:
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
		ice_material.set_shader_parameter("river_mode",1.0 if on_river else 0.0)
		ice_material.set_shader_parameter("river_depth",float(river.get("depth",1.1)))
		ice_material.set_shader_parameter("sky_tint",Color(str(l.get("sky","a9c1dc"))))
		# A few old skaters' arcs on the river, a warm-up's worth in a rink.
		ice_material.set_shader_parameter("tracing_strength",.1 if on_river else 1.0)
		var stones: Array = v.get("stones",[])
		if not stones.is_empty():
			var rock := boulder_shape(stones[0])
			ice_material.set_shader_parameter("stone_centre",rock[0])
			ice_material.set_shader_parameter("stone_radii",rock[1])
		ice_material.set_shader_parameter("stone_on",0.0 if stones.is_empty() else 1.0)
		ice_material.set_shader_parameter("string_light_strength",clampf(string_lights,0.0,1.5))
		ice_material.set_shader_parameter("string_light_tint",fixture_color)
		var wash_avg := Color(.35,.52,1.0) if wash.is_empty() else Color(wash_sum.x/float(wash.size()),wash_sum.y/float(wash.size()),wash_sum.z/float(wash.size()))
		ice_material.set_shader_parameter("wash_tint",wash_avg)
		ice_material.set_shader_parameter("wash_strength",0.0 if wash.is_empty() else (1.0 if lighting == "gala" else .55))
	if follow_spot != null:
		if lighting == "gala":
			follow_spot.visible = true
			follow_base_energy = 26.0
			follow_spot.spot_angle = 16.0
			follow_spot.light_volumetric_fog_energy = 3.2
			follow_spot.light_color = Color("fff6eb")
		elif lighting == "broadcast":
			follow_spot.visible = true
			follow_base_energy = 9.0
			follow_spot.spot_angle = 21.0
			follow_spot.light_volumetric_fog_energy = 1.8
			follow_spot.light_color = Color("f6f9ff")
		elif lighting == "arena":
			follow_spot.visible = true
			follow_base_energy = 7.0
			follow_spot.spot_angle = 21.0
			follow_spot.light_volumetric_fog_energy = 1.65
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
		beam_mat.set_shader_parameter("intensity",0.0 if outdoor else (.24 if lighting == "gala" else (.15 if lighting in ["arena","broadcast"] else .07)))
	if ribbon_led_mat != null:
		ribbon_led_mat.set_shader_parameter("brightness",0.0 if outdoor else (1.2 if lighting in ["broadcast","gala"] else .95))
	if jumbotron_mat != null:
		jumbotron_mat.set_shader_parameter("brightness",0.0 if outdoor else (1.15 if lighting in ["broadcast","gala"] else .95))
	if crowd_material != null:
		flash_base = 0.0 if outdoor else (1.0 if lighting == "broadcast" else (.78 if lighting == "arena" else (.55 if lighting == "gala" else 0.0)))
		refresh_flashes()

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
