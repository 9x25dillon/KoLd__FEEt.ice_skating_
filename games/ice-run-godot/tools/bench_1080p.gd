extends SceneTree
# Repeatable Milestone C hardware benchmark & visual capture harness for EDGEWORK.
# Runs the real res://scenes/main.tscn at 1920x1080 on Vulkan Forward+ without modifying game physics.
# Outputs JSON metrics + raw CSV frame times + 1920x1080 PNG screenshots into the output folder.
#
# Written by Antigravity for the 2026-11-22 Milestone C review (docs/performance-visual-review.md),
# where it measured P99 10.73 ms over 29,994 frames. It lived only in that agent's scratch folder;
# committed here unchanged except that the output folder is an argument, so the numbers can be
# re-measured from any checkout. Run it through tools/bench_1080p.mjs (isolated save, GPU readout).
#   godot4 --path games/ice-run-godot --fullscreen --resolution 1920x1080 --script res://tools/bench_1080p.gd \
#     -- --no-relaunch --bench-out=<dir> --bench-tag=<tag> --bench-seconds=<s>

var OUT_DIR := ProjectSettings.globalize_path("user://bench")
const WORKLOAD_SECONDS := 300.0

var main_node: Node3D
var t0_usec := 0
var phase := "init"
var phase_t := 0.0
var last_frame_usec := 0
var vp_rid: RID

var startup_events: Dictionary = {}
var warmup_frames: Array = []
var menu_frames: Array = []
var menu_transitions: Array = []
var steady_frames: Array = []
var camera_stats: Dictionary = {0: [], 1: [], 2: [], 3: []}
var block_stats: Dictionary = {0: [], 1: [], 2: [], 3: [], 4: []}
var venue_stats: Dictionary = {}
var stalls_over_33: Array = []

var block_index := -1
var block_clock := 0.0
var cam_timer := 0.0
var cam_seq := [0, 1, 2, 3]
var cam_seq_i := 0

var menu_plan: Array = []
var menu_step := 0
var menu_wait := 0.0
var pending_transition_label := ""
var capture_started := false
var warmup_step := 0
var warmup_wait := 0.0
var duration_override := WORKLOAD_SECONDS
var tag := "baseline"

func _initialize() -> void:
	t0_usec = Time.get_ticks_usec()
	last_frame_usec = t0_usec
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--bench-seconds="):
			duration_override = maxf(10.0, float(arg.trim_prefix("--bench-seconds=")))
		elif arg.begins_with("--bench-tag="):
			tag = arg.trim_prefix("--bench-tag=")
		elif arg.begins_with("--bench-out="):
			OUT_DIR = arg.trim_prefix("--bench-out=")
	DirAccess.make_dir_recursive_absolute(OUT_DIR)

	var win := root
	if DisplayServer.window_get_size() != Vector2i(1920, 1080):
		DisplayServer.window_set_size(Vector2i(1920, 1080))
	vp_rid = win.get_viewport_rid()
	RenderingServer.viewport_set_measure_render_time(vp_rid, true)

	var t_load0 := Time.get_ticks_usec()
	var packed: PackedScene = load("res://scenes/main.tscn")
	var t_load1 := Time.get_ticks_usec()
	main_node = packed.instantiate()
	var t_inst1 := Time.get_ticks_usec()
	root.add_child(main_node)
	var t_ready1 := Time.get_ticks_usec()

	# Prevent external desktop window-focus changes from pausing the automated 5-minute run.
	for conn in win.focus_exited.get_connections():
		win.focus_exited.disconnect(conn.callable)

	startup_events = {
		"scene_load_ms": (t_load1 - t_load0) / 1000.0,
		"scene_instantiate_ms": (t_inst1 - t_load1) / 1000.0,
		"scene_ready_ms": (t_ready1 - t_inst1) / 1000.0,
		"total_boot_to_ready_ms": (t_ready1 - t0_usec) / 1000.0,
	}

	menu_plan = [
		"home", "career", "event", "career", "settings", "controller", "settings",
		"atelier", "skates", "settings", "exhibition", "creation", "showcase", "home",
		"career", "settings", "controller", "settings", "home",
		"career", "event", "settings", "home",
	]
	phase = "wait_hello"
	print("BENCH_INIT tag=%s duration=%.1fs window=%s vp=%s adapter=%s" % [
		tag, duration_override, str(DisplayServer.window_get_size()), str(win.get_visible_rect().size),
		RenderingServer.get_video_adapter_name()
	])

