extends RefCounted
## Artist-tuned shoulder carriage, not measured scapular biomechanics.
## Chest coordinates: x across, y up, z forward. Output: lift/forward in metres.

## side: +1 for the chest-right arm, -1 for the chest-left arm; 0 infers it from the upper arm.
static func offset(upper: Vector3, reach: Vector3, side: float = 0.0) -> Vector2:
	if not upper.is_finite() or not reach.is_finite() or upper.length_squared() < .000001 or reach.length_squared() < .000001:
		return Vector2.ZERO
	upper = upper.normalized()
	reach = reach.normalized()
	if side == 0.0:
		side = 1.0 if upper.x >= 0.0 else -1.0
	# Calm arms settle a little low, an arm overhead pulls the girdle up.
	var lift := lerpf(-.010,.034,smoothstep(-.6,.95,upper.y))
	# Hand ahead of the chest, or an arm wrapped across it, rolls the shoulder forward.
	var crossing := smoothstep(.25,.8,-reach.x*side)*(1.0-smoothstep(.4,.9,upper.y))
	var forward := .018*smoothstep(.1,.8,reach.z)*(1.0-smoothstep(.3,.9,absf(upper.x)))
	forward = maxf(forward,.025*crossing)
	# Arms drawn back open the chest and retract the shoulder.
	forward -= .018*smoothstep(.15,.8,-reach.z)
	lift += .005*crossing
	return Vector2(lift,forward)

static func settle(previous: Vector2, target: Vector2, dt: float) -> Vector2:
	if not previous.is_finite(): previous = Vector2.ZERO
	if not target.is_finite(): target = Vector2.ZERO
	if not is_finite(dt): return previous
	return previous.lerp(target,1.0-exp(-14.0*clampf(dt,0.0,.1)))
