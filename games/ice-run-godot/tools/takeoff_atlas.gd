extends SceneTree
## Plays a recorded clip's jumps (tools/takeoff_clip.mjs, tools/landing_clip.mjs) through the real
## skater script and exports the athlete's bone transforms at a few moments of each, with the takeoff
## and landing profiles and the natural free foot off ("before") and on ("after"), for
## tools/render_takeoff_atlas.py. A clip may name its own moments, each anchored to the jump's load,
## takeoff or landing; without them, four moments of the takeoff.
##   godot4 --headless --path games/ice-run-godot --script res://tools/takeoff_atlas.gd -- --clip=<clip.json> --out=<poses.json>
## --trace=1 prints the takeoff and landing weights at each captured moment.
## Frames are delivered at 60 Hz (every other sim tick), as steadily as a quiet bridge would.
## Presentation tooling only. Outside every test glob.

const DT := 1.0/60.0
# [label, anchor (load, takeoff, land), sim ticks from it]
const MOMENTS := [["load 40%","load",14],["load 80%","load",29],["last on ice","takeoff",-1],["air +0.1 s","takeoff",12]]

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

## The frame indexes to capture for one jump, one per moment.
func targets(jump: Dictionary, moments: Array) -> Array[int]:
	var anchors := {"load":int(jump.loadAt),"takeoff":int(jump.takeoffAt),"land":int(jump.get("landAt",-1))}
	var out: Array[int] = []
	for moment in moments:
		var at := int(anchors.get(str(moment[1]),-1))
		out.append(-1 if at < 0 else mini(at+int(moment[2]),jump.frames.size()-1))
	return out

func play(jump: Dictionary, enhanced: bool, moments: Array) -> Array:
	var actor := Node3D.new()
	actor.set_script(load("res://scripts/skater.gd"))
	actor.model_path = "res://assets/generated/skater-athlete.glb"
	actor.effects_active = false
	root.add_child(actor)
	actor.set_process(false)
	actor.face_rng.seed = 1
	actor.takeoff_profiles = enhanced
	actor.natural_free_foot = enhanced
	actor.landing_profiles = enhanced
	var frames: Array = jump.frames
	var wanted := targets(jump,moments)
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
				if not arg("trace").is_empty():
					print("TRACE ",jump.name," ",enhanced," ",k," checkout=",snappedf(actor.checkout_amount(),.01)," landing=",snappedf(actor.landing_amount(),.01),
						" kind=",actor.landing_kind," hold=",snappedf(actor.landing_hold,.01)," takeoff_w=",snappedf(actor.takeoff_w,.01)," exit_left=",snappedf(actor.landing_exit_left,.01))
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
	var moments: Array = clip.get("moments",MOMENTS)
	var rows: Array = []
	for jump in clip.jumps:
		if targets(jump,moments).has(-1):
			push_error("Jump "+str(jump.name)+" never reaches a moment the clip asks for")
			quit(1)
			return
		var before := play(jump,false,moments)
		var after := play(jump,true,moments)
		var columns: Array = []
		for k in moments.size():
			columns.append({"label":moments[k][0],"before":before[k],"after":after[k]})
		var row := {"name":jump.name,"landed":jump.landed,"fall":jump.fall,"calls":jump.calls,"columns":columns}
		for key in ["call","shortBy","twoFoot","stepOut","quality"]:
			if jump.has(key): row[key] = jump[key]
		rows.append(row)
		print("TAKEOFF_ATLAS ",jump.name," landed=",jump.landed," calls=",jump.calls)
	var file := FileAccess.open(out_path,FileAccess.WRITE)
	file.store_string(JSON.stringify({"setup":clip.get("setup","default"),"rows":rows,
		"source":"Godot skater.gd driven by sim frames from tools/takeoff_clip.mjs; takeoff profiles are artist-authored, not mocap"}))
	file.close()
	quit(0)
