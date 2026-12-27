extends "res://fx/venues/national_base.gd"
# The Glasshouse: low winter sun through the panes, standing in the humid air.

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "glasshouse"

func build(stones: Array) -> void:
	super(stones)
	var from: Array[Vector3] = []
	var to: Array[Vector3] = []
	var colors: Array[Color] = []
	for i in 6:
		var z: float = -26.0+i*10.0
		from.append(Vector3(-34.0,9.0,z))
		to.append(Vector3(-24.0,0.0,z-5.0))
		colors.append(Color(1.0,.9,.64,.55+.45*float(i%2)))
	rays(from,to,2.2,colors,.16)
