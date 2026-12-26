extends "res://fx/venues/national_base.gd"
# Nationals Hall: eight moving heads in the roof sweep slow shafts of blue, silver and gold, which are gone
# before they reach the skaters.

var beams: MultiMeshInstance3D
var lamps: Array[Vector3] = []

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "nationals-hall"

# The one national room with a full house: it keeps the arena's stands.
func hides() -> Array:
	return ["roof"]

func build(stones: Array) -> void:
	super(stones)
	var look := venue_shader("nationals_hall_beam",{"throw_length":16.0,"power":.3})
	if look == null:
		return
	var cone := lathe(PackedVector2Array([Vector2(1.9,-16.0),Vector2(.14,0.0)]),16)
	var places: Array[Transform3D] = []
	var colors: Array[Color] = []
	var gels: Array[Color] = [Color(.45,.62,1.0),Color(.86,.9,1.0),Color(1.0,.82,.5),Color(.86,.9,1.0)]
	for side in [-1.0,1.0]:
		for i in 4:
			lamps.append(Vector3(side*24.0,17.0,-24.0+i*16.0))
			places.append(Transform3D(aim(lamps.size()-1,0.0,0.0),lamps[lamps.size()-1]))
			colors.append(gels[i])
	beams = scatter(cone,places,look,colors,true)
	beams.extra_cull_margin = 16.0

# Each head leans in over the sheet; `sway` and `nod` are what the console adds as it moves.
func aim(i: int, sway: float, nod: float) -> Basis:
	var side := 1.0 if lamps[i].x > 0.0 else -1.0
	return Basis(Vector3(0,0,1),-side*.36+sway)*Basis(Vector3(1,0,0),nod)

func animate(dt: float) -> void:
	super(dt)
	if beams == null or flash_policy <= 0.0:
		return
	for i in lamps.size():
		var sway := sin(clock*.35+float(i)*1.7)*.26
		var nod := cos(clock*.27+float(i)*2.3)*.18
		beams.multimesh.set_instance_transform(i,Transform3D(aim(i,sway,nod),lamps[i]))
