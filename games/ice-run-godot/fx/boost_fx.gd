extends Node3D
# The boost, seen: light held in the cut behind her blades, air going past, a rim of colour climbing
# the body, and a ring on the ice where a boosted jump leaves it and comes back.
#
# Presentation only, all of it driven by frame.boost and frame.state. It lives in the world (add it to
# the scene, not under the skater) and is given one frame at a time by drive(). Every style of skater
# (game/choreo.ts STYLES) has its own colours and its own way of leaving a line.
const SimSpace = preload("res://scripts/sim_space.gd")

const LOOK := {
	"classical": {"tint":Color("ffe3b0"),"second":Color("eaf3ff"),"wide":.085,"lasts":2.4,"shards":.45,"weave":.35,"climb":.7},
	"contemporary": {"tint":Color("6fe6df"),"second":Color("9a86ff"),"wide":.140,"lasts":3.0,"shards":.35,"weave":.85,"climb":1.5},
	"athletic": {"tint":Color("66b2ff"),"second":Color("eefcff"),"wide":.070,"lasts":1.5,"shards":1.0,"weave":.20,"climb":2.6},
	"showman": {"tint":Color("ff7ab8"),"second":Color("ffd56a"),"wide":.120,"lasts":2.7,"shards":.90,"weave":.65,"climb":1.2},
}
const POINT_GAP := .045       # m between points of the line
const LINE_MOST := 220        # points kept, both blades together
const ICE_LIFT := .013
const STREAKS := 30
const RINGS := 6
const RING_LASTS := 1.15
const GLOW_ENERGY := 1.5

## Photosensitivity: arena.gd's flash_policy, 0 takes the rings and the flicker away.
var flash_policy := 1.0

var look: Dictionary = LOOK.classical
var level := 0.0
var line_mesh: ImmediateMesh
var line_material: ShaderMaterial
var aura: ShaderMaterial
var aura_on := false
var glow: OmniLight3D
var streaks: MultiMesh
var streak_age := PackedFloat32Array()
var streak_at := PackedVector3Array()
var streak_born := 0
var rings: Array[MeshInstance3D] = []
var ring_age := PackedFloat32Array()
var next_ring := 0
var was_air := false
var took_off_with := 0.0
var landed_tick := -1
# Each point: where, across, metres along its own line, when it was cut, how bright, which line it is on.
var line_at: PackedVector3Array = []
var line_across: PackedVector3Array = []
var line_far: PackedFloat32Array = []
var line_age: PackedFloat32Array = []
var line_heat: PackedFloat32Array = []
var line_run: PackedInt32Array = []
var run_of: Array[int] = [-1,-1]
var runs := 0
var last_cut: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var far_of: Array[float] = [0.0,0.0]

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	line_mesh = ImmediateMesh.new()
	line_material = ShaderMaterial.new()
	line_material.shader = load("res://fx/boost_trail.gdshader")
	var line_node := MeshInstance3D.new()
	line_node.mesh = line_mesh
	line_node.material_override = line_material
	line_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	line_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,4,120))
	add_child(line_node)
	aura = ShaderMaterial.new()
	aura.shader = load("res://fx/boost_aura.gdshader")
	glow = OmniLight3D.new()
	glow.omni_range = 3.4
	glow.omni_attenuation = 1.7
	glow.shadow_enabled = false
	glow.light_energy = 0.0
	glow.light_specular = .25
	add_child(glow)
	var thread := QuadMesh.new()
	thread.size = Vector2.ONE
	var thread_material := ShaderMaterial.new()
	thread_material.shader = load("res://fx/speed_streak.gdshader")
	thread.material = thread_material
	streaks = MultiMesh.new()
	streaks.transform_format = MultiMesh.TRANSFORM_3D
	streaks.use_colors = true
	streaks.use_custom_data = true
	streaks.mesh = thread
	streaks.instance_count = STREAKS
	var streak_node := MultiMeshInstance3D.new()
	streak_node.multimesh = streaks
	streak_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	streak_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,8,120))
	add_child(streak_node)
	streak_age.resize(STREAKS)
	streak_at.resize(STREAKS)
	for i in STREAKS:
		streak_age[i] = 2.0
		hide_streak(i)
	var ring_material := ShaderMaterial.new()
	ring_material.shader = load("res://fx/ice_ring.gdshader")
	ring_age.resize(RINGS)
	for i in RINGS:
		var plane := PlaneMesh.new()
		plane.size = Vector2(2,2)
		var ring := MeshInstance3D.new()
		ring.mesh = plane
		ring.material_override = ring_material
		ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		ring.visible = false
		add_child(ring)
		rings.append(ring)
		ring_age[i] = 2.0

