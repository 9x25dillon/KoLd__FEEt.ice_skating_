extends RefCounted
# The Water Treatment Works (game/venues.ts "water-treatment"): frozen settling basin at dusk.
# Concrete walls and yellow rails follow the rounded outline; a service catwalk
# crosses overhead on the two piers in the ice; a mixer pylon and an aerator frozen mid-spray are
# the other two obstacles (Venue.stones, by `kind`); industrial plant and yard gear surround it.
#
# PRESENTATION ONLY, like every venue: the sim sees four round stones and the usual boards, and
# nothing here reaches sim/. Every size and colour is authored, fixed seeds, MultiMesh for repeats.
const MIRROR_LAYER := 4
const MIN_X := -28.0
const MAX_X := 28.0
const MIN_Y := -10.0
const MAX_Y := 46.0
const CORNER := 9.0
const WALL_CENTRE := 0.5  # the wall's centre line, metres outside the ice edge
const WALL_OUTER := 1.0  # its outer face
const WALL_TOP := 1.2
const ARC_STEPS := 8

var a  # the arena (untyped: its helpers are called by name)
var root: Node3D

var concrete: ShaderMaterial
var dark_concrete: ShaderMaterial
var tarmac_mat: ShaderMaterial
var open_water_mat: ShaderMaterial
var yellow: StandardMaterial3D
var steel: StandardMaterial3D
var dark_steel: StandardMaterial3D
var galvanised: StandardMaterial3D
var rust_iron: StandardMaterial3D
var frost: StandardMaterial3D
var lamp: StandardMaterial3D
var warm_bulb: StandardMaterial3D
var window_glow: StandardMaterial3D
var puddle_mat: StandardMaterial3D
var grate_mat: StandardMaterial3D
var pipe_blue: StandardMaterial3D
var pipe_green: StandardMaterial3D
var pipe_amber: StandardMaterial3D
var pipe_grey: StandardMaterial3D


func _concrete_mat(
	tint: Color, rough: float, formwork_on: float, damp_on: float, grain: float
) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/works_concrete.gdshader")
	m.set_shader_parameter("base_tint", tint)
	m.set_shader_parameter("base_roughness", rough)
	m.set_shader_parameter("formwork", formwork_on)
	m.set_shader_parameter("damp_band", damp_on)
	m.set_shader_parameter("grain_scale", grain)
	return m


func _tarmac_mat() -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/works_tarmac.gdshader")
	m.set_shader_parameter("asphalt_dark", Color("222729"))
	m.set_shader_parameter("asphalt_light", Color("3d4547"))
	m.set_shader_parameter("grime_tint", Color("1b1d19"))
	m.set_shader_parameter("sky_reflect", Color("806856"))
	m.set_shader_parameter("puddle_level", 0.64)
	m.set_shader_parameter("joint_scale", 7.5)
	return m


func _init(arena, parent: Node3D) -> void:
	a = arena
	root = parent
	concrete = _concrete_mat(Color("7d8785"), 0.92, 1.0, 1.0, 1.0)
	dark_concrete = _concrete_mat(Color("566061"), 0.95, 0.75, 0.8, 1.15)
	tarmac_mat = _tarmac_mat()
	open_water_mat = ShaderMaterial.new()
	open_water_mat.shader = load("res://shaders/works_water.gdshader")
	yellow = a.mat(Color("e0b32a"), 0.25, 0.55)
	steel = a.mat(Color("56707f"), 0.6, 0.45)
	dark_steel = a.mat(Color("262e34"), 0.55, 0.58)
	galvanised = a.mat(Color("a9b4b8"), 0.7, 0.42)
	rust_iron = a.mat(Color("5c4133"), 0.22, 0.82)
	frost = a.mat(Color(0.82, 0.92, 0.97, 0.86), 0.0, 0.16, 0.04)
	frost.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	lamp = a.mat(Color("ffbe6e"), 0.0, 0.38, 3.0)
	warm_bulb = a.mat(Color("ffc97a"), 0.0, 0.3, 3.6)
	window_glow = a.mat(Color("ffd58a"), 0.0, 0.5, 1.5)
	puddle_mat = a.mat(Color(0.05, 0.07, 0.09, 0.56), 0.16, 0.04)
	puddle_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	grate_mat = a.mat(Color("24292c"), 0.5, 0.72)
	pipe_blue = a.mat(Color("2f78b8"), 0.32, 0.48)
	pipe_green = a.mat(Color("3f9a5d"), 0.32, 0.50)
	pipe_amber = a.mat(Color("d5aa2a"), 0.30, 0.48)
	pipe_grey = a.mat(Color("7b8588"), 0.55, 0.46)


# ---- space helpers ----
func w(x: float, y: float, h: float = 0.0) -> Vector3:
	return Vector3(x, h, 18.0 - y)


func mirrored(node: VisualInstance3D) -> void:
	node.layers = 1 | MIRROR_LAYER


