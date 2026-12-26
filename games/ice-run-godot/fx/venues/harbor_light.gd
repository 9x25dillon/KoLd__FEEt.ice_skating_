extends "res://fx/venues/national_base.gd"
# Harbor Light: the lighthouse sweeps its two beams over the dock, pennants stream from the posts and the
# lanterns swing in the sea wind.

var beams: Array[MeshInstance3D] = []

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "harbor-light"

func build(stones: Array) -> void:
	super(stones)
	lighthouse()
	pennants()
	swinging_lanterns()

# The lamp at the head of the tower national_base.gd builds. UV.y of the cone runs out in metres.
func lighthouse() -> void:
	var look := venue_shader("harbor_light_beam",{"reach":90.0,"strength":.2})
	if look == null:
		return
	var cone := lathe(PackedVector2Array([Vector2(.6,0),Vector2(7.0,90.0)]),24)
	for k in 2:
		var beam := put(cone,Transform3D(beam_basis(2.4+PI*k),Vector3(48,17,-43)),look,true)
		beam.extra_cull_margin = 90.0
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		beams.append(beam)

# The cone's +y laid flat, then turned to the lamp's heading.
func beam_basis(yaw: float) -> Basis:
	return Basis(Vector3.UP,yaw)*Basis(Vector3(0,0,1),-PI*.5)

func pennants() -> void:
	var look := venue_shader("harbor_light_wind",{"kind":0,"amount":.18,"pace":3.8})
	if look == null:
		return
	var places: Array[Transform3D] = []
	var colors: Array[Color] = []
	var flags: Array[Color] = [Color("c8584a"),Color("e9ddc1"),Color("3c6c88")]
	for side in [-1.0,1.0]:
		for i in 8:
			places.append(Transform3D(Basis.IDENTITY,Vector3(side*34.0,3.55,-31.0+i*9.0)))
			colors.append(flags[(i+int(side+1.0))%3])
	scatter(pennant(1.5,.55),places,look,colors,true,120.0)

func swinging_lanterns() -> void:
	var look := venue_shader("harbor_light_wind",{"kind":1,"amount":.14,"pace":1.7,"glow":1.3,"rough":.4})
	if look == null:
		return
	var places: Array[Transform3D] = []
	var colors: Array[Color] = []
	for side in [-1.0,1.0]:
		for i in 8:
			places.append(Transform3D(Basis.IDENTITY,Vector3(side*33.55,2.9,-31.0+i*9.0)))
			colors.append(Color("f2c386"))
	scatter(lantern_mesh(),places,look,colors,true,90.0)

func animate(dt: float) -> void:
	super(dt)
	if flash_policy <= 0.0:
		return   # the lamp holds still for a player who turned flashing lights off
	for k in beams.size():
		beams[k].basis = beam_basis(2.4+clock*.22+PI*k)
