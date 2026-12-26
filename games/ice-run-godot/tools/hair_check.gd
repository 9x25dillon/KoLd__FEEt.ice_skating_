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
		var after := bones.keys().map(func(b): return her.skeleton.get_bone_global_pose(bones[b]))
		out.others_still = before==after
		print("HAIR ",JSON.stringify(out))
		her.queue_free()
	quit()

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
