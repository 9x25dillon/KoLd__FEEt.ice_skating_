extends RefCounted
# The Glacier Fjord: everything that stands round the ice. arena.gd builds it with
# FjordVenue.new(self, dressing).build(stones); arena provides shared mesh/material helpers.
# Presentation only: fixed seeds, MultiMesh repeats; only icebergs stand in the clearing.
const SimSpace = preload("res://scripts/sim_space.gd")
const Scenery = preload("res://scripts/scenery.gd")
var arena
var dressing: Node3D


func _init(host, parent: Node3D) -> void:
	arena = host
	dressing = parent


# ── The Glacier Fjord (game/venues.ts "glacier-fjord") ───────────────────────
# An Arctic tidewater fjord: a calving sapphire glacier wall of broken serac towers and dark
# crevasses across the north head, stratified snow-ledged cliffs wrapping the shores, faceted
# brash floes along the waterline, shore talus, and three weathered icebergs at Venue.stones.


func _fjord_ice_mat(
	deep: Color,
	mid: Color,
	bright: Color,
	snow: Color,
	sss: float,
	snow_bias: float = 0.0,
	strata: float = 0.42
) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/fjord_ice.gdshader")
	m.set_shader_parameter("deep_ice", deep)
	m.set_shader_parameter("mid_ice", mid)
	m.set_shader_parameter("bright_ice", bright)
	m.set_shader_parameter("snow_tint", snow)
	m.set_shader_parameter("sss_strength", sss)
	m.set_shader_parameter("snow_bias", snow_bias)
	m.set_shader_parameter("strata_scale", strata)
	return m


func _serac_shader_mat() -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/glacier_serac.gdshader")
	m.set_shader_parameter("shallow_ice", Color("3fa6cb"))
	m.set_shader_parameter("deep_ice", Color("0b3052"))
	m.set_shader_parameter("frost_tint", Color("eaf3fb"))
	m.set_shader_parameter("sss_strength", 0.48)
	m.set_shader_parameter("strata_scale", 0.65)
	return m


func build(stones: Array) -> void:
	var deep := _fjord_ice_mat(
		Color("092542"), Color("18537c"), Color("4a91b8"), Color("e8f2fb"), 0.46, 0.02, 0.45
	)
	var turq := _fjord_ice_mat(
		Color("0e3a5c"), Color("2a7ea3"), Color("69bcd8"), Color("eff6fc"), 0.62, 0.06, 0.36
	)
	var abyss := _fjord_ice_mat(
		Color("051526"), Color("0b2a47"), Color("1c547a"), Color("bfd6e8"), 0.28, -0.18, 0.52
	)
	var snow = arena.mat(Color("e6f0f8"), 0.0, 0.80)
	add_fjord_glacier_wall(deep, turq, abyss, snow)
	add_fjord_cliffs()
	add_fjord_talus()
	for i in stones.size():
		add_fjord_iceberg(stones[i], i, deep, turq, snow)


# Sculpted broken glacier serac column: a prism sheared by angled cleavage planes so every tower
# reads as fractured tidewater ice with jagged crowns instead of boxes. Height spans -0.5..+0.5.
func fjord_serac_mesh(seed_val: int, sides: int = 7) -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val
	# Build a crisp flat-faceted polygonal tower with slanted broken crown (zero ring sawtooth).
	var radii: Array[float] = []
	var angles: Array[float] = []
	var top_y: Array[float] = []
	var tilt_x := rng.randf_range(-0.30, 0.30)
	var tilt_z := rng.randf_range(-0.26, 0.22)
	for k in sides:
		var a := (float(k) / float(sides)) * TAU + rng.randf_range(-0.18, 0.18)
		var rad := rng.randf_range(0.42, 0.62)
		angles.append(a)
		radii.append(rad)
		top_y.append(0.36 + cos(a) * tilt_x + sin(a) * tilt_z + rng.randf_range(-0.08, 0.12))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(-1)
	var apex := Vector3(
		rng.randf_range(-0.12, 0.12),
		0.52 + rng.randf_range(-0.05, 0.12),
		rng.randf_range(-0.10, 0.10),
	)
	for k in sides:
		var nk := (k + 1) % sides
		var b0 := Vector3(cos(angles[k]) * radii[k], -0.5, sin(angles[k]) * radii[k])
		var b1 := Vector3(cos(angles[nk]) * radii[nk], -0.5, sin(angles[nk]) * radii[nk])
		var taper0 := rng.randf_range(0.76, 0.94)
		var t0 := Vector3(b0.x * taper0, top_y[k], b0.z * taper0)
		var t1 := Vector3(b1.x * taper0, top_y[nk], b1.z * taper0)
		st.add_vertex(b0)
		st.add_vertex(t0)
		st.add_vertex(b1)
		st.add_vertex(b1)
		st.add_vertex(t0)
		st.add_vertex(t1)
		st.add_vertex(t0)
		st.add_vertex(apex)
		st.add_vertex(t1)
	st.generate_normals()
	return st.commit()


