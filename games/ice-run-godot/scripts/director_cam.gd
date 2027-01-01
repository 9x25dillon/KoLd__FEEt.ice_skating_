extends RefCounted
# FIFA-style sports broadcast camera director (presentation only; never modifies solver state).
# Replaces rigid exponential position lerp + instant look_at() snap with critically-damped
# 2nd-order springs, velocity lead, dynamic speed FOV warp, jump-load anticipation dip,
# spin hero orbit, subtle deep-carve horizon bank, and landing/fall camera trauma punch.
const SimSpace = preload("res://scripts/sim_space.gd")
const Shot = preload("res://scripts/shot.gd")

var cam_pos := Vector3(7.0, 4.0, -11.0)
var cam_vel := Vector3.ZERO
var look_pos := Vector3(0.0, 0.8, -18.0)
var look_vel := Vector3.ZERO
var fov_now := 44.0
var fov_vel := 0.0
var bank_rad := 0.0
var bank_vel := 0.0
var spin_orbit := 0.0
var trauma := 0.0
var punch_y := 0.0
var punch_vel := 0.0
var hero_timer := 0.0
var celebrate_fx := 0.0
var impact_fx := 0.0
var shake_clock := 0.0
var speed_norm := 0.0
var initialized := false
var intro_timer := 0.0
var bow := false # the bow after a show: main.gd sets it each frame
var bow_on := false
var bow_angle := 0.0
var intro_duration := 2.6
var intro_start := Vector3(0.0, 11.4, 14.5)
var intro_mid := Vector3(5.5, 5.2, 6.0)

# Analytical critically-damped 2nd-order spring step (zero overshoot, zero velocity kink).
static func spring_f(x: float, v: float, target: float, omega: float, dt: float) -> Vector2:
	var diff := x - target
	var decay := exp(-omega * dt)
	var next_x := target + (diff + (v + omega * diff) * dt) * decay
	var next_v := (v - (v + omega * diff) * omega * dt) * decay
	return Vector2(next_x, next_v)

static func spring_v3(x: Vector3, v: Vector3, target: Vector3, omega: float, dt: float) -> Array:
	var diff := x - target
	var decay := exp(-omega * dt)
	var next_x := target + (diff + (v + diff * omega) * dt) * decay
	var next_v := (v - (v + diff * omega) * (omega * dt)) * decay
	return [next_x, next_v]

# Rounded-square rink SDF (matching arena.gd & ice.gdshader: corner centers ±19, corner radius 9).
static func rink_boundary_sdf(xz: Vector2) -> float:
	var q := Vector2(absf(xz.x) - 19.0, absf(xz.y) - 19.0)
	return Vector2(maxf(q.x, 0.0), maxf(q.y, 0.0)).length() + minf(maxf(q.x, q.y), 0.0)

# Keeps tracking cameras cleanly inside rink glass/boards by pulling inward along the
# rounded-square boundary normal & lifting slightly whenever a corner carve pushes outside glass.
static func keep_inside_boards(desired: Vector3, _focus: Vector3) -> Vector3:
	if SimSpace.serac_track() != null:
		return desired
	var xz := Vector2(desired.x, desired.z)
	var sdf := rink_boundary_sdf(xz)
	if sdf <= 7.85:
		return desired
	var excess := sdf - 7.85
	# Analytical outward normal of the rounded-square rink SDF (half-extents 19, radius 9).
	var q := Vector2(absf(xz.x) - 19.0, absf(xz.y) - 19.0)
	var out_n: Vector2
	if q.x > 0.0 or q.y > 0.0:
		out_n = Vector2(maxf(q.x, 0.0) * signf(xz.x), maxf(q.y, 0.0) * signf(xz.y)).normalized()
	elif q.x > q.y:
		out_n = Vector2(signf(xz.x), 0.0)
	else:
		out_n = Vector2(0.0, signf(xz.y))
	return Vector3(
		desired.x - out_n.x * excess,
		desired.y + clampf(excess * 0.24, 0.0, 1.15),
		desired.z - out_n.y * excess,
	)

const BOW_AWAY := 5.0
const BOW_INSIDE := 7.4 # metres out on the boundary sdf: clear of the boards at 9

# Where to stand for a bow: in front and a little to one side, or the nearest angle round the skater
# with room for the whole body when the boards are close. `first` is the angle already in use.
static func bow_side(at: Vector3, front: Vector3, first: float) -> float:
	for k in 13:
		for turn in ([first] if k == 0 else [first + k * 0.26, first - k * 0.26]):
			var p: Vector3 = at + front.rotated(Vector3.UP, turn) * BOW_AWAY
			if rink_boundary_sdf(Vector2(p.x, p.z)) <= BOW_INSIDE:
				return turn
	return first

