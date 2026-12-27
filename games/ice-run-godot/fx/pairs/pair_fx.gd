extends Node3D
# World-space effects for the pairs event (docs/pairs-event.md):
#   - Cue rings on the ice under the couple (readiness + timing window)
#   - Held-hands tether along active HandLinks
#   - Lift arc ribbon while carrying the partner
#   - Throw / twist flight trail during air and landing
#   - Follow spot aimed at the midpoint (steerable by the coach pad)
#
# PRESENTATION ONLY: reads PairEventView and skater positions; writes nothing to the solver.

const PairHands = preload("res://fx/pairs/pair_hands.gd")
const VenueBase = preload("res://fx/venues/venue_base.gd")

const ICE_Y := 0.036
const RING_SEGMENTS := 48
const MAX_TRAIL := 44
const TRAIL_SAMPLE_DT := 0.035
const CUE_COLOR := Color(0.98, 0.84, 0.42, 0.85)
const UNISON_COLOR := Color(0.36, 0.90, 0.92, 0.90)
const HAND_COLOR := Color(1.0, 0.90, 0.68, 0.72)
const LIFT_COLOR := Color(0.68, 0.86, 1.0, 0.48)
const THROW_COLOR := Color(1.0, 0.74, 0.48, 0.62)

var flash_policy := 1.0
var particle_share := 1.0
var coach_spot := Vector2.ZERO

var ring_mesh: ImmediateMesh
var ring_node: MeshInstance3D
var line_mesh: ImmediateMesh
var line_node: MeshInstance3D
var spot_light: SpotLight3D
var spot_disc: MeshInstance3D

var trail: PackedVector3Array = PackedVector3Array()
var trail_age := 0.0
var trail_fade := 0.0
var trail_kind := ""
var clock := 0.0
var ring_alpha := 0.0
var spot_alpha := 0.0

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	ring_mesh = ImmediateMesh.new()
	ring_node = _mesh_child(ring_mesh)
	line_mesh = ImmediateMesh.new()
	line_node = _mesh_child(line_mesh)
	spot_light = SpotLight3D.new()
	spot_light.light_color = Color(1.0, 0.96, 0.88)
	spot_light.light_energy = 0.0
	spot_light.spot_range = 24.0
	spot_light.spot_angle = 20.0
	spot_light.spot_attenuation = 1.4
	spot_light.shadow_enabled = false
	spot_light.visible = false
	add_child(spot_light)
	var disc := PlaneMesh.new()
	disc.size = Vector2(5.4, 5.4)
	var disc_mat := StandardMaterial3D.new()
	disc_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	disc_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	disc_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	disc_mat.albedo_texture = VenueBase.soft_disc()
	disc_mat.albedo_color = Color(1.0, 0.95, 0.84, 0.0)
	disc_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	spot_disc = MeshInstance3D.new()
	spot_disc.mesh = disc
	spot_disc.material_override = disc_mat
	spot_disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	spot_disc.visible = false
	add_child(spot_disc)

func _mesh_child(mesh: ImmediateMesh) -> MeshInstance3D:
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = mat
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)
	return node

func clear() -> void:
	trail.clear()
	trail_age = 0.0
	trail_fade = 0.0
	trail_kind = ""
	ring_alpha = 0.0
	spot_alpha = 0.0
	if ring_mesh != null:
		ring_mesh.clear_surfaces()
	if line_mesh != null:
		line_mesh.clear_surfaces()
	if spot_light != null:
		spot_light.visible = false
		spot_light.light_energy = 0.0
	if spot_disc != null:
		spot_disc.visible = false