# A weathered frost-cleaved rock/ice chunk centered at origin, unit-ish radius, flat-shaded.
func fjord_ice_chunk(seed_val: int, squash_y: float = 1.0, cuts: int = 12) -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val
	var sphere := SphereMesh.new()
	sphere.radial_segments = 18
	sphere.rings = 10
	var arrays := sphere.get_mesh_arrays()
	var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var idxs: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	var planes: Array[Vector4] = []
	for k in cuts:
		var y := 1.0 - 2.0 * (float(k) + 0.5) / float(cuts)
		var a := float(k) * 2.39996 + rng.randf_range(-0.42, 0.42)
		var s := sqrt(maxf(0.0, 1.0 - y * y))
		var n := Vector3(cos(a) * s, y * 0.85, sin(a) * s).normalized()
		planes.append(Vector4(n.x, n.y, n.z, rng.randf_range(0.58, 0.94)))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(-1)
	for i in idxs:
		var d := verts[i].normalized()
		var r := 1.18
		for p in planes:
			var along := d.x * p.x + d.y * p.y + d.z * p.z
			if along > 0.08:
				r = minf(r, p.w / along)
		var v := d * r
		v.y *= squash_y
		st.add_vertex(v)
	st.generate_normals()
	return st.commit()


# Two staggered ranks of fractured serac towers with dark sapphire crevasse gaps, fluted front
# buttresses, snow-rime domes, and weathered brash floes floating along the waterline.
func add_fjord_glacier_wall(
	deep: Material, turq: Material, abyss: Material, _snow: Material
) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7701
	var serac_mat := _serac_shader_mat()
	var tower_a := fjord_serac_mesh(7711, 7)
	var tower_b := fjord_serac_mesh(7723, 8)
	var tower_c := fjord_serac_mesh(7737, 6)
	var shelf_mesh := fjord_ice_chunk(7741, 0.28, 10)
	var floe_mesh := fjord_ice_chunk(7753, 0.24, 11)

	var back_t: Array[Transform3D] = []
	var main_a_t: Array[Transform3D] = []
	var main_b_t: Array[Transform3D] = []
	var spire_t: Array[Transform3D] = []
	var cap_t: Array[Transform3D] = []
	var floe_t: Array[Transform3D] = []

	# Deep recessed sapphire ice wall behind the gaps so crevasses read dark and cavernous.
	for k in range(-9, 10):
		var bx := float(k) * 11.2 + rng.randf_range(-1.8, 1.8)
		var bz := -104.0 - absf(float(k)) * 1.2 + rng.randf_range(-3.0, 3.0)
		var bh := rng.randf_range(38.0, 56.0)
		var bw := rng.randf_range(16.5, 22.0)
		back_t.append(
			Transform3D(
				Basis(Vector3.UP, rng.randf_range(-0.22, 0.22)).scaled_local(Vector3(bw, bh, 18.0)),
				Vector3(bx, bh * 0.44, bz)
			)
		)

	# Front broken towers with intentional uneven gaps (crevasses) between clusters.
	for k in range(-15, 16):
		var gap := rng.randf_range(-1.9, 1.9)
		var gx := float(k) * 7.6 + gap
		var gz := -80.0 - absf(float(k)) * 1.05 + rng.randf_range(-6.5, 5.5)
		var ht := rng.randf_range(28.0, 58.0)
		if absf(float(k)) > 8.0:
			ht *= rng.randf_range(0.85, 1.08)
		var wd := rng.randf_range(6.2, 10.6)
		var dp := rng.randf_range(8.5, 15.0)
		var yaw := deg_to_rad(rng.randf_range(-36.0, 36.0))
		var tilt := deg_to_rad(rng.randf_range(-4.5, 4.5))
		var b := Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, tilt)
		var xf := Transform3D(b.scaled_local(Vector3(wd, ht, dp)), Vector3(gx, ht * 0.42, gz))
		if k % 3 == 0:
			main_a_t.append(xf)
		else:
			main_b_t.append(xf)
		# Jagged calving buttress / front spire clinging to every other tower.
		if rng.randf() < 0.72:
			var sh := ht * rng.randf_range(0.42, 0.74)
			var sw := wd * rng.randf_range(0.42, 0.68)
			var sx := gx + rng.randf_range(-2.6, 2.6)
			var sz := gz + rng.randf_range(4.2, 7.8)
			var sb := (
				Basis(Vector3.UP, yaw + deg_to_rad(rng.randf_range(-28.0, 28.0)))
				* Basis(Vector3.FORWARD, deg_to_rad(rng.randf_range(-6.0, 6.0)))
			)
			spire_t.append(
				Transform3D(sb.scaled_local(Vector3(sw, sh, sw * 0.9)), Vector3(sx, sh * 0.36, sz))
			)
		# Grounded calving shelf apron at the foot of alternating towers (no floating caps).
		if k % 2 == 0:
			var sb_ap := Basis(Vector3.UP, yaw + 0.4)
			cap_t.append(
				Transform3D(
					sb_ap.scaled_local(Vector3(wd * 0.62, rng.randf_range(2.8, 6.2), wd * 0.56)),
					Vector3(gx, 0.5, gz + 6.8)
				)
			)

	# Weathered brash ice floes & growlers scattered safely outside the clearing (-62..-38 and sides).
	for k in 44:
		var fx := rng.randf_range(-64.0, 64.0)
		var fz := rng.randf_range(-74.0, -34.0)
		var fw := rng.randf_range(1.6, 5.4)
		var fh := rng.randf_range(0.55, 2.2)
		var fd := rng.randf_range(1.4, 4.4)
		var fyaw := rng.randf_range(0.0, TAU)
		floe_t.append(
			Transform3D(
				Basis(Vector3.UP, fyaw).scaled(Vector3(fw, fh, fd)),
				Vector3(fx, fh * 0.08 - 0.02, fz)
			)
		)

	var wall := Node3D.new()
	wall.name = "GlacierWall"
	dressing.add_child(wall)
	for batch in [
		[tower_c, back_t, abyss],
		[tower_a, main_a_t, serac_mat],
		[tower_b, main_b_t, deep],
		[tower_c, spire_t, turq],
		[shelf_mesh, cap_t, turq],
		[floe_mesh, floe_t, turq],
	]:
		var ts: Array[Transform3D] = batch[1]
		var colors: Array[Color] = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
		arena.instances(batch[0], ts, colors, batch[2], wall)
		(wall.get_child(wall.get_child_count() - 1) as GeometryInstance3D).layers = (
			1 | arena.MIRROR_LAYER
		)