func _process(delta: float) -> bool:
	var now_usec := Time.get_ticks_usec()
	var dt_ms := (now_usec - last_frame_usec) / 1000.0
	last_frame_usec = now_usec
	var gpu_ms := RenderingServer.viewport_get_measured_render_time_gpu(vp_rid)
	var cpu_ms := RenderingServer.viewport_get_measured_render_time_cpu(vp_rid)

	if phase == "wait_hello":
		warmup_frames.append({"t": (now_usec - t0_usec) / 1000000.0, "dt_ms": dt_ms, "cpu_ms": cpu_ms, "gpu_ms": gpu_ms, "stage": "wait_hello"})
		if main_node != null and not main_node.catalog.is_empty() and not main_node.frame.is_empty():
			startup_events["engine_hello_ms"] = (now_usec - t0_usec) / 1000.0
			phase = "warmup"
			phase_t = 0.0
			warmup_step = 0
			warmup_wait = 0.0
			main_node.skating_setup = "experimental"
			main_node.scheme = 3
			main_node.beginner = false
			main_node.cruise = false
			main_node.start_game("free", 0, false, {"intro": false, "warmup": false})
			print("BENCH_PHASE warmup started at %.1f ms" % startup_events["engine_hello_ms"])
		return false

	if phase == "warmup":
		phase_t += delta
		warmup_wait += delta
		var stage_name := "warmup_%d" % warmup_step
		warmup_frames.append({"t": phase_t, "dt_ms": dt_ms, "cpu_ms": cpu_ms, "gpu_ms": gpu_ms, "stage": stage_name})
		main_node.benchmark_hardware = _free_skate_pad(phase_t, false)
		if warmup_step == 0 and warmup_wait >= 2.0:
			main_node.camera_mode = 1; warmup_step = 1; warmup_wait = 0.0
		elif warmup_step == 1 and warmup_wait >= 2.0:
			main_node.camera_mode = 2; warmup_step = 2; warmup_wait = 0.0
		elif warmup_step == 2 and warmup_wait >= 2.0:
			main_node.camera_mode = 3; warmup_step = 3; warmup_wait = 0.0
		elif warmup_step == 3 and warmup_wait >= 2.0:
			main_node.camera_mode = 0
			main_node.show_page("settings")
			warmup_step = 4; warmup_wait = 0.0
		elif warmup_step == 4 and warmup_wait >= 1.0:
			main_node.show_page("career")
			warmup_step = 5; warmup_wait = 0.0
		elif warmup_step == 5 and warmup_wait >= 1.0:
			main_node.show_page("controller")
			warmup_step = 6; warmup_wait = 0.0
		elif warmup_step == 6 and warmup_wait >= 1.0:
			main_node.show_page("home")
			phase = "menus"
			phase_t = 0.0
			menu_step = 0
			menu_wait = 0.0
			pending_transition_label = ""
			print("BENCH_PHASE menus started (warmup frames=%d)" % warmup_frames.size())
		return false

	if phase == "menus":
		phase_t += delta
		menu_wait += delta
		menu_frames.append({"t": phase_t, "dt_ms": dt_ms, "cpu_ms": cpu_ms, "gpu_ms": gpu_ms, "page": main_node.current_page})
		if not pending_transition_label.is_empty():
			menu_transitions.append({"transition": pending_transition_label, "dt_ms": dt_ms, "cpu_ms": cpu_ms, "gpu_ms": gpu_ms})
			pending_transition_label = ""
		if menu_wait >= 0.35:
			menu_wait = 0.0
			if menu_step < menu_plan.size():
				var from_p: String = main_node.current_page
				var to_p: String = menu_plan[menu_step]
				menu_step += 1
				main_node.show_page(to_p)
				pending_transition_label = "%s->%s" % [from_p, to_p]
			else:
				phase = "steady"
				phase_t = 0.0
				block_index = -1
				block_clock = 0.0
				cam_timer = 0.0
				cam_seq_i = 0
				main_node.reset_debt()
				print("BENCH_PHASE steady %.1fs started (menu frames=%d, transitions=%d)" % [duration_override, menu_frames.size(), menu_transitions.size()])
				_enter_block(0)
		return false

	if phase == "steady":
		phase_t += delta
		block_clock += delta
		cam_timer += delta
		var block_len := duration_override / 5.0
		var target_block := mini(4, int(floor(phase_t / block_len)))
		if target_block != block_index:
			_enter_block(target_block)

		_drive_block(block_index, block_clock)

		# Cycle all 4 cameras evenly within each block (14.5s per camera in a 60s block), never mid-air.
		var cam_interval := maxf(2.0, block_len / 4.0 - 0.5)
		var in_air: bool = not main_node.frame.is_empty() and int(main_node.frame.state.jump.phase) == 2
		if cam_timer >= cam_interval and not in_air:
			cam_timer = 0.0
			cam_seq_i = (cam_seq_i + 1) % cam_seq.size()
			main_node.camera_mode = cam_seq[cam_seq_i]

		var draw_calls: int = int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
		var prims: int = int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME))
		var vram_mb: float = Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / (1024.0 * 1024.0)
		var vid := str(main_node.arena.venue_id)
		var rec := {
			"t": phase_t,
			"dt_ms": dt_ms,
			"cpu_ms": cpu_ms,
			"gpu_ms": gpu_ms,
			"block": block_index,
			"mode": str(main_node.active_mode),
			"venue": vid,
			"cam": int(main_node.camera_mode),
			"draws": draw_calls,
			"prims": prims,
			"vram_mb": vram_mb,
			"traces": int(main_node.arena.trace_count),
		}
		steady_frames.append(rec)
		camera_stats[int(main_node.camera_mode)].append(dt_ms)
		block_stats[block_index].append(dt_ms)
		if not venue_stats.has(vid):
			venue_stats[vid] = []
		venue_stats[vid].append(dt_ms)
		if dt_ms > 33.3:
			stalls_over_33.append(rec)

		if phase_t >= duration_override:
			phase = "capture"
			main_node.benchmark_hardware = {}
			main_node.venue_hold = false
			print("BENCH_PHASE steady complete: %d frames, stalls>33.3ms=%d" % [steady_frames.size(), stalls_over_33.size()])
			_write_report()
			if not capture_started:
				capture_started = true
				_capture_visuals()
		return false

	return false

