extends RefCounted
# The Glacier Fjord: everything that stands round the ice. arena.gd builds it with
# FjordVenue.new(self,dressing).build(stones); arena holds the shared makers (mat, box, instances ...).
const SimSpace = preload("res://scripts/sim_space.gd")
var arena
var dressing: Node3D

func _init(host, parent: Node3D) -> void:
	arena = host
	dressing = parent

# ── The Glacier Fjord (game/venues.ts "glacier-fjord") ───────────────────────
# An Arctic tidewater fjord: a calving sapphire glacier wall across the north head, sheer dark
# granite cliffs along both shores, brash floes at the waterline, and three sculpted blue
# icebergs standing at Venue.stones. Look parity with Unreal IceRinkSpecialVenues.cpp §3
# (glacier seed 7701); the sheet wears the river shader at tarn tint and 3.4 m depth.

func build(stones: Array) -> void:
	var deep = arena.mat(Color("2b78b8"), .04, .26, .6)   # AUTHORED emission (Unreal 45 nits)
	var turq = arena.mat(Color("62c4e8"), .04, .22, 1.0)   # AUTHORED emission (Unreal 85 nits)
	var snow = arena.mat(Color("eef7ff"), 0, .75)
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
		arena.instances(unit, ts, colors, batch[1], wall)
		(wall.get_child(wall.get_child_count() - 1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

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
	var m = arena.mat(Color.WHITE, 0, .92)
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var node := MeshInstance3D.new()
	node.name = "FjordCliffs"
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | arena.MIRROR_LAYER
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
	var collar = arena.cylinder(r * 1.14, .22, SimSpace.point(sx, sy, .08), turq, berg)
	collar.layers = 1 | arena.MIRROR_LAYER
	var spire := MeshInstance3D.new()
	spire.mesh = fjord_cone_mesh(r * .875, h * 1.05)
	spire.material_override = deep
	spire.position = SimSpace.point(sx, sy, h * .52)
	spire.rotation = Vector3(deg_to_rad(4.0), yaw, 0.0)
	spire.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(spire)
	var spur := MeshInstance3D.new()
	spur.mesh = fjord_cone_mesh(r * .625, h * .78)
	spur.material_override = turq
	spur.position = SimSpace.point(sx + r * .28, sy - r * .18, h * .38)
	spur.rotation = Vector3(deg_to_rad(6.0), yaw + deg_to_rad(48.0), 0.0)
	spur.layers = 1 | arena.MIRROR_LAYER
	berg.add_child(spur)
	var shelf = arena.box(Vector3(r * 1.15, h * .28, r * .92), SimSpace.point(sx - r * .18, sy + r * .12, h * .16), snow, berg)
	shelf.rotation.y = yaw - deg_to_rad(22.0)
	shelf.layers = 1 | arena.MIRROR_LAYER

func fjord_cone_mesh(radius: float, height: float) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.top_radius = 0.0
	m.bottom_radius = radius
	m.height = height
	m.radial_segments = 20   # AUTHORED
	return m
