extends "res://fx/venues/national_base.gd"
# Heritage Rink: striped awnings on the timber houses, pennants on poles round the sheet and paper lanterns
# between them, all in the same light wind, with the snow lying on the cloth.

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "heritage-rink"

func build(stones: Array) -> void:
	super(stones)
	awnings()
	poles()

# Over the doors of the houses national_base.gd stands at x = +/-44.
func awnings() -> void:
	var cloth := venue_shader("heritage_rink_cloth",{"hang":0,"color_a":Color(.7,.17,.14),"color_b":Color(.95,.9,.79),"stripes":7.0,"reach":.08,"snow":.75})
	if cloth == null:
		return
	var places: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		for i in 5:
			places.append(Transform3D(Basis(Vector3.UP,-side*PI*.5),Vector3(side*39.45,2.9,-30.0+i*15.0)))
	scatter(awning(5.0,.75,1.3),places,cloth,[],true,140.0)

func poles() -> void:
	var pole := CylinderMesh.new()
	pole.top_radius = .04
	pole.bottom_radius = .07
	pole.height = 3.6
	pole.radial_segments = 6
	var stands: Array[Transform3D] = []
	var flags: Array[Transform3D] = []
	var lamps: Array[Transform3D] = []
	for side in [-1.0,1.0]:
		for i in 7:
			var at := Vector3(side*30.8,0,-26.0+i*8.6)
			stands.append(Transform3D(Basis.IDENTITY,at+Vector3(0,1.8,0)))
			flags.append(Transform3D(Basis.IDENTITY,at+Vector3(0,3.55,0)))
			if i < 6:
				lamps.append(Transform3D(Basis.IDENTITY,at+Vector3(0,3.0,4.3)))
	scatter(pole,stands,paint("5b4336",.8),[],true,110.0)
	var flag := venue_shader("heritage_rink_cloth",{"hang":1,"color_a":Color(.16,.3,.55),"color_b":Color(.95,.82,.4),"stripes":3.0,"reach":.16,"waves":3.2,"pace":2.2})
	if flag != null:
		scatter(pennant(1.3,.5),flags,flag,[],true,120.0)
	var paper := venue_shader("heritage_rink_cloth",{"hang":2,"color_a":Color(.97,.68,.36),"color_b":Color(.97,.68,.36),"stripes":0.0,"reach":.1,"pace":1.2,"glow":1.1})
	if paper != null:
		scatter(lantern_mesh(),lamps,paper,[],true,110.0)