# The rink's rounded outline, offset outward by `offset` metres: four arcs joined by straights.
func outline(offset: float) -> Array[Vector2]:
	var pts: Array[Vector2] = []
	var r := CORNER + offset
	var centres := [
		Vector2(MAX_X - CORNER, MAX_Y - CORNER),
		Vector2(MIN_X + CORNER, MAX_Y - CORNER),
		Vector2(MIN_X + CORNER, MIN_Y + CORNER),
		Vector2(MAX_X - CORNER, MIN_Y + CORNER),
	]
	for k in 4:
		for i in ARC_STEPS + 1:
			var ang := (float(k) + float(i) / float(ARC_STEPS)) * PI * 0.5
			pts.append((centres[k] as Vector2) + Vector2(cos(ang), sin(ang)) * r)
	return pts


# A box along a segment of the outline, from height y0 to y1.
func seg_box(
	p0: Vector2,
	p1: Vector2,
	y0: float,
	y1: float,
	thick: float,
	material: Material,
	reflect: bool = true
) -> void:
	var s := w(p0.x, p0.y)
	var e := w(p1.x, p1.y)
	var d := e - s
	var node: MeshInstance3D = (
		a
		. box(
			Vector3(d.length() + 0.02, y1 - y0, thick),
			Vector3((s.x + e.x) * 0.5, (y0 + y1) * 0.5, (s.z + e.z) * 0.5),
			material,
			root,
		)
	)
	node.rotation.y = atan2(-d.z, d.x)
	if reflect:
		mirrored(node)


func cylinder(
	r_bottom: float,
	r_top: float,
	height: float,
	pos: Vector3,
	material: Material,
	reflect: bool = true,
	sides: int = 28
) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.bottom_radius = r_bottom
	mesh.top_radius = r_top
	mesh.height = height
	mesh.radial_segments = sides
	mesh.rings = 1
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.position = pos
	root.add_child(node)
	if reflect:
		mirrored(node)
	return node


func slab(
	x0: float, x1: float, y0: float, y1: float, top: float, thick: float, material: Material
) -> void:
	a.box(
		Vector3(x1 - x0, thick, y1 - y0),
		w((x0 + x1) * 0.5, (y0 + y1) * 0.5, top - thick * 0.5),
		material,
		root
	)


func _batch(
	mesh: Mesh, transforms: Array[Transform3D], material: Material, reflect: bool = false
) -> void:
	if transforms.is_empty():
		return
	var colors: Array[Color] = []
	colors.resize(transforms.size())
	colors.fill(Color.WHITE)
	a.instances(mesh, transforms, colors, material, root)
	if reflect:
		mirrored(root.get_child(root.get_child_count() - 1) as GeometryInstance3D)


# ---- build ----
func build(stones: Array) -> void:
	ground()
	basin_wall()
	neighbour_curbs()
	for s in stones:
		structure(s)
	catwalk(stones)
	yard_props()
	floodlights()
	yard_lamps()
	plant()


# The ground at wall-top height, with holes for the basin and its two neighbours.
func ground() -> void:
	var h := WALL_OUTER
	var lo := MIN_Y - h
	var hi := MAX_Y + h
	slab(-320, 320, hi, 300, WALL_TOP, 3.0, tarmac_mat)
	slab(-320, 320, -260, lo, WALL_TOP, 3.0, tarmac_mat)
	slab(-320, -110, lo, hi, WALL_TOP, 3.0, tarmac_mat)
	slab(-54, MIN_X - h, lo, hi, WALL_TOP, 3.0, tarmac_mat)
	slab(MAX_X + h, 54, lo, hi, WALL_TOP, 3.0, tarmac_mat)
	slab(110, 320, lo, hi, WALL_TOP, 3.0, tarmac_mat)
	# Neighbouring basins: one frozen paler, one still open rippled water.
	var pale: StandardMaterial3D = a.mat(Color("8fb3bd"), 0.0, 0.14)
	slab(-110, -54, lo, hi, 0.0, 0.3, pale)
	slab(54, 110, lo, hi, 0.0, 0.3, open_water_mat)
	var centres := [
		Vector2(MAX_X - CORNER, MAX_Y - CORNER),
		Vector2(MIN_X + CORNER, MAX_Y - CORNER),
		Vector2(MIN_X + CORNER, MIN_Y + CORNER),
		Vector2(MAX_X - CORNER, MIN_Y + CORNER),
	]
	var signs := [Vector2(1, 1), Vector2(-1, 1), Vector2(-1, -1), Vector2(1, -1)]
	var r := CORNER + WALL_OUTER
	for k in 4:
		var c: Vector2 = centres[k]
		var corner: Vector2 = c + (signs[k] as Vector2) * r
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for i in ARC_STEPS:
			var a0 := (float(k) + float(i) / float(ARC_STEPS)) * PI * 0.5
			var a1 := (float(k) + float(i + 1) / float(ARC_STEPS)) * PI * 0.5
			for p in [corner, c + Vector2(cos(a0), sin(a0)) * r, c + Vector2(cos(a1), sin(a1)) * r]:
				st.set_normal(Vector3.UP)
				st.add_vertex(w(p.x, p.y, WALL_TOP))
		var node := MeshInstance3D.new()
		node.mesh = st.commit()
		node.material_override = tarmac_mat
		root.add_child(node)


