extends RefCounted
## A two-segment knee solve. Positions and bend directions use actor-local space.
## The ankle/contact remains the caller's; this only chooses the knee.

static func solve(root: Vector3, tip: Vector3, pole: Vector3, upper: float, lower: float, previous_bend: Vector3 = Vector3.FORWARD) -> Dictionary:
	upper = maxf(upper,.001)
	lower = maxf(lower,.001)
	var delta := tip-root
	var direction := delta.normalized() if delta.length_squared() > .00000001 else Vector3.DOWN
	var reach := clampf(delta.length(),absf(upper-lower)+.0001,upper+lower-.0001)
	var bend := pole-direction*pole.dot(direction)
	# A pole on the hip-to-ankle axis has no bend plane. Preserve the last valid
	# plane through that singularity instead of normalizing a zero vector.
	if bend.length_squared() < .000001:
		bend = previous_bend-direction*previous_bend.dot(direction)
	if bend.length_squared() < .000001:
		var axis := Vector3.RIGHT if absf(direction.x) < .7 else Vector3.FORWARD
		bend = axis-direction*axis.dot(direction)
	bend = bend.normalized()
	var along := (upper*upper-lower*lower+reach*reach)/(2.0*reach)
	var height := sqrt(maxf(0.0,upper*upper-along*along))
	return {"knee":root+direction*along+bend*height,"bend":bend}
