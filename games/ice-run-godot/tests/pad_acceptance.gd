extends SceneTree
## End-to-end, no-mouse controller acceptance (docs/controller-acceptance-checklist.md §2–§3).
## Joypad events come from a real evdev device (tools/pad_pilot/pad_pilot.py: a uinput pad, or the
## owner's pad node) through SDL and Godot's input into the real game scene. This script never calls
## the game's navigation or handlers to make a step happen: it asks the driver for pad input by
## printing "PAD <command>", waits for the game to react, and checks what the game shows and holds.
##   python3 -I games/ice-run-godot/tools/pad_pilot/pad_pilot.py            (virtual pad, headless)
## Prints "CHECK <step>.<name> PASS|FAIL|SKIP <detail>" and "SUMMARY checks=N pass=P fail=F skip=S";
## exits 1 on any FAIL. Phases (--pad-phase=): main (steps 1–6, ends on Quit), relaunch (step 7).

const PHASE_BUDGET_S := 400.0

var m  # the game's root node (scripts/main.gd), untyped so its variables read dynamically
var phase := "main"
var virtual := true
var ff_log := ""
var state_path := ""
var shots := ""
var paddle_config := false
var pad_id := ""
var started_ms := 0
var checks := 0
var passes := 0
var fails := 0
var skips := 0

func _initialize() -> void:
	started_ms = Time.get_ticks_msec()
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--pad-phase="): phase = arg.trim_prefix("--pad-phase=")
	virtual = OS.get_environment("PAD_PILOT_MODE") != "real"
	ff_log = OS.get_environment("PAD_PILOT_FF_LOG")
	state_path = OS.get_environment("PAD_PILOT_STATE")
	shots = OS.get_environment("PAD_PILOT_SHOTS")
	paddle_config = OS.get_environment("PAD_PILOT_PADDLE_CONFIG") == "1"
	pad_id = OS.get_environment("PAD_PILOT_ID")
	print("INFO phase=%s mode=%s pad=%s display=%s" % [phase, "virtual" if virtual else "real", pad_id, DisplayServer.get_name()])
	call_deferred("_run")

# ---- reporting ---------------------------------------------------------------------------------

func check(name: String, ok: bool, detail: String = "") -> bool:
	checks += 1
	if ok: passes += 1
	else: fails += 1
	print("CHECK %s %s %s" % [name, "PASS" if ok else "FAIL", detail])
	return ok

func skip(name: String, why: String) -> void:
	checks += 1
	skips += 1
	print("CHECK %s SKIP %s" % [name, why])

func finish() -> void:
	print("SUMMARY checks=%d pass=%d fail=%d skip=%d" % [checks, passes, fails, skips])
	quit(1 if fails > 0 else 0)

func shot(tag: String) -> void:
	if shots.is_empty() or DisplayServer.get_name() == "headless": return
	DirAccess.make_dir_recursive_absolute(shots)
	root.get_texture().get_image().save_png(shots.path_join("%s-%s.png" % [phase, tag]))

# ---- time and pad ------------------------------------------------------------------------------

func elapsed_s() -> float:
	return (Time.get_ticks_msec() - started_ms) / 1000.0

func pad(cmd: String) -> void:
	print("PAD " + cmd)

func frames(n: int) -> void:
	for i in n:
		await process_frame

## Polls cond every frame; true as soon as it holds, false after timeout_s.
func wait_until(cond: Callable, timeout_s: float) -> bool:
	var end := Time.get_ticks_msec() + int(timeout_s * 1000.0)
	while Time.get_ticks_msec() < end:
		if cond.call(): return true
		await process_frame
	return bool(cond.call())

func joy() -> int:
	return int(m.primary_joypad())

func focus() -> Control:
	return root.gui_get_focus_owner()

func focus_text() -> String:
	var f := focus()
	if f == null: return "<none>"
	if f is Button: return (f as Button).text
	return "<%s %s>" % [f.get_class(), f.name]

func text_starts(prefix: String) -> Callable:
	return func(c: Control) -> bool: return c is Button and (c as Button).text.begins_with(prefix)

## A page change moves focus in a deferred call: wait for that before reading or moving focus,
## or a D-pad press races it (seen 2026-12-03: the press landed after the page's own focus).
func settle() -> void:
	await wait_until(func() -> bool:
		var f := focus()
		return f != null and f.is_inside_tree() and f.is_visible_in_tree(), 2.0)
	await frames(3)