func _apply_venue_id(vid: String) -> void:
	for v in main_node.catalog.get("venues", []):
		if str(v.id) == vid:
			main_node.arena.apply_venue(v)
			return

func _enter_block(idx: int) -> void:
	block_index = idx
	block_clock = 0.0
	cam_timer = 0.0
	cam_seq_i = 0
	main_node.camera_mode = 0
	main_node.venue_hold = false
	if idx == 0:
		# Free Skate (Experimental, outdoor-night Lakeside rink): strokes, deep edges, turns, spins
		main_node.skating_setup = "experimental"
		main_node.scheme = 3; main_node.beginner = false; main_node.cruise = false
		main_node.start_game("free", 0, false, {"intro": false, "warmup": false})
	elif idx == 1:
		# Showcase (Simulation pilot, gala venue): jumps, spins, crossovers, element cards, pad overlay
		main_node.benchmark_hardware = {}
		main_node.start_game("showcase", 0, false, {
			"character": "career",
			"program": ["glide", "crossover", "edge", "jump", "spin", "jump", "edge", "pose"],
			"intro": false,
		})
	elif idx == 2:
		# Career Event 0 (dawn-practice venue): real career gameplay, routine, HUD
		main_node.skating_setup = "simulation"
		main_node.scheme = 3; main_node.beginner = false; main_node.cruise = false
		main_node.start_game("career", 0, false, {"warmup": false, "intro": false})
	elif idx == 3:
		# Northlight Arena (grand-prix venue, 86% crowd, 25 spotlights, volumetric fog): exhibition jumps/spins
		main_node.venue_hold = true
		_apply_venue_id("grand-prix")
		main_node.skating_setup = "experimental"
		main_node.scheme = 3; main_node.beginner = false; main_node.cruise = false
		main_node.start_game("exhibition", 0, false, {
			"character": "career",
			"program": ["glide", "crossover", "edge", "jump", "spin", "step", "spiral", "pose"],
			"intro": false,
		})
	elif idx == 4:
		# Northlight Arena native Pairs (grand-prix venue, 2 rigged skaters) -> stresses 2 athletes + full arena
		main_node.skating_setup = "diggate"
		main_node.scheme = 3; main_node.beginner = false; main_node.cruise = false
		main_node.start_game("pairs", 0, false, {"intro": false})
	print("BENCH_BLOCK %d started at t=%.1fs mode=%s venue=%s" % [idx, phase_t, str(main_node.active_mode), str(main_node.arena.venue_id)])

