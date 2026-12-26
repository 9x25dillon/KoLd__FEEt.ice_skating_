extends RefCounted
# FIFA-style instant slow-motion broadcast replay (presentation only; never modifies solver state).
# Continuously records a ring buffer of recent presentation frames, locks highlight clips on clean
# jumps / elements (with a short post-landing check-out tail), and plays them back at 0.32x across
# three iconic TV camera angles (Takeoff Crane, Bullet-Time Apex Orbit, Ultra-Low Blade Close-Up).
const SimSpace = preload("res://scripts/sim_space.gd")

const RING_MAX := 220       # ~3.6 s at 60 Hz
const TAIL_FRAMES := 34     # ~0.55 s of landing check-out after a highlight trigger
const SLOW_RATE := 0.32
const ANGLE_NAMES := ["AUTO DIRECTOR", "TAKEOFF CRANE", "APEX ORBIT", "BLADE CLOSE-UP"]

var ring: Array = []
var highlight: Array = []
var highlight_title := ""
var highlight_detail := ""
var pending_tail := 0
var pending_title := ""
var pending_detail := ""
var ready_banner_time := 0.0

var active := false
var paused := false
var playhead := 0.0
var angle_mode := 0         # 0 = auto director cuts, 1..3 = manual locked angle
var saved_frame: Dictionary = {}
var saved_was_playing := false
var saved_overlay_visible := false
var last_applied_idx := -1
var peak_progress := 0.5
var apex_height_m := 0.0
var peak_yaw_deg_s := 0.0
var peak_speed_kmh := 0.0

func clear() -> void:
	ring.clear()
	highlight.clear()
	highlight_title = ""
	highlight_detail = ""
	pending_tail = 0
	pending_title = ""
	pending_detail = ""
	ready_banner_time = 0.0
	active = false
	paused = false
	playhead = 0.0
	last_applied_idx = -1
	peak_progress = 0.5
	apex_height_m = 0.0
	peak_yaw_deg_s = 0.0
	peak_speed_kmh = 0.0

# Scans the captured highlight clip for the athletic climax (jump apex, spin peak, or top speed)
# so Auto Director bullet-time ramping and broadcast HUD telemetry lock onto the true hero moment.
func analyze_highlight() -> void:
	peak_progress = 0.5
	apex_height_m = 0.0
	peak_yaw_deg_s = 0.0
	peak_speed_kmh = 0.0
	if highlight.is_empty():
		return
	var max_z := 0.0
	var max_z_idx := -1
	var max_yaw := 0.0
	var max_yaw_idx := -1
	var max_spd := 0.0
	var max_spd_idx := 0
	for i in highlight.size():
		var snap: Dictionary = highlight[i]
		var s = snap.get("state")
		if not (s is Dictionary):
			continue
		var j = s.get("jump")
		var z := float(j.get("z", 0.0)) if j is Dictionary else 0.0
		if z > max_z:
			max_z = z
			max_z_idx = i
		var yaw := absf(float(s.get("yawRate", 0.0)))
		if yaw > max_yaw:
			max_yaw = yaw
			max_yaw_idx = i
		var vel = s.get("vel")
		var spd := Vector2(float(vel.get("x", 0.0)), float(vel.get("y", 0.0))).length() if vel is Dictionary else 0.0
		if spd > max_spd:
			max_spd = spd
			max_spd_idx = i
	var denom := float(maxi(1, highlight.size() - 1))
	var chosen := max_z_idx if max_z >= 0.08 else (max_yaw_idx if max_yaw >= 3.5 else max_spd_idx)
	peak_progress = clampf(float(chosen) / denom, 0.08, 0.92)
	apex_height_m = max_z
	peak_yaw_deg_s = rad_to_deg(max_yaw)
	peak_speed_kmh = max_spd * 3.6

# Smooth variable slow-mo ramp around the athletic climax: 0.46x lead-in -> 0.18x apex bullet-time.
func playback_rate(progress: float) -> float:
	if angle_mode != 0:
		return SLOW_RATE
	var dist := absf(progress - peak_progress)
	var bell := 0.5 + 0.5 * cos(clampf(dist / 0.18, 0.0, 1.0) * PI)
	return lerpf(SLOW_RATE * 1.45, SLOW_RATE * 0.56, bell)

func has_clip() -> bool:
	return highlight.size() >= 18 or ring.size() >= 24

func record(frame: Dictionary, skater_pos: Vector3) -> void:
	if active or frame.is_empty():
		return
	var s = frame.get("state")
	if not (s is Dictionary):
		return
	var snap := {
		"state": s.duplicate(true),
		"low": bool(frame.get("low", false)),
		"pos": skater_pos,
	}
	var sup = frame.get("support")
	if sup is Dictionary:
		snap["support"] = sup.duplicate(true)
	var fp = frame.get("footPrep")
	if fp is Array:
		snap["footPrep"] = fp.duplicate(true)
	var mot = frame.get("motion")
	if mot is Dictionary:
		snap["motion"] = mot.duplicate(true)
	for key in ["boost","pack","pairEvent","pairPartner","choreo"]:
		var extra: Variant = frame.get(key)
		if extra is Dictionary:
			snap[key] = extra.duplicate(true)
	ring.append(snap)
	if ring.size() > RING_MAX:
		ring.remove_at(0)
	if pending_tail > 0:
		pending_tail -= 1
		if pending_tail == 0:
			highlight = ring.duplicate(false)
			highlight_title = pending_title
			highlight_detail = pending_detail
			ready_banner_time = 6.5
			analyze_highlight()

func mark_highlight(title: String, detail: String) -> void:
	if active:
		return
	pending_title = title
	pending_detail = detail
	pending_tail = TAIL_FRAMES

