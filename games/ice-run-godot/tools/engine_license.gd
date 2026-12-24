extends SceneTree
## Writes Godot's own licence and its third-party notices, from the engine that made the export:
##   godot4 --headless --path games/ice-run-godot --script res://tools/engine_license.gd -- <file>

func _init() -> void:
	var file := FileAccess.open(OS.get_cmdline_user_args()[0],FileAccess.WRITE)
	file.store_string("EDGEWORK is made with Godot Engine %s.\n\n%s\n" % [Engine.get_version_info().string,Engine.get_license_text()])
	file.store_string("\n\nThird-party components in Godot Engine\n\n")
	for part in Engine.get_copyright_info():
		file.store_string(str(part.name)+"\n")
		for piece in part.parts:
			file.store_string("  (c) %s\n  License: %s\n" % ["\n  (c) ".join(piece.copyright),piece.license])
	var licenses := Engine.get_license_info()
	for id in licenses:
		file.store_string("\n\n---- %s ----\n\n%s\n" % [id,licenses[id]])
	file.close()
	quit()