func _drive_block(idx: int, t: float) -> void:
	# If career/showcase/exhibition finishes before the block ends, restart it cleanly.
	if t > 1.5 and not main_node.playing and not main_node.frame.is_empty() and bool(main_node.frame.finished):
		_enter_block(idx)
		return
	if idx == 1:
		main_node.benchmark_hardware = {}
		return
	if idx == 0 or idx == 3:
		main_node.benchmark_hardware = _free_skate_pad(t, false)
	elif idx == 2:
		main_node.benchmark_hardware = _simulation_pad(t)
	elif idx == 4:
		main_node.benchmark_hardware = _free_skate_pad(t, true)

func _free_skate_pad(t: float, with_dig: bool) -> Dictionary:
	var axes := [0.0, 0.0, 0.0, 0.0]
	var btns: Array = []
	btns.resize(16); btns.fill(0.0)
	var cycle := fmod(t, 12.0)
	if cycle < 3.0:
		# Stroking on a gentle left curve
		var k := int(floor(cycle * 2.0))
		if fmod(cycle, 0.5) < 0.08:
			btns[6 if k % 2 == 0 else 7] = 1.0
		axes = [0.45, 0.0, 0.45, 0.0]
	elif cycle < 5.5:
		# Deep left outside carve -> spin
		axes = [0.65, 0.0, 0.65, 0.0]
		if cycle >= 3.8:
			btns[3] = 1.0 # Y spin
	elif cycle < 8.5:
		# Right curve + three-turn + dig (if diggate)
		axes = [-0.55, 0.0, -0.55, 0.0]
		if cycle >= 6.0 and cycle < 6.12:
			btns[0] = 1.0 # A turn
		if with_dig and cycle >= 6.5 and cycle < 8.0:
			btns[4] = 1.0; btns[5] = 1.0 # LB + RB dig
	elif cycle < 10.5:
		# Load & release jump off RT
		axes = [0.4, 0.0, 0.4, 0.0]
		if cycle < 9.0:
			btns[7] = 1.0; btns[1] = 1.0
	else:
		# Snow spray scrape / hard carve
		axes = [-0.8, 0.0, 0.8, 0.0]
		btns[7] = 0.5
	return {"axes": axes, "buttons": btns, "keys": [], "connected": true}

func _simulation_pad(t: float) -> Dictionary:
	var axes := [0.0, 0.0, 0.0, 0.0]
	var btns: Array = []
	btns.resize(16); btns.fill(0.0)
	var cycle := fmod(t, 10.0)
	if cycle < 3.0:
		btns[6] = 0.65; btns[7] = 0.65
		if fmod(cycle, 0.6) < 0.06: btns[0] = 1.0 # A push
		axes = [0.35, 0.0, 0.35, 0.0]
	elif cycle < 6.0:
		axes = [0.55, 0.0, 0.55, 0.0]
		if cycle >= 4.0 and cycle < 5.2: btns[3] = 1.0 # Y spin
	elif cycle < 8.0:
		# Snowplow spray / stop
		axes = [-0.75, 0.0, 0.75, 0.0]
		btns[7] = 0.5
	else:
		axes = [-0.4, 0.0, -0.4, 0.0]
		if cycle < 8.6: btns[7] = 1.0
	return {"axes": axes, "buttons": btns, "keys": [], "connected": true}

func _stats_of(vals: Array) -> Dictionary:
	if vals.is_empty():
		return {"count": 0}
	var s := vals.duplicate()
	s.sort()
	var n := s.size()
	var total := 0.0
	var over_167 := 0
	var over_333 := 0
	for v in s:
		var fv := float(v)
		total += fv
		if fv > 16.7: over_167 += 1
		if fv > 33.3: over_333 += 1
	var mean := total / float(n)
	return {
		"count": n,
		"min_ms": snappedf(float(s[0]), 0.01),
		"mean_ms": snappedf(mean, 0.01),
		"mean_fps": snappedf(1000.0 / maxf(mean, 0.001), 0.1),
		"p50_ms": snappedf(float(s[int(floor((n - 1) * 0.50))]), 0.01),
		"p90_ms": snappedf(float(s[int(floor((n - 1) * 0.90))]), 0.01),
		"p95_ms": snappedf(float(s[int(floor((n - 1) * 0.95))]), 0.01),
		"p99_ms": snappedf(float(s[int(floor((n - 1) * 0.99))]), 0.01),
		"p999_ms": snappedf(float(s[int(floor((n - 1) * 0.999))]), 0.01),
		"max_ms": snappedf(float(s[n - 1]), 0.01),
		"over_16_7_ms_count": over_167,
		"over_16_7_ms_pct": snappedf(100.0 * float(over_167) / float(n), 0.01),
		"over_33_3_ms_count": over_333,
		"over_33_3_ms_pct": snappedf(100.0 * float(over_333) / float(n), 0.01),
	}

