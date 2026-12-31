extends RefCounted
# The Obsidian Caldera: everything that stands round the ice. arena.gd builds it with
# CalderaVenue.new(self,dressing).build(stones); arena holds the shared makers (mat, box, instances ...).
const Scenery = preload("res://scripts/scenery.gd")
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
	var stone := arena_stone()
	var basalt = arena.mat(Color("242a38"), .08, .72)
	var frost = arena.mat(Color("93a4ba"), 0, .78)
	var ember = arena.mat(Color("ff6e24"), .05, .35, 1.35)   # AUTHORED warm volcanic seam glow
	var magma = arena.mat(Color("ff9234"), .02, .25, 2.4)   # AUTHORED distant caldera fissure core
	add_caldera_apron(basalt)
	add_caldera_shore(obsidian, ember)
	add_caldera_columns(stone[0], stone[1], frost)
	add_caldera_peaks()
	add_caldera_fissures()
	for i in stones.size():
		add_caldera_spire(stones[i], i, stone[0], stone[1], frost, ember)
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

# Two tones of the same stone, so neighbouring columns part from each other.
func arena_stone() -> Array:
	var out := []
	for tint: Color in [Color("3a3d48"),Color("4b4a50")]:
		var m := ShaderMaterial.new()
		m.shader = load("res://shaders/basalt.gdshader")
		m.set_shader_parameter("tint",tint)
		out.append(m)
	return out