# Concrete coping walls and yellow guardrails framing both neighbouring basins.
func neighbour_curbs() -> void:
	var lo := MIN_Y - WALL_OUTER
	var hi := MAX_Y + WALL_OUTER
	var post_t: Array[Transform3D] = []
	var rail_t: Array[Transform3D] = []
	for span in [[-110.0, -54.0], [54.0, 110.0]]:
		var x0: float = span[0]
		var x1: float = span[1]
		var cx := (x0 + x1) * 0.5
		var wd := x1 - x0
		var cy := (lo + hi) * 0.5
		var dp := hi - lo
		# Concrete inner basin walls & raised curb lip.
		for yy in [lo, hi]:
			a.box(
				Vector3(wd + 1.0, WALL_TOP + 0.35, 0.9),
				w(cx, yy, (WALL_TOP + 0.15) * 0.5),
				concrete,
				root
			)
			rail_t.append(
				Transform3D(
					Basis.IDENTITY.scaled(Vector3(wd, 0.06, 0.06)), w(cx, yy, WALL_TOP + 0.98)
				)
			)
			rail_t.append(
				Transform3D(
					Basis.IDENTITY.scaled(Vector3(wd, 0.06, 0.06)), w(cx, yy, WALL_TOP + 0.52)
				)
			)
			var n_x := int(ceil(wd / 4.0))
			for j in n_x + 1:
				var px := lerpf(x0, x1, float(j) / float(n_x))
				post_t.append(Transform3D(Basis.IDENTITY, w(px, yy, WALL_TOP + 0.5)))
		for xx in [x0, x1]:
			a.box(
				Vector3(0.9, WALL_TOP + 0.35, dp + 1.0),
				w(xx, cy, (WALL_TOP + 0.15) * 0.5),
				concrete,
				root
			)
			rail_t.append(
				Transform3D(
					Basis.IDENTITY.scaled(Vector3(0.06, 0.06, dp)), w(xx, cy, WALL_TOP + 0.98)
				)
			)
			rail_t.append(
				Transform3D(
					Basis.IDENTITY.scaled(Vector3(0.06, 0.06, dp)), w(xx, cy, WALL_TOP + 0.52)
				)
			)
			var n_y := int(ceil(dp / 4.0))
			for j in n_y + 1:
				var py := lerpf(lo, hi, float(j) / float(n_y))
				post_t.append(Transform3D(Basis.IDENTITY, w(xx, py, WALL_TOP + 0.5)))
	var post_mesh := BoxMesh.new()
	post_mesh.size = Vector3(0.07, 1.0, 0.07)
	var rail_mesh := BoxMesh.new()
	rail_mesh.size = Vector3.ONE
	_batch(post_mesh, post_t, yellow)
	_batch(rail_mesh, rail_t, yellow)


# Concrete wall, yellow safety line, two-rail handrail, lifebuoys, and painted basin signs.
func basin_wall() -> void:
	var pts := outline(WALL_CENTRE)
	var posts: Array[Transform3D] = []
	for i in pts.size():
		var p0: Vector2 = pts[i]
		var p1: Vector2 = pts[(i + 1) % pts.size()]
		seg_box(p0, p1, -0.1, WALL_TOP, WALL_OUTER - WALL_CENTRE + 0.5, concrete)
		seg_box(p0, p1, WALL_TOP, WALL_TOP + 0.035, 0.32, yellow)
		seg_box(p0, p1, WALL_TOP + 0.95, WALL_TOP + 1.01, 0.06, yellow)
		seg_box(p0, p1, WALL_TOP + 0.5, WALL_TOP + 0.56, 0.06, yellow)
		var span := p0.distance_to(p1)
		var n := maxi(1, int(ceil(span / 3.0)))
		for j in n:
			var q := p0.lerp(p1, float(j) / float(n))
			posts.append(Transform3D(Basis.IDENTITY, w(q.x, q.y, WALL_TOP + 0.5)))
	var post_mesh := BoxMesh.new()
	post_mesh.size = Vector3(0.08, 1.0, 0.08)
	_batch(post_mesh, posts, yellow)
	# Lifebuoys on the long walls.
	var buoy_mat: StandardMaterial3D = a.mat(Color("d23a2a"), 0.0, 0.6)
	var buoy_mesh := TorusMesh.new()
	buoy_mesh.inner_radius = 0.2
	buoy_mesh.outer_radius = 0.36
	for k in 6:
		var x := -22.0 + float(k % 3) * 22.0
		var north := k < 3
		var node := MeshInstance3D.new()
		node.mesh = buoy_mesh
		node.material_override = buoy_mat
		node.position = w(x, MAX_Y + 0.42 if north else MIN_Y - 0.42, WALL_TOP + 0.55)
		node.rotation = Vector3(PI * 0.5, 0, 0)
		root.add_child(node)
		mirrored(node)
	var paint := Color("f2e8c8")
	var north_sign: Label3D = a.sign_text(
		"AERATION BASIN 3     MAX DEPTH 4.2 m", w(0, MAX_Y - 0.03, 0.62), 0.011, paint, 0.0, root
	)
	var south_sign: Label3D = a.sign_text(
		"AERATION BASIN 3     MAX DEPTH 4.2 m", w(0, MIN_Y + 0.03, 0.62), 0.011, paint, PI, root
	)
	a.board_sign(north_sign)
	a.board_sign(south_sign)


