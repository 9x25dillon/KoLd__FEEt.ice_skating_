extends SceneTree
## Plays tools/takeoff_clip.mjs's six jumps through the real skater script and exports the athlete's
## bone transforms at four moments of each takeoff, with the takeoff profiles and the natural free
## foot off ("before") and on ("after"), for tools/render_takeoff_atlas.py.
##   godot4 --headless --path games/ice-run-godot --script res://tools/takeoff_atlas.gd -- --clip=<clip.json> --out=<poses.json>
## Frames are delivered at 60 Hz (every other sim tick), as steadily as a quiet bridge would.
## Presentation tooling only. Outside every test glob.

const DT := 1.0/60.0
# [label, sim ticks from the load's first frame, or from the takeoff when "air"]
const MOMENTS := [["load 40%",14,false],["load 80%",29,false],["last on ice",-1,true],["air +0.1 s",12,true]]

func _initialize() -> void:
	run.call_deferred()

func arg(name: String) -> String:
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--"+name+"="):
			return argument.trim_prefix("--"+name+"=")
	return ""

func deformation(actor: Node3D) -> Dictionary:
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

## The frame indexes to capture for one jump, in MOMENTS order.
func targets(jump: Dictionary) -> Array[int]:
	var load_at := int(jump.loadAt)
	var takeoff_at := int(jump.takeoffAt)
	var out: Array[int] = []
	for moment in MOMENTS:
		var offset := int(moment[1])
		out.append(takeoff_at+offset if bool(moment[2]) else load_at+offset)
	return out

func play(jump: Dictionary, enhanced: bool) -> Array:
	var actor := Node3D.new()
	actor.set_script(load("res://scripts/skater.gd"))
	actor.model_path = "res://assets/generated/skater-athlete.glb"
	actor.effects_active = false
	root.add_child(actor)
	actor.set_process(false)
	actor.face_rng.seed = 1
	actor.takeoff_profiles = enhanced
	actor.natural_free_foot = enhanced
	var frames: Array = jump.frames
	var wanted := targets(jump)
	var poses: Array = []
	poses.resize(wanted.size())
	actor.apply_frame(frames[0],true)
	var index := 0
	while index<frames.size():
		actor.apply_frame(frames[index])
		actor._process(DT)
		for k in wanted.size():
			if poses[k] == null and index>=wanted[k]:
				poses[k] = deformation(actor)
		index += 2
	actor.queue_free()
	return poses

func run() -> void:
	var clip_path := arg("clip")
	var out_path := arg("out")
	if clip_path.is_empty() or out_path.is_empty():
		push_error("Pass --clip=<takeoff_clip.mjs output> --out=<poses.json>")
		quit(1)
		return
	var clip = JSON.parse_string(FileAccess.get_file_as_string(clip_path))
	if not clip is Dictionary or not clip.has("jumps"):
		push_error("Not a takeoff clip: "+clip_path)
		quit(1)
		return
	var rows: Array = []
	for jump in clip.jumps:
		if int(jump.loadAt)<0 or int(jump.takeoffAt)<0:
			push_error("Jump "+str(jump.name)+" has no load or no takeoff")
			quit(1)
			return
		var before := play(jump,false)
		var after := play(jump,true)
		var columns: Array = []
		for k in MOMENTS.size():
			columns.append({"label":MOMENTS[k][0],"before":before[k],"after":after[k]})
		rows.append({"name":jump.name,"landed":jump.landed,"fall":jump.fall,"calls":jump.calls,"columns":columns})
		print("TAKEOFF_ATLAS ",jump.name," landed=",jump.landed," calls=",jump.calls)
	var file := FileAccess.open(out_path,FileAccess.WRITE)
	file.store_string(JSON.stringify({"setup":clip.get("setup","default"),"rows":rows,
		"source":"Godot skater.gd driven by sim frames from tools/takeoff_clip.mjs; takeoff profiles are artist-authored, not mocap"}))
	file.close()
	quit(0)
