extends "res://fx/venues/national_base.gd"
# Rooftop at Dusk: the evening goes on while she skates, and paper lanterns sway along the deck.

var sky_look: ShaderMaterial

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "rooftop-dusk"

func build(stones: Array) -> void:
	super(stones)
	sky_look = venue_shader("rooftop_dusk_sky",{"evening":0.0})
	if sky_look != null:
		dome(sky_look)
	lantern_line()

func lantern_line() -> void:
	var paper := venue_shader("heritage_rink_cloth",{"hang":2,"color_a":Color(.96,.58,.3),"color_b":Color(.96,.58,.3),"stripes":0.0,"reach":.12,"pace":1.3,"glow":1.2})
	var pole := CylinderMesh.new()
	pole.top_radius = .035
	pole.bottom_radius = .06
	pole.height = 3.0
	pole.radial_segments = 6
	var poles: Array[Transform3D] = []
	var hung: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		for i in 7:
			var at := Vector3(side*30.6,0,-24.0+i*8.0)
			poles.append(Transform3D(Basis.IDENTITY,at+Vector3(0,1.5,0)))
			hung.append(Transform3D(Basis.IDENTITY,at+Vector3(-side*.25,3.0,0)))
	scatter(pole,poles,paint("4a3a33",.7),[],true,90.0)
	if paper != null:
		scatter(lantern_mesh(),hung,paper,[],true,120.0)

# Sunset to night over five minutes of skating.
func animate(dt: float) -> void:
	super(dt)
	if sky_look != null:
		sky_look.set_shader_parameter("evening",clampf(clock/300.0,0.0,1.0))
