extends Node3D
# The breath as the stamina bar (tools/ice-lab/game/breath.ts, sent as frame.boost.breath).
#
# Two things in the air, both presentation only:
#   the PUFFS   one cloud per breath out, on the sim's own breathing: slow and full when she has
#               plenty, quick and thin when she is spent, a coloured jet while she boosts;
#   the SCARF   a ribbon of mist through the air she has just skated. Its LENGTH is the reserve, so
#               the bar trails behind her at speed, winds round her in a spin and climbs when she stands.
#
# Nothing here is random between runs: a puff's own number comes from how many there have been.
# Drop-in: add it to the scene (not under the skater, it lives in the world) and call drive() each frame.

const PUFFS := 72
const SCARF := 34                 # points along the ribbon
const SCARF_STEP := .028          # s between points
const SCARF_LONGEST := .92        # s of breath trailed at a full reserve
const SCARF_SHORTEST := .05
const LIFE_CALM := 1.55           # s a puff lives when she breathes easily
const LIFE_SPENT := .62
const RISE := .34                 # m/s^2 warm breath climbs
const DRAG := 1.9                 # 1/s the air stops a puff
const JET := 2.6                  # m/s a boosting breath leaves the lips at
const WARN_FROM := .28            # reserve below which the bar starts to colour
const BREATH_WHITE := Color(.90,.95,1.0)

# game/choreo.ts STYLES: the colour each skater's boost breathes in. AUTHORED.
const STYLE_TINTS := {
	"classical": Color(1.0,.90,.72),
	"contemporary": Color(.56,.92,.90),
	"athletic": Color(.50,.74,1.0),
	"showman": Color(1.0,.60,.80),
}

var puffs: MultiMesh
var puff_node: MultiMeshInstance3D
var puff_material: ShaderMaterial
var scarf_mesh: ImmediateMesh
var scarf_node: MeshInstance3D
var scarf_material: ShaderMaterial
var at: PackedVector3Array = []
var going: PackedVector3Array = []
var age: PackedFloat32Array = []
var life: PackedFloat32Array = []
var size: PackedFloat32Array = []
var thick: PackedFloat32Array = []
var heat: PackedFloat32Array = []
var next_puff := 0
var born := 0
var owed := 0.0
# The ribbon's points, newest first: where, how it is moving, how strong.
var line: PackedVector3Array = []
var drift: PackedVector3Array = []
var strong: PackedFloat32Array = []
var since_point := 0.0
var flow := 0.0
var shown_reserve := 1.0
var shown_boost := 0.0
var mouth_was := Vector3.INF
var visible_amount := 0.0

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	var quad := QuadMesh.new()
	quad.size = Vector2.ONE
	puff_material = ShaderMaterial.new()
	puff_material.shader = load("res://fx/breath_puff.gdshader")
	puff_material.render_priority = 2
	quad.material = puff_material
	puffs = MultiMesh.new()
	puffs.transform_format = MultiMesh.TRANSFORM_3D
	puffs.use_colors = true
	puffs.use_custom_data = true
	puffs.mesh = quad
	puffs.instance_count = PUFFS
	puff_node = MultiMeshInstance3D.new()
	puff_node.multimesh = puffs
	puff_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# The puffs are moved by hand, so the renderer must not cull them by where the mesh was built.
	puff_node.custom_aabb = AABB(Vector3(-60,-2,-60),Vector3(120,20,120))
	add_child(puff_node)
	at.resize(PUFFS)
	going.resize(PUFFS)
	age.resize(PUFFS)
	life.resize(PUFFS)
	size.resize(PUFFS)
	thick.resize(PUFFS)
	heat.resize(PUFFS)
	for i in PUFFS:
		age[i] = 2.0
		life[i] = 1.0
		puffs.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))
		puffs.set_instance_color(i,BREATH_WHITE)
		puffs.set_instance_custom_data(i,Color(1,0,0,0))
	scarf_mesh = ImmediateMesh.new()
	scarf_material = ShaderMaterial.new()
	scarf_material.shader = load("res://fx/breath_scarf.gdshader")
	scarf_material.render_priority = 1
	scarf_node = MeshInstance3D.new()
	scarf_node.mesh = scarf_mesh
	scarf_node.material_override = scarf_material
	scarf_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	scarf_node.custom_aabb = AABB(Vector3(-60,-2,-60),Vector3(120,20,120))
	add_child(scarf_node)

