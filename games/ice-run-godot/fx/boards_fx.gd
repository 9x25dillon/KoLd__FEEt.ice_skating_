extends Node3D
# What a hit on the boards, a stone or a partner looks like: snow thrown off the edge, a ring running out on
# the ice and, at the boards, the glass shuddering. Fed once per bridge reply with the frame's `contact`
# hits (tools/ice-lab/game/contact.ts). PRESENTATION ONLY.

const SimSpace = preload("res://scripts/sim_space.gd")
const VenueBase = preload("res://fx/venues/venue_base.gd")
const SHADER := "res://fx/boards_hit.gdshader"
const POOL := 6
const LASTS := 0.55
## A kind hitting again inside this many seconds is one hit still happening.
const AGAIN := 0.14

var flash_policy := 1.0
var deck: Node3D
var slots: Array[Dictionary] = []
var turn := 0
var last_at: Dictionary = {}
var clock := 0.0

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	deck = get_parent() as Node3D
	var flake := QuadMesh.new()
	flake.size = Vector2(.045,.045)
	var look := StandardMaterial3D.new()
	look.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	look.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	look.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	look.albedo_color = Color(.93,.97,1.0,.9)
	look.albedo_texture = VenueBase.soft_disc()
	look.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	flake.material = look
	for i in POOL:
		var snow := GPUParticles3D.new()
		snow.emitting = false
		snow.one_shot = true
		snow.explosiveness = .94
		snow.lifetime = .7
		snow.amount = 48
		snow.draw_pass_1 = flake
		snow.visibility_aabb = AABB(Vector3(-4,-1,-4),Vector3(8,5,8))
		var way := ParticleProcessMaterial.new()
		way.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
		way.emission_sphere_radius = .18
		way.spread = 42.0
		way.gravity = Vector3(0,-6.5,0)
		way.scale_min = .5
		way.scale_max = 1.5
		way.damping_min = 1.0
		way.damping_max = 2.5
		snow.process_material = way
		add_child(snow)
		var ring := sheet(PlaneMesh.new(),0)
		var glass := sheet(QuadMesh.new(),1)
		slots.append({"snow":snow,"way":way,"ring":ring,"glass":glass,"age":LASTS})

func sheet(mesh: PrimitiveMesh, kind: int) -> MeshInstance3D:
	var material := ShaderMaterial.new()
	material.shader = load(SHADER)
	material.set_shader_parameter("kind",kind)
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.visible = false
	add_child(node)
	return node

# The hits of one bridge reply. Returns the hardest one's strength, for the pad's rumble.
func burst(hits) -> float:
	if not hits is Array or deck == null:
		return 0.0
	var hardest := 0.0
	for hit in hits:
		if not hit is Dictionary:
			continue
		var kind := str(hit.get("kind","boards"))
		if clock - float(last_at.get(kind,-10.0)) < AGAIN and hit.get("fall",false) != true:
			continue
		last_at[kind] = clock
		var strength := 1.0 if hit.get("fall",false) == true else clampf(float(hit.get("speed",1.0)) / 3.5,.15,1.0)
		hardest = maxf(hardest,strength)
		start(kind,float(hit.get("x",0.0)),float(hit.get("y",0.0)),float(hit.get("nx",1.0)),float(hit.get("ny",0.0)),strength,hit.get("glance",false) == true)
	return hardest

func start(kind: String, x: float, y: float, nx: float, ny: float, strength: float, glance: bool) -> void:
	var slot: Dictionary = slots[turn]
	turn = (turn + 1) % POOL
	slot.age = 0.0
	var at: Vector3 = deck.to_global(SimSpace.point(x,y,0))
	var into: Vector3 = (deck.global_basis * SimSpace.direction(nx,ny)).normalized()
	var snow: GPUParticles3D = slot.snow
	var way: ParticleProcessMaterial = slot.way
	snow.global_position = at + Vector3(0,.12,0)
	# Thrown back off the surface and up; a glance throws it lower and along.
	way.direction = (-into * (.5 if glance else .8) + Vector3(0,.45 if glance else .9,0)).normalized()
	way.initial_velocity_min = .6 + strength
	way.initial_velocity_max = 1.4 + strength * 3.0
	snow.amount_ratio = clampf(.25 + strength * .75,.1,1.0)
	snow.restart()
	snow.emitting = true
	var ring: MeshInstance3D = slot.ring
	(ring.mesh as PlaneMesh).size = Vector2.ONE * (1.1 + strength * 1.7)
	ring.global_position = at - into * .25 + Vector3(0,.02,0)
	ring.visible = true
	(ring.material_override as ShaderMaterial).set_shader_parameter("strength",strength)
	var glass: MeshInstance3D = slot.glass
	# Only the boards have glass, and a shudder of light is a flash.
	glass.visible = kind == "boards" and flash_policy > 0.0 and strength > .3
	if glass.visible:
		(glass.mesh as QuadMesh).size = Vector2(2.4,1.9)
		glass.global_transform = Transform3D(Basis.looking_at(into,Vector3.UP),at - into * .04 + Vector3(0,1.15,0))
		(glass.material_override as ShaderMaterial).set_shader_parameter("strength",strength)

func _process(dt: float) -> void:
	clock += dt
	for slot in slots:
		var age: float = slot.age
		if age >= LASTS:
			continue
		age += dt
		slot.age = age
		var life := clampf(age / LASTS,0.0,1.0)
		for node: MeshInstance3D in [slot.ring,slot.glass]:
			if node.visible:
				(node.material_override as ShaderMaterial).set_shader_parameter("life",life)
				if age >= LASTS:
					node.visible = false

func clear() -> void:
	last_at = {}
	for slot in slots:
		slot.age = LASTS
		slot.snow.emitting = false
		slot.ring.visible = false
		slot.glass.visible = false
