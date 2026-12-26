extends Node3D
# The breath as the stamina reading (tools/ice-lab/game/breath.ts, sent as frame.boost.breath).
#
# One CLOUD a breath out, on the sim's own breathing, and the cloud says how tired she is
# (the owner, 2026-12-25: no streaming ribbon; clear, then opaque, then white, then a dim grey-white):
#   fresh     nearly clear, you see through it
#   working   it thickens until it is opaque
#   hard      full and white
#   spent     a dim, light grey-white that hangs low
# The cloud travels with her and comes apart where it is; it never draws a line behind her.
#
# Nothing here is random between runs: a puff's own number comes from how many there have been.
# Drop-in: add it to the scene (not under the skater, it lives in the world) and call drive() each frame.

const PUFFS := 110
const LIFE_CALM := 1.25           # s a puff lives when she breathes easily
const LIFE_SPENT := .85
const RISE := .30                 # m/s^2 warm breath climbs
const DRAG := .55                 # 1/s her breath loses her own speed: low, or fast skating draws it out behind her
const KEEP := .97                 # share of her speed a breath leaves with, so the cloud stays by her

# How spent she is (1 - reserve) against how much shows and what colour it is. AUTHORED.
const OPAQUE_BY := .45            # opaque from here
const WHITE_BY := .65             # and white from here
const GREY_FROM := .74            # then it dims
const GREY_BY := .95
const THIN := .022                # density of a fresh breath: only just there
const THICK := .46                # each of a dozen and a half that overlap
const CLEAR_TINT := Color(.80,.88,.98)
const WHITE_TINT := Color(1.0,1.0,1.0)
const SPENT_TINT := Color(.66,.68,.71)

# game/choreo.ts STYLES: the colour each skater's boost has on the breath meter (fx/breath_meter.gd). AUTHORED.
const STYLE_TINTS := {
	"classical": Color(1.0,.90,.72),
	"contemporary": Color(.56,.92,.90),
	"athletic": Color(.50,.74,1.0),
	"showman": Color(1.0,.60,.80),
}

static func tint_of(style: String) -> Color:
	return STYLE_TINTS.get(style,STYLE_TINTS.classical)

var puffs: MultiMesh
var puff_node: MultiMeshInstance3D
var puff_material: ShaderMaterial
var at: PackedVector3Array = []
var going: PackedVector3Array = []
var age: PackedFloat32Array = []
var life: PackedFloat32Array = []
var size: PackedFloat32Array = []
var thick: PackedFloat32Array = []
var tone: PackedColorArray = []
var next_puff := 0
var born := 0
var owed := 0.0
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
	tone.resize(PUFFS)
	for i in PUFFS:
		age[i] = 2.0
		life[i] = 1.0
		hide_puff(i)
		puffs.set_instance_color(i,CLEAR_TINT)
		puffs.set_instance_custom_data(i,Color(1,0,0,0))

func hide_puff(i: int) -> void:
	puffs.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))

# What a breath looks like at this much spent: how thick it is, and its colour.
static func cloud_density(spent: float) -> float:
	return lerpf(THIN,THICK,smoothstep(.04,OPAQUE_BY,spent))

static func cloud_tint(spent: float) -> Color:
	var white := CLEAR_TINT.lerp(WHITE_TINT,smoothstep(OPAQUE_BY*.6,WHITE_BY,spent))
	return white.lerp(SPENT_TINT,smoothstep(GREY_FROM,GREY_BY,spent))

# A new skater, a replay's jump back, a restart: the air is clear again.
func clear() -> void:
	for i in PUFFS:
		age[i] = 2.0
		if puffs != null: hide_puff(i)
	mouth_was = Vector3.INF
	owed = 0.0