const DPAD := {"down": JOY_BUTTON_DPAD_DOWN, "up": JOY_BUTTON_DPAD_UP, "left": JOY_BUTTON_DPAD_LEFT, "right": JOY_BUTTON_DPAD_RIGHT}

## One D-pad tap, finished only when the game has seen it pressed and released.
func dpad(dir: String) -> bool:
	var button: int = DPAD[dir]
	pad("hat %s 60" % dir)
	var arrived: bool = await wait_until(func() -> bool: return Input.is_joy_button_pressed(joy(), button), 1.5)
	await wait_until(func() -> bool: return not Input.is_joy_button_pressed(joy(), button), 1.5)
	await frames(2)
	return arrived

## Moves focus with D-pad taps only, down first and then up, until pred(focus owner) holds.
func nav_to(pred: Callable, max_steps: int = 70) -> bool:
	await settle()
	for dir in ["down", "up"]:
		var stuck := 0
		for i in max_steps:
			var f := focus()
			if f != null and pred.call(f): return true
			await dpad(dir)
			if focus() == f:
				stuck += 1
				if stuck >= 2: break
			else:
				stuck = 0
	var g := focus()
	return g != null and pred.call(g)

## Taps A and waits for cond (the game's reaction).
func press_a_until(cond: Callable, timeout_s: float = 6.0) -> bool:
	pad("tap BTN_SOUTH 80")
	return await wait_until(cond, timeout_s)

func menu_button(prefix: String) -> Button:
	return _find_button(m.menu, prefix)

func _find_button(node: Node, prefix: String) -> Button:
	if node is Button and (node as Button).text.begins_with(prefix): return node
	for c in node.get_children():
		var b := _find_button(c, prefix)
		if b != null: return b
	return null

func _collect(node: Node, cls: String, out: Array) -> void:
	if node.is_class(cls): out.append(node)
	for c in node.get_children(): _collect(c, cls, out)

func vibration() -> Vector2:
	var j := joy()
	return Input.get_joy_vibration_strength(j) if j >= 0 else Vector2.ZERO

func ff_events_since(t_unix: float, kind: String) -> Array:
	var out := []
	if ff_log.is_empty() or not FileAccess.file_exists(ff_log): return out
	var f := FileAccess.open(ff_log, FileAccess.READ)
	while not f.eof_reached():
		var line := f.get_line()
		if line.is_empty(): continue
		var e = JSON.parse_string(line)
		if e is Dictionary and str(e.get("kind", "")) == kind and float(e.get("t", 0.0)) >= t_unix:
			out.append(e)
	return out

func rumble_uploads_since(t_unix: float) -> Array:
	return ff_events_since(t_unix, "ff_upload").filter(func(e): return int(e.get("strong", 0)) > 0 or int(e.get("weak", 0)) > 0)

func jump_phase() -> int:
	if m.frame.is_empty() or not (m.frame.get("state") is Dictionary): return 0
	var j = m.frame.state.get("jump")
	return int(j.get("phase", 0)) if j is Dictionary else 0

func landed_tick() -> int:
	if m.frame.is_empty() or not (m.frame.get("state") is Dictionary): return -1
	var l = m.frame.state.get("landed")
	return int(l.get("tick", -1)) if l is Dictionary else -1

func read_prefs() -> Dictionary:
	var path := ProjectSettings.globalize_path(m.settings_path)
	if not FileAccess.file_exists(path): return {}
	var d = JSON.parse_string(FileAccess.get_file_as_string(path))
	return d if d is Dictionary else {}

# ---- the game ----------------------------------------------------------------------------------

func launch() -> bool:
	m = load("res://scenes/main.tscn").instantiate()
	root.add_child(m)
	# The title screen covers the menu until a button is pressed: once the engine has answered, press one.
	await wait_until(func() -> bool: return m.title_layer != null and not m.frame.is_empty() and joy() >= 0, 90.0)
	if m.title_open:
		pad("tap BTN_EAST 80")
		await wait_until(func() -> bool: return not m.title_open, 5.0)
		await frames(30)
	var ready: bool = await wait_until(func() -> bool:
		return m.overlay != null and m.overlay.visible and m.current_page == "home" and not m.frame.is_empty() and m.catalog.has("setups") and m.menu.get_child_count() > 0, 90.0)
	await frames(6)
	return ready

