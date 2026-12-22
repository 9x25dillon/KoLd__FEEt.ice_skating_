extends RefCounted
# The Water Treatment Works (game/venues.ts "water-treatment"): the sheet is a settling basin frozen
# over at dusk. Concrete walls with a yellow rail follow the rink's rounded outline; a service catwalk
# crosses overhead on the two piers that stand in the ice; a mixer pylon and an aerator frozen
# mid-spray are the other two obstacles (Venue.stones, by `kind`); the plant stands around the basin.
#
# PRESENTATION ONLY, like every venue: the sim sees four round stones and the usual boards, and
# nothing here reaches sim/. Every size and colour is authored. The arena owns the helpers
# (mat, box, instances, sign_text); this script borrows them and adds to the arena's `dressing`.
const MIRROR_LAYER := 4
const MIN_X := -28.0
const MAX_X := 28.0
const MIN_Y := -10.0
const MAX_Y := 46.0
const CORNER := 9.0
const WALL_CENTRE := .5   # the wall's centre line, metres outside the ice edge
const WALL_OUTER := 1.0   # its outer face
const WALL_TOP := 1.2
const ARC_STEPS := 8

var a   # the arena (untyped: its helpers are called by name)
var root: Node3D

var concrete: ShaderMaterial
var dark_concrete: ShaderMaterial
var tarmac_mat: ShaderMaterial
var open_water_mat: ShaderMaterial
var yellow: StandardMaterial3D
var steel: StandardMaterial3D
var galvanised: StandardMaterial3D
var frost: StandardMaterial3D
var lamp: StandardMaterial3D
var window_glow: StandardMaterial3D

func _concrete_mat(tint: Color, rough: float, formwork_on: float, damp_on: float, grain: float) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/works_concrete.gdshader")
	m.set_shader_parameter("base_tint", tint)
	m.set_shader_parameter("base_roughness", rough)
	m.set_shader_parameter("formwork", formwork_on)
	m.set_shader_parameter("damp_band", damp_on)
	m.set_shader_parameter("grain_scale", grain)
	return m

func _init(arena, parent: Node3D) -> void:
	a = arena
	root = parent
	concrete = _concrete_mat(Color("7d8785"), .92, 1.0, 1.0, 1.0)
	dark_concrete = _concrete_mat(Color("566061"), .95, .75, .8, 1.15)
	tarmac_mat = _concrete_mat(Color("525a5b"), .96, 0.0, 0.0, 1.85)
	open_water_mat = ShaderMaterial.new()
	open_water_mat.shader = load("res://shaders/works_water.gdshader")
	yellow = a.mat(Color("e0b32a"),.25,.55)
	steel = a.mat(Color("56707f"),.6,.45)
	galvanised = a.mat(Color("a9b4b8"),.7,.4)
	frost = a.mat(Color(.82,.92,.97,.86),0.0,.16,.04)
	frost.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	lamp = a.mat(Color("ffbd6a"),0.0,.4,3.2)
	window_glow = a.mat(Color("ffd58a"),0.0,.5,1.6)

# ---- space helpers ----
func w(x: float, y: float, h: float = 0.0) -> Vector3:
	return Vector3(x,h,18.0-y)

func mirrored(node: VisualInstance3D) -> void:
	node.layers = 1|MIRROR_LAYER

# The rink's rounded outline, offset outward by `offset` metres: four arcs joined by straights.
func outline(offset: float) -> Array[Vector2]:
	var pts: Array[Vector2] = []
	var r := CORNER+offset
	var centres := [Vector2(MAX_X-CORNER,MAX_Y-CORNER),Vector2(MIN_X+CORNER,MAX_Y-CORNER),Vector2(MIN_X+CORNER,MIN_Y+CORNER),Vector2(MAX_X-CORNER,MIN_Y+CORNER)]
	for k in 4:
		for i in ARC_STEPS+1:
			var ang := (float(k)+float(i)/float(ARC_STEPS))*PI*.5
			pts.append((centres[k] as Vector2)+Vector2(cos(ang),sin(ang))*r)
	return pts