# One stone of the venue, built by its kind.
func structure(s: Dictionary) -> void:
	var r := float(s.get("r", 1.0))
	var h := float(s.get("height", 2.0))
	var base := w(float(s.get("x", 0)), float(s.get("y", 0)))
	match str(s.get("kind", "pier")):
		"pier":
			pier(base, r, h)
		"mixer":
			mixer(base, r, h)
		"aerator":
			aerator(base, r, h)


func pier(base: Vector3, r: float, h: float) -> void:
	cylinder(r, r, h, base + Vector3(0, h * 0.5, 0), concrete)
	cylinder(r + 0.28, r + 0.28, 0.3, base + Vector3(0, 0.15, 0), frost)
	cylinder(r + 0.02, r + 0.02, 0.3, base + Vector3(0, 1.4, 0), yellow)
	var cap: MeshInstance3D = a.box(
		Vector3(r * 2.0 + 0.9, 0.4, 1.9), base + Vector3(0, h + 0.2, 0), dark_concrete, root
	)
	mirrored(cap)


func mixer(base: Vector3, r: float, h: float) -> void:
	var body_h := h - 0.8
	cylinder(r, r * 0.92, body_h, base + Vector3(0, body_h * 0.5, 0), concrete)
	cylinder(r + 0.3, r + 0.3, 0.28, base + Vector3(0, 0.14, 0), frost)
	cylinder(r + 0.02, r + 0.02, 0.32, base + Vector3(0, 0.95, 0), yellow)
	cylinder(r * 0.68, r * 0.68, 0.55, base + Vector3(0, body_h + 0.275, 0), steel)
	var gear: MeshInstance3D = a.box(
		Vector3(r * 0.95, 0.22, r * 0.6), base + Vector3(0, h - 0.11, 0), steel, root
	)
	mirrored(gear)
	var beacon := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.13
	sphere.height = 0.26
	beacon.mesh = sphere
	beacon.material_override = a.mat(Color("ffa52e"), 0.0, 0.3, 4.0)
	beacon.position = base + Vector3(0, h + 0.12, 0)
	root.add_child(beacon)
	for k in 6:
		var rung: MeshInstance3D = a.box(
			Vector3(0.5, 0.04, 0.05),
			base + Vector3(r * 0.97, 0.5 + float(k) * 0.38, 0),
			galvanised,
			root
		)
		mirrored(rung)


# An aerator frozen mid-spray: rime collar, weathered ice cone, nozzle, and seeded icicle spray.
func aerator(base: Vector3, r: float, h: float) -> void:
	cylinder(r, r * 0.28, h, base + Vector3(0, h * 0.5, 0), frost, true, 18)
	cylinder(r + 0.28, r + 0.28, 0.2, base + Vector3(0, 0.1, 0), frost, true, 18)
	cylinder(0.2, 0.2, 0.5, base + Vector3(0, h + 0.12, 0), steel)
	var rng := RandomNumberGenerator.new()
	rng.seed = 4401
	var spike := CylinderMesh.new()
	spike.top_radius = 0.0
	spike.bottom_radius = 0.075
	spike.height = 0.95
	spike.radial_segments = 6
	spike.rings = 1
	var transforms: Array[Transform3D] = []
	for k in 28:
		var t := float(k) / 28.0 * TAU + rng.randf_range(-0.14, 0.14)
		var d := Vector3(cos(t), 0, sin(t))
		var tilt := -rng.randf_range(0.32, 0.72)
		var sc := rng.randf_range(0.65, 1.35)
		var basis := Basis(d.cross(Vector3.UP).normalized(), tilt).scaled(Vector3(1.0, sc, 1.0))
		transforms.append(
			Transform3D(
				basis,
				(
					base
					+ d * (r * rng.randf_range(0.40, 0.68))
					+ Vector3(0, h * rng.randf_range(0.46, 0.76), 0)
				)
			)
		)
	_batch(spike, transforms, frost, true)


# Service catwalk: stair towers, grated walkway on the two piers, steel beam, yellow handrails.
func catwalk(stones: Array) -> void:
	var top := 5.2
	for s in stones:
		if str(s.get("kind", "")) == "pier":
			top = float(s.get("height", 5.2)) + 0.4
			break
	var span := 33.0
	var deck: MeshInstance3D = a.box(
		Vector3(span * 2.0, 0.12, 1.5), w(0, 18.0, top + 0.06), galvanised, root
	)
	mirrored(deck)
	for side in [-1.0, 1.0]:
		var tower: MeshInstance3D = a.box(
			Vector3(3.0, top - WALL_TOP, 3.0),
			w(span * side, 18.0, (top + WALL_TOP) * 0.5),
			concrete,
			root
		)
		mirrored(tower)
		var rail: MeshInstance3D = a.box(
			Vector3(span * 2.0, 0.06, 0.06), w(0, 18.0 + side * 0.72, top + 1.05), yellow, root
		)
		var mid: MeshInstance3D = a.box(
			Vector3(span * 2.0, 0.06, 0.06), w(0, 18.0 + side * 0.72, top + 0.55), yellow, root
		)
		var beam: MeshInstance3D = a.box(
			Vector3(span * 2.0, 0.34, 0.18), w(0, 18.0 + side * 0.6, top - 0.2), steel, root
		)
		mirrored(rail)
		mirrored(mid)
		mirrored(beam)
	var posts: Array[Transform3D] = []
	var x := -span
	while x <= span + 0.01:
		for side in [-1.0, 1.0]:
			posts.append(Transform3D(Basis.IDENTITY, w(x, 18.0 + side * 0.72, top + 0.55)))
		x += 2.75
	var post_mesh := BoxMesh.new()
	post_mesh.size = Vector3(0.07, 1.1, 0.07)
	_batch(post_mesh, posts, yellow)


