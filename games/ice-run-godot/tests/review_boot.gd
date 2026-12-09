extends SceneTree
# Independent reviewer boot-cover harness (qwen). Headless checks of scripts/boot.gd:
# warm_key logic, headless marker no-op, input swallow while the cover is up, cover
# frees after the game loads, and current_scene becomes main.tscn (not the boot cover).
# Run: godot4 --headless --path games/ice-run-godot --script res://tests/review_boot.gd
var failures := 0
var checks := 0

func check(n: String, ok: bool, d: String = "") -> void:
	checks += 1
	if not ok: failures += 1
	print("CHECK %s %s %s" % [n, "PASS" if ok else "FAIL", d])

func info(k: String, v: Variant) -> void:
	print("INFO %s %s" % [k, str(v)])

func _init() -> void:
	call_deferred("_run")

func _run() -> void:
	get_root().size = Vector2i(1440, 900)
	var boot := load("res://scripts/boot.gd")
	var key := str(boot.warm_key())
	check("warm_key_nonempty", key.length() > 0, key)
	check("warm_key_gpu_pipe_method", key.contains("|"), key)
	# Headless must never write the warm marker (boot.gd:22 guard).
	boot.mark_pipelines_warm()
	check("headless_marker_not_written", not FileAccess.file_exists("user://pipelines-warm.txt"), "headless skips the marker")
	var inst: Node = load("res://scenes/boot.tscn").instantiate()
	get_root().add_child(inst) # _ready runs to its first await; the cover exists now
	var ev := InputEventKey.new()
	ev.physical_keycode = KEY_SPACE
	ev.pressed = true
	get_root().push_input(ev)
	check("cover_swallows_input", get_root().is_input_handled(), "a key press is handled while the cover is up")
	var freed := false
	for i in 90:
		await process_frame
		if not is_instance_valid(inst):
			freed = true
			break
	check("cover_freed", freed, "the boot cover queue_free's once the game is loaded")
	var cs := current_scene
	check("current_scene_is_main", cs != null and str(cs.scene_file_path).ends_with("main.tscn"), str(cs.scene_file_path) if cs != null else "null")
	print("SUMMARY checks=%d failures=%d" % [checks, failures])
	quit(1 if failures > 0 else 0)
