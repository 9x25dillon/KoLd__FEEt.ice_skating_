extends SceneTree
# Presentation polish bench: 60 s of showcase skating, frame-time percentiles.
# Not part of any test glob; run with: godot4 --path games/ice-run-godot --script tools/polish_bench.gd
var frames := 0
var samples: Array[float] = []
var gpu: Array[float] = []
var cpu: Array[float] = []
var ctx: Array[String] = []
var main: Node
var t0 := 0
var vp_rid: RID
var started := false
var warm := 0
var graze := 0
var prev_jb := ""

func _initialize() -> void:
	var scene := load("res://scenes/main.tscn") as PackedScene
	main = scene.instantiate()
	root.add_child(main)
	root.size = Vector2i(1920, 1080)
	vp_rid = root.get_viewport_rid()
	RenderingServer.viewport_set_measure_render_time(vp_rid, true)

func _process(_delta: float) -> bool:
	if not started:
		if main.link != null and main.link.operational:
			main.start_game("showcase", 0, false, {"character": "career", "program": ["glide", "spin", "jump", "pose"]})
			started = true
			t0 = Time.get_ticks_usec()
		return false
	frames += 1
	warm += 1
	if warm <= 120:
		t0 = Time.get_ticks_usec()
		return false
	var now := Time.get_ticks_usec()
	samples.append(float(now - t0) / 1000.0)
	t0 = now
	gpu.append(RenderingServer.viewport_get_measured_render_time_gpu(vp_rid))
	cpu.append(RenderingServer.viewport_get_measured_render_time_cpu(vp_rid))
	var s: Dictionary = main.frame.state if main.frame.has("state") else {}
	var j: Dictionary = s.get("jump", {}) if s.get("jump") is Dictionary else {}
	var card = main.frame.get("elementCard")
	var jb := str(main.arena.jumbotron_last)
	var jb_changed := jb != prev_jb
	prev_jb = jb
	ctx.append("tick=%s move=%s phase=%s track=%s card=%s traces=%s jb_changed=%s" % [
		str(s.get("tick", -1)), str(s.get("move", -1)), str(j.get("phase", -1)),
		str(main.frame.get("track", -1)),
		str(card.get("kind")) if card is Dictionary else "-",
		str(main.arena.trace_mesh.visible_instance_count) if main.arena.trace_mesh != null else "-",
		str(jb_changed)])
	if samples.size() == 1800:
		main.camera_mode = 3
	if samples.size() >= 3600:
		if graze == 0:
			report()
		# Stills after the measured window: the 1080p GPU readback + PNG encode costs
		# ~400 ms on the main thread and must never land inside the distribution.
		graze += 1
		if graze >= 2:
			root.get_texture().get_image().save_png("%s/graze-%d.png" % [OS.get_environment("POLISH_GRAZE_DIR"), graze])
			return true
		return false
	return false

func pct(a: Array[float], p: float) -> float:
	var s := a.duplicate()
	s.sort()
	return s[clampi(int(s.size() * p), 0, s.size() - 1)]

func report() -> void:
	var over := 0
	var over33 := 0
	for v in samples:
		if v > 16.7:
			over += 1
		if v > 33.3:
			over33 += 1
	print("POLISH_BENCH frames=%d dt_p50=%.2f dt_p95=%.2f dt_p99=%.2f dt_max=%.2f over16.7=%d over33.3=%d gpu_p99=%.2f cpu_p99=%.2f" % [
		samples.size(), pct(samples, .5), pct(samples, .95), pct(samples, .99),
		pct(samples, 1.0), over, over33, pct(gpu, .99), pct(cpu, .99)])
	var idx := []
	for i in samples.size():
		idx.append(i)
	idx.sort_custom(func(a, b): return samples[a] > samples[b])
	for k in 5:
		var i: int = idx[k]
		print("POLISH_HITCH dt=%.1f at_sample=%d %s gpu=%.2f cpu=%.2f" % [samples[i], i, ctx[i], gpu[i], cpu[i]])
	for i in samples.size():
		if samples[i] > 16.7:
			print("POLISH_OVER dt=%.1f at_sample=%d %s gpu=%.2f" % [samples[i], i, ctx[i], gpu[i]])