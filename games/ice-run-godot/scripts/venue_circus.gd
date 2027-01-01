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
	add_circus_audience()
	add_circus_rigging(gold)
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
	var tm := ShaderMaterial.new()
	tm.shader = load("res://shaders/tent_canvas.gdshader")
	var canopy := MeshInstance3D.new()
	canopy.name = "BigTopCanopy"
	canopy.mesh = st.commit()
	canopy.material_override = tm
	# The key light stands in for lamps inside the tent; its canvas must not shade the ring.
	canopy.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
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

# Strings of small bulbs and cloth pennants, hung in swags between points round the ring.
func add_circus_bunting(bulb_gold: Material, bulb_rose: Material, bulb_teal: Material) -> void:
	var bunting := Node3D.new()
	bunting.name = "CircusBunting"
	dressing.add_child(bunting)
	var bulb := SphereMesh.new()
	bulb.radius = .085
	bulb.height = .17
	bulb.radial_segments = 8
	bulb.rings = 4
	var wire := BoxMesh.new()
	wire.size = Vector3.ONE
	var flag := pennant()
	var bulbs: Array = [[] as Array[Transform3D],[] as Array[Transform3D],[] as Array[Transform3D]]
	var wires: Array[Transform3D] = []
	var flags: Array[Transform3D] = []
	var flag_colors: Array[Color] = []
	var tones := [Color("c9202f"),Color("f3e6cb"),Color("e8b23c"),Color("2a8f9e")]
	var spans := 16
	for tier in 2:
		var rad := 33.0+4.5*float(tier)
		var top := 9.2+3.2*float(tier)
		for s in spans:
			var a := swag_end(s,spans,rad,top)
			var b := swag_end(s+1,spans,rad,top)
			var steps := 14
			var last := a
			for j in range(1,steps+1):
				var t := float(j)/float(steps)
				var at := a.lerp(b,t)-Vector3(0,1.5*4.0*t*(1.0-t),0)
				var along := at-last
				wires.append(Transform3D(Basis.looking_at(along.normalized(),Vector3.UP).scaled_local(Vector3(.025,.025,along.length())),(at+last)*.5))
				if tier == 0:
					bulbs[(s*steps+j)%3].append(Transform3D(Basis(),at-Vector3(0,.12,0)))
				else:
					var face := Basis.looking_at(Vector3(along.x,0,along.z).normalized(),Vector3.UP)*Basis(Vector3.UP,PI*.5)
					flags.append(Transform3D(face,(at+last)*.5))
					flag_colors.append(tones[(s*steps+j)%4])
				last = at
	var mats := [bulb_gold, bulb_rose, bulb_teal]
	for k in 3: hang(bunting,bulb,bulbs[k],[],mats[k])
	hang(bunting,wire,wires,[],arena.mat(Color("2a1d18"),.1,.8))
	var cloth: StandardMaterial3D = arena.mat(Color.WHITE,0,.9)
	cloth.vertex_color_use_as_albedo = true
	cloth.cull_mode = BaseMaterial3D.CULL_DISABLED
	hang(bunting,flag,flags,flag_colors,cloth)

func swag_end(s: int, spans: int, rad: float, y: float) -> Vector3:
	var a := TAU*(float(s%spans)+.5)/float(spans)
	return Vector3(cos(a)*rad,y,sin(a)*rad)

func pennant() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for v: Vector3 in [Vector3(-.36,0,0),Vector3(.36,0,0),Vector3(0,-.95,0)]:
		st.set_normal(Vector3(0,0,1))
		st.add_vertex(v)
	return st.commit()

func hang(parent: Node3D, mesh: Mesh, ts: Array[Transform3D], colors: Array[Color], material: Material) -> void:
	if colors.is_empty():
		colors = []
		colors.resize(ts.size())
		colors.fill(Color.WHITE)
	arena.instances(mesh,ts,colors,material,parent)
	(parent.get_child(parent.get_child_count()-1) as GeometryInstance3D).layers = 1 | arena.MIRROR_LAYER