# Surface pipe runs, sleepers, valve wheels, drain grates, bollards, grime pads, puddles, cabinets.
func yard_props() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 4402
	var box_unit := BoxMesh.new()
	box_unit.size = Vector3.ONE
	var cyl_h := CylinderMesh.new()
	cyl_h.top_radius = 0.22
	cyl_h.bottom_radius = 0.22
	cyl_h.height = 1.0
	cyl_h.radial_segments = 14
	var flange_m := CylinderMesh.new()
	flange_m.top_radius = 0.31
	flange_m.bottom_radius = 0.31
	flange_m.height = 0.08
	flange_m.radial_segments = 14
	var wheel_m := TorusMesh.new()
	wheel_m.inner_radius = 0.20
	wheel_m.outer_radius = 0.26

	var blue_p: Array[Transform3D] = []
	var green_p: Array[Transform3D] = []
	var amber_p: Array[Transform3D] = []
	var grey_p: Array[Transform3D] = []
	var sleeper_t: Array[Transform3D] = []
	var flange_t: Array[Transform3D] = []
	var wheel_t: Array[Transform3D] = []
	var grate_t: Array[Transform3D] = []
	var bollard_t: Array[Transform3D] = []
	var cabinet_t: Array[Transform3D] = []
	var puddle_t: Array[Transform3D] = []
	var barrier_t: Array[Transform3D] = []
	var led_t: Array[Transform3D] = []

	var rot_z := Basis(Vector3.FORWARD, PI * 0.5)
	var rot_x := Basis(Vector3.RIGHT, PI * 0.5)

	# East & West deck transfer pipelines bridging the catwalk aprons.
	for sx: float in [-42.0, 42.0]:
		var span_y := 58.0
		var cy := 18.0
		blue_p.append(
			Transform3D(rot_x.scaled_local(Vector3(1.0, span_y, 1.0)), w(sx - 1.4, cy, WALL_TOP + 0.56))
		)
		green_p.append(
			Transform3D(rot_x.scaled_local(Vector3(1.0, span_y, 1.0)), w(sx - 0.5, cy, WALL_TOP + 0.56))
		)
		amber_p.append(
			Transform3D(rot_x.scaled_local(Vector3(1.0, span_y, 1.0)), w(sx + 0.5, cy, WALL_TOP + 0.56))
		)
		grey_p.append(
			Transform3D(rot_x.scaled_local(Vector3(1.0, span_y, 1.0)), w(sx + 1.4, cy, WALL_TOP + 0.48))
		)
		for j in 11:
			var py := -10.0 + float(j) * 5.6
			sleeper_t.append(
				Transform3D(
					Basis.IDENTITY.scaled(Vector3(4.2, 0.36, 0.55)), w(sx, py, WALL_TOP + 0.18)
				)
			)
			if j % 2 == 0:
				for ox in [-1.4, -0.5, 0.5]:
					flange_t.append(Transform3D(rot_x, w(sx + ox, py, WALL_TOP + 0.56)))
			if j == 2 or j == 8:
				wheel_t.append(Transform3D(Basis.IDENTITY, w(sx - 1.4, py, WALL_TOP + 1.08)))
				wheel_t.append(Transform3D(Basis.IDENTITY, w(sx + 0.5, py, WALL_TOP + 1.08)))

	# North & South low feeder manifolds along the apron walkways.
	for sy: float in [53.5, -18.5]:
		blue_p.append(
			Transform3D(rot_z.scaled_local(Vector3(0.9, 64.0, 0.9)), w(0.0, sy, WALL_TOP + 0.48))
		)
		green_p.append(
			Transform3D(
				rot_z.scaled_local(Vector3(0.8, 64.0, 0.8)),
				w(0.0, sy + (0.9 if sy > 0 else -0.9), WALL_TOP + 0.42)
			)
		)
		for k in 9:
			var px := -28.0 + float(k) * 7.0
			sleeper_t.append(
				Transform3D(
					Basis.IDENTITY.scaled(Vector3(0.55, 0.34, 2.0)),
					w(px, sy + (0.45 if sy > 0 else -0.45), WALL_TOP + 0.17)
				)
			)
			if k % 2 == 1:
				flange_t.append(Transform3D(rot_z, w(px, sy, WALL_TOP + 0.48)))
				wheel_t.append(Transform3D(Basis.IDENTITY, w(px, sy, WALL_TOP + 0.94)))

	# Storm drain grates along all four basin aprons.
	for k in 10:
		var gx := -27.0 + float(k) * 6.0
		grate_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(1.1, 0.03, 0.65)),
				w(gx, MAX_Y + 3.4, WALL_TOP + 0.015)
			)
		)
		grate_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(1.1, 0.03, 0.65)),
				w(gx, MIN_Y - 3.4, WALL_TOP + 0.015)
			)
		)
	for k in 8:
		var gy := -6.0 + float(k) * 6.8
		grate_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(0.65, 0.03, 1.1)),
				w(MIN_X - 3.5, gy, WALL_TOP + 0.015)
			)
		)
		grate_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(0.65, 0.03, 1.1)),
				w(MAX_X + 3.5, gy, WALL_TOP + 0.015)
			)
		)

	# Safety bollards flanking stair towers, floodlights, and yard corners.
	for bpos in [
		Vector2(-31.2, 15.6),
		Vector2(-31.2, 20.4),
		Vector2(31.2, 15.6),
		Vector2(31.2, 20.4),
		Vector2(-35.5, 3.8),
		Vector2(-35.5, 6.2),
		Vector2(35.5, 3.8),
		Vector2(35.5, 6.2),
		Vector2(-35.5, 29.8),
		Vector2(-35.5, 32.2),
		Vector2(35.5, 29.8),
		Vector2(35.5, 32.2),
		Vector2(-24.0, -16.2),
		Vector2(24.0, -16.2),
		Vector2(-24.0, 51.2),
		Vector2(24.0, 51.2),
	]:
		bollard_t.append(Transform3D(Basis.IDENTITY, w(bpos.x, bpos.y, WALL_TOP + 0.48)))

	# Concrete jersey barriers lining the outer service lane.
	for k in 6:
		var bx := -48.0 + float(k) * 19.0
		barrier_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(3.4, 0.85, 0.65)), w(bx, -26.0, WALL_TOP + 0.42)
			)
		)
		barrier_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(3.4, 0.85, 0.65)), w(bx, 60.0, WALL_TOP + 0.42)
			)
		)

	# Electrical control cabinets with amber status LEDs.
	for cpos in [
		Vector2(-34.8, 12.2),
		Vector2(34.8, 24.0),
		Vector2(-18.5, 50.8),
		Vector2(18.5, -15.8),
		Vector2(-46.5, 42.0),
		Vector2(46.5, -4.0),
	]:
		cabinet_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(1.15, 1.85, 0.62)),
				w(cpos.x, cpos.y, WALL_TOP + 0.925)
			)
		)
		led_t.append(
			Transform3D(
				Basis.IDENTITY.scaled(Vector3(0.08, 0.08, 0.05)),
				w(cpos.x + 0.3, cpos.y - 0.32, WALL_TOP + 1.55)
			)
		)

	# Grime patches & localized standing meltwater puddles near pipes and curbs.
	var puddle_disc := CylinderMesh.new()
	puddle_disc.top_radius = 1.0
	puddle_disc.bottom_radius = 1.0
	puddle_disc.height = 0.015
	puddle_disc.radial_segments = 20
	for k in 22:
		var side := rng.randi_range(0, 3)
		var px := 0.0
		var py := 0.0
		if side == 0:
			px = rng.randf_range(-48.0, 48.0)
			py = rng.randf_range(48.0, 58.0)
		elif side == 1:
			px = rng.randf_range(-48.0, 48.0)
			py = rng.randf_range(-24.0, -13.0)
		elif side == 2:
			px = rng.randf_range(-50.0, -32.0)
			py = rng.randf_range(-8.0, 44.0)
		else:
			px = rng.randf_range(32.0, 50.0)
			py = rng.randf_range(-8.0, 44.0)
		var rad := rng.randf_range(1.4, 3.8)
		var aspect := rng.randf_range(0.6, 1.4)
		var yaw := rng.randf_range(0.0, TAU)
		puddle_t.append(
			Transform3D(
				Basis(Vector3.UP, yaw).scaled(Vector3(rad, 1.0, rad * aspect)),
				w(px, py, WALL_TOP + 0.012)
			)
		)

	var bol_mesh := CylinderMesh.new()
	bol_mesh.top_radius = 0.11
	bol_mesh.bottom_radius = 0.12
	bol_mesh.height = 0.96
	bol_mesh.radial_segments = 12

	_batch(cyl_h, blue_p, pipe_blue, true)
	_batch(cyl_h, green_p, pipe_green, true)
	_batch(cyl_h, amber_p, pipe_amber, true)
	_batch(cyl_h, grey_p, pipe_grey, true)
	_batch(box_unit, sleeper_t, dark_concrete)
	_batch(flange_m, flange_t, rust_iron)
	_batch(wheel_m, wheel_t, a.mat(Color("c9372c"), 0.25, 0.55))
	_batch(box_unit, grate_t, grate_mat)
	_batch(bol_mesh, bollard_t, yellow, true)
	_batch(box_unit, cabinet_t, galvanised, true)
	_batch(box_unit, led_t, warm_bulb)
	_batch(box_unit, barrier_t, concrete)
	# grime rendered smoothly in works_tarmac.gdshader
	_batch(puddle_disc, puddle_t, puddle_mat)


