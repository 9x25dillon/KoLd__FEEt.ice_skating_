extends SceneTree
# Motion audit: stills at the decisive moments of a showcase program, follow camera.
# Outside every test glob. Run solo: godot4 --path games/ice-run-godot --script tools/polish_motion.gd
var main: Node
var frames := 0
var started := false
var prev_phase := 0
var prev_move := 0
var taken := {}
var apex_pending := false
var land_pending := false

func _initialize() -> void:
	var scene := load("res://scenes/main.tscn") as PackedScene
	main = scene.instantiate()
	root.add_child(main)
	root.size = Vector2i(1920, 1080)

func snap(key: String) -> void:
	if taken.has(key):
		return
	taken[key] = true
	root.get_texture().get_image().save_png("%s/motion-%s.png" % [OS.get_environment("POLISH_MOTION_DIR"), key])
	print("MOTION_SNAP %s tick=%s" % [key, str(main.frame.state.get("tick", -1))])

func _process(_delta: float) -> bool:
	frames += 1
	if not started:
		if main.link != null and main.link.operational:
			main.start_game("showcase", 0, false, {"character": "career", "program": ["glide", "crossover", "jump", "spin", "pose"]})
			started = true
		return false
	if frames < 180 or main.frame.is_empty():
		return false
	var s: Dictionary = main.frame.state
	var j: Dictionary = s.get("jump", {}) if s.get("jump") is Dictionary else {}
	var phase := int(j.get("phase", 0))
	var move := int(s.get("move", 0))
	if prev_phase == 1 and phase == 2:
		snap("takeoff")
		apex_pending = true
	if apex_pending and phase == 2 and float(j.get("t", 0.0)) > .22:
		snap("apex")
		apex_pending = false
	if prev_phase == 2 and phase != 2:
		land_pending = true
	if land_pending and frames % 2 == 0:
		snap("landing")
		land_pending = false
	if move == 3 and prev_move != 3:
		await_spin = 12
	if await_spin > 0:
		await_spin -= 1
		if await_spin == 0:
			snap("spin")
	var vel := Vector2(float(s.vel.x), float(s.vel.y))
	var head := Vector2(float(s.heading.x), float(s.heading.y))
	if vel.length() > 2.0 and phase != 2 and vel.normalized().dot(head.normalized()) < -.6:
		snap("backward")
	if move == 5 or move == 4:
		snap("line")
	prev_phase = phase
	prev_move = move
	if taken.size() >= 6 and frames > 600:
		print("MOTION_DONE %d stills" % taken.size())
		return true
	if frames > 5400:
		print("MOTION_DONE %d stills (timeout)" % taken.size())
		return true
	return false

var await_spin := 0