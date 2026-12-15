extends SceneTree
# Photo mode harness: enter, orbit, save, exit; asserts HUD state and the saved file.
# Outside every test glob. Run: godot4 --path games/ice-run-godot --script tools/polish_photo.gd
var main: Node
var stage := 0
var frames := 0
var saved_path := ""

func _initialize() -> void:
	var scene := load("res://scenes/main.tscn") as PackedScene
	main = scene.instantiate()
	root.add_child(main)
	root.size = Vector2i(1920, 1080)

func _process(_delta: float) -> bool:
	frames += 1
	match stage:
		0:
			if main.link != null and main.link.operational:
				main.start_game("showcase", 0, false, {"character": "career", "program": ["glide", "spin"]})
				stage = 1
		1:
			if main.playing and frames > 240:
				main.enter_photo_mode()
				stage = 2
		2:
			if frames > 260:
				var ok: bool = main.photo_mode and not main.overlay.visible and not main.broadcast.visible
				print("PHOTO_ENTER mode=%s overlay_hidden=%s hud_hidden=%s" % [main.photo_mode, not main.overlay.visible, not main.broadcast.visible])
				if not ok:
					return true
				main.photo_yaw += 1.2
				main.photo_pitch = .18
				main.photo_dist = 4.0
				stage = 3
		3:
			if frames > 280:
				main.save_photo()
				stage = 4
		4:
			if frames > 300:
				var dir := DirAccess.open("user://photos")
				var files := dir.get_files() if dir != null else PackedStringArray()
				print("PHOTO_SAVE files=%d toast=%s" % [files.size(), main.photo_toast.text])
				if files.size() > 0:
					saved_path = "user://photos/" + files[0]
					var img := Image.load_from_file(ProjectSettings.globalize_path(saved_path))
					print("PHOTO_IMAGE %dx%d" % [img.get_width(), img.get_height()])
				main.exit_photo_mode()
				stage = 5
		5:
			if frames > 320:
				print("PHOTO_EXIT mode=%s overlay_visible=%s" % [main.photo_mode, main.overlay.visible])
				if main.photo_mode or not main.overlay.visible:
					print("PHOTO_FAIL")
					return true
				main.resume_game()
				stage = 6
		6:
			if frames > 340:
				print("PHOTO_RESUME hud_visible=%s playing=%s" % [main.broadcast.visible, main.playing])
				print("PHOTO_PASS" if (main.broadcast.visible and main.playing and saved_path != "") else "PHOTO_FAIL")
				return true
	return false