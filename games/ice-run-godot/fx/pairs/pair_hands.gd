extends "res://fx/rig.gd"
# Hand IK and partner placement for the pairs event (docs/pairs-event.md).
#
# Add as a CHILD of the lead skater AFTER pose_layer.gd and body_physics.gd, so it closes the final
# centimetres between the lead's hands and the partner's grips after the pose and spring layers run.
#
#   place_partner(lead, partner, place, weight)   # positions partner in lead's body frame
#   grip_world(partner, grip)                     # world-space point for a Grip id
#
# PRESENTATION ONLY: reads pairEvent.bodies.links and partner bone positions; writes nothing to the solver.

const MAX_ARM_STRETCH := 0.992
const MIN_ARM_STRETCH := 0.12
const BLEND_IN := 10.0
const BLEND_OUT := 8.0
const POLE_OUT := 0.45
const POLE_BACK := 0.35
const POLE_DOWN := -0.25

var partner: Node3D
var pair_view: Dictionary = {}
var amount := 1.0

var weight_l := 0.0
var weight_r := 0.0
var last_target_l := Vector3.ZERO
var last_target_r := Vector3.ZERO

func _ready() -> void:
	setup_rig()

func reset() -> void:
	pair_view = {}
	weight_l = 0.0
	weight_r = 0.0

## Place the partner relative to the lead in the lead's body frame: x right, y pelvis over ice, z behind,
## yaw degrees anticlockwise from the lead's facing.
static func place_partner(lead: Node3D, other: Node3D, place: Dictionary, weight: float) -> void:
	if lead == null or other == null or place.is_empty() or weight <= 0.0:
		return
	var w := clampf(weight, 0.0, 1.0)
	var local_offset := Vector3(float(place.get("x", 0.0)), 0.0, float(place.get("z", 0.0)))
	var at: Vector3 = lead.position + lead.basis * local_offset
	at.y = lead.position.y + float(place.get("y", 0.95)) - 0.95
	other.position = other.position.lerp(at, w)
	var target_yaw: float = lead.rotation.y + deg_to_rad(float(place.get("yaw", 0.0)))
	other.rotation.y = lerp_angle(other.rotation.y, target_yaw, w)

## World-space location of a named grip on the partner (from game/pair-types.ts Grip).
static func grip_world(other: Node3D, grip: String) -> Vector3:
	if other == null:
		return Vector3.ZERO
	var has_bones: bool = other.skeleton != null and other.bone_ids is Dictionary and not other.bone_ids.is_empty()
	if not has_bones:
		return other.global_position + Vector3(0.0, 1.0, 0.0)
	var spine: Vector3 = _bone_or(other, "Spine", Vector3(0.0, 0.95, 0.0))
	var head: Vector3 = _bone_or(other, "Head", spine + Vector3(0.0, 0.55, 0.0))
	var torso_up := (head - spine).normalized()
	if torso_up.length_squared() < 0.01:
		torso_up = Vector3.UP
	var arm_l := _bone_or(other, "ArmL", spine + Vector3(-0.18, 0.36, 0.0))
	var arm_r := _bone_or(other, "ArmR", spine + Vector3(0.18, 0.36, 0.0))
	var torso_right := arm_r - arm_l
	torso_right = (torso_right - torso_up * torso_right.dot(torso_up)).normalized()
	if torso_right.length_squared() < 0.01:
		torso_right = Vector3.RIGHT
	var torso_back := torso_right.cross(torso_up).normalized()
	var local_pt := spine
	match grip:
		"handL":
			local_pt = _bone_or(other, "HandL", spine + torso_right * -0.35 + torso_up * 0.1 + torso_back * -0.2)
		"handR":
			local_pt = _bone_or(other, "HandR", spine + torso_right * 0.35 + torso_up * 0.1 + torso_back * -0.2)
		"ribsL":
			local_pt = spine + torso_up * 0.24 - torso_right * 0.15
		"ribsR":
			local_pt = spine + torso_up * 0.24 + torso_right * 0.15
		"waistL":
			local_pt = spine + torso_up * 0.08 - torso_right * 0.13
		"waistR":
			local_pt = spine + torso_up * 0.08 + torso_right * 0.13
		"hipL":
			local_pt = _bone_or(other, "ThighL", spine - torso_right * 0.11 - torso_up * 0.05)
		"hipR":
			local_pt = _bone_or(other, "ThighR", spine + torso_right * 0.11 - torso_up * 0.05)
		"back":
			local_pt = spine + torso_up * 0.20 + torso_back * 0.14
		"thighL":
			var tl := _bone_or(other, "ThighL", spine + Vector3(-0.11, -0.05, 0.0))
			var sl := _bone_or(other, "ShinL", tl + Vector3(0.0, -0.4, 0.0))
			local_pt = tl.lerp(sl, 0.45)
		"thighR":
			var tr := _bone_or(other, "ThighR", spine + Vector3(0.11, -0.05, 0.0))
			var sr := _bone_or(other, "ShinR", tr + Vector3(0.0, -0.4, 0.0))
			local_pt = tr.lerp(sr, 0.45)
	return other.to_global(local_pt)