# A box along a segment of the outline, from height y0 to y1.
func seg_box(p0: Vector2, p1: Vector2, y0: float, y1: float, thick: float, material: Material, reflect: bool = true) -> void:
	var s := w(p0.x,p0.y)
	var e := w(p1.x,p1.y)
	var d := e-s
	var node: MeshInstance3D = a.box(Vector3(d.length()+.02,y1-y0,thick),Vector3((s.x+e.x)*.5,(y0+y1)*.5,(s.z+e.z)*.5),material,root)
	node.rotation.y = atan2(-d.z,d.x)
	if reflect: mirrored(node)

func cylinder(r_bottom: float, r_top: float, height: float, pos: Vector3, material: Material, reflect: bool = true, sides: int = 28) -> MeshInstance3D:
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
	if reflect: mirrored(node)
	return node

func slab(x0: float, x1: float, y0: float, y1: float, top: float, thick: float, material: Material) -> void:
	a.box(Vector3(x1-x0,thick,y1-y0),w((x0+x1)*.5,(y0+y1)*.5,top-thick*.5),material,root)

# ---- build ----
func build(stones: Array) -> void:
	ground()
	basin_wall()
	for s in stones:
		structure(s)
	catwalk(stones)
	floodlights()
	plant()

# The ground at wall-top height, with holes for the basin and its two neighbours, and a floor in each hole.
func ground() -> void:
	var h := WALL_OUTER
	var lo := MIN_Y-h
	var hi := MAX_Y+h
	slab(-320,320,hi,300,WALL_TOP,3.0,tarmac_mat)
	slab(-320,320,-260,lo,WALL_TOP,3.0,tarmac_mat)
	slab(-320,-110,lo,hi,WALL_TOP,3.0,tarmac_mat)
	slab(-54,MIN_X-h,lo,hi,WALL_TOP,3.0,tarmac_mat)
	slab(MAX_X+h,54,lo,hi,WALL_TOP,3.0,tarmac_mat)
	slab(110,320,lo,hi,WALL_TOP,3.0,tarmac_mat)
	# The neighbouring basins: one frozen paler, one still open water, so the plant reads as running.
	var pale: StandardMaterial3D = a.mat(Color("8fb3bd"),0.0,.14)
	slab(-110,-54,lo,hi,.0,.3,pale)
	slab(54,110,lo,hi,.0,.3,open_water_mat)
	# The rounded corners: the ground's rectangular hole is square, the wall is not.
	var fill := tarmac_mat
	var centres := [Vector2(MAX_X-CORNER,MAX_Y-CORNER),Vector2(MIN_X+CORNER,MAX_Y-CORNER),Vector2(MIN_X+CORNER,MIN_Y+CORNER),Vector2(MAX_X-CORNER,MIN_Y+CORNER)]
	var signs := [Vector2(1,1),Vector2(-1,1),Vector2(-1,-1),Vector2(1,-1)]
	var r := CORNER+WALL_OUTER
	for k in 4:
		var c: Vector2 = centres[k]
		var corner: Vector2 = c+(signs[k] as Vector2)*r
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for i in ARC_STEPS:
			var a0 := (float(k)+float(i)/float(ARC_STEPS))*PI*.5
			var a1 := (float(k)+float(i+1)/float(ARC_STEPS))*PI*.5
			for p in [corner,c+Vector2(cos(a0),sin(a0))*r,c+Vector2(cos(a1),sin(a1))*r]:
				st.set_normal(Vector3.UP)
				st.add_vertex(w(p.x,p.y,WALL_TOP))
		var node := MeshInstance3D.new()
		node.mesh = st.commit()
		node.material_override = fill
		root.add_child(node)

