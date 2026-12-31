extends RefCounted
# Ice Lab's plan view has +y to the left of +x, anticlockwise positive; Godot's
# ground plane has +z to the right of +x. Every sim position and direction
# reaches the world through here, so left stays left: a left blade under the
# left leg, a left stick curving left on screen, and rotation.y follows the
# sim's anticlockwise angles. The sheet's centre is at sim y = 18.
const RINK_CENTRE_Y := 18.0
const SERAC_META := "edgework_serac_track"
const SeracTrack = preload("res://scripts/serac_track.gd")

static func set_serac(active: bool, track = null) -> void:
	var tree := Engine.get_main_loop()
	if tree == null:
		return
	if active:
		var chosen = track
		if chosen == null and tree.has_meta(SERAC_META):
			chosen = tree.get_meta(SERAC_META)
		if chosen == null:
			chosen = SeracTrack.new()
		tree.set_meta(SERAC_META,chosen)
	else:
		tree.set_meta(SERAC_META,null)

static func serac_track():
	var tree := Engine.get_main_loop()
	if tree == null or not tree.has_meta(SERAC_META):
		return null
	return tree.get_meta(SERAC_META)

static func point(x, y, height := 0.0) -> Vector3:
	var track = serac_track()
	if track != null:
		return track.point(float(x),float(y),float(height))
	return Vector3(float(x),height,RINK_CENTRE_Y-float(y))

static func direction(x, y) -> Vector3:
	var track = serac_track()
	if track != null:
		return track.direction(float(x),float(y))
	return Vector3(float(x),0,-float(y))

# The rotation.y that points an actor's -Z along a sim direction.
static func yaw(x, y) -> float:
	var track = serac_track()
	if track != null:
		return track.yaw(float(x),float(y))
	return atan2(-float(x),float(y))