# The house: people along every bench, turned to the ring, in their Sunday colours. They use the
# arena crowd's own model and shader, so they watch the skater; there are no camera flashes here.
func add_circus_audience() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 5150
	var coats := [Color("7c2a30"),Color("c2a878"),Color("2f4a5c"),Color("5f3f5f"),Color("8a5a34"),Color("3f5340"),Color("b4aa9a")]
	var at: Array[Transform3D] = []
	for tier in 4:
		var rad := 37.5+float(tier)*2.4
		var count := int(TAU*rad/.66)
		for i in count:
			# Aisles between blocks of benches, and a few empty places.
			if fmod(float(i)/float(count)*16.0,1.0) < .10 or rng.randf() < .12: continue
			var a := TAU*float(i)/float(count)
			var pos := Vector3(cos(a)*rad,1.0+float(tier)*1.35-.40,sin(a)*rad)
			at.append(Transform3D(Basis(Vector3.UP,atan2(-pos.x,-pos.z)+rng.randf_range(-.15,.15)).scaled(Vector3.ONE*rng.randf_range(.92,1.06)),pos))
	var scene: Node = load("res://assets/generated/spectator.glb").instantiate()
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_colors = true
	batch.use_custom_data = true
	batch.mesh = scene.find_children("*","MeshInstance3D",true,false)[0].mesh
	scene.free()
	batch.instance_count = at.size()
	for i in at.size():
		var skin := Color("a07a62").lerp(Color("47332a"),pow(rng.randf(),1.5))
		batch.set_instance_transform(i,at[i])
		batch.set_instance_color(i,coats[rng.randi()%coats.size()].darkened(.35))
		batch.set_instance_custom_data(i,Color(skin.r,skin.g,skin.b,rng.randf()))
	var people := ShaderMaterial.new()
	people.shader = load("res://shaders/crowd.gdshader")
	arena.venue_crowd_material = people
	var node := MultiMeshInstance3D.new()
	node.name = "CircusAudience"
	node.multimesh = batch
	node.material_override = people
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dressing.add_child(node)

# Guy ropes from the king-poles up into the peak, and two trapezes hanging high over the ring's ends.
func add_circus_rigging(gold: Material) -> void:
	var rig := Node3D.new()
	rig.name = "CircusRigging"
	dressing.add_child(rig)
	var rope: Material = arena.mat(Color("b59a6a"),0,.9)
	for px: float in [-34.0,34.0]:
		for pz: float in [-34.0,34.0]:
			arena.beam(Vector3(px,33.6,pz),Vector3(px*.22,37.5,pz*.22),.07,rope,rig)
	for s: float in [-1.0,1.0]:
		for e: float in [-1.1,1.1]:
			arena.beam(Vector3(s*15.0,33.0,e),Vector3(s*15.0,14.5,e),.05,rope,rig)
		arena.beam(Vector3(s*15.0,14.5,-1.4),Vector3(s*15.0,14.5,1.4),.10,gold,rig)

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
		{"pos": Vector3(0.0, 22.0, 0.0), "col": Color("ffd479"), "energy": 1.7, "range": 74.0},
		{"pos": Vector3(-20.0, 15.0, -14.0), "col": Color("ff5277"), "energy": 1.0, "range": 62.0},
		{"pos": Vector3(20.0, 15.0, 14.0), "col": Color("46d9ff"), "energy": 1.0, "range": 62.0},
	]
	for lamp in lamps:
		var l := OmniLight3D.new()
		l.position = lamp["pos"]
		l.light_color = lamp["col"]
		l.light_energy = lamp["energy"]   # AUTHORED
		l.omni_range = lamp["range"]
		l.light_volumetric_fog_energy = .35   # AUTHORED
		l.light_specular = .15
		glow.add_child(l)