func tick_banner(dt: float) -> void:
	if ready_banner_time > 0.0:
		ready_banner_time = maxf(0.0, ready_banner_time - dt)

func start(live_frame: Dictionary, was_playing: bool, overlay_was_visible: bool) -> bool:
	if not has_clip():
		return false
	if highlight.size() < 18:
		highlight = ring.duplicate(false)
		if highlight_title.is_empty():
			highlight_title = "INSTANT REPLAY"
			highlight_detail = "LAST PASSAGE"
	analyze_highlight()
	saved_frame = live_frame
	saved_was_playing = was_playing
	saved_overlay_visible = overlay_was_visible
	active = true
	paused = false
	playhead = 0.0
	angle_mode = 0
	last_applied_idx = -1
	ready_banner_time = 0.0
	return true

func stop() -> Dictionary:
	active = false
	paused = false
	last_applied_idx = -1
	return {
		"frame": saved_frame,
		"was_playing": saved_was_playing,
		"overlay_was_visible": saved_overlay_visible,
	}

func toggle_pause() -> void:
	if active:
		paused = not paused

func cycle_angle() -> void:
	if active:
		angle_mode = (angle_mode + 1) % ANGLE_NAMES.size()

func scrub(delta_frames: float) -> void:
	if not active or highlight.is_empty():
		return
	paused = true
	playhead = clampf(playhead + delta_frames, 0.0, float(highlight.size() - 1))

# Advances slow-mo playback, updates the skater pose & broadcast camera, and returns HUD overlay data.
func step(dt: float, skater: Node3D, camera: Camera3D) -> Dictionary:
	if not active or highlight.is_empty():
		return {"active": false, "ready_banner": ready_banner_time > 0.0, "ready_title": highlight_title}
	var count := highlight.size()
	var max_idx := maxi(1, count - 1)
	var cur_prog := clampf(playhead / float(max_idx), 0.0, 1.0)
	var live_rate := playback_rate(cur_prog)
	if not paused:
		playhead += dt * 60.0 * live_rate
		if playhead >= float(max_idx):
			playhead = 0.0
	var idx := clampi(int(floor(playhead)), 0, count - 1)
	var snap: Dictionary = highlight[idx]
	if idx != last_applied_idx:
		skater.apply_frame(snap, idx == 0)
		last_applied_idx = idx
	var progress := clampf(playhead / float(max_idx), 0.0, 1.0)

	var s: Dictionary = snap.state
	var pos: Vector3 = snap.pos
	var vel := SimSpace.direction(float(s.vel.x), float(s.vel.y))
	var fwd := vel.normalized() if vel.length() > 0.35 else SimSpace.direction(float(s.heading.x), float(s.heading.y)).normalized()
	if fwd.length_squared() < 0.01:
		fwd = Vector3(1.0, 0.0, 0.0)
	var right := fwd.cross(Vector3.UP).normalized()

	var cut := angle_mode
	if cut == 0:
		cut = 1 if progress < 0.38 else (2 if progress < 0.72 else 3)

	var desired := pos - fwd * 3.4 + Vector3(0.0, 0.85, 0.0)
	var look := pos + Vector3(0.0, 0.92, 0.0)
	var fov := 34.0
	var angle_label: String = str(ANGLE_NAMES[cut])

	if cut == 1:
		# Takeoff Crane: sweeping low rinkside telephoto tracking entry edge & spring.
		var sweep := (progress / 0.38) if angle_mode == 0 else progress
		desired = pos - fwd * (3.5 - sweep * 0.5) + right * (1.85 - sweep * 0.45) + Vector3(0.0, 0.58 + sweep * 0.28, 0.0)
		look = pos + fwd * 0.45 + Vector3(0.0, 0.78, 0.0)
		fov = 34.0
	elif cut == 2:
		# Bullet-Time Apex Orbit: 135-degree hero sweep around the airborne silhouette.
		var t_orb := clampf((progress - 0.38) / 0.34, 0.0, 1.0) if angle_mode == 0 else progress
		var theta := -0.75 + t_orb * 2.35
		var orbit_dir := fwd.rotated(Vector3.UP, theta)
		desired = pos + orbit_dir * 3.75 + Vector3(0.0, 1.18 + sin(t_orb * PI) * 0.22, 0.0)
		look = pos + Vector3(0.0, 1.02, 0.0)
		fov = 36.0
	else:
		# Blade Close-Up: ultra-low telephoto skimming the ice for snow burst & check-out.
		var t_low := clampf((progress - 0.72) / 0.28, 0.0, 1.0) if angle_mode == 0 else progress
		desired = pos + fwd * (2.35 + t_low * 0.55) + right * (1.35 - t_low * 0.35) + Vector3(0.0, 0.28 + t_low * 0.14, 0.0)
		look = pos + Vector3(0.0, 0.48 + t_low * 0.35, 0.0)
		fov = 31.0

	var k := 1.0 - exp(-clampf(dt, 0.001, 0.05) * 9.0)
	camera.position = camera.position.lerp(desired, k)
	camera.fov = lerpf(camera.fov, fov, k)
	camera.look_at(look, Vector3.UP)

	var speed_txt := "PAUSED" if paused else ("%.2f× APEX SLO-MO" % live_rate if (angle_mode == 0 and absf(progress - peak_progress) < 0.14) else "%.2f× SLOW-MO" % live_rate)
	return {
		"active": true,
		"progress": progress,
		"peak_progress": peak_progress,
		"apex_height_m": apex_height_m,
		"peak_yaw_deg_s": peak_yaw_deg_s,
		"peak_speed_kmh": peak_speed_kmh,
		"paused": paused,
		"speed_label": speed_txt,
		"angle_name": angle_label,
		"title": highlight_title,
		"detail": highlight_detail,
	}