# Columns packed side by side in a honeycomb, as basalt cools: knee-high stubs at the crater floor,
# climbing in broken terraces to the wall. Clefts are left for the lava (add_caldera_fissures).
func add_caldera_columns(obsidian: Material, basalt: Material, frost: Material) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 8401
	var terrace := FastNoiseLite.new()
	terrace.seed = 8402
	terrace.frequency = .035
	terrace.fractal_octaves = 3
	var size := 1.5
	var obs_t: Array[Transform3D] = []
	var bas_t: Array[Transform3D] = []
	var cap_t: Array[Transform3D] = []
	for row in range(-28,29):
		for col in range(-26,27):
			var x := (float(col)+.5*float(absi(row)%2))*size*sqrt(3.0)
			var z := float(row)*size*1.5
			var r := Vector2(x,z).length()
			if r < 42.5 or r > 65.0: continue
			var cleft := false
			for k in FISSURES:
				if r < FISSURE_R+2.6 and Vector2(x,z).distance_to(fissure_at(k,minf(r,FISSURE_R))) < 2.3: cleft = true
			if cleft: continue
			var climb := clampf((r-42.5)/19.0+terrace.get_noise_2d(x,z)*.55,0.0,1.0)
			# Terraces: the height goes up in steps, each a little broken.
			var step := floorf(climb*7.0)/7.0
			var ht := .5+30.0*pow(step,1.35)+rng.randf_range(0.0,1.5+3.0*step)
			var yaw := PI/6.0
			var lean := Basis(Vector3(z,0,-x).normalized(),rng.randf_range(-.012,.03))
			var tr := Transform3D(lean*Basis(Vector3.UP,yaw).scaled(Vector3(size*.985,ht,size*.985)),Vector3(x,ht*.5-.1,z))
			if rng.randf() < .5: obs_t.append(tr)
			else: bas_t.append(tr)
			if rng.randf() < .16 and r > 45.0:
				cap_t.append(Transform3D(Basis(Vector3.UP,yaw).scaled(Vector3(size*.93,.16,size*.93)),Vector3(x,ht-.04,z)))
	var cols := Node3D.new()
	cols.name = "BasaltColumns"
	dressing.add_child(cols)
	for batch in [[obs_t, obsidian], [bas_t, basalt], [cap_t, frost]]:
		var ts: Array[Transform3D] = batch[0]
		var colors: Array[Color] = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
		arena.instances(hex_prism(), ts, colors, batch[1], cols)
		(cols.get_child(cols.get_child_count() - 1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

# A six-sided column a metre tall and a metre in radius, with flat faces and a chipped rim. (Godot's
# own six-sided cylinder shares normals round the side and shades like a pipe.)
func hex_prism() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(-1)
	var rings := [[1.0,-.5],[1.0,.485],[.93,.5]]
	for k in 6:
		var a := TAU*float(k)/6.0
		var b := TAU*float(k+1)/6.0
		for j in 2:
			var lo: Array = rings[j]
			var hi: Array = rings[j+1]
			var p0 := Vector3(cos(a)*lo[0],lo[1],sin(a)*lo[0])
			var p1 := Vector3(cos(b)*lo[0],lo[1],sin(b)*lo[0])
			var q0 := Vector3(cos(a)*hi[0],hi[1],sin(a)*hi[0])
			var q1 := Vector3(cos(b)*hi[0],hi[1],sin(b)*hi[0])
			for v: Vector3 in [p0,p1,q0,p1,q1,q0]: st.add_vertex(v)
		for v: Vector3 in [Vector3(0,.5,0),Vector3(cos(a)*.93,.5,sin(a)*.93),Vector3(cos(b)*.93,.5,sin(b)*.93)]: st.add_vertex(v)
	st.generate_normals()
	return st.commit()

# 360° snow-dusted volcanic caldera rim peaks (outer foot 158 m inside Godot's 170 m camera far plane).
func add_caldera_peaks() -> void:
	var node := MeshInstance3D.new()
	node.name = "CalderaPeaks"
	node.mesh = Scenery.range_mesh(66.0,128.0,158.0,34.0,86.0,8403)
	node.material_override = Scenery.mountain_mat({"rock_dark":Color("17171f"),"rock_light":Color("3b3840"),"snow_tint":Color("a9b6c8"),"haze_tint":Color("7a3322"),"haze":.6,"haze_top":34.0,"snow_line":40.0,"snow_hold":.08})
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.layers = 1 | arena.MIRROR_LAYER
	dressing.add_child(node)

# Eight clefts in the columns with lava coming down them and out across the crater floor.
const FISSURES := 8
const FISSURE_R := 54.0   # how far out the lava comes down the wall

# Where a lava stream lies on the ground, `r` metres from centre ice: it wanders as it comes in.
func fissure_at(k: int, r: float) -> Vector2:
	var a := TAU*float(k)/float(FISSURES)+.34+.045*sin(r*.55+float(k)*2.1)
	return Vector2(cos(a),sin(a))*r

func add_caldera_fissures() -> void:
	var fissures := Node3D.new()
	fissures.name = "LavaFissures"
	dressing.add_child(fissures)
	var lava := ShaderMaterial.new()
	lava.shader = load("res://shaders/lava.gdshader")
	for k in FISSURES:
		var ht := 10.0+float((k*5)%9)*1.3
		var fall: Array[Array] = []
		var stream: Array[Array] = []
		for j in 25:
			var t := float(j)/24.0
			# The fall, top to bottom, then the stream across the crater floor toward the ice.
			var at := fissure_at(k,FISSURE_R+1.6*(1.0-t))
			var wide := (.55+.75*t)*(1.0+.35*sin(t*17.0+float(k)))
			fall.append([Vector3(at.x,ht*(1.0-t)+.12,at.y),wide,ht*t])
			var g := fissure_at(k,lerpf(FISSURE_R,43.0,t))
			stream.append([Vector3(g.x,.10+.1*(1.0-t),g.y),(1.35-.95*t)*(1.0+.25*sin(t*13.0+float(k)*1.7)),ht+11.0*t])
		for path in [fall,stream]:
			var node := MeshInstance3D.new()
			node.mesh = ribbon(path)
			node.material_override = lava
			node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			node.layers = 1 | arena.MIRROR_LAYER
			fissures.add_child(node)

# A strip through [centre, half-width, metres along] points, level across.
func ribbon(path: Array[Array]) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for p in path:
		var c: Vector3 = p[0]
		var side := Vector3(-c.z,0,c.x).normalized()*float(p[1])
		for e in 2:
			st.set_uv(Vector2(float(e),float(p[2])))
			st.add_vertex(c+side*(1.0 if e else -1.0))
	for j in path.size()-1:
		var a := j*2
		st.add_index(a); st.add_index(a+1); st.add_index(a+2)
		st.add_index(a+1); st.add_index(a+3); st.add_index(a+2)
	st.generate_normals()
	return st.commit()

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

func caldera_hex_mesh(radius: float, height: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.append_from(hex_prism(),0,Transform3D(Basis().scaled(Vector3(radius,height,radius)),Vector3.ZERO))
	return st.commit()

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
		l.light_specular = .1   # else each lamp is a white blot on black ice
		glow.add_child(l)