func update_state(view: Dictionary, lead: Node3D, partner: Node3D, dt: float) -> void:
	if ring_mesh == null or line_mesh == null:
		return
	ring_mesh.clear_surfaces()
	line_mesh.clear_surfaces()
	if view.is_empty() or lead == null or partner == null or not partner.visible:
		spot_alpha = move_toward(spot_alpha, 0.0, dt * 3.0)
		_apply_spot(Vector3.ZERO, 0.0)
		return
	var step := clampf(dt, 0.0, 0.1)
	clock += step
	var mid := (lead.global_position + partner.global_position) * 0.5
	var ice_center := Vector3(mid.x, lead.global_position.y + ICE_Y, mid.z)
	var element: Dictionary = _dict(view, "element")
	var phase := str(element.get("phase", ""))
	var family := str(element.get("family", ""))
	var unison := clampf(float(view.get("unison", 0.0)), 0.0, 1.0)
	var hold_q := clampf(float(view.get("holdQuality", 0.0)), 0.0, 1.0)
	var carried := phase in ["enter", "hold", "exit", "air", "catch", "land"]
	# Respect flash policy for pulse intensity.
	var flash := clampf(flash_policy, 0.0, 1.0)
	var pulse := 1.0 + 0.08 * flash * sin(clock * 6.0)
	# 1. Cue / readiness rings on the ice.
	var show_ring := phase in ["approach", "cue", "catch", "land"]
	ring_alpha = move_toward(ring_alpha, 1.0 if show_ring else 0.0, step * 5.0)
	if ring_alpha > 0.01:
		var base_col := CUE_COLOR.lerp(UNISON_COLOR, unison)
		base_col.a *= ring_alpha * (0.35 + 0.5 * flash)
		_draw_ring(ice_center, 1.45 * pulse, 0.055, base_col)
		if phase in ["cue", "catch", "land"]:
			var progress := fposmod(clock * 1.15, 1.0)
			if phase == "land":
				var of_t := maxf(0.01, float(element.get("of", 1.0)))
				progress = clampf(float(element.get("t", 0.0)) / of_t, 0.0, 1.0)
			var inner_r := lerpf(1.42, 0.62, progress)
			var inner_col := UNISON_COLOR if unison > 0.7 else CUE_COLOR
			inner_col.a = ring_alpha * (0.25 + 0.65 * progress) * (0.45 + 0.55 * flash)
			_draw_ring(ice_center, inner_r, 0.04, inner_col)
	# 2. Held-hands tether along active HandLinks.
	var links: Array = []
	var bodies := _dict(view, "bodies")
	var raw_links = bodies.get("links")
	if raw_links is Array:
		links = raw_links
	var hand_lines: Array[Array] = []
	for link in links:
		if not link is Dictionary:
			continue
		var lead_hand := str(link.get("lead", ""))
		var to := str(link.get("to", ""))
		if lead_hand == "" or to == "":
			continue
		var a := _lead_hand_world(lead, lead_hand)
		var b := PairHands.grip_world(partner, to)
		var col := HAND_COLOR
		col.a *= clampf(0.35 + 0.65 * hold_q, 0.0, 1.0)
		hand_lines.append([a, b, col])
	# 3. Lift arc & throw/twist flight ribbon.
	var is_throw := family in ["throw", "twist"] and phase in ["air", "land"]
	var is_lift := family in ["lift", "danceLift"] and phase in ["enter", "hold", "exit"]
	if is_throw or is_lift:
		var want_kind := "throw" if is_throw else "lift"
		if want_kind != trail_kind:
			trail.clear()
			trail_kind = want_kind
		trail_fade = 1.0
		trail_age += step
		var pelvis := partner.global_position + Vector3(0.0, 0.92, 0.0)
		if trail.is_empty() or (trail_age >= TRAIL_SAMPLE_DT and trail[trail.size() - 1].distance_to(pelvis) > 0.06):
			trail_age = 0.0
			trail.append(pelvis)
			var keep := maxi(8, int(MAX_TRAIL * clampf(particle_share, 0.25, 1.0)))
			while trail.size() > keep:
				trail.remove_at(0)
	else:
		trail_fade = move_toward(trail_fade, 0.0, step * 1.6)
		if trail_fade <= 0.01:
			trail.clear()
			trail_kind = ""
	if not hand_lines.is_empty() or (trail.size() >= 2 and trail_fade > 0.01):
		line_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
		for seg in hand_lines:
			_emit_arc(seg[0], seg[1], 0.022, 0.06, seg[2], 8)
		if trail.size() >= 2 and trail_fade > 0.01:
			var t_col := THROW_COLOR if trail_kind == "throw" else LIFT_COLOR
			t_col.a *= trail_fade * (0.45 + 0.55 * flash)
			_emit_ribbon(trail, 0.09 if trail_kind == "throw" else 0.065, t_col)
		line_mesh.surface_end()
	# 4. Follow spot (lit during elements or when coach aims it).
	var coach_active := coach_spot.length_squared() > 0.01
	var want_spot := 1.0 if carried or coach_active else 0.0
	spot_alpha = move_toward(spot_alpha, want_spot, step * 2.5)
	var spot_target := ice_center + Vector3(coach_spot.x * 3.0, 0.0, coach_spot.y * 3.0)
	_apply_spot(spot_target, spot_alpha * (0.45 + 0.55 * flash))