static func tint_of(style: String) -> Color:
	return STYLE_TINTS.get(style,STYLE_TINTS.classical)

# A new skater, a replay's jump back, a restart: the air is clear again.
func clear() -> void:
	for i in PUFFS: age[i] = 2.0
	line.clear()
	drift.clear()
	strong.clear()
	mouth_was = Vector3.INF
	owed = 0.0

# One frame. `breath` is frame.boost.breath, `level` frame.boost.level. `mouth` and `ahead` are in the
# world: her lips, and the way her face points. `camera` is only used to turn the ribbon to face it.
func drive(breath: Dictionary, level: float, style: String, mouth: Vector3, ahead: Vector3, camera: Camera3D, dt: float, on: bool = true) -> void:
	var step := clampf(dt,.0001,.05)
	visible_amount = move_toward(visible_amount,1.0 if on and not breath.is_empty() else 0.0,step*3.0)
	var reserve := clampf(float(breath.get("reserve",1.0)),0.0,1.0)
	var exhale := clampf(float(breath.get("exhale",0.0)),0.0,1.0)
	var rate := clampf(float(breath.get("rate",.24)),.1,1.6)
	# The bar moves the way a breath does, never in steps.
	shown_reserve = lerpf(shown_reserve,reserve,1.0-exp(-5.0*step))
	shown_boost = lerpf(shown_boost,clampf(level,0.0,1.0),1.0-exp(-9.0*step))
	var velocity := Vector3.ZERO
	if mouth_was.is_finite():
		velocity = (mouth-mouth_was)/step
		if velocity.length()>25.0:
			# She was put somewhere else, she did not skate there.
			clear()
			velocity = Vector3.ZERO
	mouth_was = mouth
	var tint := BREATH_WHITE.lerp(tint_of(style),clampf(shown_boost*1.15,0.0,1.0))
	breathe_out(exhale,rate,reserve,mouth,ahead,velocity,step,on)
	move_puffs(tint,step)
	trail(mouth,ahead,velocity,exhale,step)
	draw_scarf(tint,camera,step)

func breathe_out(exhale: float, rate: float, reserve: float, mouth: Vector3, ahead: Vector3, velocity: Vector3, dt: float, on: bool) -> void:
	if not on or exhale<=.01:
		owed = minf(owed,.9)
		return
	# A full breath is a cloud of about 14 puffs whatever the pace; a spent one half of that.
	var each_breath := lerpf(7.0,14.0,reserve)*(1.0+shown_boost*.9)
	owed += exhale*each_breath*rate*2.6*dt
	while owed>=1.0:
		owed -= 1.0
		born += 1
		# A low-discrepancy sequence stands in for chance: the same breath every run.
		var r1 := fposmod(float(born)*.754877666,1.0)
		var r2 := fposmod(float(born)*.569840291,1.0)
		var r3 := fposmod(float(born)*.381966011,1.0)
		var side := ahead.cross(Vector3.UP)
		side = side.normalized() if side.length_squared()>.0001 else Vector3.RIGHT
		var spread := lerpf(.20,.42,reserve)
		var out := (ahead+side*(r1-.5)*spread+Vector3.UP*((r2-.5)*spread-.10)).normalized()
		var speed := lerpf(.34,.78,reserve)*(.7+.6*r3)+JET*shown_boost*(.55+.45*r3)
		var i := next_puff
		next_puff = (next_puff+1)%PUFFS
		at[i] = mouth+out*.03
		# Breath leaves with her, and the still air takes it from there.
		going[i] = velocity*.55+out*speed
		age[i] = 0.0
		life[i] = lerpf(LIFE_SPENT,LIFE_CALM,reserve)*(.75+.5*r2)*(1.0-.35*shown_boost)
		size[i] = lerpf(.10,.19,reserve)*(.7+.6*r1)
		thick[i] = lerpf(.16,.44,reserve)*exhale*(1.0+.5*shown_boost)
		heat[i] = shown_boost

