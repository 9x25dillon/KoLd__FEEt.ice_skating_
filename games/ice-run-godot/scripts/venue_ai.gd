extends RefCounted
# AI on Ice: everything that stands round the ice. arena.gd builds it with
# AiVenue.new(self,dressing).build(stones); arena holds the shared makers (mat, box, instances ...).
const SimSpace = preload("res://scripts/sim_space.gd")
var arena
var dressing: Node3D

func _init(host, parent: Node3D) -> void:
	arena = host
	dressing = parent

# ── AI on Ice Special (game/venues.ts "ai-on-ice") ───────────────────────────
# Prime-time "AI on Ice" TV broadcast special: obsidian soundstage apron, LED stage curb,
# 24 obsidian GPU server monoliths, north broadcast stage arch with "AI ON ICE" marquee,
# overhead 3D neural-network attention lattice, and three glowing tensor beacons at Venue.stones.

func build(stones: Array) -> void:
	var chassis = arena.mat(Color("0d1020"), .42, .28)
	var rack = arena.mat(Color("161c36"), .32, .38)
	var cyan = arena.mat(Color("32f0ff"), .15, .18, 2.2)   # AUTHORED broadcast neon cyan
	var violet = arena.mat(Color("b45cff"), .15, .18, 2.0)   # AUTHORED broadcast neon violet
	var gold = arena.mat(Color("ffd166"), .35, .22, 1.6)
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
	arena.box(Vector3(260.0, .28, 120.0), Vector3(0, -.12, -88.05), chassis, apron)
	arena.box(Vector3(260.0, .28, 120.0), Vector3(0, -.12, 88.05), chassis, apron)
	arena.box(Vector3(120.0, .28, 56.1), Vector3(-88.05, -.12, 0), chassis, apron)
	arena.box(Vector3(120.0, .28, 56.1), Vector3(88.05, -.12, 0), chassis, apron)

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
		var curb = arena.box(Vector3(1.0, .44, seg_len + .14), Vector3(mid.x, .20, mid.y), rack, ring)
		curb.rotation.y = yaw
		curb.layers = 1 | arena.MIRROR_LAYER
		var led = arena.box(Vector3(.16, .08, seg_len * .86), Vector3(mid.x, .45, mid.y), cyan if i % 2 == 0 else violet, ring)
		led.rotation.y = yaw
		led.layers = 1 | arena.MIRROR_LAYER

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
		arena.instances(unit, ts, colors, batch[1], mono)
		(mono.get_child(mono.get_child_count() - 1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

# North prime-time TV special broadcast proscenium arch & "AI ON ICE · LIVE SPECIAL" marquee.
func add_ai_stage(rack: Material, cyan: Material, violet: Material, gold: Material) -> void:
	var stage := Node3D.new()
	stage.name = "AiBroadcastStage"
	dressing.add_child(stage)
	var arch_z := -42.0
	for sgn: float in [-1.0, 1.0]:
		var pier = arena.box(Vector3(3.4, 22.0, 3.4), Vector3(sgn * 20.0, 11.0, arch_z), rack, stage)
		pier.layers = 1 | arena.MIRROR_LAYER
		var trim = arena.box(Vector3(.45, 21.0, .45), Vector3(sgn * 18.2, 11.0, arch_z + 1.6), cyan if sgn < 0 else violet, stage)
		trim.layers = 1 | arena.MIRROR_LAYER
	var header = arena.box(Vector3(44.0, 4.4, 3.0), Vector3(0.0, 21.5, arch_z), rack, stage)
	header.layers = 1 | arena.MIRROR_LAYER
	var top_bar = arena.box(Vector3(44.4, .42, 3.2), Vector3(0.0, 23.8, arch_z), cyan, stage)
	top_bar.layers = 1 | arena.MIRROR_LAYER
	var bot_bar = arena.box(Vector3(44.4, .36, 3.2), Vector3(0.0, 19.2, arch_z), gold, stage)
	bot_bar.layers = 1 | arena.MIRROR_LAYER
	var marquee := Label3D.new()
	marquee.name = "AiMarquee"
	marquee.text = "AI ON ICE  ·  LIVE SPECIAL"
	marquee.font_size = 180
	marquee.pixel_size = .016
	marquee.modulate = Color("e8f9ff")
	marquee.outline_size = 14
	marquee.outline_modulate = Color("121d42")
	marquee.position = Vector3(0.0, 21.5, arch_z + 1.65)
	marquee.layers = 1 | arena.MIRROR_LAYER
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
		ring.layers = 1 | arena.MIRROR_LAYER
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
	arena.instances(sph, node_t, colors, cyan, canopy)
	(canopy.get_child(canopy.get_child_count() - 1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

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
	var collar = arena.cylinder(r * 1.06, .18, SimSpace.point(sx, sy, .07), accent, beacon)
	collar.layers = 1 | arena.MIRROR_LAYER
	var plinth := MeshInstance3D.new()
	var oct := CylinderMesh.new()
	oct.top_radius = r * .62
	oct.bottom_radius = r * .78
	oct.height = h * .82
	oct.radial_segments = 8
	plinth.mesh = oct
	plinth.material_override = chassis
	plinth.position = SimSpace.point(sx, sy, h * .41)
	plinth.layers = 1 | arena.MIRROR_LAYER
	beacon.add_child(plinth)
	var core = arena.cylinder(r * .28, h * .96, SimSpace.point(sx, sy, h * .50), accent, beacon)
	core.layers = 1 | arena.MIRROR_LAYER
	var halo := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = r * .68
	torus.outer_radius = r * .78
	halo.mesh = torus
	halo.material_override = cyan if i == 2 else accent
	halo.position = SimSpace.point(sx, sy, h * .76)
	halo.rotation = Vector3(deg_to_rad(22.0), deg_to_rad(float(i) * 45.0), deg_to_rad(-16.0))
	halo.layers = 1 | arena.MIRROR_LAYER
	beacon.add_child(halo)
	var crown = arena.box(Vector3(r * .42, r * .42, r * .42), SimSpace.point(sx, sy, h * 1.02), gold if i == 2 else accent, beacon)
	crown.rotation = Vector3(PI * .25, PI * .25, 0.0)
	crown.layers = 1 | arena.MIRROR_LAYER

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