# Four sodium floodlight masts with concrete plinths, steel cross-arms, hoods, and warm light pools.
func floodlights() -> void:
	for p in [Vector2(-37, 5), Vector2(37, 5), Vector2(-37, 31), Vector2(37, 31)]:
		var height := 15.0
		cylinder(0.62, 0.56, 0.9, w(p.x, p.y, WALL_TOP + 0.45), concrete, true, 12)
		cylinder(0.2, 0.14, height, w(p.x, p.y, WALL_TOP + height * 0.5), galvanised, true, 10)
		var hood: MeshInstance3D = a.box(
			Vector3(2.8, 0.42, 0.9), w(p.x, p.y, WALL_TOP + height + 0.35), dark_steel, root
		)
		hood.look_at_from_position(hood.position, w(0, 18, 0.0))
		var head: MeshInstance3D = a.box(
			Vector3(2.4, 0.32, 0.42), w(p.x, p.y, WALL_TOP + height + 0.10), lamp, root
		)
		head.look_at_from_position(head.position, w(0, 18, 0.0))
		var light := OmniLight3D.new()
		light.light_color = Color("ffb866")
		light.light_energy = 2.6
		light.omni_range = 60.0
		light.shadow_enabled = false
		light.position = w(p.x * 0.88, p.y, WALL_TOP + height - 0.5)
		root.add_child(light)
		# Downward warm sodium pool directly onto the surrounding yard apron & puddles.
		var yard_pool := SpotLight3D.new()
		yard_pool.light_color = Color("ffaf57")
		yard_pool.light_energy = 12.0
		yard_pool.spot_range = 28.0
		yard_pool.spot_angle = 58.0
		yard_pool.spot_attenuation = 1.25
		yard_pool.shadow_enabled = false
		yard_pool.position = w(p.x, p.y, WALL_TOP + height - 0.3)
		yard_pool.look_at_from_position(yard_pool.position, w(p.x, p.y, WALL_TOP), Vector3.FORWARD)
		root.add_child(yard_pool)