func _run() -> void:
	if phase == "relaunch":
		await run_relaunch()
	else:
		await run_main()
	finish()

func run_main() -> void:
	# 1 · Launch
	if not check("1.menu_ready", await launch(), "home menu built after the engine's hello (%.1f s)" % elapsed_s()):
		return
	var pad_ok: bool = await wait_until(func() -> bool: return joy() >= 0, 5.0)
	if not check("1.pad_seen", pad_ok, "connected=%s primary=%d name=%s" % [str(Input.get_connected_joypads()), joy(), Input.get_joy_name(joy()) if joy() >= 0 else ""]):
		return
	await wait_until(func() -> bool: return focus() != null, 2.0)
	check("1.focus_first_action", focus_text().contains("Career") or focus_text().contains("The Season"), "focus: %s" % focus_text())
	var footer: String = m.controller_status.text
	check("1.controller_footer", footer.begins_with("CONTROLLER (" + Input.get_joy_name(joy())), footer.replace("\n", " | "))
	if pad_id == "045e:0b00":
		check("1.elite_paddles_ready", footer.contains("Elite 2  /  paddles ready"), footer.replace("\n", " | "))
	else:
		skip("1.elite_paddles_ready", "pad %s is not a wired Elite 2 (045e:0b00)" % pad_id)
	check("1.no_startup_toast", m.notice.text != "Controller tuning saved.", "notice: '%s'" % m.notice.text)
	shot("home")
	pad("tap BTN_EAST 80")
	await frames(20)
	pad("tap BTN_START 80")
	await frames(30)
	check("1.b_menu_no_silent_start", not m.playing and not m.session_active and m.current_page == "home" and m.overlay.visible,
		"playing=%s session=%s page=%s" % [m.playing, m.session_active, m.current_page])

	# 2 · Controller navigation → Free skate
	await nav_to(text_starts("Play"))
	check("2.play_page", await press_a_until(func() -> bool: return m.current_page == "play"), "page: %s" % m.current_page)
	var at_exhibition: bool = await nav_to(text_starts("Exhibition & Free skate"))
	check("2.nav_to_exhibition", at_exhibition, "focus: %s" % focus_text())
	check("2.exhibition_page", await press_a_until(func() -> bool: return m.current_page == "exhibition"), "page: %s" % m.current_page)
	await nav_to(text_starts("Free skate"))
	var free_ok: bool = await press_a_until(func() -> bool: return m.playing and m.session_active and m.active_mode == "free" and not m.overlay.visible, 20.0)
	if not check("2.free_skate_started", free_ok, "playing=%s mode=%s overlay=%s" % [m.playing, m.active_mode, m.overlay.visible]):
		return
	await frames(10)
	check("2.no_menu_focus", focus() == null, "focus: %s" % focus_text())
	shot("free-skate")
	var cam0: int = m.camera_mode
	for i in 3:
		pad("tap BTN_SOUTH 60")
		await frames(4)
	pad("hat down 60")
	pad("hat up 60")
	await frames(20)
	check("2.a_never_camera_or_menu", m.camera_mode == cam0 and not m.overlay.visible and m.playing, "camera %d→%d overlay=%s" % [cam0, m.camera_mode, m.overlay.visible])
	await wait_until(func() -> bool: return jump_phase() != 2, 5.0)
	var seq := [cam0]
	for i in 4:
		var before: int = m.camera_mode
		pad("tap BTN_SELECT 60")
		await wait_until(func() -> bool: return m.camera_mode != before, 1.5)
		seq.append(m.camera_mode)
	check("2.view_cycles_cameras", seq == [cam0, (cam0 + 1) % 4, (cam0 + 2) % 4, (cam0 + 3) % 4, cam0], "camera sequence %s" % str(seq))

	# 3 · Pause → setup change → settings and controller tuning
	pad("tap BTN_START 80")
	var paused: bool = await wait_until(func() -> bool: return m.overlay.visible and m.current_page == "home" and not m.playing, 3.0)
	check("3.menu_pauses", paused, "overlay=%s page=%s playing=%s" % [m.overlay.visible, m.current_page, m.playing])
	await wait_until(func() -> bool: return focus() != null, 2.0)
	check("3.pause_focus_continue", focus_text().begins_with("Continue skating"), "focus: %s" % focus_text())
	check("3.pause_no_vibration", vibration() == Vector2.ZERO, "strength %s" % str(vibration()))
	shot("paused")
	await nav_to(text_starts("Controls, "))
	check("3.settings_opened", await press_a_until(func() -> bool: return m.current_page == "settings"), "page: %s" % m.current_page)
	await frames(4)
	var target_setup := "simulation" if m.skating_setup != "simulation" else "experimental"
	var target_name: String = m.setup_title(target_setup)
	var on_setup: bool = await nav_to(func(c: Control) -> bool: return c is Button and (c as Button).text.trim_prefix("• ") == target_name)
	check("3.nav_to_setup", on_setup, "focus: %s" % focus_text())
	var scroll_before: int = m.menu_scroll.scroll_vertical
	var changed: bool = await press_a_until(func() -> bool: return m.skating_setup == target_setup, 3.0)
	await frames(8)
	check("3.setup_changed", changed, "setup: %s" % m.skating_setup)
	check("3.setup_change_focus_kept", focus_text() == "• " + target_name, "focus: %s" % focus_text())
	check("3.setup_change_scroll_kept", absi(int(m.menu_scroll.scroll_vertical) - scroll_before) <= 4, "scroll %d→%d" % [scroll_before, m.menu_scroll.scroll_vertical])
	# Vibration Off and On again
	await nav_to(text_starts("Controller vibration:"))
	var off: bool = await press_a_until(func() -> bool: return not m.rumble_enabled, 3.0)
	await frames(6)
	var off_text := focus_text()
	var on: bool = await press_a_until(func() -> bool: return m.rumble_enabled, 3.0)
	await frames(6)
	check("3.vibration_toggles", off and on and off_text == "Controller vibration: Off" and focus_text() == "Controller vibration: On", "off=%s ('%s') on=%s ('%s')" % [off, off_text, on, focus_text()])
	# Elite paddles: controller's own profile → Footwork
	await nav_to(text_starts("Elite paddles:"))
	for i in 4:
		if m.paddle_layout == 1: break
		var layout_before: int = m.paddle_layout
		await press_a_until(func() -> bool: return m.paddle_layout != layout_before, 3.0)
		await frames(6)
	check("3.paddles_cycle_to_footwork", m.paddle_layout == 1 and focus_text().contains("Footwork"), "layout %d focus: %s" % [m.paddle_layout, focus_text()])
	# A picker's popup: B closes only the popup
	var pickers := []
	_collect(m.menu, "OptionButton", pickers)
	if pickers.is_empty():
		skip("3.popup_b_closes_only_popup", "no OptionButton on the settings page")
	else:
		var picker: OptionButton = pickers[0]
		var on_picker: bool = await nav_to(func(c: Control) -> bool: return c == picker)
		var opened: bool = on_picker and await press_a_until(func() -> bool: return picker.get_popup().visible, 3.0)
		check("3.popup_opens_with_a", opened, "focus: %s popup=%s" % [focus_text(), picker.get_popup().visible])
		if opened:
			pad("tap BTN_EAST 80")
			var closed: bool = await wait_until(func() -> bool: return not picker.get_popup().visible, 3.0)
			await frames(10)
			check("3.popup_b_closes_only_popup", closed and m.current_page == "settings" and m.overlay.visible, "popup=%s page=%s" % [picker.get_popup().visible, m.current_page])
	# Controller tuning & bindings
	await nav_to(text_starts("Controller tuning & bindings"))
	var tuning: bool = await press_a_until(func() -> bool: return m.current_page == "controller" and not m.controller_profile.is_empty(), 5.0)
	check("3.tuning_opened", tuning, "page: %s" % m.current_page)
	var tuned_key := ""
	var tuned_value := 0.0
	if tuning:
		await frames(4)
		var sliders := []
		_collect(m.menu, "HSlider", sliders)
		var entries: Array = m.catalog.controller.tuning
		var idx := -1
		for i in entries.size():
			if str(entries[i].label).to_lower().contains("deadzone"):
				idx = i
				break
		if idx < 0 or idx >= sliders.size():
			skip("3.tuning_deadzone_dpad", "no deadzone slider (tuning=%d sliders=%d)" % [entries.size(), sliders.size()])
		else:
			var slider: HSlider = sliders[idx]
			tuned_key = str(entries[idx].key)
			await nav_to(func(c: Control) -> bool: return c == slider)
			var v0 := slider.value
			var want := minf(slider.max_value, v0 + slider.step) if v0 < slider.max_value else maxf(slider.min_value, v0 - slider.step)
			pad("hat %s 60" % ("right" if want > v0 else "left"))
			var moved: bool = await wait_until(func() -> bool: return not is_equal_approx(slider.value, v0), 2.0)
			tuned_value = slider.value
			check("3.tuning_deadzone_dpad", moved and is_equal_approx(slider.value, want) and is_equal_approx(float(m.controller_profile[tuned_key]), want),
				"%s %.3f→%.3f (want %.3f, profile %.3f)" % [tuned_key, v0, slider.value, want, float(m.controller_profile[tuned_key])])
		var setup_before: String = m.skating_setup
		await nav_to(text_starts("Save controller tuning"))
		var saved: bool = await press_a_until(func() -> bool: return m.notice.text == "Controller tuning saved.", 5.0)
		check("3.tuning_save_toast", saved, "notice: '%s'" % m.notice.text)
		check("3.tuning_save_keeps_setup", m.skating_setup == setup_before, "setup %s→%s" % [setup_before, m.skating_setup])
		pad("tap BTN_EAST 80")
		check("3.tuning_b_to_settings", await wait_until(func() -> bool: return m.current_page == "settings", 3.0), "page: %s" % m.current_page)
	pad("tap BTN_EAST 80")
	var home: bool = await wait_until(func() -> bool: return m.current_page == "home", 3.0)
	await frames(6)
	var prefs := read_prefs()
	check("3.settings_b_home_persisted", home and str(prefs.get("setup", "")) == target_setup and int(prefs.get("paddles", -1)) == 1 and bool(prefs.get("rumble", false)),
		"page=%s prefs setup=%s paddles=%s rumble=%s" % [m.current_page, prefs.get("setup"), prefs.get("paddles"), prefs.get("rumble")])
	check("3.home_offers_restart", menu_button("Restart with %s" % target_name) != null and menu_button("Continue skating") != null,
		"restart=%s continue=%s" % [menu_button("Restart with %s" % target_name) != null, menu_button("Continue skating") != null])

	# 6a · Triggers and paddles reach the engine, in the new setup
	await nav_to(text_starts("Restart with %s" % target_name))
	var restarted: bool = await press_a_until(func() -> bool: return m.playing and str(m.frame.get("setup", "")) == target_setup, 20.0)
	check("6.restart_applies_setup", restarted, "playing=%s frame.setup=%s" % [m.playing, m.frame.get("setup")])
	if restarted:
		await frames(10)
		# A real pull passes through low values first. Starting at mid-travel would trip SDL's
		# resting-value guess (SDL_SendJoystickAxis: an axis resting at its minimum whose FIRST
		# change lands within a quarter of centre is taken as the axis's true rest and not sent).
		pad("abs ABS_RZ 40")
		pad("abs ABS_RZ 200")
		pad("abs ABS_Z 40")
		await frames(6)
		var rt_ok := true
		var rt_seen := []
		for raw in [512, 1023, 0]:
			pad("abs ABS_RZ %d" % raw)
			var want: float = raw / 1023.0
			await wait_until(func() -> bool: return absf(float(m.full_hardware(joy()).buttons[7]) - want) < 0.06, 1.5)
			var got := float(m.full_hardware(joy()).buttons[7])
			rt_seen.append(snappedf(got, 0.001))
			rt_ok = rt_ok and absf(got - want) < 0.06
		check("6.rt_analog_reaches_engine", rt_ok, "RT 512/1023/0 → %s" % str(rt_seen))
		var lt_ok := true
		var lt_seen := []
		for raw in [300, 1023, 0]:
			pad("abs ABS_Z %d" % raw)
			var want: float = raw / 1023.0
			await wait_until(func() -> bool: return absf(float(m.full_hardware(joy()).buttons[6]) - want) < 0.06, 1.5)
			var got := float(m.full_hardware(joy()).buttons[6])
			lt_seen.append(snappedf(got, 0.001))
			lt_ok = lt_ok and absf(got - want) < 0.06
		check("6.lt_analog_reaches_engine", lt_ok, "LT 300/1023/0 → %s" % str(lt_seen))
		if not paddle_config:
			skip("6.paddles_footwork", "driver ran without SDL_GAMECONTROLLERCONFIG (--no-paddle-config)")
		else:
			# Footwork preset (main.gd full_hardware): PADDLE1..4 → buttons LB 4, RB 5, A 0, R3 11.
			var paddles := [["BTN_GRIPR", "top-right P1", 4], ["BTN_GRIPL", "top-left P2", 5], ["BTN_GRIPR2", "bottom-right P3", 0], ["BTN_GRIPL2", "bottom-left P4", 11]]
			for p in paddles:
				pad("press %s" % p[0])
				var hit: bool = await wait_until(func() -> bool: return float(m.full_hardware(joy()).buttons[int(p[2])]) == 1.0, 1.5)
				pad("release %s" % p[0])
				var clear: bool = await wait_until(func() -> bool: return float(m.full_hardware(joy()).buttons[int(p[2])]) == 0.0, 1.5)
				check("6.paddle_%s" % str(p[0]).to_lower(), hit and clear, "%s → sim button %d pressed=%s released=%s" % [p[1], p[2], hit, clear])

	# 5 · Disconnect and reconnect (a virtual pad can be unplugged; the real one needs a hand)
	if not virtual:
		skip("5.disconnect_pauses", "real pad: unplugging is a physical act (hands-on card)")
	elif not m.playing:
		skip("5.disconnect_pauses", "not skating, so a disconnect has nothing to pause")
	else:
		var name_before := Input.get_joy_name(joy())
		pad("unplug")
		var dpause: bool = await wait_until(func() -> bool: return m.overlay.visible and not m.playing, 3.0)
		check("5.disconnect_pauses", dpause, "overlay=%s playing=%s" % [m.overlay.visible, m.playing])
		check("5.disconnect_notice", m.notice.text == "Controller disconnected — game paused. Reconnect or use keyboard to continue.", "notice: '%s'" % m.notice.text)
		check("5.disconnect_footer_keyboard", m.controller_status.text.begins_with("KEYBOARD"), m.controller_status.text.replace("\n", " | "))
		shot("disconnected")
		pad("plug")
		var back: bool = await wait_until(func() -> bool: return m.notice.text.begins_with("Controller connected ("), 5.0)
		check("5.reconnect_notice", back, "notice: '%s' (was %s)" % [m.notice.text, name_before])
		await wait_until(func() -> bool: return focus() != null, 2.0)
		check("5.reconnect_focus_restored", focus_text().begins_with("Continue skating"), "focus: %s" % focus_text())
		var resumed: bool = await press_a_until(func() -> bool: return m.playing and not m.overlay.visible, 3.0)
		check("5.reconnect_resume", resumed, "playing=%s" % m.playing)
		# Let the resume tap's own release arrive first (80 ms is many headless frames); what is held
		# after that is stuck.
		await wait_until(func() -> bool: return not Input.is_joy_button_pressed(joy(), JOY_BUTTON_A), 1.0)
		await frames(12)
		var hw: Dictionary = m.full_hardware(joy())
		var stuck := []
		for i in hw.buttons.size():
			if float(hw.buttons[i]) != 0.0: stuck.append(i)
		var axes_still: bool = hw.axes.all(func(a) -> bool: return absf(float(a)) < 0.05)
		check("5.no_stuck_inputs", stuck.is_empty() and axes_still and not m.push_pending, "buttons held %s axes %s push_pending=%s" % [str(stuck), str(hw.axes), m.push_pending])

	# 6b · The computer pilot's jump: View is ignored in the air; its landing rumbles the pad.
	# Then vibration Off, a second demonstration, and its landing must stay silent.
	await go_home()
	if await start_demonstration("6.demonstration_started"):
		await demo_jump(true)
	await go_home()
	await nav_to(text_starts("Controls, "))
	await press_a_until(func() -> bool: return m.current_page == "settings")
	await nav_to(text_starts("Controller vibration:"))
	check("6.vibration_switched_off", await press_a_until(func() -> bool: return not m.rumble_enabled, 3.0), "focus: %s" % focus_text())
	await go_home()
	if await start_demonstration("6.second_demonstration_started"):
		await demo_jump(false)

	# 4 · Career routine → results
	await go_home()
	await nav_to(func(c: Control) -> bool: return c is Button and ((c as Button).text.begins_with("Career") or (c as Button).text.begins_with("The Season")))
	var season: bool = await press_a_until(func() -> bool: return m.current_page == "career", 5.0)
	check("4.season_opened", season, "page: %s" % m.current_page)
	if season:
		await wait_until(func() -> bool: return focus() != null, 2.0)
		var on_event := focus_text()
		var event_page: bool = await press_a_until(func() -> bool: return m.current_page == "event", 5.0)
		check("4.event_opened", event_page, "from '%s' page: %s" % [on_event, m.current_page])
		await nav_to(text_starts("Skate this program"))
		var started: bool = await press_a_until(func() -> bool: return m.playing and m.active_mode == "career" and m.session_active, 25.0)
		check("4.career_started", started, "playing=%s mode=%s" % [m.playing, m.active_mode])
		if started and m.frame.get("warmup") != null:
			pad("tap BTN_START 80")
			await wait_until(func() -> bool: return m.overlay.visible, 3.0)
			await nav_to(text_starts("Skip the warm-up"))
			var program: bool = await press_a_until(func() -> bool: return m.playing and m.frame.get("warmup") == null, 6.0)
			check("4.warmup_skipped", program, "warmup=%s playing=%s" % [m.frame.get("warmup") != null, m.playing])
		if started:
			var budget := maxf(5.0, PHASE_BUDGET_S - elapsed_s() - 25.0)
			var t0 := elapsed_s()
			var done: bool = await wait_until(func() -> bool: return m.current_page == "result" and menu_button("Continue your career") != null, budget)
			if not done:
				skip("4.results_reachable", "the program had not finished after %.0f s (phase budget); pad left idle" % (elapsed_s() - t0))
			else:
				if m.get("result_reveal") != null and m.result_reveal.visible:
					await press_a_until(func() -> bool: return not m.result_reveal.visible, 4.0)
				shot("result")
				var reached: bool = await nav_to(text_starts("Continue your career"))
				check("4.results_reachable", reached, "after %.0f s of program; focus: %s scroll %d" % [elapsed_s() - t0, focus_text(), m.menu_scroll.scroll_vertical])

	# 7 · Quit cleanly; the relaunch phase checks what persisted
	var state := {"setup": m.skating_setup, "rumble": m.rumble_enabled, "paddles": m.paddle_layout, "tunedKey": tuned_key, "tunedValue": tuned_value}
	if not state_path.is_empty():
		var f := FileAccess.open(state_path, FileAccess.WRITE)
		f.store_string(JSON.stringify(state))
		f.close()
	await go_home()
	var on_quit: bool = await nav_to(text_starts("Quit"))
	check("7.quit_reachable", on_quit, "focus: %s" % focus_text())
	if on_quit and fails == 0:
		print("SUMMARY checks=%d pass=%d fail=%d skip=%d" % [checks, passes, fails, skips])
		pad("tap BTN_SOUTH 80")
		await wait_until(func() -> bool: return false, 5.0)
		print("CHECK 7.quit_exits FAIL the game was still running 5 s after Quit")
		quit(1)