func reset(pos: Vector3, look: Vector3, fov: float) -> void:
	cam_pos = pos
	cam_vel = Vector3.ZERO
	look_pos = look
	look_vel = Vector3.ZERO
	fov_now = fov
	fov_vel = 0.0
	bank_rad = 0.0
	bank_vel = 0.0
	spin_orbit = 0.0
	trauma = 0.0
	punch_y = 0.0
	punch_vel = 0.0
	hero_timer = 0.0
	celebrate_fx = 0.0
	impact_fx = 0.0
	intro_timer = 0.0
	initialized = true

# Launches a 2.6 s broadcast crane swoop from the center-hung Jumbotron down to the skater.
func start_intro(skater_pos: Vector3, follow_dir: Vector3) -> void:
	var fwd := follow_dir.normalized() if follow_dir.length_squared() > 0.01 else Vector3(1.0, 0.0, 0.0)
	var side := fwd.cross(Vector3.UP).normalized()
	intro_start = skater_pos + side * 9.5 - fwd * 13.5 + Vector3(0.0, 10.6, 0.0)
	intro_mid = skater_pos + side * 4.8 - fwd * 7.5 + Vector3(0.0, 3.8, 0.0)
	intro_timer = intro_duration
	cam_pos = intro_start
	cam_vel = Vector3.ZERO
	look_pos = skater_pos + Vector3(0.0, 1.8, 0.0)
	look_vel = Vector3.ZERO
	fov_now = 52.0
	fov_vel = 0.0
	initialized = true

func skip_intro() -> void:
	if intro_timer > 0.0:
		intro_timer = 0.0

func trigger_takeoff() -> void:
	# Coiled spring release upward + crisp FOV pop.
	punch_vel = maxf(punch_vel, 1.35)
	fov_vel += 14.0

func trigger_landing(clean: bool, strength: float = 1.0) -> void:
	var k := clampf(strength, 0.4, 1.4)
	if clean:
		# Crisp grounded camera thump + brief hero pullback + golden celebration rim.
		punch_vel = minf(punch_vel, -1.65 * k)
		trauma = maxf(trauma, 0.18 * k)
		hero_timer = maxf(hero_timer, 0.85)
		celebrate_fx = maxf(celebrate_fx, 0.95)
	else:
		# Heavy fall impact shake + trauma border.
		punch_vel = minf(punch_vel, -2.4 * k)
		trauma = maxf(trauma, 0.72 * k)
		impact_fx = maxf(impact_fx, 0.95)

func trigger_element_cheer(intensity: float = 0.55) -> void:
	celebrate_fx = maxf(celebrate_fx, clampf(intensity, 0.25, 0.85))

func trigger_fall() -> void:
	trauma = maxf(trauma, 0.65)
	impact_fx = maxf(impact_fx, 0.85)

