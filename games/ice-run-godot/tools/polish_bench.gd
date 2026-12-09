extends SceneTree
# Presentation polish bench: 60 s of showcase skating, frame-time percentiles.
# Not part of any test glob; run with: godot4 --path games/ice-run-godot --script tools/polish_bench.gd
var frames := 0
var samples: Array[float] = []
var gpu: Array[float] = []
var cpu: Array[float] = []
var main: Node
var t0 := 0
var vp_rid: RID
var started := false
var warm := 0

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
	if samples.size() == 1800:
		main.camera_mode = 3
	if samples.size() in [2000, 3000]:
		root.get_texture().get_image().save_png("%s/graze-%d.png" % [OS.get_environment("POLISH_GRAZE_DIR"), samples.size()])
	if samples.size() >= 3600:
		report()
		return true
	return false

func pct(a: Array[float], p: float) -> float:
	var s := a.duplicate()
	s.sort()
	return s[clampi(int(s.size() * p), 0, s.size() - 1)]

func report() -> void:
	var over := 0
	for v in samples:
		if v > 16.7:
			over += 1
	print("POLISH_BENCH frames=%d dt_p50=%.2f dt_p95=%.2f dt_p99=%.2f dt_max=%.2f over16.7=%d gpu_p99=%.2f cpu_p99=%.2f" % [
		samples.size(), pct(samples, .5), pct(samples, .95), pct(samples, .99),
		pct(samples, 1.0), over, pct(gpu, .99), pct(cpu, .99)])