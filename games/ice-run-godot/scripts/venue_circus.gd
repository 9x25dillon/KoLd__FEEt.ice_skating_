extends RefCounted
# The Big Top Circus: everything that stands round the ice. arena.gd builds it with
# CircusVenue.new(self,dressing).build(stones); arena holds the shared makers (mat, box, instances ...).
const SimSpace = preload("res://scripts/sim_space.gd")
var arena
var dressing: Node3D

func _init(host, parent: Node3D) -> void:
	arena = host
	dressing = parent

# ── The Big Top Circus (game/venues.ts "big-top-circus") ─────────────────────
# Vintage crimson-and-cream striped Big Top circus tent over glossy three-ring show ice:
# velvet apron, padded ring curb, soaring striped canopy + gilded king-poles, stepped wooden
# bleachers, carnival bunting bulbs, and three gilded ring pedestals/hoops at Venue.stones.

func build(stones: Array) -> void:
	var crimson = arena.mat(Color("b81d2c"), .08, .58)
	var cream = arena.mat(Color("f4e9d2"), .02, .72)
	var velvet = arena.mat(Color("45111b"), .04, .82)
	var timber = arena.mat(Color("5c3724"), .05, .78)
	var gold = arena.mat(Color("f0c048"), .82, .22, .45)
	var bulb_gold = arena.mat(Color("ffd468"), .05, .25, 2.2)   # AUTHORED carnival fairy light
	var bulb_rose = arena.mat(Color("ff4f7a"), .05, .25, 2.0)
	var bulb_teal = arena.mat(Color("42e3ff"), .05, .25, 2.0)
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
	arena.box(Vector3(240.0, .28, 120.0), Vector3(0, -.12, -88.05), velvet, apron)
	arena.box(Vector3(240.0, .28, 120.0), Vector3(0, -.12, 88.05), velvet, apron)
	arena.box(Vector3(120.0, .28, 56.1), Vector3(-88.05, -.12, 0), velvet, apron)
	arena.box(Vector3(120.0, .28, 56.1), Vector3(88.05, -.12, 0), velvet, apron)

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
		var curb = arena.box(Vector3(1.1, .52, seg_len + .14), Vector3(mid.x, .24, mid.y), crimson, ring)
		curb.rotation.y = yaw
		curb.layers = 1 | arena.MIRROR_LAYER
		var trim = arena.box(Vector3(.22, .10, seg_len + .12), Vector3(mid.x, .52, mid.y), gold, ring)
		trim.rotation.y = yaw
		trim.layers = 1 | arena.MIRROR_LAYER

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
	var tm = arena.mat(Color.WHITE, 0, .82)
	tm.vertex_color_use_as_albedo = true
	tm.vertex_color_is_srgb = true
	tm.cull_mode = BaseMaterial3D.CULL_DISABLED
	var canopy := MeshInstance3D.new()
	canopy.name = "BigTopCanopy"
	canopy.mesh = st.commit()
	canopy.material_override = tm
	canopy.layers = 1 | arena.MIRROR_LAYER
	tent.add_child(canopy)
	# Four gilded king-poles standing outside the 56 m skating sheet at (+-34, +-34).
	for px: float in [-34.0, 34.0]:
		for pz: float in [-34.0, 34.0]:
			var pole = arena.cylinder(.58, 34.0, Vector3(px, 17.0, pz), gold, tent)
			pole.layers = 1 | arena.MIRROR_LAYER
			var cap = arena.cylinder(1.15, .5, Vector3(px, 34.2, pz), crimson, tent)
			cap.layers = 1 | arena.MIRROR_LAYER
			var flag = arena.box(Vector3(3.2, 1.4, .18), Vector3(px + (1.8 if px < 0 else -1.8), 32.5, pz), cream, tent)
			flag.layers = 1 | arena.MIRROR_LAYER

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
			var bench = arena.box(Vector3(TAU * rad / float(segs) * .96, h, 2.1), pos, timber if tier % 2 == 0 else crimson, bleachers)
			bench.rotation.y = atan2(-pos.x, -pos.z)
			bench.layers = 1 | arena.MIRROR_LAYER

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
		arena.instances(sph, ts, colors, mats[k], bunting)
		(bunting.get_child(bunting.get_child_count() - 1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

# Striped circus drum pedestal + upright gilded acrobatic hoop (or Ringmaster's star crown on prop 2).
func add_circus_prop(stone: Dictionary, i: int, crimson: Material, cream: Material, gold: Material, glow: Material) -> void:
	var sx := float(stone.get("x", 0.0))
	var sy := float(stone.get("y", 18.0))
	var r := float(stone.get("r", 1.45))
	var h := float(stone.get("height", 2.3))
	var prop := Node3D.new()
	prop.name = "CircusProp%d" % i
	dressing.add_child(prop)
	var base = arena.cylinder(r * 1.02, .24, SimSpace.point(sx, sy, .10), gold, prop)
	base.layers = 1 | arena.MIRROR_LAYER
	var drum = arena.cylinder(r * .88, h * .48, SimSpace.point(sx, sy, h * .24 + .12), crimson, prop)
	drum.layers = 1 | arena.MIRROR_LAYER
	var band = arena.cylinder(r * .92, h * .14, SimSpace.point(sx, sy, h * .26 + .12), cream, prop)
	band.layers = 1 | arena.MIRROR_LAYER
	var rim = arena.cylinder(r * .94, .14, SimSpace.point(sx, sy, h * .50 + .12), gold, prop)
	rim.layers = 1 | arena.MIRROR_LAYER
	if i < 2:
		var hoop := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = r * .46
		torus.outer_radius = r * .62
		hoop.mesh = torus
		hoop.material_override = glow
		hoop.position = SimSpace.point(sx, sy, h * .76)
		hoop.rotation = Vector3(PI * .5, deg_to_rad(25.0 if i == 0 else -25.0), 0.0)
		hoop.layers = 1 | arena.MIRROR_LAYER
		prop.add_child(hoop)
	else:
		var tier2 = arena.cylinder(r * .56, h * .30, SimSpace.point(sx, sy, h * .68), cream, prop)
		tier2.layers = 1 | arena.MIRROR_LAYER
		var star = arena.box(Vector3(r * .65, r * .65, .28), SimSpace.point(sx, sy, h * .95), glow, prop)
		star.rotation.z = PI * .25
		star.layers = 1 | arena.MIRROR_LAYER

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