func _write_report() -> void:
	var dt_all: Array = []
	var cpu_all: Array = []
	var gpu_all: Array = []
	var max_draws := 0
	var max_prims := 0
	var max_vram := 0.0
	var max_traces := 0
	for r in steady_frames:
		dt_all.append(r.dt_ms)
		cpu_all.append(r.cpu_ms)
		gpu_all.append(r.gpu_ms)
		max_draws = maxi(max_draws, int(r.draws))
		max_prims = maxi(max_prims, int(r.prims))
		max_vram = maxf(max_vram, float(r.vram_mb))
		max_traces = maxi(max_traces, int(r.traces))

	var warm_dt: Array = []
	for r in warmup_frames: warm_dt.append(r.dt_ms)
	var menu_dt: Array = []
	for r in menu_frames: menu_dt.append(r.dt_ms)
	var trans_dt: Array = []
	for r in menu_transitions: trans_dt.append(r.dt_ms)

	var vsync_names := {
		DisplayServer.VSYNC_DISABLED: "DISABLED",
		DisplayServer.VSYNC_ENABLED: "ENABLED",
		DisplayServer.VSYNC_ADAPTIVE: "ADAPTIVE",
		DisplayServer.VSYNC_MAILBOX: "MAILBOX",
	}
	var report := {
		"tag": tag,
		"workload_seconds_target": duration_override,
		"environment": {
			"gpu_adapter": RenderingServer.get_video_adapter_name(),
			"gpu_vendor": RenderingServer.get_video_adapter_vendor(),
			"graphics_api": RenderingServer.get_video_adapter_api_version(),
			"display_server": DisplayServer.get_name(),
			"screen_size": [DisplayServer.screen_get_size().x, DisplayServer.screen_get_size().y],
			"window_size": [DisplayServer.window_get_size().x, DisplayServer.window_get_size().y],
			"viewport_size": [root.get_visible_rect().size.x, root.get_visible_rect().size.y],
			"framebuffer_size": [root.get_texture().get_width(), root.get_texture().get_height()],
			"screen_refresh_hz": DisplayServer.screen_get_refresh_rate(),
			"vsync_mode": vsync_names.get(DisplayServer.window_get_vsync_mode(), str(DisplayServer.window_get_vsync_mode())),
			"engine_max_fps": Engine.max_fps,
			"msaa_3d": root.msaa_3d,
			"rendering_method": ProjectSettings.get_setting("rendering/renderer/rendering_method"),
			"cpu": OS.get_processor_name(),
			"cpu_threads": OS.get_processor_count(),
			"godot_version": Engine.get_version_info().string,
		},
		"startup": startup_events,
		"warmup_summary": _stats_of(warm_dt),
		"warmup_worst_frames": _top_n(warmup_frames, 10),
		"menu_steady_summary": _stats_of(menu_dt),
		"menu_transition_summary": _stats_of(trans_dt),
		"menu_transitions": menu_transitions,
		"steady_gameplay": {
			"wall_dt_ms": _stats_of(dt_all),
			"render_cpu_ms": _stats_of(cpu_all),
			"render_gpu_ms": _stats_of(gpu_all),
			"max_draw_calls": max_draws,
			"max_primitives": max_prims,
			"max_vram_mb": snappedf(max_vram, 0.1),
			"max_traces": max_traces,
			"tick_debt_dropped": main_node.debt_dropped,
			"tick_debt_frames": main_node.debt_frames,
			"tick_debt_high": main_node.debt_high,
			"by_camera": {
				"tracking_0": _stats_of(camera_stats[0]),
				"broadcast_1": _stats_of(camera_stats[1]),
				"rink_2": _stats_of(camera_stats[2]),
				"blade_3": _stats_of(camera_stats[3]),
			},
			"by_block": {
				"block0_freeskate_outdoor": _stats_of(block_stats[0]),
				"block1_showcase_gala": _stats_of(block_stats[1]),
				"block2_career_event0": _stats_of(block_stats[2]),
				"block3_exhibition_northlight": _stats_of(block_stats[3]),
				"block4_pairs_northlight": _stats_of(block_stats[4]),
			},
			"by_venue": _venue_summary(),
			"stalls_over_33_3_ms": stalls_over_33.slice(0, 40),
			"stalls_over_33_3_ms_total": stalls_over_33.size(),
		},
	}
	var f := FileAccess.open(OUT_DIR.path_join("bench-%s.json" % tag), FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(report, "  "))
	var csv := FileAccess.open(OUT_DIR.path_join("bench-%s-frames.csv" % tag), FileAccess.WRITE)
	if csv:
		csv.store_line("t_s,dt_ms,cpu_ms,gpu_ms,block,mode,venue,cam,draws,prims,vram_mb,traces")
		for r in steady_frames:
			csv.store_line("%.4f,%.3f,%.3f,%.3f,%d,%s,%s,%d,%d,%d,%.1f,%d" % [
				r.t, r.dt_ms, r.cpu_ms, r.gpu_ms, r.block, r.mode, r.venue, r.cam, r.draws, r.prims, r.vram_mb, r.traces
			])
	print("BENCH_REPORT_WRITTEN: %s" % OUT_DIR.path_join("bench-%s.json" % tag))