# Concrete wall, a yellow safety line along its top, a two-rail handrail on posts, lifebuoys, and the basin's own signs.
func basin_wall() -> void:
	var pts := outline(WALL_CENTRE)
	var posts: Array[Transform3D] = []
	var colors: Array[Color] = []
	for i in pts.size():
		var p0: Vector2 = pts[i]
		var p1: Vector2 = pts[(i+1)%pts.size()]
		seg_box(p0,p1,-.1,WALL_TOP,WALL_OUTER-WALL_CENTRE+.5,concrete)
		seg_box(p0,p1,WALL_TOP,WALL_TOP+.035,.32,yellow)
		seg_box(p0,p1,WALL_TOP+.95,WALL_TOP+1.01,.06,yellow)
		seg_box(p0,p1,WALL_TOP+.5,WALL_TOP+.56,.06,yellow)
		var span := p0.distance_to(p1)
		var n := maxi(1,int(ceil(span/3.0)))
		for j in n:
			var q := p0.lerp(p1,float(j)/float(n))
			posts.append(Transform3D(Basis.IDENTITY,w(q.x,q.y,WALL_TOP+.5)))
			colors.append(Color.WHITE)
	var post_mesh := BoxMesh.new()
	post_mesh.size = Vector3(.08,1.0,.08)
	a.instances(post_mesh,posts,colors,yellow,root)
	# Lifebuoys on the long walls.
	var buoy_mat: StandardMaterial3D = a.mat(Color("d23a2a"),0.0,.6)
	var buoy_mesh := TorusMesh.new()
	buoy_mesh.inner_radius = .2
	buoy_mesh.outer_radius = .36
	for k in 6:
		var x := -22.0+float(k%3)*22.0
		var north := k < 3
		var node := MeshInstance3D.new()
		node.mesh = buoy_mesh
		node.material_override = buoy_mat
		node.position = w(x,MAX_Y+.42 if north else MIN_Y-.42,WALL_TOP+.55)
		node.rotation = Vector3(PI*.5,0,0)
		root.add_child(node)
		mirrored(node)
	# The basin's number and depth, painted on the near faces of the long walls.
	var paint := Color("f2e8c8")
	var north_sign: Label3D = a.sign_text("AERATION BASIN 3     MAX DEPTH 4.2 m",w(0,MAX_Y-.03,.62),.011,paint,0.0,root)
	var south_sign: Label3D = a.sign_text("AERATION BASIN 3     MAX DEPTH 4.2 m",w(0,MIN_Y+.03,.62),.011,paint,PI,root)
	a.board_sign(north_sign)
	a.board_sign(south_sign)

# One stone of the venue, built by its kind.
func structure(s: Dictionary) -> void:
	var r := float(s.get("r",1.0))
	var h := float(s.get("height",2.0))
	var base := w(float(s.get("x",0)),float(s.get("y",0)))
	match str(s.get("kind","pier")):
		"pier": pier(base,r,h)
		"mixer": mixer(base,r,h)
		"aerator": aerator(base,r,h)

func pier(base: Vector3, r: float, h: float) -> void:
	cylinder(r,r,h,base+Vector3(0,h*.5,0),concrete)
	cylinder(r+.28,r+.28,.3,base+Vector3(0,.15,0),frost)
	cylinder(r+.02,r+.02,.3,base+Vector3(0,1.4,0),yellow)
	var cap: MeshInstance3D = a.box(Vector3(r*2.0+.9,.4,1.9),base+Vector3(0,h+.2,0),dark_concrete,root)
	mirrored(cap)

func mixer(base: Vector3, r: float, h: float) -> void:
	var body_h := h-.8
	cylinder(r,r*.92,body_h,base+Vector3(0,body_h*.5,0),concrete)
	cylinder(r+.3,r+.3,.28,base+Vector3(0,.14,0),frost)
	cylinder(r+.02,r+.02,.32,base+Vector3(0,.95,0),yellow)
	cylinder(r*.68,r*.68,.55,base+Vector3(0,body_h+.275,0),steel)
	var gear: MeshInstance3D = a.box(Vector3(r*.95,.22,r*.6),base+Vector3(0,h-.11,0),steel,root)
	mirrored(gear)
	var beacon := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = .13
	sphere.height = .26
	beacon.mesh = sphere
	beacon.material_override = a.mat(Color("ffa52e"),0.0,.3,4.0)
	beacon.position = base+Vector3(0,h+.12,0)
	root.add_child(beacon)
	# A ladder up its side.
	for k in 6:
		var rung: MeshInstance3D = a.box(Vector3(.5,.04,.05),base+Vector3(r*.97,.5+float(k)*.38,0),galvanised,root)
		mirrored(rung)

