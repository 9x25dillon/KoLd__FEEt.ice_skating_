extends Node3D
# The skater's skeleton as a set of parts that can be turned about their joints: what every layer over
# her pose shares (fx/pose_layer.gd, fx/body_physics.gd).
#
# A layer is a CHILD of the skater, so its _process runs after skater.gd has finished the pose. It calls
# read_pose(), turns what it wants, and calls write_pose(). Everything is in the skater's own frame:
# x her right, y up, z behind her (she faces -z), metres. Layers run in child order, each on top of the
# one before. Nothing here reaches the solver.

enum { SPINE, HEAD, CLAV_L, CLAV_R, ARM_L, FORE_L, HAND_L, ARM_R, FORE_R, HAND_R, THIGH_L, SHIN_L, FOOT_L, THIGH_R, SHIN_R, FOOT_R }
const BONES: Array[String] = ["Spine","Head","ClavicleL","ClavicleR","ArmL","ForearmL","HandL","ArmR","ForearmR","HandR",
	"ThighL","ShinL","FootL","ThighR","ShinR","FootR"]
# What turns with each part, itself first.
const CARRIES := {
	SPINE: [SPINE,HEAD,CLAV_L,CLAV_R,ARM_L,FORE_L,HAND_L,ARM_R,FORE_R,HAND_R],
	HEAD: [HEAD],
	ARM_L: [ARM_L,FORE_L,HAND_L], FORE_L: [FORE_L,HAND_L], HAND_L: [HAND_L],
	ARM_R: [ARM_R,FORE_R,HAND_R], FORE_R: [FORE_R,HAND_R], HAND_R: [HAND_R],
	THIGH_L: [THIGH_L,SHIN_L,FOOT_L], SHIN_L: [SHIN_L,FOOT_L], FOOT_L: [FOOT_L],
	THIGH_R: [THIGH_R,SHIN_R,FOOT_R], SHIN_R: [SHIN_R,FOOT_R], FOOT_R: [FOOT_R],
}
# In the order they are worked out: a part after whatever carries it.
const ORDER: Array[int] = [SPINE,HEAD,ARM_L,FORE_L,HAND_L,ARM_R,FORE_R,HAND_R,THIGH_L,SHIN_L,FOOT_L,THIGH_R,SHIN_R,FOOT_R]
# The bone that says where a part ends, or -1 for one with nothing after it.
const NEXT := {
	SPINE: HEAD, HEAD: -1, ARM_L: FORE_L, FORE_L: HAND_L, HAND_L: -1, ARM_R: FORE_R, FORE_R: HAND_R, HAND_R: -1,
	THIGH_L: SHIN_L, SHIN_L: FOOT_L, FOOT_L: -1, THIGH_R: SHIN_R, SHIN_R: FOOT_R, FOOT_R: -1,
}
# Hinges: these straighten but never bend the wrong way, against the part before them.
const HINGE := { FORE_L: ARM_L, FORE_R: ARM_R, SHIN_L: THIGH_L, SHIN_R: THIGH_R }

var skater: Node3D
var ids := PackedInt32Array()
var pose: Array[Transform3D] = []
var touched := PackedByteArray()

func setup_rig() -> void:
	skater = get_parent() as Node3D
	ids.resize(BONES.size())
	touched.resize(BONES.size())
	pose.clear()
	for i in BONES.size():
		pose.append(Transform3D.IDENTITY)

## Whether there is a posed skater to work on this frame.
func rig_ready() -> bool:
	return skater!=null and skater.skeleton!=null and not skater.state.is_empty() and not bool(skater.ghost_mode)

func read_pose() -> void:
	var skeleton: Skeleton3D = skater.skeleton
	var to_body := skater.global_transform.affine_inverse()*skeleton.global_transform
	for i in BONES.size():
		ids[i] = int(skater.bone_ids.get(BONES[i],-1))
		touched[i] = 0
		if ids[i]>=0:
			pose[i] = to_body*skeleton.get_bone_global_pose(ids[i])

func write_pose() -> void:
	var skeleton: Skeleton3D = skater.skeleton
	var to_bones := skeleton.global_transform.affine_inverse()*skater.global_transform
	for i in BONES.size():
		if ids[i]>=0 and touched[i]==1:
			skeleton.set_bone_global_pose_override(ids[i],to_bones*pose[i],1.0,true)

## Turn a part, and everything it carries, about its own joint.
func turn(part: int, q: Quaternion) -> void:
	if ids[part]<0:
		return
	var pivot := pose[part].origin
	var b := Basis(q)
	for i in CARRIES[part]:
		if ids[i]<0: continue
		pose[i].origin = pivot+b*(pose[i].origin-pivot)
		pose[i].basis = b*pose[i].basis
		touched[i] = 1

## Which way a part points now.
func pointing(part: int) -> Vector3:
	return pose[part].basis.y.normalized()

## The shortest turn from one direction to another; safe when they are opposite.
static func between(from: Vector3, to: Vector3) -> Quaternion:
	if from.dot(to)<-.9995:
		var side := from.cross(Vector3.RIGHT)
		if side.length_squared()<.01: side = from.cross(Vector3.UP)
		return Quaternion(side.normalized(),PI)
	return Quaternion(from,to)