# Eight lower yard gooseneck work lamps with crisp pools of warm dusk light on the aprons & pipes.
func yard_lamps() -> void:
	var lamp_pts := [
		Vector2(-32.0, -4.0),
		Vector2(32.0, -4.0),
		Vector2(-32.0, 40.0),
		Vector2(32.0, 40.0),
		Vector2(-16.0, 49.5),
		Vector2(16.0, 49.5),
		Vector2(-16.0, -14.5),
		Vector2(16.0, -14.5),
	]
	var poles: Array[Transform3D] = []
	var hoods: Array[Transform3D] = []
	var bulbs: Array[Transform3D] = []
	var pole_m := CylinderMesh.new()
	pole_m.top_radius = 0.08
	pole_m.bottom_radius = 0.11
	pole_m.height = 4.6
	pole_m.radial_segments = 10
	var hood_m := BoxMesh.new()
	hood_m.size = Vector3(0.75, 0.2, 0.5)
	var bulb_m := BoxMesh.new()
	bulb_m.size = Vector3(0.55, 0.1, 0.34)
	for lp: Vector2 in lamp_pts:
		poles.append(Transform3D(Basis.IDENTITY, w(lp.x, lp.y, WALL_TOP + 2.3)))
		hoods.append(Transform3D(Basis.IDENTITY, w(lp.x, lp.y, WALL_TOP + 4.68)))
		bulbs.append(Transform3D(Basis.IDENTITY, w(lp.x, lp.y, WALL_TOP + 4.54)))
		var pool := OmniLight3D.new()
		pool.light_color = Color("ffbc6d")
		pool.light_energy = 5.4
		pool.omni_range = 20.0
		pool.omni_attenuation = 1.4
		pool.shadow_enabled = false
		pool.position = w(lp.x, lp.y, WALL_TOP + 4.15)
		root.add_child(pool)
	_batch(pole_m, poles, dark_steel, true)
	_batch(hood_m, hoods, dark_steel, true)
	_batch(bulb_m, bulbs, warm_bulb, true)


