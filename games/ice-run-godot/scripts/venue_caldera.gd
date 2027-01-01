extends RefCounted
# The Obsidian Caldera: everything that stands round the ice. arena.gd builds it with
# CalderaVenue.new(self,dressing).build(stones); arena holds the shared makers (mat, box, instances ...).
const SimSpace = preload("res://scripts/sim_space.gd")
var arena
var dressing: Node3D

func _init(host, parent: Node3D) -> void:
	arena = host
	dressing = parent

# ── The Obsidian Caldera (game/venues.ts "obsidian-caldera") ──────────────────
# Frozen volcanic crater lake at polar twilight: obsidian mirror ice ringed by hexagonal
# basalt organ-pipe cliffs, distant glowing magma fissures, snow-dusted caldera peaks,
# and three sculpted hexagonal basalt spires standing at Venue.stones. Look parity with
# Unreal IceRinkSpecialVenues.cpp §5 (basalt seed 8401).

func build(stones: Array) -> void:
	var obsidian = arena.mat(Color("151822"), .18, .38)
	var basalt = arena.mat(Color("242a38"), .08, .72)
	var frost = arena.mat(Color("93a4ba"), 0, .78)
	var ember = arena.mat(Color("ff6e24"), .05, .35, 1.35)   # AUTHORED warm volcanic seam glow
	var magma = arena.mat(Color("ff9234"), .02, .25, 2.4)   # AUTHORED distant caldera fissure core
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
	arena.box(Vector3(360.0, .28, 152.0), Vector3(0, -.12, -104.05), basalt, apron)
	arena.box(Vector3(360.0, .28, 152.0), Vector3(0, -.12, 104.05), basalt, apron)
	arena.box(Vector3(152.0, .28, 56.1), Vector3(-104.05, -.12, 0), basalt, apron)
	arena.box(Vector3(152.0, .28, 56.1), Vector3(104.05, -.12, 0), basalt, apron)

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
		var curb = arena.box(Vector3(1.15, .36, seg_len + .14), Vector3(mid.x, .16, mid.y), obsidian, shore)
		curb.rotation.y = yaw
		curb.layers = 1 | arena.MIRROR_LAYER
		if i % 3 == 0:
			var seam = arena.box(Vector3(.12, .05, seg_len * .65), Vector3(mid.x, .35, mid.y), ember, shore)
			seam.rotation.y = yaw
			seam.layers = 1 | arena.MIRROR_LAYER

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
		arena.instances(hex, ts, colors, batch[1], cols)
		(cols.get_child(cols.get_child_count() - 1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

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
	var m = arena.mat(Color.WHITE, 0, .92)
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var node := MeshInstance3D.new()
	node.name = "CalderaPeaks"
	node.mesh = st.commit()
	node.material_override = m
	node.layers = 1 | arena.MIRROR_LAYER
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
		var outer = arena.box(Vector3(2.4, ht, .65), pos, ember, fissures)
		outer.rotation = Vector3(deg_to_rad(5.0), yaw, deg_to_rad(-8.0 if k % 2 == 0 else 8.0))
		outer.layers = 1 | arena.MIRROR_LAYER
		var core = arena.box(Vector3(.95, ht * .86, .85), pos + Vector3(-cos(ang) * .25, 0.0, -sin(ang) * .25), magma, fissures)
		core.rotation = outer.rotation
		core.layers = 1 | arena.MIRROR_LAYER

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
	var collar = arena.cylinder(r * 1.12, .18, SimSpace.point(sx, sy, .06), ember, spire)
	collar.layers = 1 | arena.MIRROR_LAYER
	var main_col := MeshInstance3D.new()
	main_col.mesh = caldera_hex_mesh(r * .70, h * 1.04)
	main_col.material_override = obsidian
	main_col.position = SimSpace.point(sx, sy, h * .52)
	main_col.rotation = Vector3(deg_to_rad(3.0), yaw, 0.0)
	main_col.layers = 1 | arena.MIRROR_LAYER
	spire.add_child(main_col)
	var cap := MeshInstance3D.new()
	cap.mesh = caldera_hex_mesh(r * .68, .12)
	cap.material_override = frost
	cap.position = SimSpace.point(sx, sy, h * 1.04)
	cap.rotation = Vector3(deg_to_rad(3.0), yaw, 0.0)
	cap.layers = 1 | arena.MIRROR_LAYER
	spire.add_child(cap)
	var spur := MeshInstance3D.new()
	spur.mesh = caldera_hex_mesh(r * .48, h * .74)
	spur.material_override = basalt
	spur.position = SimSpace.point(sx + r * .34, sy - r * .22, h * .37)
	spur.rotation = Vector3(deg_to_rad(-5.0), yaw + deg_to_rad(36.0), 0.0)
	spur.layers = 1 | arena.MIRROR_LAYER
	spire.add_child(spur)
	var shelf := MeshInstance3D.new()
	shelf.mesh = caldera_hex_mesh(r * .46, h * .42)
	shelf.material_override = obsidian
	shelf.position = SimSpace.point(sx - r * .30, sy + r * .24, h * .21)
	shelf.rotation = Vector3(0.0, yaw - deg_to_rad(28.0), 0.0)
	shelf.layers = 1 | arena.MIRROR_LAYER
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