# Stratified granite fjord cliffs with ledges, cracks, and snow-holding crests wrapping both
# shores and curving behind the viewer, leaving the north channel open for the glacier wall.
func add_fjord_cliffs() -> void:
	var keep := func(x: float, z: float) -> float:
		var north := 1.0
		if z < -36.0 and absf(x) < 62.0:
			north = smoothstep(30.0, 62.0, absf(x))
		# Slight valley low point behind the viewer so distant Arctic sky remains visible.
		var south := 1.0 if z < 65.0 else lerpf(1.0, 0.52, smoothstep(65.0, 145.0, z))
		return north * south
	var mesh := Scenery.range_mesh(42.0, 88.0, 172.0, 48.0, 124.0, 7703, 1.38, keep)
	var mat := (
		Scenery
		. mountain_mat(
			{
				"rock_dark": Color("141d28"),
				"rock_light": Color("3b4c60"),
				"snow_tint": Color("e8f1fa"),
				"haze_tint": Color("8bb0cf"),
				"haze": 0.28,
				"haze_top": 38.0,
				"snow_line": 18.0,
				"snow_hold": 0.02,
				"forest_top": 0.0,
				"self_light": 0.05,
			}
		)
	)
	var node := MeshInstance3D.new()
	node.name = "FjordCliffs"
	node.mesh = mesh
	node.material_override = mat
	node.layers = 1 | arena.MIRROR_LAYER
	dressing.add_child(node)


