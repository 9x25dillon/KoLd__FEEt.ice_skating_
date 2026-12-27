extends "res://fx/venues/national_base.gd"
# The Observatory: two depths of stars, the galactic band and the moon, with a meteor now and then. The sky
# follows the camera, so the stars never slide against the dome on the ridge.

var sky_look: ShaderMaterial
var meteor_at := -1.0
var next_meteor := 4.0

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "observatory"

func build(stones: Array) -> void:
	super(stones)
	sky_look = venue_shader("observatory_sky")
	if sky_look != null:
		dome(sky_look)

func animate(dt: float) -> void:
	super(dt)
	if sky_look == null:
		return
	sky_look.set_shader_parameter("twinkle",flash_policy)
	if flash_policy <= 0.0:
		meteor_at = -1.0
		sky_look.set_shader_parameter("meteor_glow",0.0)
	elif meteor_at < 0.0:
		next_meteor -= dt
		if next_meteor <= 0.0:
			meteor_at = 0.0
			var round_about := rng.randf_range(0.0,TAU)
			var head := Vector3(cos(round_about),rng.randf_range(.45,.8),sin(round_about)).normalized()
			var drift := Vector3(rng.randf_range(-.4,.4),rng.randf_range(-.35,-.18),rng.randf_range(-.4,.4))
			sky_look.set_shader_parameter("meteor_from",head)
			sky_look.set_shader_parameter("meteor_to",(head+drift).normalized())
	else:
		meteor_at = minf(meteor_at+dt/.9,1.0)
		sky_look.set_shader_parameter("meteor_life",meteor_at)
		sky_look.set_shader_parameter("meteor_glow",sin(meteor_at*PI))
		if meteor_at >= 1.0:
			meteor_at = -1.0
			next_meteor = rng.randf_range(7.0,16.0)
			sky_look.set_shader_parameter("meteor_glow",0.0)