# One frame. `breath` is frame.boost.breath, `level` frame.boost.level. `mouth` and `ahead` are in the
# world: her lips, and the way her face points. The style and the camera are taken for the caller's sake:
# the cloud's colour belongs to the stamina alone.
func drive(breath: Dictionary, level: float, _style: String, mouth: Vector3, ahead: Vector3, _camera: Camera3D, dt: float, on: bool = true) -> void:
	var step := clampf(dt,.0001,.05)
	visible_amount = move_toward(visible_amount,1.0 if on and not breath.is_empty() else 0.0,step*3.0)
	var reserve := clampf(float(breath.get("reserve",1.0)),0.0,1.0)
	var exhale := clampf(float(breath.get("exhale",0.0)),0.0,1.0)
	var rate := clampf(float(breath.get("rate",.24)),.1,1.6)
	# The reading moves the way a breath does, never in steps.
	shown_reserve = lerpf(shown_reserve,reserve,1.0-exp(-5.0*step))
	shown_boost = lerpf(shown_boost,clampf(level,0.0,1.0),1.0-exp(-9.0*step))
	var velocity := Vector3.ZERO
	if mouth_was.is_finite():
		velocity = (mouth-mouth_was)/maxf(dt,.0001)   # the true dt: a slow frame must not throw the cloud ahead of her
		if velocity.length()>25.0:
			# She was put somewhere else, she did not skate there.
			clear()
			velocity = Vector3.ZERO
	mouth_was = mouth
	breathe_out(exhale,rate,mouth,ahead,velocity,step,on)
	move_puffs(step)

func breathe_out(exhale: float, rate: float, mouth: Vector3, ahead: Vector3, velocity: Vector3, dt: float, on: bool) -> void:
	# Only the middle of the breath makes cloud, so each one is its own shape with clear air between.
	if not on or exhale<=.18:
		owed = minf(owed,.9)
		return
	var spent := 1.0-shown_reserve
	owed += exhale*(20.0+5.0*shown_boost)*rate*2.6*dt
	while owed>=1.0:
		owed -= 1.0
		born += 1
		# A low-discrepancy sequence stands in for chance: the same breath every run.
		var r1 := fposmod(float(born)*.754877666,1.0)
		var r2 := fposmod(float(born)*.569840291,1.0)
		var r3 := fposmod(float(born)*.381966011,1.0)
		var side := ahead.cross(Vector3.UP)
		side = side.normalized() if side.length_squared()>.0001 else Vector3.RIGHT
		var out := (ahead+side*(r1-.5)*1.3+Vector3.UP*((r2-.5)*1.2-.02)).normalized()
		var i := next_puff
		next_puff = (next_puff+1)%PUFFS
		# Born a little apart, so they pile into one lumpy cloud and not a string of beads.
		at[i] = mouth+ahead*(.07+.10*r3)+side*(r1-.5)*.10+Vector3.UP*(r2-.5)*.10
		going[i] = velocity*KEEP+out*lerpf(.10,.34,r3)
		age[i] = 0.0
		life[i] = lerpf(LIFE_CALM,LIFE_SPENT,spent)*(.8+.4*r2)
		size[i] = lerpf(.17,.25,smoothstep(0.0,WHITE_BY,spent))*(.70+.6*r1)*(1.0+.2*shown_boost)
		thick[i] = cloud_density(spent)*lerpf(.6,1.0,exhale)
		tone[i] = cloud_tint(spent)

func move_puffs(dt: float) -> void:
	var slow := exp(-DRAG*dt)
	for i in PUFFS:
		if age[i]>=1.0:
			if age[i]<1.9:
				age[i] = 2.0
				hide_puff(i)
			continue
		age[i] = minf(1.0,age[i]+dt/life[i])
		var v := going[i]*slow
		v.y += RISE*(1.0-age[i]*.5)*dt
		going[i] = v
		at[i] += v*dt
		# A puff grows fast, then only drifts apart.
		var wide := size[i]*(.55+1.7*sqrt(age[i]))
		puffs.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ONE*wide),at[i]))
		puffs.set_instance_color(i,tone[i])
		puffs.set_instance_custom_data(i,Color(age[i],fposmod(float(i)*.618034,1.0),thick[i]*visible_amount,0.0))
