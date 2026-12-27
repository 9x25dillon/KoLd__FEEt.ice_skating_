extends "res://fx/venues/national_base.gd"
# The Ice Cathedral: leaded lancets down both sides and a great rose at each end, coloured rays falling from the tall windows, the lancets they lay on the ice, and the
# rose window's wheel at the far end.

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "ice-cathedral"

func build(stones: Array) -> void:
	super(stones)
	var glass_colors: Array[Color] = [Color(.45,.62,1.0,1.0),Color(.72,.52,1.0,.85),Color(.55,.85,1.0,.9),Color(1.0,.72,.45,.7)]
	var from: Array[Vector3] = []
	var to: Array[Vector3] = []
	var colors: Array[Color] = []
	for side in [-1.0,1.0]:
		for i in 5:
			var z: float = -24.0+i*11.0+side*2.0
			from.append(Vector3(side*34.6,14.0,z))
			to.append(Vector3(side*24.0,0.0,z+2.0))
			colors.append(glass_colors[(i+int(side+1.0))%4])
	rays(from,to,2.6,colors,.24)
	lancets(colors)
	rose()
	windows()

# What each ray lays down: tip toward the middle of the ice.
func lancets(colors: Array[Color]) -> void:
	var look := venue_shader("ice_cathedral_light",{"kind":2,"power":.2})
	if look == null:
		return
	var patch := PlaneMesh.new()
	patch.size = Vector2(2.4,7.0)
	var places: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		for i in 5:
			var z: float = -24.0+i*11.0+side*2.0
			places.append(Transform3D(Basis(Vector3.UP,-side*PI*.5),Vector3(side*22.0,.015,z+2.0)))
	scatter(patch,places,look,colors,false)

func rose() -> void:
	var look := venue_shader("ice_cathedral_light",{"kind":1,"power":.22})
	if look == null:
		return
	var wheel := PlaneMesh.new()
	wheel.size = Vector2(11,11)
	var places: Array[Transform3D] = [Transform3D(Basis.IDENTITY,w(0.0,37.0,.012))]
	var tint: Array[Color] = [Color(1,1,1,1)]
	scatter(wheel,places,look,tint,false)

# The glass. ice_cathedral_glass.gdshader reads UV as metres: from the middle for a rose, up from the sill for
# a lancet. The walls behind are dark ice, so the windows are the light in the room.
const LANCET := Vector2(1.9,12.5)    # half width, height
const ROSE := 9.5

func windows() -> void:
	var wall := material("ice_cathedral_ice","6f93b4")
	for side in [-1.0,1.0]:
		block(Vector3(.6,24,76),Vector3(side*37.2,12,0),wall)
		block(Vector3(76,30,.6),Vector3(0,15,side*39.2),wall)
	var lancet_look := venue_shader("ice_cathedral_glass",{"pattern":1,"lancet":LANCET,"power":1.25})
	if lancet_look!=null:
		var places: Array[Transform3D] = []
		for side in [-1.0,1.0]:
			for i in 8:
				for pair in [-1.0,1.0]:
					places.append(Transform3D(Basis(Vector3.UP,-side*PI*.5),Vector3(side*36.8,3.4,-28.0+i*8.0+pair*1.98)))
		scatter(pane(LANCET.x,0.0,LANCET.y,true),places,lancet_look,[],true)
	for end in [-1.0,1.0]:
		var rose_look := venue_shader("ice_cathedral_glass",{"pattern":0,"radius":ROSE,"power":1.35,"cool":0.0 if end<0.0 else .55})
		if rose_look!=null:
			put(pane(ROSE,-ROSE,ROSE,false),Transform3D(Basis(Vector3.UP,0.0 if end<0.0 else PI),Vector3(0,15.5,end*38.8)),rose_look,true)

# A flat window facing +z with its UV in metres; `pointed` cuts the head to a gothic arch.
func pane(half: float, low: float, high: float, pointed: bool) -> ArrayMesh:
	var st := begin(false)
	var steps := 14
	var spring := high-half*1.75 if pointed else high
	var top := func(x: float) -> float:
		return spring+(high-spring)*(1.0-pow(absf(x)/half,1.7)) if pointed else high
	for i in steps:
		var x0 := lerpf(-half,half,float(i)/float(steps))
		var x1 := lerpf(-half,half,float(i+1)/float(steps))
		var p := Vector2(x0,low)
		var q := Vector2(x1,low)
		var r := Vector2(x1,top.call(x1))
		var s := Vector2(x0,top.call(x0))
		tri(st,Vector3(p.x,p.y,0),Vector3(q.x,q.y,0),Vector3(r.x,r.y,0),Vector3.BACK,p,q,r)
		tri(st,Vector3(p.x,p.y,0),Vector3(r.x,r.y,0),Vector3(s.x,s.y,0),Vector3.BACK,p,r,s)
	return done(st)