func move_puffs(tint: Color, dt: float) -> void:
	var slow := exp(-DRAG*dt)
	for i in PUFFS:
		if age[i]>=1.0:
			if age[i]<1.9:
				age[i] = 2.0
				puffs.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))
			continue
		age[i] = minf(1.0,age[i]+dt/life[i])
		var v := going[i]*slow
		v.y += RISE*(1.0-age[i]*.5)*dt
		going[i] = v
		at[i] += v*dt
		# A puff grows fast, then only drifts apart.
		var wide := size[i]*(.45+2.1*sqrt(age[i]))
		puffs.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ONE*wide),at[i]))
		puffs.set_instance_color(i,BREATH_WHITE.lerp(tint,heat[i]))
		puffs.set_instance_custom_data(i,Color(age[i],fposmod(float(i)*.618034,1.0),thick[i]*visible_amount,heat[i]))

func trail(mouth: Vector3, ahead: Vector3, velocity: Vector3, exhale: float, dt: float) -> void:
	flow += (velocity.length()+.35+shown_boost*1.5)*dt
	since_point += dt
	var slow := exp(-2.4*dt)
	for i in line.size():
		var v := drift[i]*slow
		v.y += RISE*.55*dt
		# A slow roll in the still air, a little different along its length.
		var t := flow*.9+float(i)*.45
		v += Vector3(sin(t),cos(t*1.3)*.4,cos(t*.8))*.10*dt
		drift[i] = v
		line[i] += v*dt
	if since_point>=SCARF_STEP or line.is_empty():
		since_point = 0.0
		line.insert(0,mouth+ahead*.05)
		drift.insert(0,velocity*.10+ahead*(.22+.8*shown_boost)+Vector3.UP*.05)
		strong.insert(0,lerpf(.45,1.0,exhale))
		if line.size()>SCARF:
			line.resize(SCARF)
			drift.resize(SCARF)
			strong.resize(SCARF)
	elif line.size()>0:
		line[0] = mouth+ahead*.05

# How much of the ribbon shows: seconds of breath, from a stub to nearly a second's skating.
func scarf_seconds() -> float:
	return lerpf(SCARF_SHORTEST,SCARF_LONGEST,shown_reserve)

func draw_scarf(tint: Color, camera: Camera3D, _dt: float) -> void:
	scarf_mesh.clear_surfaces()
	var shown := mini(line.size(),int(ceil(scarf_seconds()/SCARF_STEP))+1)
	if shown<3 or visible_amount<=.01 or camera==null:
		return
	var eye := camera.global_position
	var last := float(shown-1)
	# The end of the bar slides between two points, so it never clicks along.
	var part := clampf(scarf_seconds()/SCARF_STEP-float(shown-2),0.0,1.0)
	scarf_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for i in shown:
		var p := line[i]
		if i==shown-1:
			p = line[i-1].lerp(line[i],part)
		var before := line[maxi(i-1,0)]
		var after := line[mini(i+1,shown-1)]
		var along := after-before
		if along.length_squared()<.000001:
			along = Vector3.UP
		var across := along.cross(eye-p)
		across = across.normalized() if across.length_squared()>.0000001 else Vector3.RIGHT
		var u := float(i)/last
		# Narrow at the lips, wide where it has had time to spread, closing on the bead.
		var wide := lerpf(.022,.125,smoothstep(0.0,.55,u))*(1.0-.62*smoothstep(.72,1.0,u))
		wide *= lerpf(.6,1.0,shown_reserve)*(1.0+.35*shown_boost)
		var colour := Color(tint.r,tint.g,tint.b,strong[i]*visible_amount)
		scarf_mesh.surface_set_color(colour)
		scarf_mesh.surface_set_uv(Vector2(u,0))
		scarf_mesh.surface_add_vertex(p-across*wide)
		scarf_mesh.surface_set_color(colour)
		scarf_mesh.surface_set_uv(Vector2(u,1))
		scarf_mesh.surface_add_vertex(p+across*wide)
	scarf_mesh.surface_end()
	scarf_material.set_shader_parameter("reserve",shown_reserve)
	scarf_material.set_shader_parameter("boost",shown_boost)
	scarf_material.set_shader_parameter("warn",1.0-smoothstep(0.0,WARN_FROM,shown_reserve))
	scarf_material.set_shader_parameter("flow",flow)
