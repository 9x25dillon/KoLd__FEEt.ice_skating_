extends SceneTree
# What a swinging ponytail (fx/hair.gd) does, model by model, one line of JSON each, for tests/hair.test.mjs.
#   godot4 --headless --path games/ice-run-godot --script tools/hair_check.gd
# Angles are of the line from tie to tip: up from level, and round from straight behind her face.
const Skater = preload("res://scripts/skater.gd")
const Hair = preload("res://fx/hair.gd")
const MODELS := ["skater-athlete","skater-rival-katya","skater-rival-noor","coach-mara"]

func _initialize() -> void:
	run()

func run() -> void:
	await process_frame
	for name in MODELS:
		var her = Skater.new()
		her.model_path = "res://assets/generated/%s.glb" % name
		root.add_child(her)
		her.set_process(false)
		var bones: Dictionary = her.bone_ids.duplicate()
		var before := bones.keys().map(func(b): return her.skeleton.get_bone_global_pose(bones[b]))
		var hair = Hair.new()
		hair.by_hand = true
		her.add_child(hair)
		var out := {"model":name,"swings":hair.fit()}
		if out.swings:
			out.hang = skate(her,hair,60,0.0,0.0)
			out.glide = skate(her,hair,60,8.0,0.0)
			for rate in [30,60,144]:
				out["spin%d" % rate] = skate(her,hair,rate,0.0,4.0)
			# Held, as in a photo: it goes nowhere.
			hair.held = true
			var was: Vector3 = hair.ends()[1]
			hair.swing(.1)
			out.held = was.distance_to(hair.ends()[1])
			hair.held = false
			out.bow = cut(her,hair,.8,0.0)
			out.sit = cut(her,hair,0.0,.45)
			out.start = stall(her,hair,0,1.0/60.0)
			out.stall = stall(her,hair,90,.25)
		var after := bones.keys().map(func(b): return her.skeleton.get_bone_global_pose(bones[b]))
		out.others_still = before==after
		print("HAIR ",JSON.stringify(out))
		her.queue_free()
	print("GIVEN ",JSON.stringify(await given()))
	quit()

# The bench and the podium as the game opens them: which of their skaters the pack gave hair, and whether it swings.
func given() -> Dictionary:
	var pack = load("res://fx/fx_pack.gd").new()
	var you = Skater.new()
	pack.main = {"skater":you}
	var model := "res://assets/generated/skater-athlete.glb"
	var bench = load("res://scripts/kiss_cry.gd").new()
	var podium = load("res://scripts/podium.gd").new()
	for scene in [bench,podium]:
		root.add_child(scene)
		pack.hair_for_all(scene,false)
	bench.present(model,{},{"sequence":[{"clip":"kc.wait","seconds":1.0}],"coachSequence":[]})
	podium.present([{"place":1,"name":"Noor","you":false},{"place":2,"name":"You","you":true}],{"Noor":{"model":"skater-rival-noor"}},model,{})
	await process_frame
	await process_frame
	var out := {}
	for scene in {"bench":bench,"podium":podium}.values():
		for one in scene.get_children().filter(func(c): return c is Skater):
			var on: Array = one.get_children().filter(func(c): return c is Hair)
			out[("bench " if scene==bench else "podium ")+one.model_path.get_file().get_basename()] = on.map(func(h): return not h.ends().is_empty())
	pack.free()
	you.free()
	return out

# Another clip starts, and from one frame to the next her head is bowed, or she is sitting: how far up that throws the
# tail.
func cut(her, hair, bowed: float, lower: float) -> float:
	skate(her,hair,60,0.0,0.0)
	var bones: Skeleton3D = her.skeleton
	var head := bones.find_bone("Head")
	var hips := bones.find_bone("Hips")
	bones.set_bone_pose_rotation(head,bones.get_bone_pose_rotation(head)*Quaternion(Vector3.RIGHT,bowed))
	bones.set_bone_pose_position(hips,bones.get_bone_pose_position(hips)+Vector3.DOWN*lower)
	var most := -90.0
	for i in 60:
		hair.swing(1.0/60.0)
		most = maxf(most,rad_to_deg(asin((hair.ends()[1]-hair.ends()[0]).normalized().y)))
	bones.reset_bone_poses()
	return most

# A glide with one long frame in it, as when the game stutters, or none: how far up the tail is thrown from there on.
func stall(her, hair, at: int, long: float) -> float:
	her.transform = Transform3D.IDENTITY
	hair.reset()
	var most := -90.0
	for i in at+60:
		var dt := long if i==at else 1.0/60.0
		her.position += Vector3(0,0,-8.0*dt)
		hair.swing(dt)
		if i>=at:
			most = maxf(most,rad_to_deg(asin((hair.ends()[1]-hair.ends()[0]).normalized().y)))
	return most

# Two seconds of it, from a stand: forward at `speed` m/s, turning `turns` times a second.
func skate(her, hair, rate: int, speed: float, turns: float) -> Dictionary:
	her.transform = Transform3D.IDENTITY
	hair.reset()
	var dt := 1.0/float(rate)
	var inside := 0.0
	var stretched := 0.0
	for i in rate*2:
		her.rotate_y(turns*TAU*dt*minf(1.0,float(i)*dt/.5))
		her.position += Vector3(0,0,-speed*dt)
		hair.swing(dt)
		var solid: Array = hair.solids()
		for k in range(1,hair.at.size()):
			inside = maxf(inside,hair.at[k].distance_to(Hair.push_out(hair.at[k],solid)))
			stretched = maxf(stretched,absf(hair.at[k].distance_to(hair.at[k-1])/hair.tail.long[k-1]-1.0))
	var way: Vector3 = (hair.ends()[1]-hair.ends()[0]).normalized()
	var behind: Vector3 = -hair.carried(hair.head).basis.z
	return {"up":rad_to_deg(asin(way.y)),"round":rad_to_deg(Vector2(behind.x,behind.z).angle_to(Vector2(way.x,way.z))),"inside":inside,"stretched":stretched}
