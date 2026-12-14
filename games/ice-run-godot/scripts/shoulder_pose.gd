extends RefCounted
## Artist-tuned shoulder carriage, not measured scapular biomechanics.
## Chest coordinates: x across, y up, z forward. Output: lift/forward in metres.

static func offset(upper: Vector3, reach: Vector3) -> Vector2:
	if not upper.is_finite() or not reach.is_finite() or upper.length_squared() < .000001 or reach.length_squared() < .000001:
		return Vector2.ZERO
	upper = upper.normalized()
	reach = reach.normalized()
	var lift := .024*smoothstep(-.3,.9,upper.y)
	var forward := .018*smoothstep(.1,.8,reach.z)*(1.0-smoothstep(.3,.9,absf(upper.x)))
	forward -= .008*smoothstep(.15,.8,-reach.z)
	return Vector2(lift,forward)

static func settle(previous: Vector2, target: Vector2, dt: float) -> Vector2:
	if not previous.is_finite(): previous = Vector2.ZERO
	if not target.is_finite(): target = Vector2.ZERO
	if not is_finite(dt): return previous
	return previous.lerp(target,1.0-exp(-14.0*clampf(dt,0.0,.1)))