static func _bone_or(other: Node3D, bone_name: String, fallback: Vector3) -> Vector3:
	if other.bone_ids.has(bone_name):
		return other.bone_head(bone_name)
	return fallback

func _process(dt: float) -> void:
	var step := clampf(dt, 0.0005, 0.05)
	var links: Array = []
	var bodies = pair_view.get("bodies")
	if bodies is Dictionary:
		var raw_links = bodies.get("links")
		if raw_links is Array:
			links = raw_links
	var want_l := ""
	var want_r := ""
	for link in links:
		if not link is Dictionary:
			continue
		var side := str(link.get("lead", ""))
		var to := str(link.get("to", ""))
		if to == "":
			continue
		if side == "handL":
			want_l = to
		elif side == "handR":
			want_r = to
	var active := amount > 0.001 and partner != null and partner.visible and rig_ready()
	var target_wl := amount if active and want_l != "" else 0.0
	var target_wr := amount if active and want_r != "" else 0.0
	weight_l = lerpf(weight_l, target_wl, 1.0 - exp(-(BLEND_IN if target_wl > weight_l else BLEND_OUT) * step))
	weight_r = lerpf(weight_r, target_wr, 1.0 - exp(-(BLEND_IN if target_wr > weight_r else BLEND_OUT) * step))
	if not active or (weight_l <= 0.002 and weight_r <= 0.002):
		return
	read_pose()
	if want_l != "":
		last_target_l = skater.to_local(grip_world(partner, want_l))
	if want_r != "":
		last_target_r = skater.to_local(grip_world(partner, want_r))
	var moved := false
	if weight_l > 0.002:
		moved = _solve_arm(ARM_L, FORE_L, HAND_L, last_target_l, -1.0, weight_l) or moved
	if weight_r > 0.002:
		moved = _solve_arm(ARM_R, FORE_R, HAND_R, last_target_r, 1.0, weight_r) or moved
	if moved:
		write_pose()

# Two-bone analytical IK in the lead skater's local body frame.
func _solve_arm(shoulder_i: int, elbow_i: int, hand_i: int, target: Vector3, side_sign: float, weight: float) -> bool:
	if ids[shoulder_i] < 0 or ids[elbow_i] < 0 or ids[hand_i] < 0:
		return false
	var s_pos := pose[shoulder_i].origin
	var e_pos := pose[elbow_i].origin
	var h_pos := pose[hand_i].origin
	var l1 := s_pos.distance_to(e_pos)
	var l2 := e_pos.distance_to(h_pos)
	if l1 < 0.05 or l2 < 0.05:
		return false
	var to_target := target - s_pos
	var raw_dist := to_target.length()
	if raw_dist < 0.001:
		return false
	var dir_t := to_target / raw_dist
	var min_d := maxf(absf(l1 - l2) + 0.01, MIN_ARM_STRETCH)
	var max_d := (l1 + l2) * MAX_ARM_STRETCH
	var d := clampf(raw_dist, min_d, max_d)
	# Law of cosines for the shoulder bend angle.
	var cos_a := clampf((l1 * l1 + d * d - l2 * l2) / (2.0 * l1 * d), -1.0, 1.0)
	var sin_a := sqrt(maxf(0.0, 1.0 - cos_a * cos_a))
	# Elbow pole vector: slightly outward, behind, and down so arms bend naturally.
	var pole := Vector3(side_sign * POLE_OUT, POLE_DOWN, POLE_BACK)
	var bend_dir := pole - dir_t * pole.dot(dir_t)
	if bend_dir.length_squared() < 0.0001:
		bend_dir = Vector3.DOWN - dir_t * dir_t.y
	if bend_dir.length_squared() < 0.0001:
		bend_dir = Vector3(side_sign, 0.0, 0.0)
	bend_dir = bend_dir.normalized()
	var want_e := s_pos + dir_t * (l1 * cos_a) + bend_dir * (l1 * sin_a)
	var clamped_target := s_pos + dir_t * d
	var w := smoothstep(0.0, 1.0, clampf(weight, 0.0, 1.0))
	var cur_upper := (e_pos - s_pos).normalized()
	var new_upper := (want_e - s_pos).normalized()
	turn(shoulder_i, Quaternion.IDENTITY.slerp(between(cur_upper, new_upper), w))
	var cur_lower := (pose[hand_i].origin - pose[elbow_i].origin).normalized()
	var new_lower := (clamped_target - pose[elbow_i].origin).normalized()
	if cur_lower.length_squared() > 0.01 and new_lower.length_squared() > 0.01:
		turn(elbow_i, Quaternion.IDENTITY.slerp(between(cur_lower, new_lower), w))
	return true