# An aerator frozen mid-spray: a crown of ice, a steel nozzle, and spikes thrown outward.
func aerator(base: Vector3, r: float, h: float) -> void:
	cylinder(r,r*.28,h,base+Vector3(0,h*.5,0),frost)
	cylinder(r+.28,r+.28,.2,base+Vector3(0,.1,0),frost)
	cylinder(.2,.2,.5,base+Vector3(0,h+.12,0),steel)
	var spike := CylinderMesh.new()
	spike.top_radius = 0.0
	spike.bottom_radius = .08
	spike.height = .95
	spike.radial_segments = 6
	spike.rings = 1
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	for k in 16:
		var t := float(k)/16.0*TAU
		var d := Vector3(cos(t),0,sin(t))
		var basis := Basis(d.cross(Vector3.UP).normalized(),-.42-.12*float(k%3))
		transforms.append(Transform3D(basis,base+d*(r*.55)+Vector3(0,h*.62+.15*float(k%2),0)))
		colors.append(Color.WHITE)
	a.instances(spike,transforms,colors,frost,root)

# The service catwalk: stair towers on the deck, a grated walkway on the two piers, a yellow handrail.
func catwalk(stones: Array) -> void:
	var top := 5.2
	for s in stones:
		if str(s.get("kind","")) == "pier":
			top = float(s.get("height",5.2))+.4
			break
	var span := 33.0
	var deck: MeshInstance3D = a.box(Vector3(span*2.0,.12,1.5),w(0,18.0,top+.06),galvanised,root)
	mirrored(deck)
	for side in [-1.0,1.0]:
		var tower: MeshInstance3D = a.box(Vector3(3.0,top-WALL_TOP,3.0),w(span*side,18.0,(top+WALL_TOP)*.5),concrete,root)
		mirrored(tower)
		var rail: MeshInstance3D = a.box(Vector3(span*2.0,.06,.06),w(0,18.0+side*.72,top+1.05),yellow,root)
		var mid: MeshInstance3D = a.box(Vector3(span*2.0,.06,.06),w(0,18.0+side*.72,top+.55),yellow,root)
		var beam: MeshInstance3D = a.box(Vector3(span*2.0,.34,.18),w(0,18.0+side*.6,top-.2),steel,root)
		mirrored(rail)
		mirrored(mid)
		mirrored(beam)
	var posts: Array[Transform3D] = []
	var colors: Array[Color] = []
	var x := -span
	while x <= span+.01:
		for side in [-1.0,1.0]:
			posts.append(Transform3D(Basis.IDENTITY,w(x,18.0+side*.72,top+.55)))
			colors.append(Color.WHITE)
		x += 2.75
	var post_mesh := BoxMesh.new()
	post_mesh.size = Vector3(.07,1.1,.07)
	a.instances(post_mesh,posts,colors,yellow,root)

# Four masts of sodium floodlights on the deck, one real light each.
func floodlights() -> void:
	for p in [Vector2(-37,5),Vector2(37,5),Vector2(-37,31),Vector2(37,31)]:
		var height := 15.0
		cylinder(.2,.14,height,w(p.x,p.y,WALL_TOP+height*.5),galvanised,true,10)
		var head: MeshInstance3D = a.box(Vector3(2.4,.7,.5),w(p.x,p.y,WALL_TOP+height+.2),lamp,root)
		head.look_at_from_position(head.position,w(0,18,.0))
		var light := OmniLight3D.new()
		light.light_color = Color("ffb866")
		light.light_energy = 2.4
		light.omni_range = 58.0
		light.shadow_enabled = false
		light.position = w(p.x*.88,p.y,WALL_TOP+height-.5)
		root.add_child(light)

