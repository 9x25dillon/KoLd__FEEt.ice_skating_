extends SceneTree
# Photosensitivity option harness: venue flash base, policy off/on, screen-fx gate,
# and the settings row. Outside every test glob.
var main: Node
var stage := 0
var frames := 0

func _initialize() -> void:
	var scene := load("res://scenes/main.tscn") as PackedScene
	main = scene.instantiate()
	root.add_child(main)
	root.size = Vector2i(1920, 1080)

func flash() -> float:
	return float(main.arena.crowd_material.get_shader_parameter("flash_strength"))

func _process(_delta: float) -> bool:
	frames += 1
	match stage:
		0:
			if main.link != null and main.link.operational:
				main.start_game("showcase", 0, false, {"character": "career", "program": ["glide", "spin", "jump"]})
				stage = 1
		1:
			if main.playing and frames > 240:
				print("FLASH_BASE %.2f policy=%.1f" % [flash(), main.arena.flash_policy])
				main.flashes_enabled = false
				main.apply_flash_policy()
				main.broadcast.set_screen_fx({"celebrate": 1.0, "impact": 1.0, "speed_norm": .5, "vignette": .26})
				stage = 2
		2:
			if frames > 260:
				# The game drives set_screen_fx every frame, so probe the gate synchronously.
				main.broadcast.set_screen_fx({"celebrate": 1.0, "impact": 1.0, "speed_norm": .5, "vignette": .26})
				var cel := float(main.broadcast.screen_fx_mat.get_shader_parameter("celebrate"))
				var imp := float(main.broadcast.screen_fx_mat.get_shader_parameter("impact"))
				print("FLASH_OFF crowd=%.2f celebrate=%.2f impact=%.2f" % [flash(), cel, imp])
				if flash() != 0.0 or cel != 0.0 or imp != 0.0:
					print("FLASH_FAIL")
					return true
				main.flashes_enabled = true
				main.apply_flash_policy()
				stage = 3
		3:
			if frames > 280:
				main.broadcast.set_screen_fx({"celebrate": 1.0, "impact": 1.0, "speed_norm": .5, "vignette": .26})
				var cel := float(main.broadcast.screen_fx_mat.get_shader_parameter("celebrate"))
				print("FLASH_ON crowd=%.2f celebrate=%.2f" % [flash(), cel])
				if flash() <= 0.0 or cel != 1.0:
					print("FLASH_FAIL")
					return true
				main.show_page("settings")
				stage = 4
		4:
			if frames > 300:
				var found := false
				for c in main.menu.get_children():
					if c is Button and str(c.text).begins_with("Flashes & flashbulbs:"):
						found = true
				print("FLASH_SETTINGS_ROW %s" % found)
				print("FLASH_PASS" if found else "FLASH_FAIL")
				return true
	return false