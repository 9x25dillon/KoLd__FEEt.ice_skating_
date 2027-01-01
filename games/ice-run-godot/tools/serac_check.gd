extends SceneTree
# The drawn slope against the track it stands for: it faces up, lies under the line, and reaches the corridor's edges.
const SeracTrack = preload("res://scripts/serac_track.gd")
func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var track = SeracTrack.new()
	var data: Array = track.mesh().surface_get_arrays(0)
	var at: PackedVector3Array = data[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array = data[Mesh.ARRAY_NORMAL]
	var up := 0
	var lit := 0
	for i in range(0,at.size(),3):
		# Godot's front face is the clockwise one, so this points up when the slope is seen from above.
		if (at[i+2]-at[i]).cross(at[i+1]-at[i]).y > 0.0: up += 1
		if normals[i].y > .9: lit += 1
	var last: Dictionary = track.lut[-1]
	var poles: Array = track.edge_places()
	# An outdoor rink has no roof or stands, whatever is started on it, and is dressed again after the race.
	var arena = load("res://scripts/arena.gd").new()
	root.add_child(arena)
	await process_frame
	arena.apply_venue({"id":"outdoor-night","outdoor":true,"lighting":"night"})
	arena.set_course("free",{})
	var outdoors: bool = not arena.roof.visible and not arena.hall.visible and arena.venue_id == "outdoor-night"
	arena.set_course("serac",{})
	var racing: bool = arena.serac_slope.visible and not arena.ice_sheet.visible
	arena.set_course("free",{})
	var back: bool = not arena.serac_slope.visible and arena.ice_sheet.visible and arena.venue_id == ""
	print("RESULT ",JSON.stringify({"triangles":at.size()/3,"up":up,"lit":lit,"drop":track.point(last.x,last.y).y,"trackDrop":last.z,
		"startWidth":poles[0].distance_to(poles[1]),"corridor":float(track.lut[0].widthLeft)+float(track.lut[0].widthRight),"poles":poles.size(),"outdoors":outdoors,"racing":racing,"back":back,"past":track.point(float(last.x)+3.0,last.y).x-track.point(last.x,last.y).x}))
	quit()