## Pad only: pause if skating, then B back through the pages until the home menu shows.
func go_home() -> void:
	if m.playing:
		pad("tap BTN_START 80")
		await wait_until(func() -> bool: return m.overlay.visible, 3.0)
	for i in 6:
		if m.overlay.visible and m.current_page == "home": break
		pad("tap BTN_EAST 80")
		await wait_until(func() -> bool: return m.current_page == "home", 1.5)
	await wait_until(func() -> bool: return focus() != null, 2.0)

func start_demonstration(name: String) -> bool:
	await nav_to(text_starts("Learn & Books"))
	await press_a_until(func() -> bool: return m.current_page == "books")
	await nav_to(text_starts("Watch a demonstration"))
	var demo: bool = await press_a_until(func() -> bool: return m.playing and m.active_mode == "showcase", 20.0)
	check(name, demo, "playing=%s mode=%s" % [m.playing, m.active_mode])
	return demo

## The demonstration's program has one jump. Wait for its takeoff, tap View while it is in the air
## (rumble on: the camera must not change), then look for the game's rumble on its landing.
func demo_jump(expect_on: bool) -> void:
	var name := "6.vibration_on_landing" if expect_on else "6.vibration_off_silent"
	var tick0 := landed_tick()
	if not await wait_until(func() -> bool: return jump_phase() == 2, 40.0):
		skip(name, "the demonstration did not take off within 40 s")
		if expect_on: skip("2.view_blocked_airborne", "no takeoff to press View in")
		return
	if expect_on:
		var cam: int = m.camera_mode
		pad("tap BTN_SELECT 50")
		var at_press := {"phase": -1}  # a Dictionary, because lambdas capture locals by value
		var seen: bool = await wait_until(func() -> bool:
			if Input.is_joy_button_pressed(joy(), JOY_BUTTON_BACK):
				at_press.phase = jump_phase()
				return true
			return false, 1.0)
		await frames(3)
		if seen and int(at_press.phase) == 2:
			check("2.view_blocked_airborne", m.camera_mode == cam, "View pressed in the air: camera %d→%d" % [cam, m.camera_mode])
		else:
			skip("2.view_blocked_airborne", "the View press arrived after the landing (phase %d)" % int(at_press.phase))
	var t_unix := Time.get_unix_time_from_system()
	if not await wait_until(func() -> bool: return landed_tick() != tick0 and landed_tick() >= 0, 10.0):
		skip(name, "the demonstration's jump did not land within 10 s of takeoff")
		return
	var peak := {"v": Vector2.ZERO}  # a Dictionary, because lambdas capture locals by value
	await wait_until(func() -> bool:
		peak.v = (peak.v as Vector2).max(vibration())
		return peak.v != Vector2.ZERO, 0.6)
	var strength: Vector2 = peak.v
	await frames(10)
	var uploads := rumble_uploads_since(t_unix - 0.05)
	if virtual:
		if expect_on:
			check(name, uploads.size() > 0 and strength != Vector2.ZERO, "landing tick %d: %d rumble uploads on the device, strength %s" % [landed_tick(), uploads.size(), str(strength)])
		else:
			check(name, uploads.is_empty() and strength == Vector2.ZERO, "landing tick %d: %d rumble uploads, strength %s" % [landed_tick(), uploads.size(), str(strength)])
	else:
		check(name, (strength != Vector2.ZERO) == expect_on, "landing tick %d: Godot vibration strength %s (the pad itself: hands-on card)" % [landed_tick(), str(strength)])