# Frost-split shoreline talus & boulders hugging the base of both cliffs (outside the clearing).
func add_fjord_talus() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7709
	var rock := Scenery.crag_mesh(7717, 11)
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for side: float in [-1.0, 1.0]:
		for k in 26:
			var rz := rng.randf_range(-68.0, 58.0)
			var rx := side * rng.randf_range(38.0, 48.0)
			var sc := rng.randf_range(1.4, 4.6)
			var sy := sc * rng.randf_range(0.55, 1.1)
			transforms.append(
				Transform3D(
					Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(
						Vector3(sc, sy, sc * rng.randf_range(0.75, 1.25))
					),
					Vector3(rx, sy * 0.25, rz)
				)
			)
			colors.append(Color.from_hsv(0.58, 0.14, rng.randf_range(0.24, 0.42)))
	var mat = arena.mat(Color("3b4b5e"), 0.0, 0.94)
	mat.vertex_color_use_as_albedo = false
	arena.instances(rock, transforms, colors, mat, dressing)
	(dressing.get_child(dressing.get_child_count() - 1) as GeometryInstance3D).layers = (
		1 | arena.MIRROR_LAYER
	)


# A weathered frost-cleaved glacial iceberg at a Venue.stones coordinate: faceted broken collar,
# sculpted main ridge spire, secondary fractured keel, snow-rime cap, and a chipped growler.
# Roots stay no deeper than -0.35 m and max height meets >= 0.9 * stone height.
func add_fjord_iceberg(
	stone: Dictionary, i: int, deep: Material, turq: Material, snow: Material
) -> void:
	var sx := float(stone.get("x", 0.0))
	var sy := float(stone.get("y", 18.0))
	var r := float(stone.get("r", 1.4))
	var h := float(stone.get("height", 1.25))
	var yaw := deg_to_rad(24.0 + float(i) * 53.0)
	var berg := Node3D.new()
	berg.name = "Iceberg%d" % i
	dressing.add_child(berg)

	# 1. Fractured waterline apron/collar (replaces smooth cyan disc).
	var collar := MeshInstance3D.new()
	collar.name = "Collar"
	collar.mesh = fjord_ice_chunk(7801 + i * 17, 0.18, 12)
	collar.material_override = turq
	collar.scale = Vector3(r * 1.12, 1.0, r * 0.98)
	collar.position = SimSpace.point(sx, sy, 0.02)
	collar.rotation.y = yaw
	collar.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(collar)

	# 2. Main weathered spire sculpted by cleavage planes (replaces smooth cone).
	var spire := MeshInstance3D.new()
	spire.name = "Spire"
	spire.mesh = fjord_ice_chunk(7813 + i * 29, 0.96, 13)
	spire.material_override = deep
	var spire_sy := h * 0.72
	spire.scale = Vector3(r * 0.74, spire_sy, r * 0.62)
	spire.position = SimSpace.point(sx, sy, h * 0.56)
	spire.rotation = Vector3(deg_to_rad(7.0), yaw, deg_to_rad(-4.0))
	spire.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(spire)

	# 3. Secondary fractured turquoise shoulder/spur leaning beside the main ridge.
	var spur := MeshInstance3D.new()
	spur.name = "Spur"
	spur.mesh = fjord_ice_chunk(7829 + i * 31, 0.85, 11)
	spur.material_override = turq
	spur.scale = Vector3(r * 0.56, h * 0.52, r * 0.48)
	spur.position = SimSpace.point(sx + r * 0.28, sy - r * 0.18, h * 0.34)
	spur.rotation = Vector3(deg_to_rad(-8.0), yaw + deg_to_rad(52.0), deg_to_rad(10.0))
	spur.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(spur)

	# 4. Wind-sculpted snow shelf tucked naturally against the leeward shoulder.
	var shelf := MeshInstance3D.new()
	shelf.name = "Shelf"
	shelf.mesh = fjord_ice_chunk(7841 + i * 19, 0.30, 10)
	shelf.material_override = snow
	shelf.scale = Vector3(r * 0.62, h * 0.55, r * 0.46)
	shelf.position = SimSpace.point(sx - r * 0.20, sy + r * 0.14, h * 0.22)
	shelf.rotation = Vector3(deg_to_rad(6.0), yaw - deg_to_rad(24.0), deg_to_rad(-8.0))
	shelf.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(shelf)

	# 5. Small calved growler resting against the outer waterline edge.
	var growler := MeshInstance3D.new()
	growler.name = "Growler"
	growler.mesh = fjord_ice_chunk(7853 + i * 23, 0.55, 9)
	growler.material_override = turq
	growler.scale = Vector3(r * 0.28, h * 0.26, r * 0.24)
	growler.position = SimSpace.point(sx + r * 0.54, sy + r * 0.28, h * 0.08)
	growler.rotation = Vector3(deg_to_rad(12.0), yaw + 1.1, 0.0)
	growler.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(growler)
