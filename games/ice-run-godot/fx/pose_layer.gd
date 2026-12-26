extends "res://fx/rig.gd"
# Part of a pose laid over the skating: an entry's wind-up, a jump's air position, a character's
# gesture. The pack sends it (tools/ice-lab/game/pack.ts, frame.pack.pose) as directions for the parts it
# names, in game/motion/types.ts's own format; every part it does not name keeps what skater.gd gave it.
#
#   {"weight":0..1, "rate":1/s, "twist":deg, "seg":{"trunk":[x,y,z], "upperArmL":[..], ..}}
#
# Each part eases toward its direction on its own, so one gesture runs into the next and nothing pops. The
# part nearest the body goes first and the hand last, which is most of what makes an arm look like a
# dancer's. The leg she stands on is never moved, whatever the pose says: that blade is the solver's.
#
# A POSE IS WRITTEN UPRIGHT AND WORN LEANING. The solver has her at the angle the edge needs, so the back
# and the free leg are turned by her sideways lean first, the arms by some of it (a skater keeps her
# shoulders nearer level than her hips) and the head by almost none: the eyes keep the horizon.

const PART_OF := {
	"trunk": SPINE, "head": HEAD, "upperArmL": ARM_L, "forearmL": FORE_L, "upperArmR": ARM_R, "forearmR": FORE_R,
	"thighL": THIGH_L, "shinL": SHIN_L, "footL": FOOT_L, "thighR": THIGH_R, "shinR": SHIN_R, "footR": FOOT_R,
}
const LEFT_LEG: Array[int] = [THIGH_L,SHIN_L,FOOT_L]
const RIGHT_LEG: Array[int] = [THIGH_R,SHIN_R,FOOT_R]
const TWIST_MOST := 60.0
# How much of her sideways lean each part takes, and how quickly it follows (1 is the pose's own rate).
const LEANS := {SPINE:1.0,HEAD:.18,ARM_L:.42,FORE_L:.42,ARM_R:.42,FORE_R:.42,THIGH_L:.9,SHIN_L:.9,FOOT_L:.9,THIGH_R:.9,SHIN_R:.9,FOOT_R:.9}
const FOLLOWS := {SPINE:1.15,HEAD:.72,ARM_L:1.0,FORE_L:.78,ARM_R:1.0,FORE_R:.78,THIGH_L:.9,SHIN_L:.74,FOOT_L:.62,THIGH_R:.9,SHIN_R:.74,FOOT_R:.62}

## frame.pack.pose, or empty for none.
var wanted: Dictionary = {}
## 0 takes the layer away.
var amount := 1.0

var share := PackedFloat32Array()
var toward: Array[Vector3] = []
var twist := 0.0

func _ready() -> void:
	setup_rig()
	share.resize(BONES.size())
	for i in BONES.size():
		share[i] = 0.0
		toward.append(Vector3.UP)

func reset() -> void:
	wanted = {}
	twist = 0.0
	for i in share.size(): share[i] = 0.0

func _process(dt: float) -> void:
	if amount<=.001 or not rig_ready():
		return
	var step := clampf(dt,.0005,.05)
	var weight := clampf(float(wanted.get("weight",0.0)),0.0,1.0)*amount
	var rate := float(wanted.get("rate",9.0))
	var segs: Dictionary = wanted.get("seg",{})
	var named := {}
	for key in segs:
		if PART_OF.has(key): named[PART_OF[key]] = segs[key]
	var any := false
	for part in ORDER:
		var target := weight if named.has(part) and may_move(part) else 0.0
		var quick := rate*float(FOLLOWS.get(part,1.0))
		share[part] = lerpf(share[part],target,1.0-exp(-(quick if target>=share[part] else maxf(quick,11.0))*step))
		if share[part]>.002: any = true
	twist = lerpf(twist,clampf(float(wanted.get("twist",0.0)),-TWIST_MOST,TWIST_MOST)*weight,1.0-exp(-rate*step))
	if not any and absf(twist)<.05:
		return
	read_pose()
	if ids[SPINE]<0:
		return
	# Sideways only: how far forward or back she carries her chest is the pose's to say.
	var back := pointing(SPINE)
	var lean := between(Vector3.UP,Vector3(back.x,maxf(back.y,.2),0).normalized())
	if absf(twist)>=.05:
		# Positive takes her right shoulder back: the shoulder line turned against the hips.
		turn(SPINE,Quaternion(pointing(SPINE),deg_to_rad(-twist)))
		# The shoulders turn under the head: her eyes stay where she is going.
		turn(HEAD,Quaternion(pointing(SPINE),deg_to_rad(twist*.8)))
	for part in ORDER:
		if named.has(part):
			var v: Array = named[part]
			var to := Vector3(float(v[0]),float(v[1]),float(v[2]))
			if to.length_squared()>.0001:
				to = Quaternion.IDENTITY.slerp(lean,float(LEANS.get(part,0.0)))*to.normalized()
				# The direction itself eases as well, so a changed gesture swings across instead of jumping.
				toward[part] = to if share[part]<.02 else swung(toward[part],to,1.0-exp(-rate*1.6*float(FOLLOWS.get(part,1.0))*step))
		if share[part]<=.002 or ids[part]<0:
			continue
		var from := pointing(part)
		var full := between(from,toward[part])
		turn(part,Quaternion.IDENTITY.slerp(full,smoothstep(0.0,1.0,share[part])))
	write_pose()

# From one direction toward another round the shorter way; a slerp between opposites has no way round, so it is given one.
static func swung(from: Vector3, to: Vector3, share_of: float) -> Vector3:
	return (Quaternion.IDENTITY.slerp(between(from,to),share_of)*from).normalized()

# A leg is only hers to pose while its blade is off the ice, and no stroke has it (scripts/stride.gd).
func may_move(part: int) -> bool:
	if part in LEFT_LEG:
		return not on_ice(0) and float(skater.stride.legs[0])<.01
	if part in RIGHT_LEG:
		return not on_ice(1) and float(skater.stride.legs[1])<.01
	# A hand on a blade stays on it.
	if part in [ARM_L,FORE_L,ARM_R,FORE_R]:
		return maxf(float(skater.catch_w),float(skater.biellmann_w))<.2
	return true

func on_ice(side: int) -> bool:
	return bool(skater.state.blade[side].inContact) and int(skater.state.jump.phase)!=2