func hide_streak(i: int) -> void:
	streaks.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))
	streaks.set_instance_custom_data(i,Color(1,0,0,0))

func clear() -> void:
	line_at.clear()
	line_across.clear()
	line_far.clear()
	line_age.clear()
	line_heat.clear()
	line_run.clear()
	run_of = [-1,-1]
	line_mesh.clear_surfaces()
	for i in STREAKS:
		streak_age[i] = 2.0
		hide_streak(i)
	for i in RINGS:
		ring_age[i] = 2.0
		rings[i].visible = false
	was_air = false
	landed_tick = -1

func drive(frame: Dictionary, skater: Node3D, style: String, dt: float) -> void:
	var step := clampf(dt,.0001,.05)
	look = LOOK.get(style,LOOK.classical)
	var boost: Dictionary = frame.get("boost",{})
	level = lerpf(level,clampf(float(boost.get("level",0.0)),0.0,1.0),1.0-exp(-11.0*step))
	if level<.004: level = 0.0
	var s: Dictionary = frame.state
	cut_line(s,skater,step)
	draw_line_on_ice()
	pass_air(s,skater.global_position,step)
	wear_aura(skater)
	open_rings(s,skater.global_position,step)
	glow.global_position = skater.global_position+Vector3(0,1.0,0)
	glow.light_color = look.tint
	glow.light_energy = GLOW_ENERGY*level

# ── the line ────────────────────────────────────────────────────────────────

func cut_line(s: Dictionary, skater: Node3D, dt: float) -> void:
	var lasts: float = look.lasts
	for i in line_age.size():
		line_age[i] += dt/lasts
	while line_age.size()>0 and line_age[0]>=1.0:
		drop_oldest()
	for side in 2:
		var blade: Dictionary = s.blade[side]
		var on: bool = level>.02 and bool(blade.inContact) and side!=skater.lifted_blade() and not bool(s.fallen) and int(s.jump.phase)!=2
		if not on:
			run_of[side] = -1
			continue
		# Under the blade as a stroke draws it (skater.gd trace_shift).
		var at: Vector3 = SimSpace.point(blade.contact.x,blade.contact.y,ICE_LIFT)+skater.trace_shift[side]
		if run_of[side]<0:
			runs += 1
			run_of[side] = runs
			far_of[side] = 0.0
			last_cut[side] = at
			continue
		var moved := at-last_cut[side]
		var gone := moved.length()
		if gone<POINT_GAP:
			continue
		if gone>2.0:
			# Put somewhere else: a new line, not a stroke across the rink.
			run_of[side] = -1
			continue
		far_of[side] += gone
		last_cut[side] = at
		var across := Vector3(-moved.z,0,moved.x).normalized()
		line_at.append(at)
		line_across.append(across)
		line_far.append(far_of[side])
		line_age.append(0.0)
		line_heat.append(level*(.45+.55*clampf(float(blade.weight),0.0,1.0)))
		line_run.append(run_of[side])
		if line_at.size()>LINE_MOST:
			drop_oldest()

func drop_oldest() -> void:
	line_at.remove_at(0)
	line_across.remove_at(0)
	line_far.remove_at(0)
	line_age.remove_at(0)
	line_heat.remove_at(0)
	line_run.remove_at(0)

func draw_line_on_ice() -> void:
	line_mesh.clear_surfaces()
	if line_at.size()<2:
		return
	line_material.set_shader_parameter("shards",float(look.shards))
	var tint: Color = look.tint
	# Two blades' points are mixed together in time; each line is drawn as its own strip.
	var by_run := {}
	for i in line_at.size():
		var run := line_run[i]
		if not by_run.has(run): by_run[run] = PackedInt32Array()
		var list: PackedInt32Array = by_run[run]
		list.append(i)
		by_run[run] = list
	for run in by_run:
		var list: PackedInt32Array = by_run[run]
		if list.size()<2:
			continue
		line_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
		for k in list.size():
			var i := list[k]
			var fresh := (1.0-line_age[i])*line_heat[i]
			var wide: float = float(look.wide)*(.55+.45*line_heat[i])*(1.0+line_age[i]*.7)
			# Both ends come to a point.
			wide *= smoothstep(0.0,4.0,float(k)+.5)*smoothstep(0.0,3.0,float(list.size()-1-k)+.6)
			var colour := Color(tint.r,tint.g,tint.b,clampf(fresh,0.0,1.0))
			line_mesh.surface_set_color(colour)
			line_mesh.surface_set_uv(Vector2(line_far[i],0))
			line_mesh.surface_add_vertex(line_at[i]-line_across[i]*wide)
			line_mesh.surface_set_color(colour)
			line_mesh.surface_set_uv(Vector2(line_far[i],1))
			line_mesh.surface_add_vertex(line_at[i]+line_across[i]*wide)
		line_mesh.surface_end()

