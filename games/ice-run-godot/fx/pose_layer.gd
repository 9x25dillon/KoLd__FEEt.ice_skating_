extends "res://fx/rig.gd"
# Part of a pose laid over the skating: an entry's wind-up, a jump's air position, a character's
# gesture. The pack sends it (tools/ice-lab/game/pack.ts, frame.pack.pose) as directions for the parts it
# names, in game/motion/types.ts's own format; every part it does not name keeps what skater.gd gave it.
#
#   {"weight":0..1, "rate":1/s, "twist":deg, "seg":{"trunk":[x,y,z], "upperArmL":[..], ..}}
#
# Each part eases toward its direction on its own, so one gesture runs into the next and nothing pops.
# The leg she stands on is never moved, whatever the pose says: that blade is the solver's.

const PART_OF := {
	"trunk": SPINE, "head": HEAD, "upperArmL": ARM_L, "forearmL": FORE_L, "upperArmR": ARM_R, "forearmR": FORE_R,
	"thighL": THIGH_L, "shinL": SHIN_L, "footL": FOOT_L, "thighR": THIGH_R, "shinR": SHIN_R, "footR": FOOT_R,
}
const LEFT_LEG: Array[int] = [THIGH_L,SHIN_L,FOOT_L]
const RIGHT_LEG: Array[int] = [THIGH_R,SHIN_R,FOOT_R]
const TWIST_MOST := 60.0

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
		share[part] = lerpf(share[part],target,1.0-exp(-(rate if target>=share[part] else maxf(rate,12.0))*step))
		if share[part]>.002: any = true
	twist = lerpf(twist,clampf(float(wanted.get("twist",0.0)),-TWIST_MOST,TWIST_MOST)*weight,1.0-exp(-rate*step))
	if not any and absf(twist)<.05:
		return
	read_pose()
	if ids[SPINE]<0:
		return
	if absf(twist)>=.05:
		# Positive takes her right shoulder back: the shoulder line turned against the hips.
		turn(SPINE,Quaternion(pointing(SPINE),deg_to_rad(-twist)))
	for part in ORDER:
		if named.has(part):
			var v: Array = named[part]
			var to := Vector3(float(v[0]),float(v[1]),float(v[2]))
			if to.length_squared()>.0001:
				to = to.normalized()
				# The direction itself eases as well, so a changed gesture swings across instead of jumping.
				toward[part] = to if share[part]<.02 else toward[part].slerp(to,1.0-exp(-rate*1.4*step)).normalized()
		if share[part]<=.002 or ids[part]<0:
			continue
		var from := pointing(part)
		var full := between(from,toward[part])
		turn(part,Quaternion.IDENTITY.slerp(full,smoothstep(0.0,1.0,share[part])))
	write_pose()

# A leg is only hers to pose while its blade is off the ice.
func may_move(part: int) -> bool:
	if part in LEFT_LEG:
		return not on_ice(0)
	if part in RIGHT_LEG:
		return not on_ice(1)
	# A hand on a blade stays on it.
	if part in [ARM_L,FORE_L,ARM_R,FORE_R]:
		return maxf(float(skater.catch_w),float(skater.biellmann_w))<.2
	return true

func on_ice(side: int) -> bool:
	return bool(skater.state.blade[side].inContact) and int(skater.state.jump.phase)!=2