# Plant beyond the basin: clarifiers, ribbed digesters with catwalks, pipe rack, building, silos.
func plant() -> void:
	var tank_mat: StandardMaterial3D = a.mat(Color("6c7778"), 0.1, 0.85)
	for t in [[Vector2(-66, 96), 22.0], [Vector2(46, 102), 17.0]]:
		var c: Vector2 = t[0]
		var rad: float = t[1]
		cylinder(rad, rad, 3.2, w(c.x, c.y, WALL_TOP + 1.6), tank_mat, false, 48)
		cylinder(
			rad - 1.2,
			rad - 1.2,
			0.1,
			w(c.x, c.y, WALL_TOP + 3.2),
			a.mat(Color("23343a"), 0.2, 0.1),
			false,
			48
		)
		var bridge: MeshInstance3D = a.box(
			Vector3(rad * 2.0, 0.5, 1.2), w(c.x, c.y, WALL_TOP + 3.7), steel, root
		)
		bridge.rotation.y = 0.4
		var rail: MeshInstance3D = a.box(
			Vector3(rad * 2.0, 0.9, 0.08), w(c.x, c.y, WALL_TOP + 4.35), yellow, root
		)
		rail.rotation.y = 0.4
	# Ribbed digester eggs with equatorial maintenance ring, handrail, and feed pipes.
	var egg_mat: StandardMaterial3D = a.mat(Color("8a989b"), 0.42, 0.46)
	for e in [Vector2(-8, 130), Vector2(20, 138)]:
		var egg := MeshInstance3D.new()
		var sphere := SphereMesh.new()
		sphere.radius = 1.0
		sphere.height = 2.0
		sphere.radial_segments = 40
		sphere.rings = 20
		egg.mesh = sphere
		egg.material_override = egg_mat
		egg.scale = Vector3(10, 15, 10)
		egg.position = w(e.x, e.y, WALL_TOP + 14.0)
		root.add_child(egg)
		cylinder(4.8, 4.8, 2.2, w(e.x, e.y, WALL_TOP + 1.1), dark_concrete, false, 24)
		var ring_m := TorusMesh.new()
		ring_m.inner_radius = 9.9
		ring_m.outer_radius = 11.1
		var ring := MeshInstance3D.new()
		ring.mesh = ring_m
		ring.material_override = dark_steel
		ring.position = w(e.x, e.y, WALL_TOP + 14.2)
		root.add_child(ring)
		var hr_m := TorusMesh.new()
		hr_m.inner_radius = 10.95
		hr_m.outer_radius = 11.08
		var hr := MeshInstance3D.new()
		hr.mesh = hr_m
		hr.material_override = yellow
		hr.position = w(e.x, e.y, WALL_TOP + 15.2)
		root.add_child(hr)
		for k in 8:
			var ang := float(k) * TAU / 8.0
			var rib := MeshInstance3D.new()
			var r_box := BoxMesh.new()
			r_box.size = Vector3(0.28, 7.2, 0.45)
			rib.mesh = r_box
			rib.material_override = dark_steel
			rib.position = w(e.x + cos(ang) * 9.45, e.y + sin(ang) * 9.45, WALL_TOP + 14.2)
			rib.rotation.y = -ang
			root.add_child(rib)
		cylinder(0.52, 0.52, 14.6, w(e.x + 10.6, e.y, WALL_TOP + 7.3), pipe_grey, false, 12)
		cylinder(2.4, 2.0, 1.4, w(e.x, e.y, WALL_TOP + 28.8), dark_steel, false, 18)
	# Overhead pipe rack along the north side.
	var pipe_colors := [Color("2f78b8"), Color("3f9a5d"), Color("d5aa2a")]
	for i in 3:
		var pipe: MeshInstance3D = a.box(
			Vector3(220, 0.55, 0.55),
			w(0, 64.0 + float(i) * 0.25, WALL_TOP + 2.3 + float(i) * 0.62),
			a.mat(pipe_colors[i], 0.3, 0.5),
			root
		)
		mirrored(pipe)
	var rack: Array[Transform3D] = []
	for k in 28:
		rack.append(Transform3D(Basis.IDENTITY, w(-108.0 + float(k) * 8.0, 64.4, WALL_TOP + 1.5)))
	var rack_mesh := BoxMesh.new()
	rack_mesh.size = Vector3(0.35, 3.0, 0.9)
	_batch(rack_mesh, rack, dark_concrete)
	# Control building, south of the basin, windows lit and name over them.
	var front := -41.0
	a.box(Vector3(34, 9, 14), w(0, front - 7.0, WALL_TOP + 4.5), concrete, root)
	a.box(Vector3(35, 0.6, 15), w(0, front - 7.0, WALL_TOP + 9.2), dark_concrete, root)
	var windows: Array[Transform3D] = []
	for row in 2:
		for col in 11:
			windows.append(
				Transform3D(
					Basis.IDENTITY,
					w(-15.0 + float(col) * 3.0, front - 0.06, WALL_TOP + 2.6 + float(row) * 2.9)
				)
			)
	var window_mesh := BoxMesh.new()
	window_mesh.size = Vector3(1.7, 1.2, 0.1)
	_batch(window_mesh, windows, window_glow)
	a.sign_text(
		"WATER RECLAMATION WORKS",
		w(0, front - 0.1, WALL_TOP + 8.0),
		0.03,
		Color("e9f2f6"),
		PI,
		root
	)
	# Chemical silos with aviation beacons, and the striped stack.
	for k in 3:
		var sx := 60.0 + float(k) * 8.0
		cylinder(3.6, 3.6, 0.6, w(sx, -30, WALL_TOP + 0.3), dark_concrete, false, 24)
		cylinder(3.2, 3.2, 14.0, w(sx, -30, WALL_TOP + 7.0), galvanised, false, 24)
		var red := MeshInstance3D.new()
		var rs := SphereMesh.new()
		rs.radius = 0.22
		rs.height = 0.44
		red.mesh = rs
		red.material_override = a.mat(Color("ff3b2f"), 0.0, 0.3, 4.0)
		red.position = w(sx, -30, WALL_TOP + 14.3)
		root.add_child(red)
	var band := [Color("d8dcdd"), Color("c9372c"), Color("d8dcdd"), Color("c9372c")]
	for k in 4:
		cylinder(
			1.7 - 0.12 * float(k),
			1.7 - 0.12 * float(k + 1),
			8.0,
			w(-70, -35, WALL_TOP + 4.0 + 8.0 * float(k)),
			a.mat(band[k], 0.0, 0.8),
			false,
			20
		)
	var top := MeshInstance3D.new()
	var ts := SphereMesh.new()
	ts.radius = 0.3
	ts.height = 0.6
	top.mesh = ts
	top.material_override = a.mat(Color("ff3b2f"), 0.0, 0.3, 4.0)
	top.position = w(-70, -35, WALL_TOP + 32.6)
	root.add_child(top)