# ── the air ─────────────────────────────────────────────────────────────────

func pass_air(s: Dictionary, at: Vector3, dt: float) -> void:
	var velocity := SimSpace.direction(s.vel.x,s.vel.y)
	var speed := velocity.length()
	var pace := smoothstep(2.0,8.0,speed)*level
	var along := velocity/speed if speed>.2 else Vector3.FORWARD
	var side := Vector3(-along.z,0,along.x)
	var tint: Color = look.second
	for i in STREAKS:
		if streak_age[i]>=1.0:
			# A few at a time, and none at all at a stand.
			if pace<.05 or fposmod(float(i)*.618034+float(streak_born)*.31,1.0)>pace*.5:
				hide_streak(i)
				streak_born += 1
				continue
			streak_born += 1
			var r1 := fposmod(float(streak_born)*.754877666,1.0)
			var r2 := fposmod(float(streak_born)*.569840291,1.0)
			var r3 := fposmod(float(streak_born)*.438579,1.0)
			# Round her, never through her.
			var out := (.55+1.1*r1)*(1.0 if r2>.5 else -1.0)
			streak_at[i] = at+along*(1.6+2.2*r3)+side*out+Vector3.UP*(.15+1.9*fposmod(r2*2.0,1.0))
			streak_age[i] = 0.0
		else:
			streak_age[i] += dt*(1.1+speed*.16)
		var long := .35+speed*.13
		var basis := Basis(along*long,Vector3.UP*.012,side)
		streaks.set_instance_transform(i,Transform3D(basis,streak_at[i]))
		streaks.set_instance_color(i,tint)
		streaks.set_instance_custom_data(i,Color(minf(streak_age[i],1.0),float(i)/float(STREAKS),.55*pace,0))

# ── the body ────────────────────────────────────────────────────────────────

func wear_aura(skater: Node3D) -> void:
	var wanted := level>.01
	if wanted!=aura_on and skater.get("model")!=null:
		aura_on = wanted
		for node in skater.model.find_children("*","MeshInstance3D",true,false):
			(node as MeshInstance3D).material_overlay = aura if wanted else null
	if not wanted:
		return
	aura.set_shader_parameter("level",level)
	aura.set_shader_parameter("tint",look.tint)
	aura.set_shader_parameter("second",look.second)
	aura.set_shader_parameter("weave",float(look.weave))
	aura.set_shader_parameter("climb",float(look.climb))

# ── leaving the ice and coming back ─────────────────────────────────────────

func open_rings(s: Dictionary, at: Vector3, dt: float) -> void:
	for i in RINGS:
		if ring_age[i]>=1.0:
			continue
		ring_age[i] = minf(1.0,ring_age[i]+dt/RING_LASTS)
		rings[i].set_instance_shader_parameter("age",ring_age[i])
		if ring_age[i]>=1.0:
			rings[i].visible = false
	var air := int(s.jump.phase)==2
	if air and not was_air:
		took_off_with = level
		if level>.1:
			ring(at,.9+.7*level,.65*level,1.0)
	was_air = air
	var landed = s.get("landed")
	if landed is Dictionary and int(landed.get("tick",-1))>landed_tick:
		var first := landed_tick<0
		landed_tick = int(landed.get("tick",-1))
		# A clean one opens wide, once for each turn; a fall leaves none (the snow burst has that).
		if not first and took_off_with>.1 and not bool(landed.get("fall",false)):
			var turns := clampf(float(landed.get("revolutions",1)),1.0,4.0)
			ring(at,1.2+.55*turns,took_off_with,turns)
			if turns>=2.0:
				ring(at,.7+.3*turns,took_off_with*.7,turns)

func ring(at: Vector3, radius: float, power: float, turns: float) -> void:
	if flash_policy<=.01:
		return
	var i := next_ring
	next_ring = (next_ring+1)%RINGS
	ring_age[i] = 0.0
	rings[i].global_position = Vector3(at.x,ICE_LIFT+.002*float(i),at.z)
	rings[i].scale = Vector3(radius,1.0,radius)
	rings[i].visible = true
	rings[i].set_instance_shader_parameter("age",0.0)
	rings[i].set_instance_shader_parameter("power",clampf(power,0.0,1.0)*flash_policy)
	rings[i].set_instance_shader_parameter("turns",turns)
	rings[i].set_instance_shader_parameter("tint",look.tint)
