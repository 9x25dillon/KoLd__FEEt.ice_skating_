extends "res://fx/venues/venue_base.gd"
# Shared construction kit for the eight authored rooms. Budgets are targets, not measured results.
var kind := "winter-palace"
var moving: Array[Node3D] = []
var stilled: Array[ShaderMaterial] = []   # every venue shader, told when flashing is off

func hides() -> Array:
	return ["hall","roof"]

func sky() -> Dictionary:
	match kind:
		"harbor-light": return {"top":"071627","horizon":"48657a"}
		"rooftop-dusk": return {"top":"282541","horizon":"d68e7f"}
		"observatory": return {"top":"030a1a","horizon":"27394f"}
		"heritage-rink": return {"top":"536e8b","horizon":"efd8b8"}
	return {"top":"263c53","horizon":"9cafbd"}

func block(size: Vector3, where: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return put(mesh,Transform3D(Basis.IDENTITY,where),material,true,180.0)

func panel(size: Vector2, where: Vector3, material: Material) -> MeshInstance3D:
	var mesh := PlaneMesh.new()
	mesh.size = size
	return put(mesh,Transform3D(Basis.IDENTITY,where),material,false,280.0)

func material(file: String, fallback: String) -> Material:
	var path := "res://fx/venues/"+file+".gdshader"
	if ResourceLoader.exists(path):
		var shader := shaded(path)
		stilled.append(shader)
		return shader
	return paint(fallback)

func pillars(material: Material, high: float, wide: float) -> void:
	var mesh := CylinderMesh.new()
	mesh.top_radius = wide*.82
	mesh.bottom_radius = wide
	mesh.height = high
	mesh.radial_segments = 12
	var places: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		for i in 9:
			places.append(Transform3D(Basis.IDENTITY,Vector3(side*33,high*.5,-32+i*8)))
	scatter(mesh,places,material,[],true,140.0,true)

func arches(material: Material, rise: float, gothic: float = 1.0) -> void:
	var mesh := arch(66,rise,.55,.6,24,gothic)
	var places: Array[Transform3D] = []
	for i in 7:
		places.append(Transform3D(Basis.IDENTITY,Vector3(0,7,-30+i*10)))
	scatter(mesh,places,material,[],true,150.0,true)

# ── the set pieces each room adds on top (its own .gd file) ─────────────────

# A venue shader by file name; null when it is missing, so the room still stands without that piece.
func venue_shader(file: String, params: Dictionary = {}) -> ShaderMaterial:
	var path := "res://fx/venues/%s.gdshader" % file
	if not ResourceLoader.exists(path):
		return null
	var look := shaded(path,params)
	stilled.append(look)
	return look

# A sky drawn on the inside of a ball. 150 m keeps it inside the camera's 170 m far plane.
func dome(look: Material, radius: float = 150.0) -> MeshInstance3D:
	var ball := SphereMesh.new()
	ball.radius = radius
	ball.height = radius*2.0
	ball.radial_segments = 48
	ball.rings = 24
	var node := put(ball,Transform3D.IDENTITY,look,true)
	node.extra_cull_margin = radius
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return node

# A triangular flag held along its hoist at UV.x = 0 and streaming along its own +x.
func pennant(length: float, high: float) -> ArrayMesh:
	var shape := func(u: float, v: float) -> Vector3:
		return Vector3(u*length,-u*high*.45-v*high*(1.0-u*.92),0)
	return sheet(8,1,shape)

# Cloth held along its top edge: `wide` across, falling `drop` and reaching `out` toward +z.
func awning(wide: float, drop: float, out: float) -> ArrayMesh:
	var shape := func(u: float, v: float) -> Vector3:
		return Vector3((u-.5)*wide,-v*drop,v*out)
	return sheet(12,4,shape,Callable(),Vector3(0,1,1).normalized())

# A paper lantern hanging below its hook; the shaders light it by UV.y, which is its own height.
func lantern_mesh() -> ArrayMesh:
	return lathe(PackedVector2Array([Vector2(.02,-.64),Vector2(.17,-.56),Vector2(.24,-.38),Vector2(.17,-.2),Vector2(.02,-.13)]),12)

# A flat quad turned to face `yaw` about the vertical (0 faces +z) and sized `wide` by `high`.
func facing_quad(at: Vector3, yaw: float, wide: float, high: float) -> Transform3D:
	return Transform3D(Basis(Vector3.UP,yaw)*Basis.from_scale(Vector3(wide,high,1)),at)

# Rays for shaders/ice_cathedral_light kind 0: each instance runs from `from` to `to`, `broad` wide.
func rays(from: Array[Vector3], to: Array[Vector3], broad: float, colors: Array[Color], power: float) -> void:
	var look := venue_shader("ice_cathedral_light",{"kind":0,"power":power})
	if look == null:
		return
	var strip := QuadMesh.new()
	strip.size = Vector2.ONE
	strip.subdivide_depth = 10
	var places: Array[Transform3D] = []
	for i in from.size():
		var fall: Vector3 = to[i]-from[i]
		var across := fall.cross(Vector3.UP)
		if across.length() < .001:
			across = fall.cross(Vector3.RIGHT)
		across = across.normalized()*broad
		places.append(Transform3D(Basis(across,-fall,across.cross(-fall).normalized()),from[i]))
	var batch := scatter(strip,places,look,colors,false)
	batch.extra_cull_margin = 40.0

func lanterns(color: Color) -> void:
	for side in [-1.0,1.0]:
		for i in 3:
			var at := Vector3(side*31,4,-22+i*22)
			light(at,color,1.4,15.0)
			halo(at,.9,color*.65)

func build(_stones: Array) -> void:
	match kind:
		"winter-palace":
			var stone := material("winter_palace_stone","c5c7cf")
			pillars(stone,8,.7)
			arches(stone,13)
			for side in [-1.0,1.0]:
				block(Vector3(2,7,72),Vector3(side*36,3.5,0),stone)
			lanterns(Color("efd1a3"))
		"ice-cathedral":
			var ice_mat := material("ice_cathedral_ice","91bad6")
			pillars(ice_mat,11,1.05)
			arches(ice_mat,23,1.55)
			# The windows are ice_cathedral.gd's: their glass is drawn in metres, so a box will not do.
			lanterns(Color("94b3f0"))
		"glasshouse":
			var steel := material("glasshouse_solid","3d5552")
			pillars(steel,6,.16)
			arches(steel,14)
			var glass := material("glasshouse_glass","acc9c6")
			for side in [-1.0,1.0]:
				for i in 9:
					block(Vector3(.1,7,5),Vector3(side*35,3.5,-32+i*8),glass)
					var leaves := SphereMesh.new()
					leaves.radius = 1.3
					leaves.height = 3.0
					leaves.radial_segments = 12
					leaves.rings = 6
					put(leaves,Transform3D(Basis.IDENTITY,Vector3(side*32,1.6,-32+i*8)),material("glasshouse_leaf","3c7055"),false,90.0)
			lanterns(Color("e2dcaf"))
		"harbor-light":
			var wood := material("harbor_light_weathered","656d70")
			panel(Vector2(260,260),Vector3(0,-1.8,0),material("harbor_light_sea","142c3d"))
			block(Vector3(70,.5,70),Vector3(0,-.45,0),wood)
			for side in [-1.0,1.0]:
				for i in 8:
					block(Vector3(.55,4,.55),Vector3(side*34,1.5,-31+i*9),wood)
			var tower := lathe(PackedVector2Array([Vector2(3,0),Vector2(2.2,17),Vector2(3,17.4),Vector2(3,19),Vector2(0,21)]),24)
			put(tower,Transform3D(Basis.IDENTITY,Vector3(48,-1,-43)),paint("d8d1bf"),true,220)
			halo(Vector3(48,17,-43),4,Color("f0d0a0"))
			lanterns(Color("e0b886"))
		"rooftop-dusk":
			block(Vector3(76,2,76),Vector3(0,-1.2,0),material("rooftop_dusk_deck","75645e"))
			var cube := BoxMesh.new()
			cube.size = Vector3.ONE
			var city: Array[Transform3D] = []
			for i in 64:
				var angle := TAU*float(i)/64.0
				var high := 12.0+float((i*17)%29)
				var at := Vector3(cos(angle)*(65+(i%4)*8),high*.5-8,sin(angle)*(65+(i%4)*8))
				city.append(Transform3D(Basis.IDENTITY.scaled(Vector3(4+(i%3)*2,high,5)),at))
			scatter(cube,city,material("rooftop_dusk_city","434559"),[],false,220)
			lanterns(Color("e6b58e"))
		"observatory":
			panel(Vector2(180,180),Vector3(0,-.55,0),paint("3a4d61"))
			var dome := lathe(PackedVector2Array([Vector2(7,0),Vector2(7,7),Vector2(6.4,10),Vector2(4,13),Vector2(0,14.5)]),32)
			put(dome,Transform3D(Basis.IDENTITY,Vector3(-44,0,-42)),paint("9daebd",.4,.4),true,200)
			pillars(paint("64778c"),2,.18)
			# The stars are in its sky (observatory.gd).
		"heritage-rink":
			var walls := material("heritage_rink_house","886a58")
			var snow := material("heritage_rink_snow","d9e1eb")
			panel(Vector2(200,200),Vector3(0,-.22,0),snow)
			var gable := extrude(PackedVector2Array([Vector2(-5,0),Vector2(0,4),Vector2(5,0)]),9)
			for side in [-1.0,1.0]:
				for i in 5:
					var at := Vector3(side*44,0,-30+i*15)
					block(Vector3(9,6,8),at+Vector3(0,3,0),walls)
					put(gable,Transform3D(Basis.IDENTITY,at+Vector3(0,6,0)),snow,true,160)
					block(Vector3(.15,1.4,1.2),at+Vector3(-side*4.6,3,0),paint("eccb96",.7,0,.3))
			snowfall(180,Vector3(.2,0,.08),.025,12)
			lanterns(Color("f2c48c"))
		"nationals-hall":
			var shell := material("nationals_hall_dressing","1a2c48")
			pillars(shell,13,.4)
			arches(shell,7)
			var led := material("nationals_hall_led","7da8cc")
			for side in [-1.0,1.0]:
				block(Vector3(.3,1.4,66),Vector3(side*34,6,0),led)
				block(Vector3(.6,12,68),Vector3(side*38,6,0),shell)
			for z in [-34.0,34.0]:
				block(Vector3(18,5,.3),Vector3(0,10,z),led)
			lanterns(Color("d9e8ff"))

func animate(_dt: float) -> void:
	# The shaders move on their own TIME. These are their knobs for holding still (LED boards, banners and
	# beams: calm; glass: shimmer); a shader without one ignores it. Never touches the skating or its timing.
	for mat in stilled:
		mat.set_shader_parameter("calm",flash_policy)
		mat.set_shader_parameter("shimmer",flash_policy)