func _venue_summary() -> Dictionary:
	var out := {}
	for k in venue_stats:
		out[k] = _stats_of(venue_stats[k])
	return out

func _top_n(frames: Array, k: int) -> Array:
	var dup := frames.duplicate()
	dup.sort_custom(func(a, b): return float(a.dt_ms) > float(b.dt_ms))
	return dup.slice(0, mini(k, dup.size()))

func _capture_visuals() -> void:
	# Separate post-benchmark visual capture at 1920x1080 so PNG I/O never affects timings.
	# Hold Northlight Arena (grand-prix) so captures are directly comparable to docs/presentation/grand-prix-gameplay.png.
	main_node.venue_hold = true
	_apply_venue_id("grand-prix")
	main_node.skating_setup = "experimental"
	main_node.scheme = 3; main_node.beginner = false; main_node.cruise = false
	main_node.start_game("free", 0, false, {"intro": false, "warmup": false})
	main_node.benchmark_hardware = {"axes": [0.42, 0.0, 0.42, 0.0], "buttons": [0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0], "keys": [], "connected": true}
	await create_timer(2.8).timeout

	# Comparable Northlight Arena gameplay frame (Tracking camera)
	main_node.camera_mode = 0
	await create_timer(1.0).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OUT_DIR.path_join("%s-northlight-tracking.png" % tag))

	# Broadcast, Rink, Blade cameras in Northlight Arena
	for cam_info in [[1, "broadcast"], [2, "rink"], [3, "blade"]]:
		main_node.camera_mode = int(cam_info[0])
		await create_timer(1.2).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png(OUT_DIR.path_join("%s-northlight-%s.png" % [tag, cam_info[1]]))

	# Gala Showcase with pad overlay + element motion (native venue)
	main_node.venue_hold = false
	main_node.camera_mode = 0
	main_node.benchmark_hardware = {}
	main_node.start_game("showcase", 0, false, {"character": "career", "program": ["glide", "jump", "spin", "pose"], "intro": false})
	await create_timer(4.5).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OUT_DIR.path_join("%s-showcase-pad.png" % tag))

	# Menus with controller focus highlights (Northlight Arena backdrop)
	main_node.venue_hold = true
	_apply_venue_id("grand-prix")
	main_node.show_page("home")
	await create_timer(0.6).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OUT_DIR.path_join("%s-menu-home.png" % tag))

	main_node.show_page("settings")
	await create_timer(0.6).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OUT_DIR.path_join("%s-menu-settings.png" % tag))

	main_node.show_page("controller")
	await create_timer(0.6).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OUT_DIR.path_join("%s-menu-controller.png" % tag))

	print("BENCH_COMPLETE tag=%s" % tag)
	quit(0)