# Updates `camera` in place and returns the post-FX uniform values for broadcast.gd.
func step(
	camera: Camera3D,
	skater_pos: Vector3,
	state: Dictionary,
	follow_dir: Vector3,
	shot: Dictionary,
	camera_mode: int,
	podium_visible: bool,
	overlay_visible: bool,
	presentation_clock: float,
	dt: float,
) -> Dictionary:
	var clamped_dt := clampf(dt, 0.001, 0.05)
	shake_clock += clamped_dt
	trauma = maxf(0.0, trauma - clamped_dt * 1.9)
	hero_timer = maxf(0.0, hero_timer - clamped_dt)
	celebrate_fx = maxf(0.0, celebrate_fx - clamped_dt * 1.35)
	impact_fx = maxf(0.0, impact_fx - clamped_dt * 2.1)

	# Vertical impact punch spring returning smoothly to 0.
	var pv := spring_f(punch_y, punch_vel, 0.0, 14.0, clamped_dt)
	punch_y = clampf(pv.x, -0.24, 0.22)
	punch_vel = pv.y

	var vel_v := SimSpace.direction(float(state.vel.x), float(state.vel.y))
	var speed := vel_v.length()
	var jump_dict = state.get("jump")
	var jump_phase := int(jump_dict.get("phase", 0)) if jump_dict is Dictionary else 0
	var jump_z := maxf(0.0, float(jump_dict.get("z", 0.0))) if jump_dict is Dictionary else 0.0
	var lean := float(state.get("lean", 0.0))
	var yaw_rate := absf(float(state.get("yawRate", 0.0)))
	var fallen := bool(state.get("fallen", false))
	var spinning := yaw_rate > 5.5 and jump_phase != 2 and not fallen and not overlay_visible and not podium_visible

	speed_norm = clampf((speed - 5.6) / 4.2, 0.0, 1.0) if (not overlay_visible and not podium_visible and not fallen) else 0.0

	# Graceful broadcast orbit during sustained spins.
	if spinning and camera_mode == 0:
		spin_orbit += clamped_dt * 0.52 * (1.0 if float(state.get("yawRate", 0.0)) >= 0.0 else -1.0)
	else:
		spin_orbit = lerpf(spin_orbit, 0.0, 1.0 - exp(-clamped_dt * 2.4))

	var focus := skater_pos + Vector3(0.0, float(shot.aim), 0.0)
	var cam_dir := follow_dir.rotated(Vector3.UP, spin_orbit) if absf(spin_orbit) > 0.001 else follow_dir
	var side_vec := cam_dir.cross(Vector3.UP).normalized() if cam_dir.length_squared() > 0.001 else Vector3.RIGHT

	# Dynamic tracking framing with FIFA velocity lead, jump-load anticipation, and hero landing sweep.
	var away := float(shot.away)
	var height := float(shot.height)
	var fov := 42.5 + speed_norm * 8.5

	if camera_mode == 0 and not podium_visible and not overlay_visible:
		if jump_phase == 1:
			# Coiled anticipation dip while loading knee for takeoff.
			height -= 0.20
			away -= 0.35
			fov -= 3.2
		elif jump_phase == 2:
			# Dramatic airborne framing against arena rafters & Jumbotron, tracking real jump height.
			height += 0.12 + jump_z * 0.22
			away += jump_z * 0.52
			fov += 2.4 + clampf(jump_z * 2.2, 0.0, 2.8)
		elif spinning:
			# Pull in slightly for heroic spin showcase.
			away -= 0.75
			height -= 0.05
			fov -= 2.5
		if hero_timer > 0.0:
			var h := sin(clampf(hero_timer / 0.85, 0.0, 1.0) * PI)
			away += 0.45 * h
			fov -= 2.0 * h

	var desired := focus - cam_dir * away + Vector3(0.0, height, 0.0) + side_vec * (away * 0.245)
	var lead_dist := float(shot.lead) * (1.0 + speed * 0.18)
	var air_look_y := (0.08 + jump_z * 0.62) if jump_phase == 2 else 0.0
	var look := focus + follow_dir * lead_dist + Vector3(0.0, air_look_y, 0.0)

	var pos_omega := 6.2
	var look_omega := 9.5
	var target_bank := 0.0

	if camera_mode == 0 and not podium_visible and not overlay_visible:
		# Subtle horizon bank into deep carves (max ~3.6 deg), zeroed on falls or standstill.
		var carve_bank := clampf(lean * 0.105 * clampf(speed / 5.0, 0.0, 1.0), -0.063, 0.063)
		target_bank = 0.0 if fallen else carve_bank
		desired = keep_inside_boards(desired, focus)
	elif camera_mode == 1:
		desired = Vector3(clampf(focus.x * 0.45, -18.0, 18.0), 7.8, 31.5)
		fov = clampf(160.0 / maxf(1.0, desired.distance_to(focus)) * 10.0, 28.0, 48.0)
		pos_omega = 5.0
		look_omega = 8.0
	elif camera_mode == 2:
		desired = Vector3(39.0, 44.0, 43.0)
		look = Vector3.ZERO
		fov = 58.0
		pos_omega = 5.0
		look_omega = 7.0
	elif camera_mode == 3:
		desired = keep_inside_boards(focus - follow_dir * 3.4 + side_vec * 1.75 + Vector3(0.0, -0.22, 0.0), focus)
		look = focus + Vector3(0.0, -0.26, 0.0)
		fov = 45.0 + speed_norm * 5.0
		pos_omega = 8.0
		look_omega = 12.0

	if bow and camera_mode == 0 and not podium_visible and not overlay_visible:
		var facing := SimSpace.direction(float(state.heading.x), float(state.heading.y))
		bow_angle = bow_side(skater_pos, facing, bow_angle if bow_on else 0.3)
		desired = skater_pos + facing.rotated(Vector3.UP, bow_angle) * BOW_AWAY + Vector3(0.0, 1.25, 0.0)
		look = skater_pos + Vector3(0.0, 0.98, 0.0) # a raised hand stays under the title plate
		fov = 36.0
		target_bank = 0.0
		if not bow_on:
			reset(desired, look, fov) # a cut: easing round would pass through the skater
		bow_on = true
	else:
		bow_on = false

	if podium_visible:
		var dolly_z := 6.35 + sin(presentation_clock * 0.18) * 0.25
		desired = Vector3(sin(presentation_clock * 0.12) * 1.15, 1.46 + cos(presentation_clock * 0.16) * 0.05, dolly_z)
		look = Vector3(0.0, 1.15, 0.0)
		fov = 33.5 + sin(presentation_clock * 0.14) * 0.8
		pos_omega = 4.2
		look_omega = 6.0
		target_bank = 0.0
	elif overlay_visible:
		var a := 0.38 + sin(presentation_clock * 0.09) * 0.22
		var front := SimSpace.direction(float(state.heading.x), float(state.heading.y))
		var showcase := front.rotated(Vector3.UP, a)
		desired = skater_pos + showcase * 4.2 + Vector3(0.0, 1.35, 0.0)
		look = skater_pos + Vector3(0.0, 1.1, 0.0) - showcase.cross(Vector3.UP) * 0.85
		fov = 38.0
		pos_omega = 4.5
		look_omega = 6.5
		target_bank = 0.0

	if not initialized:
		reset(desired, look, fov)
	elif intro_timer > 0.0 and camera_mode == 0 and not overlay_visible and not podium_visible:
		intro_timer = maxf(0.0, intro_timer - clamped_dt)
		var raw_t := 1.0 - clampf(intro_timer / intro_duration, 0.0, 1.0)
		var u := raw_t * raw_t * (3.0 - 2.0 * raw_t)
		var inv := 1.0 - u
		# Quadratic Bezier swoop from high stadium rafters cleanly into behind-the-blade tracking.
		cam_pos = inv * inv * intro_start + 2.0 * inv * u * intro_mid + u * u * desired
		cam_vel = Vector3.ZERO
		look_pos = (skater_pos + Vector3(0.0, 1.9, 0.0)).lerp(look, u)
		look_vel = Vector3.ZERO
		fov_now = lerpf(52.0, fov, u)
		fov_vel = 0.0
		bank_rad = sin(u * PI) * 0.032
		bank_vel = 0.0
	else:
		var next_cam := spring_v3(cam_pos, cam_vel, desired, pos_omega, clamped_dt)
		cam_pos = next_cam[0]
		cam_vel = next_cam[1]
		var next_look := spring_v3(look_pos, look_vel, look, look_omega, clamped_dt)
		look_pos = next_look[0]
		look_vel = next_look[1]
		var next_fov := spring_f(fov_now, fov_vel, fov, 5.2, clamped_dt)
		fov_now = clampf(next_fov.x, 24.0, 68.0)
		fov_vel = next_fov.y
		var next_bank := spring_f(bank_rad, bank_vel, target_bank, 5.5, clamped_dt)
		bank_rad = next_bank.x
		bank_vel = next_bank.y

	# Procedural micro-trauma shake (quadratic decay feels crisp, never floaty).
	var shake_amp := trauma * trauma
	var shake_off := Vector3.ZERO
	var shake_roll := 0.0
	if shake_amp > 0.001 and not overlay_visible and not podium_visible:
		shake_off = Vector3(
			sin(shake_clock * 43.0) * 0.08,
			cos(shake_clock * 51.0 + 1.1) * 0.09,
			sin(shake_clock * 37.0 + 2.3) * 0.06,
		) * shake_amp
		shake_roll = sin(shake_clock * 47.0 + 0.5) * 0.028 * shake_amp

	camera.position = cam_pos + Vector3(0.0, punch_y, 0.0) + shake_off
	camera.fov = fov_now
	camera.look_at(look_pos + Vector3(0.0, punch_y * 0.35, 0.0), Vector3.UP)
	var roll := bank_rad + shake_roll
	if absf(roll) > 0.0002:
		camera.rotate_object_local(Vector3.FORWARD, roll)

	return {
		"speed_norm": speed_norm,
		"celebrate": celebrate_fx,
		"impact": impact_fx,
		"vignette": 0.16 if (overlay_visible or podium_visible) else (0.26 + speed_norm * 0.12),
	}
