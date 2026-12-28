extends SceneTree
## Loads every script, shader and scene of the project once. Run by tools/starts_check.mjs, which reads
## the output: Godot prints parse and compile errors but still exits 0.
## The CHECKING lines go to stderr like the errors do, so they stay in order: a shader error does not
## name its own file.

const KINDS := ["gd", "gdshader", "tscn"]
## Node's copy of the engine, and packaged builds.
const NOT_OURS := ["res://runtime", "res://exports"]

func _init() -> void:
	var count := 0
	for path in files("res://"):
		printerr("CHECKING ", path)
		count += 1
		var loaded := load(path)
		if loaded == null:
			printerr("ERROR: Could not load ", path)
		elif loaded is Shader:
			# Loading only reads the text. Godot compiles it, and reports errors, once its uniforms are asked for.
			(loaded as Shader).get_shader_uniform_list()
	printerr("CHECKED ", count)
	quit()

func files(folder: String) -> Array[String]:
	var found: Array[String] = []
	for name in DirAccess.get_files_at(folder):
		if name.get_extension() in KINDS:
			found.append(folder.path_join(name))
	for name in DirAccess.get_directories_at(folder):
		var inner := folder.path_join(name)
		if not name.begins_with(".") and inner not in NOT_OURS:
			found.append_array(files(inner))
	return found
