extends "res://fx/venues/national_base.gd"
# The Winter Palace: a sky just after sunset, lit rooms behind tall windows, candles along the boards and
# the two fountains at the far end, frozen as they fell.

var flickering: Array[ShaderMaterial] = []

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "winter-palace"

func build(stones: Array) -> void:
	super(stones)
	var sky_look := venue_shader("winter_palace_glow",{"kind":2})
	if sky_look != null:
		dome(sky_look)
	windows()
	candles()
	fountains()

# In the two side walls, facing the ice. The instance colour: r rounds the head, g brightness, b its own seed.
func windows() -> void:
	var look := venue_shader("winter_palace_glow",{"kind":0})
	if look == null:
		return
	flickering.append(look)
	var pane := QuadMesh.new()
	pane.size = Vector2.ONE
	var places: Array[Transform3D] = []
	var cards: Array[Color] = []
	for side in [-1.0,1.0]:
		for i in 11:
			places.append(facing_quad(Vector3(side*34.95,3.3,-30.0+i*6.0),-side*PI*.5,1.6,3.6))
			cards.append(Color(1.0,rng.randf_range(.72,1.12),rng.randf(),1.0))
	scatter(pane,places,look,cards,true,200.0)

func candles() -> void:
	var post := CylinderMesh.new()
	post.top_radius = .03
	post.bottom_radius = .06
	post.height = 1.3
	post.radial_segments = 6
	var posts: Array[Transform3D] = []
	var flames: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		for i in 7:
			var at := Vector3(side*29.6,0,-24.0+i*8.0)
			posts.append(Transform3D(Basis.IDENTITY,at+Vector3(0,.65,0)))
			flames.append(Transform3D(Basis.from_scale(Vector3(.12,.28,.12)),at+Vector3(0,1.3,0)))
	scatter(post,posts,paint("3b322c",.45,.6),[],true,90.0)
	var fire := venue_shader("winter_palace_glow",{"kind":1})
	if fire != null:
		flickering.append(fire)
		scatter(lathe(PackedVector2Array([Vector2(0,0),Vector2(.42,.22),Vector2(.3,.52),Vector2(0,1)]),8),flames,fire,[],true,120.0)

# Basin, stem and the falling arcs: two fountains, three draws.
func fountains() -> void:
	var ice_look := venue_shader("winter_palace_ice")
	if ice_look == null:
		return
	var basin := lathe(PackedVector2Array([Vector2(1.7,0),Vector2(2.0,.45),Vector2(2.1,.6),Vector2(1.85,.62),Vector2(1.7,.5),Vector2(0,.45)]),28)
	var stem := lathe(PackedVector2Array([Vector2(.45,.45),Vector2(.2,1.5),Vector2(.62,1.9),Vector2(.18,2.0),Vector2(.14,3.0),Vector2(.3,3.2),Vector2(0,3.55)]),18)
	var fall: Array[Vector3] = []
	for i in 9:
		var t := float(i)/8.0
		fall.append(Vector3(1.6*t,3.0+1.0*t-3.4*t*t,0))
	var arc := tube(fall,.08,7,.45)
	var basins: Array[Transform3D] = []
	var arcs: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		var at := Vector3(side*20.0,0,-33.0)
		basins.append(Transform3D(Basis.IDENTITY,at))
		for k in 8:
			arcs.append(Transform3D(Basis(Vector3.UP,TAU*float(k)/8.0),at))
	scatter(basin,basins,ice_look,[],true,160.0)
	scatter(stem,basins,ice_look,[],true,160.0)
	scatter(arc,arcs,ice_look,[],true,120.0)

func animate(dt: float) -> void:
	super(dt)
	for look in flickering:
		look.set_shader_parameter("flicker",flash_policy)