func _apply_spot(target: Vector3, strength: float) -> void:
	if spot_light == null or spot_disc == null:
		return
	var on := strength > 0.01
	spot_light.visible = on
	spot_disc.visible = on
	if not on:
		return
	var origin := target + Vector3(0.0, 10.5, 0.0)
	spot_light.global_position = origin
	spot_light.look_at(target, Vector3.FORWARD)
	spot_light.light_energy = 2.8 * strength
	spot_disc.global_position = Vector3(target.x, target.y + 0.012, target.z)
	var mat := spot_disc.material_override as StandardMaterial3D
	if mat != null:
		mat.albedo_color = Color(1.0, 0.95, 0.84, 0.22 * strength)

func _lead_hand_world(lead: Node3D, hand: String) -> Vector3:
	if lead.skeleton != null and lead.bone_ids is Dictionary:
		var bone := "HandL" if hand == "handL" else "HandR"
		if lead.bone_ids.has(bone):
			return lead.to_global(lead.bone_head(bone))
	return lead.global_position + Vector3(-0.3 if hand == "handL" else 0.3, 1.05, -0.25)

func _draw_ring(center: Vector3, radius: float, width: float, col: Color) -> void:
	var inner := maxf(0.05, radius - width * 0.5)
	var outer := radius + width * 0.5
	ring_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for i in RING_SEGMENTS + 1:
		var a := TAU * float(i) / float(RING_SEGMENTS)
		var dir := Vector3(cos(a), 0.0, sin(a))
		ring_mesh.surface_set_color(col)
		ring_mesh.surface_add_vertex(center + dir * inner)
		ring_mesh.surface_set_color(col)
		ring_mesh.surface_add_vertex(center + dir * outer)
	ring_mesh.surface_end()

func _emit_arc(from: Vector3, to: Vector3, width: float, droop: float, col: Color, steps: int) -> void:
	var prev := from
	for i in range(1, steps + 1):
		var u := float(i) / float(steps)
		var pt := from.lerp(to, u) - Vector3(0.0, sin(u * PI) * droop, 0.0)
		var mid_col := col
		mid_col.a *= 0.65 + 0.35 * sin(u * PI)
		_emit_quad(prev, pt, width, mid_col)
		prev = pt

func _emit_ribbon(pts: PackedVector3Array, max_width: float, col: Color) -> void:
	var count := pts.size()
	for i in count - 1:
		var u := float(i + 1) / float(count)
		var c := col
		c.a *= u * u
		_emit_quad(pts[i], pts[i + 1], max_width * u, c)

func _emit_quad(a: Vector3, b: Vector3, width: float, col: Color) -> void:
	var dir := b - a
	var side := dir.cross(Vector3.UP)
	if side.length_squared() < 0.0001:
		side = Vector3.RIGHT
	side = side.normalized() * (width * 0.5)
	line_mesh.surface_set_color(col)
	line_mesh.surface_add_vertex(a - side)
	line_mesh.surface_set_color(col)
	line_mesh.surface_add_vertex(a + side)
	line_mesh.surface_set_color(col)
	line_mesh.surface_add_vertex(b + side)
	line_mesh.surface_set_color(col)
	line_mesh.surface_add_vertex(a - side)
	line_mesh.surface_set_color(col)
	line_mesh.surface_add_vertex(b + side)
	line_mesh.surface_set_color(col)
	line_mesh.surface_add_vertex(b - side)

static func _dict(from: Dictionary, key: String) -> Dictionary:
	var v = from.get(key)
	return v if v is Dictionary else {}
