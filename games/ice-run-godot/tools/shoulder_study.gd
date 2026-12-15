extends SceneTree
## Exports actual actor deformation transforms for a moving Blender comparison.
## Authored arm phrases informed by local references; not a tracked performance.
## godot4 --headless --path games/ice-run-godot --script res://tools/shoulder_study.gd -- --out=/tmp/shoulder-poses.json

const STEP := 1.0/60.0
const SAMPLE_EVERY := 5
const LENGTH := 6.6
const KEYS := [
	[0.0,"rest"],[.8,"open"],[1.15,"tuck"],[1.55,"tuck"],[2.1,"open"],
	[3.2,"overhead"],[4.2,"overhead"],[5.0,"asymmetric"],[5.8,"open"],[6.6,"rest"],
]
var actor: Node3D

func _initialize() -> void:
	capture.call_deferred()

func directions(shape: String, side: float) -> Array[Vector3]:
	match shape:
		"open": return [Vector3(side*.98,-.12,-.12).normalized(),Vector3(side*.98,-.08,-.14).normalized()]
		"tuck": return [Vector3(side*.12,-.68,-.72).normalized(),Vector3(-side*.94,.10,-.32).normalized()]
		"overhead": return [Vector3(side*.24,.96,.12).normalized(),Vector3(-side*.20,.96,.15).normalized()]
		"asymmetric": return directions("overhead" if side<0 else "open",side)
	return [Vector3(side*.3,-.94,-.12).normalized(),Vector3(side*.2,-.92,-.32).normalized()]

func phrase(t: float, pelvis: float) -> Dictionary:
	var index := 0
	while index<KEYS.size()-2 and t>float(KEYS[index+1][0]): index += 1
	var start: Array = KEYS[index]
	var finish: Array = KEYS[index+1]
	var mix := smoothstep(float(start[0]),float(finish[0]),t)
	var seg := {"trunk":[0,1,0],"head":[0,1,0],"thighL":[0,-1,0],"thighR":[0,-1,0],"shinL":[0,-1,0],"shinR":[0,-1,0]}
	for side in [["L",-1.0],["R",1.0]]:
		var a := directions(str(start[1]),float(side[1]))
		var b := directions(str(finish[1]),float(side[1]))
		for part in [["upperArm",0],["forearm",1]]:
			var v: Vector3 = a[int(part[1])].slerp(b[int(part[1])],mix).normalized()
			seg[str(part[0])+str(side[0])] = [v.x,v.y,v.z]
	return {"pelvis":pelvis,"seg":seg,"label":str(start[1])+" → "+str(finish[1])}

func deformation() -> Dictionary:
	var skel: Skeleton3D = actor.skeleton
	skel.force_update_all_bone_transforms()
	var to_actor := actor.global_transform.affine_inverse()*skel.global_transform
	var result := {}
	for index in skel.get_bone_count():
		var delta := to_actor*skel.get_bone_global_pose(index)*skel.get_bone_global_rest(index).affine_inverse()*to_actor.affine_inverse()
		result[skel.get_bone_name(index)] = [
			delta.basis.x.x,delta.basis.x.y,delta.basis.x.z,
			delta.basis.y.x,delta.basis.y.y,delta.basis.y.z,
			delta.basis.z.x,delta.basis.z.y,delta.basis.z.z,
			delta.origin.x,delta.origin.y,delta.origin.z,
		]
	return result

func capture() -> void:
	var output := ""
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--out="): output = argument.trim_prefix("--out=")
	if output.is_empty():
		push_error("Pass --out=<temporary shoulder-poses.json>")
		quit(1)
		return
	actor = Node3D.new()
	actor.set_script(load("res://scripts/skater.gd"))
	actor.model_path = "res://assets/generated/skater-athlete.glb"
	actor.effects_active = false
	root.add_child(actor)
	actor.set_process(false)
	if actor.skeleton == null or not actor.bone_ids.has("ClavicleL"):
		push_error("Import the shoulder-refined atelier GLB before capturing")
		quit(1)
		return
	actor.motion = {"layer":"full"}
	actor.motion_layer = "full"
	actor.motion_weight = 1.0
	var pelvis: float = actor.bone_head("Hips").y
	var frames: Array = []
	var max_shift := 0.0
	for step in range(int(LENGTH/STEP)+1):
		var t := step*STEP
		actor.head_turn = sin(t*TAU/LENGTH)*.35
		actor.motion_pose = phrase(t,pelvis)
		actor.apply_motion(STEP)
		var before := deformation() if step%SAMPLE_EVERY == 0 else {}
		var shoulders: Array[Vector3] = [actor.bone_head("ArmL"),actor.bone_head("ArmR")]
		actor.pose_shoulders(STEP)
		var after := deformation() if step%SAMPLE_EVERY == 0 else {}
		max_shift = maxf(max_shift,shoulders[0].distance_to(actor.bone_head("ArmL")))
		max_shift = maxf(max_shift,shoulders[1].distance_to(actor.bone_head("ArmR")))
		if step%SAMPLE_EVERY == 0:
			frames.append({"time":t,"label":actor.motion_pose.label,"before":before,"after":after})
	var file := FileAccess.open(output,FileAccess.WRITE)
	if file == null:
		push_error("Could not open the pose output")
		quit(1)
		return
	file.store_string(JSON.stringify({"fps":12,"frames":frames,"max_shoulder_shift_m":max_shift,"source":"Godot skater.gd apply_motion + pose_shoulders; authored reference-inspired phrase, not mocap"}))
	file.close()
	print("SHOULDER_STUDY frames=",frames.size()," max_shoulder_shift_m=",max_shift)
	actor.queue_free()
	quit(0)