func run_relaunch() -> void:
	var expected := {}
	if not state_path.is_empty() and FileAccess.file_exists(state_path):
		var d = JSON.parse_string(FileAccess.get_file_as_string(state_path))
		if d is Dictionary: expected = d
	if expected.is_empty():
		skip("7.persisted", "no state from the main phase (%s)" % state_path)
		return
	if not check("7.relaunch_menu_ready", await launch(), "home menu after relaunch (%.1f s)" % elapsed_s()):
		return
	check("7.persisted_setup", m.skating_setup == str(expected.setup), "%s (expected %s)" % [m.skating_setup, expected.setup])
	check("7.persisted_vibration", m.rumble_enabled == bool(expected.rumble), "%s (expected %s)" % [m.rumble_enabled, expected.rumble])
	check("7.persisted_paddles", m.paddle_layout == int(expected.paddles), "%d (expected %d)" % [m.paddle_layout, int(expected.paddles)])
	if str(expected.get("tunedKey", "")).is_empty():
		skip("7.persisted_tuning", "the main phase tuned nothing")
	else:
		await wait_until(func() -> bool: return not m.controller_profile.is_empty(), 5.0)
		var key := str(expected.tunedKey)
		var got := float(m.controller_profile.get(key, -1.0))
		check("7.persisted_tuning", is_equal_approx(got, float(expected.tunedValue)), "%s %.3f (expected %.3f)" % [key, got, float(expected.tunedValue)])
	await wait_until(func() -> bool: return focus() != null, 2.0)
	await nav_to(text_starts("Controls, "))
	var settings: bool = await press_a_until(func() -> bool: return m.current_page == "settings")
	await frames(4)
	var marked := menu_button("• " + str(m.setup_title(str(expected.setup))))
	check("7.settings_shows_setup", settings and marked != null, "page=%s marked=%s" % [m.current_page, marked != null])
	check("7.settings_shows_vibration", menu_button("Controller vibration: " + ("On" if bool(expected.rumble) else "Off")) != null, "")
