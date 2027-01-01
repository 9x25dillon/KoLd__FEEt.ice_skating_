extends Node
signal received(op: String, data: Dictionary)
signal failed(message: String)
var pipe: FileAccess
var error_pipe: FileAccess
var process_id := -1
var node_cmd := "node"
var serial := 0
var pending: Dictionary = {}
var buffer := PackedByteArray()
var last_reply := 0
var operational := false
var faulted := false
# Test harness only: set before add_child to resolve bridge/ and runtime/ under another folder,
# so the missing-file diagnostics can be checked without touching the real runtime/.
var base_dir_override := ""

func _ready() -> void:
	var is_editor := OS.has_feature("editor")
	# ICE_RUN_NODE first, then the Node a playtest package carries (tools/playtest.mjs), then PATH.
	var node_path := OS.get_environment("ICE_RUN_NODE")
	if node_path.is_empty():
		var carried := OS.get_executable_path().get_base_dir().path_join("node/node.exe" if OS.get_name() == "Windows" else "node/bin/node")
		node_path = carried if not is_editor and FileAccess.file_exists(carried) else "node"
	node_cmd = node_path
	var base_dir := ProjectSettings.globalize_path("res://") if is_editor else OS.get_executable_path().get_base_dir()
	if not base_dir_override.is_empty():
		base_dir = base_dir_override
	var host := base_dir.path_join("bridge/host.mjs")
	if not FileAccess.file_exists(host):
		fail("Missing bridge file (%s). %s" % [host, "Run `node games/ice-run-godot/tools/prepare.mjs` in the repository before starting." if is_editor else "Keep bridge/, runtime/ and ice-run.pck alongside ice-run.x86_64."])
		return
	for rel in ["runtime/sim/solver.js", "runtime/tracks.json", "runtime/source-manifest.json"]:
		var required := base_dir.path_join(rel)
		if not FileAccess.file_exists(required):
			fail("Missing simulation runtime file (%s). %s" % [required, "Run `node games/ice-run-godot/tools/prepare.mjs` before starting." if is_editor else "Keep the full runtime/ folder alongside ice-run.x86_64 and check SHA256SUMS."])
			return
	var save_dir := OS.get_user_data_dir()
	if "--smoke-test" in OS.get_cmdline_user_args() or "--capture" in OS.get_cmdline_user_args():
		var kept := save_dir.path_join("best-ghosts")
		save_dir = save_dir.path_join("test-runs/%d" % OS.get_process_id())
		# --capture-race films the saved ghost: a copy of it, as a test run never writes to the player's own saves.
		if "--capture" in OS.get_cmdline_user_args() and DirAccess.dir_exists_absolute(kept):
			DirAccess.make_dir_recursive_absolute(save_dir.path_join("best-ghosts"))
			for name in DirAccess.get_files_at(kept): DirAccess.copy_absolute(kept.path_join(name),save_dir.path_join("best-ghosts").path_join(name))
	var task := OS.execute_with_pipe(node_path, [host, save_dir], false)
	if task.is_empty():
		fail("Could not launch Node (`%s`). Install Node.js 24.19+ or 26 on PATH, or set ICE_RUN_NODE to an absolute node executable." % node_path)
		return
	pipe = task.stdio
	error_pipe = task.stderr
	process_id = task.pid
	last_reply = Time.get_ticks_msec()
	send("hello")

func send(op: String, payload: Dictionary = {}) -> void:
	if pipe == null or faulted:
		return
	# The wait starts now if nothing was outstanding: time spent idle in a menu is not a late reply.
	if pending.is_empty():
		last_reply = Time.get_ticks_msec()
	serial += 1
	payload = payload.duplicate()
	payload.op = op
	payload.id = serial
	pending[serial] = op
	pipe.store_buffer((JSON.stringify(payload) + "\n").to_utf8_buffer())
	if pipe.get_error() != OK:
		fail("The skating engine stopped accepting input. Restart the game.")

func busy() -> bool:
	return not pending.is_empty()

func _process(_dt: float) -> void:
	if pipe == null or faulted:
		return
	# Drain every ready chunk from the pipe: the initial hello catalog exceeds 64 KiB,
	# and cold Vulkan pipeline compilation can pause the first frame past 10 s.
	var got_bytes := false
	while buffer.size() <= 1048576:
		var chunk := pipe.get_buffer(65536)
		if chunk.is_empty():
			break
		got_bytes = true
		buffer.append_array(chunk)
	if got_bytes:
		last_reply = Time.get_ticks_msec()
		while true:
			var end := buffer.find(10)
			if end < 0:
				break
			var line := buffer.slice(0, end).get_string_from_utf8()
			buffer = buffer.slice(end + 1)
			var value = JSON.parse_string(line)
			if not value is Dictionary:
				fail("Invalid engine response.")
				return
			var op: String = pending.get(int(value.get("id", 0)), "")
			pending.erase(int(value.get("id", 0)))
			last_reply = Time.get_ticks_msec()
			if not value.get("ok", false):
				failed.emit(str(value.get("error", "Engine command failed")))
				continue
			operational = true
			if value.get("saveError") != null:
				failed.emit(str(value.saveError))
			received.emit(op, value.data)
	if buffer.size() > 1048576:
		fail("Engine response exceeded its limit.")
	elif busy() and process_id > 0 and not OS.is_process_running(process_id):
		var details := error_pipe.get_buffer(4096).get_string_from_utf8().strip_edges() if error_pipe != null else ""
		fail("Ice Lab exited before answering %s (Node `%s`; Node.js 24.19+ or 26 required). %s" % [str(pending.values()), node_cmd, details.left(400)])
	elif busy() and Time.get_ticks_msec() - last_reply > (30000 if not operational else 10000):
		var details := error_pipe.get_buffer(4096).get_string_from_utf8().strip_edges() if error_pipe != null else ""
		fail("Ice Lab did not respond to %s (Node `%s`). %s" % [str(pending.values()), node_cmd, details.left(400)])

func fail(message: String) -> void:
	faulted = true
	operational = false
	failed.emit(message)

func _exit_tree() -> void:
	if pipe:
		pipe.close()
		pipe = null
	if error_pipe:
		error_pipe.close()
		error_pipe = null
	if process_id > 0 and OS.is_process_running(process_id):
		OS.kill(process_id)