# The plant beyond the basin: clarifier tanks, digester eggs, a pipe rack, the control building, silos, a stack.
func plant() -> void:
	var tank_mat: StandardMaterial3D = a.mat(Color("6c7778"),.1,.85)
	for t in [[Vector2(-66,96),22.0],[Vector2(46,102),17.0]]:
		var c: Vector2 = t[0]
		var rad: float = t[1]
		cylinder(rad,rad,3.2,w(c.x,c.y,WALL_TOP+1.6),tank_mat,false,48)
		cylinder(rad-1.2,rad-1.2,.1,w(c.x,c.y,WALL_TOP+3.2),a.mat(Color("23343a"),.2,.1),false,48)
		var bridge: MeshInstance3D = a.box(Vector3(rad*2.0,.5,1.2),w(c.x,c.y,WALL_TOP+3.7),yellow,root)
		bridge.rotation.y = .4
	var egg_mat: StandardMaterial3D = a.mat(Color("9aa9ab"),.35,.5)
	for e in [Vector2(-8,130),Vector2(20,138)]:
		var egg := MeshInstance3D.new()
		var sphere := SphereMesh.new()
		sphere.radius = 1.0
		sphere.height = 2.0
		sphere.radial_segments = 40
		sphere.rings = 20
		egg.mesh = sphere
		egg.material_override = egg_mat
		egg.scale = Vector3(10,15,10)
		egg.position = w(e.x,e.y,WALL_TOP+14.0)
		root.add_child(egg)
		cylinder(4.5,4.5,2.0,w(e.x,e.y,WALL_TOP+1.0),dark_concrete,false,24)
	# A pipe rack along the north side.
	var pipe_colors := [Color("2f78b8"),Color("3f9a5d"),Color("d5aa2a")]
	for i in 3:
		var pipe: MeshInstance3D = a.box(Vector3(220,.55,.55),w(0,64.0+float(i)*.25,WALL_TOP+2.3+float(i)*.62),a.mat(pipe_colors[i],.3,.5),root)
		mirrored(pipe)
	var rack: Array[Transform3D] = []
	var rack_colors: Array[Color] = []
	for k in 28:
		rack.append(Transform3D(Basis.IDENTITY,w(-108.0+float(k)*8.0,64.4,WALL_TOP+1.5)))
		rack_colors.append(Color.WHITE)
	var rack_mesh := BoxMesh.new()
	rack_mesh.size = Vector3(.35,3.0,.9)
	a.instances(rack_mesh,rack,rack_colors,dark_concrete,root)
	# The control building, south of the basin, its windows lit and its name over them.
	var front := -41.0
	a.box(Vector3(34,9,14),w(0,front-7.0,WALL_TOP+4.5),concrete,root)
	a.box(Vector3(35,.6,15),w(0,front-7.0,WALL_TOP+9.2),dark_concrete,root)
	var windows: Array[Transform3D] = []
	var window_colors: Array[Color] = []
	for row in 2:
		for col in 11:
			windows.append(Transform3D(Basis.IDENTITY,w(-15.0+float(col)*3.0,front-.06,WALL_TOP+2.6+float(row)*2.9)))
			window_colors.append(Color.WHITE)
	var window_mesh := BoxMesh.new()
	window_mesh.size = Vector3(1.7,1.2,.1)
	a.instances(window_mesh,windows,window_colors,window_glow,root)
	a.sign_text("WATER RECLAMATION WORKS",w(0,front-.1,WALL_TOP+8.0),.03,Color("e9f2f6"),PI,root)
	# Chemical silos with aviation beacons, and the stack.
	for k in 3:
		var sx := 60.0+float(k)*8.0
		cylinder(3.2,3.2,14.0,w(sx,-30,WALL_TOP+7.0),galvanised,false,24)
		var red := MeshInstance3D.new()
		var rs := SphereMesh.new()
		rs.radius = .22
		rs.height = .44
		red.mesh = rs
		red.material_override = a.mat(Color("ff3b2f"),0.0,.3,4.0)
		red.position = w(sx,-30,WALL_TOP+14.3)
		root.add_child(red)
	var band := [Color("d8dcdd"),Color("c9372c"),Color("d8dcdd"),Color("c9372c")]
	for k in 4:
		cylinder(1.7-.12*float(k),1.7-.12*float(k+1),8.0,w(-70,-35,WALL_TOP+4.0+8.0*float(k)),a.mat(band[k],0.0,.8),false,20)
	var top := MeshInstance3D.new()
	var ts := SphereMesh.new()
	ts.radius = .3
	ts.height = .6
	top.mesh = ts
	top.material_override = a.mat(Color("ff3b2f"),0.0,.3,4.0)
	top.position = w(-70,-35,WALL_TOP+32.6)
	root.add_child(top)
