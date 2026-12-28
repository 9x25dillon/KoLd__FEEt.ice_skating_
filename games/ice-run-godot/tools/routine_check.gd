extends SceneTree
# The routine stage, every routine on the shelf played through once.
#   godot4 --path games/ice-run-godot --script tools/routine_check.gd -- --capture --fx --dir DIR [--routine ID]
#     (the first on the shelf, or that one) a picture and the arm bones of every frame, both looks side by side, from the video camera's angle with no
#     perspective, for tools/video-pose/routine/check_arms.py
#   godot4 --headless ... without --dir
#     opens it, goes down the shelf, steps through every frame of each in each look, leaves, and says whether the game got everything back
var main
var stage
const BONES := ["ArmL","ForearmL","HandL","ArmR","ForearmR","HandR","ThighL","ShinL","FootL","ThighR","ShinR","FootR","Hips","Head"]
func _initialize() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	run()
func run() -> void:
	var t0 := Time.get_ticks_msec()
	while main.frame.is_empty() or not main.link.operational:
		await process_frame
		if Time.get_ticks_msec()-t0>25000: print("ROUTINE_FAIL no bridge"); quit(1); return
	main.playing = false
	main.show_page("home")
	await create_timer(.5).timeout
	var a := OS.get_cmdline_user_args()
	var before := around()
	main.fx_pack.open_routine()
	stage = main.fx_pack.panel
	if stage == null:
		print("ROUTINE_FAIL it did not open"); quit(1); return
	await create_timer(1.0).timeout
	stage.set_process(false)
	if "--routine" in a:
		var want := a[a.find("--routine")+1]
		for k in stage.shelf.size():
			if stage.data.id!=want: press(KEY_DOWN); await process_frame
		if stage.data.id!=want:
			print("ROUTINE_FAIL no routine ",want); quit(1); return
	if "--dir" in a:
		await pictures(a[a.find("--dir")+1])
		quit()
		return
	for k in stage.shelf.size():
		var held := 0.0
		var top := 0.0          # how high a blade is at the top of a jump
		var under := 0.0        # and how far one ever goes into the ice
		for look in 3:
			stage.put_look(look,true)
			for i in stage.frames.size():
				play(i)
				for made in [stage.wire,stage.real]:
					if made.visible:
						held = maxf(held,made.her.bone_head("HandR").distance_to(made.steel_of(1))*stage.grips[i][3])
						var low := minf(made.blade_world(0).y,made.blade_world(1).y)
						top = maxf(top,low)
						under = maxf(under,-low)
		print("ROUTINE ",stage.data.id," frames ",stage.frames.size()," hand to skate ",snappedf(held,.001)," off the ice ",snappedf(top,.001)," into it ",snappedf(under,.001))
		press(KEY_DOWN)
		await process_frame
	stage.set_process(true)
	press(KEY_ESCAPE)
	await create_timer(.8).timeout
	var after := around()
	print("ROUTINE left ",main.fx_pack.panel==null)
	print("ROUTINE given back ",before==after,"" if before==after else " %s -> %s" % [before,after])
	quit()

func press(code: Key) -> void:
	var key := InputEventKey.new()
	key.keycode = code
	key.physical_keycode = code
	key.pressed = true
	Input.parse_input_event(key)
	Input.flush_buffered_events()

# What the stage borrows from the game.
func around() -> Array:
	return [main.skater.visible,main.venue_hold,main.overlay.modulate,main.root.modulate,main.get_child_count(),main.root.get_child_count(),root.get_camera_3d()==main.camera]

func play(i: int) -> void:
	stage.clock = float(i)/stage.fps
	stage.strike(1.0/stage.fps)

func pictures(dir: String) -> void:
	stage.video_eye = true
	stage.modulate = Color(1,1,1,0)
	stage.put_look(2,true)
	# Without the light on the ice: with no perspective a jump's coil lies over the skates.
	if stage.ink != null:
		stage.ink.clear()
		stage.ink = null
	var eye := Camera3D.new()
	eye.projection = Camera3D.PROJECTION_ORTHOGONAL
	eye.size = 2.4
	eye.far = 200
	root.add_child(eye)
	eye.make_current()
	var out := {"wire":[],"real":[],"mid":[],"hair":[]}
	stage.last_frame = -1.0
	for k in 30:
		play(0)
	for k in 6:
		await process_frame
	var jobs: Array = []
	for i in stage.frames.size():
		play(i)
		for pair in [["wire",stage.wire],["real",stage.real]]:
			var row := {}
			for bone in BONES:
				var p: Vector3 = pair[1].place(bone)
				row[bone] = [p.x,p.y,p.z]
			out[pair[0]].append(row)
		var mid := Vector3(stage.frames[i][0],1.12+stage.air[i],stage.frames[i][1])
		var down := deg_to_rad(stage.video_lens()[0])
		var across := deg_to_rad(stage.video_lens()[1])
		out.mid.append([mid.x,mid.y,mid.z])
		# Where the ponytail is tied and where it ends.
		out.hair.append(stage.real.hair.ends().map(func(p): return [p.x,p.y,p.z]))
		eye.global_position = mid+Vector3(-sin(across)*cos(down),sin(down),cos(across)*cos(down))*20.0
		eye.look_at(mid)
		await RenderingServer.frame_post_draw
		var picture := root.get_texture().get_image()
		var path := "%s/%05d.jpg" % [dir,i]
		jobs.append(WorkerThreadPool.add_task(func(): picture.save_jpg(path,.9)))
	for job in jobs:
		WorkerThreadPool.wait_for_task_completion(job)
	var f := FileAccess.open(dir+"/bones.json",FileAccess.WRITE)
	f.store_string(JSON.stringify(out))
	f.close()
	print("ROUTINE pictures ",stage.frames.size())
