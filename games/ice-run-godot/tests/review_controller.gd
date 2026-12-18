extends SceneTree
const SimSpace = preload("res://scripts/sim_space.gd")
# Independent integration review harness (qwen-code-baf9). Headless behavioral
# checks against the real scripts/main.gd and scripts/engine_link.gd.
# Run: godot4 --headless --path games/ice-run-godot --script res://tests/review_controller.gd
# Modes via REVIEW_MODE env: main (default), links, missing-tracks, smoke-isolation, story, floating, tiers, easy, probe.
# Prints CHECK <name> PASS|FAIL <detail>, INFO lines, and SUMMARY; exit 1 if any FAIL.

var failures := 0
var checks := 0
const TEMP_PREFS := "user://review-prefs.json"

func _init() -> void:
	call_deferred("_run")

func check(name: String, ok: bool, detail: String = "") -> void:
	checks += 1
	if not ok:
		failures += 1
	print("CHECK %s %s %s" % [name, "PASS" if ok else "FAIL", detail])

func info(key: String, value: Variant) -> void:
	print("INFO %s %s" % [key, str(value)])

func catalog_stub() -> Dictionary:
	return {
		"setups": [
			{"id": "simulation", "name": "Simulation", "description": "One stick per blade."},
			{"id": "explorer", "name": "Blade Explorer", "description": "Lean and pressure."},
			{"id": "experimental", "name": "Experimental", "description": "One trigger per leg."},
			{"id": "diggate", "name": "Dig Gate", "description": "Dig to turn."},
			{"id": "repertoire", "name": "Full Repertoire", "description": "Dedicated turn and glide bindings."},
		],
		"steady": {"defaults": {"explorer": "light"}},
		"motion": {"styles": []},
		"skins": [
			{"name": "A", "description": "a", "collection": "Yours"},
			{"name": "B", "description": "b", "collection": "Yours"},
			{"name": "C", "description": "c", "collection": "Yours"},
			{"name": "D", "description": "d", "collection": "Yours"},
		],
		"tracks": [{"title": "Track 1"}],
		"profiles": ["Profile 1"],
		"controller": {"tuning": [], "actions": [], "profile": {"feet": "dpad"}, "bindings": {}},
	}

# Attach main.gd AFTER tree entry so its _ready never runs; we drive functions directly.
# Input callbacks must be re-enabled explicitly: they are registered at tree entry,
# before the script existed.
func make_main() -> Node:
	var m = Node3D.new()
	get_root().add_child(m)
	m.set_script(load("res://scripts/main.gd"))
	m.set_process_input(true)
	m.set_process_unhandled_key_input(true)
	m.set_physics_process(true)
	m.settings_path = TEMP_PREFS
	return m

func init_ui(m: Node) -> void:
	m.catalog = catalog_stub()
	m.frame = {}
	m.music = AudioStreamPlayer.new()
	m.build_ui()

func free_main(m: Node) -> void:
	m.queue_free()
	await process_frame
	await process_frame

func push_joy(button: int, pressed := true) -> void:
	var ev = InputEventJoypadButton.new()
	ev.button_index = button
	ev.pressed = pressed
	ev.device = 0
	get_root().push_input(ev)

func push_key(code: int) -> void:
	var ev = InputEventKey.new()
	ev.physical_keycode = code
	ev.pressed = true
	get_root().push_input(ev)

func intro_frame() -> Dictionary:
	return {"state": {"tick": 0}, "finished": false, "intro": {"left": 3.5, "seconds": 4.0, "clip": "x"}, "warmup": null, "setup": "explorer"}

func running_frame(tick: int) -> Dictionary:
	return {"state": {"tick": tick}, "finished": false, "intro": null, "warmup": null, "setup": "explorer"}

func group_lifecycle() -> void:
	var m = make_main()
	info("ready_skipped", m.link == null)
	check("can_resume_title_empty", m.can_resume() == false, "empty frame")
	m.frame = {"state": {"tick": 0}, "finished": false, "intro": null, "warmup": null}
	check("can_resume_hello_tick0", m.can_resume() == false, "hello-like frame")
	# r2 semantics: a started session is live via session_active (set by on_engine start),
	# not via tick count. Simulate the started state for the live-session checks.
	m.session_active = true
	m.frame = intro_frame()
	check("can_resume_intro_tick0", m.can_resume() == true, "D2: live intro session at tick 0 must be resumable")
	m.frame = {"state": {"tick": 0}, "finished": false, "intro": null, "warmup": {"skaters": []}}
	check("can_resume_warmup_tick0", m.can_resume() == true, "warmup session at tick 0 must be resumable")
	m.frame = running_frame(12)
	check("can_resume_running", m.can_resume() == true, "tick 12")
	m.frame = {"state": {"tick": 900}, "finished": true}
	check("can_resume_finished", m.can_resume() == false, "finished routine")
	m.session_active = false
	m.frame = running_frame(12)
	check("can_resume_stale_frame_no_session", m.can_resume() == false, "tick>0 without a live session must not offer resume")
	await free_main(m)

	m = make_main()
	init_ui(m)
	m.session_active = true
	m.frame = intro_frame()
	m.current_page = "home"
	m.overlay.show()
	m.playing = false
	m.resume_game()
	check("resume_intro_stranded", m.playing == true, "D2: resume during intro must return to play")
	m.frame = running_frame(12)
	m.push_pending = true
	m.toe_pending = true
	m.trick_pending = true
	m.pair_hold_pending = true
	m.pair_lift_pending = true
	m.resume_game()
	check("resume_running_works", m.playing == true and not m.overlay.visible, "resume at tick 12")
	check("resume_clears_pending", not (m.push_pending or m.toe_pending or m.trick_pending or m.pair_hold_pending or m.pair_lift_pending), "pending inputs cleared")
	check("resume_releases_focus", m.get_viewport().gui_get_focus_owner() == null, "focus released on resume")
	await free_main(m)

func group_hud_ownership() -> void:
	var m = make_main()
	init_ui(m)
	m.overlay.hide()
	m.top_buttons.show()
	m.playing = true
	m.frame = {}
	m.get_viewport().gui_release_focus()
	var cam = m.top_buttons.get_child(0)
	var menu_btn = m.top_buttons.get_child(1)
	check("hud_buttons_focus_none", cam.focus_mode == Control.FOCUS_NONE and menu_btn.focus_mode == Control.FOCUS_NONE, "camera/menu HUD buttons")
	push_joy(JOY_BUTTON_DPAD_UP)
	await process_frame
	check("dpad_play_no_focus", m.get_viewport().gui_get_focus_owner() == null, "D-pad while skating must not focus HUD")
	push_joy(JOY_BUTTON_A)
	await process_frame
	check("a_play_pushes", m.push_pending == true, "A while skating is a push")
	check("a_play_no_camera", m.camera_mode == 0, "A must not activate Camera shortcut")
	check("a_play_no_focus", m.get_viewport().gui_get_focus_owner() == null, "A must not focus HUD")
	m.push_pending = false
	push_key(KEY_SPACE)
	await process_frame
	check("space_play_pushes", m.push_pending == true, "Space while skating is a push")
	check("space_play_no_camera", m.camera_mode == 0, "Space must not activate Camera shortcut")
	check("space_play_no_pause", m.playing == true and not m.overlay.visible, "Space must not open the menu")
	await free_main(m)

func group_popup_cancel() -> void:
	var m = make_main()
	init_ui(m)
	m.overlay.show()
	m.current_page = "settings"
	m.clear_menu("T", "S")
	var ob = OptionButton.new()
	ob.add_item("one")
	ob.add_item("two")
	m.menu.add_child(ob)
	ob.show_popup()
	await process_frame
	await process_frame
	var popup_visible = ob.get_popup() != null and ob.get_popup().visible
	info("popup_visible_headless", popup_visible)
	info("focus_after_show_popup", str(m.get_viewport().gui_get_focus_owner()))
	if popup_visible:
		# Path 1: full engine routing (what hardware input does).
		var ev = InputEventJoypadButton.new()
		ev.button_index = JOY_BUTTON_B
		ev.pressed = true
		ev.device = 0
		Input.parse_input_event(ev)
		await process_frame
		await process_frame
		info("popup_after_parse_input", ob.get_popup().visible)
		info("page_after_parse_input", m.current_page)
		if ob.get_popup().visible:
			# Path 2: the handler directly, bypassing window routing.
			var ev2 = InputEventJoypadButton.new()
			ev2.button_index = JOY_BUTTON_B
			ev2.pressed = true
			ev2.device = 0
			m._input(ev2)
			await process_frame
			await process_frame
		check("b_closes_popup", not ob.get_popup().visible, "B dismisses the OptionButton popup")
		check("b_popup_no_navigate", m.current_page == "settings", "B on popup must not also navigate the parent menu")
		info("focus_after_b", str(m.get_viewport().gui_get_focus_owner()))
		# The handler's own focus restoration, independent of routing.
		ob.show_popup()
		await process_frame
		var closed2 = m._close_open_popup()
		check("close_popup_focus_picker", closed2 == true and m.get_viewport().gui_get_focus_owner() == ob, "_close_open_popup hides popup and returns focus to the picker")
	else:
		info("popup_push_skipped", "popup not visible headless; testing _close_open_popup directly")
		ob.get_popup().show()
		await process_frame
		var closed = m._close_open_popup()
		check("close_open_popup_helper", closed == true and not ob.get_popup().visible, "helper hides popup and grabs focus")
	# B with no popup navigates back (positive control), handler directly.
	m.current_page = "settings"
	var ev3 = InputEventJoypadButton.new()
	ev3.button_index = JOY_BUTTON_B
	ev3.pressed = true
	ev3.device = 0
	m._input(ev3)
	await process_frame
	await process_frame
	check("b_no_popup_navigates", m.current_page == "home", "B without popup goes back")
	# FileDialog: B closes it without navigating; START closes it without resuming.
	m.current_page = "settings"
	m.controller_file(false)
	await process_frame
	await process_frame
	var dialogs = []
	for child in m.get_children():
		if child is FileDialog:
			dialogs.append(child)
	info("file_dialog_count", dialogs.size())
	if dialogs.size() > 0 and dialogs[0].visible:
		push_joy(JOY_BUTTON_B)
		await process_frame
		await process_frame
		if is_instance_valid(dialogs[0]) and dialogs[0].visible:
			var evb = InputEventJoypadButton.new()
			evb.button_index = JOY_BUTTON_B
			evb.pressed = true
			m._input(evb)
			await process_frame
			await process_frame
		check("b_closes_file_dialog", not is_instance_valid(dialogs[0]) or not dialogs[0].visible, "B dismisses FileDialog")
		check("b_dialog_no_navigate", m.current_page == "settings", "B on FileDialog must not navigate")
		m.controller_file(false)
		await process_frame
		var dialogs2 = []
		for child in m.get_children():
			if child is FileDialog and child.visible:
				dialogs2.append(child)
		if dialogs2.size() > 0:
			push_joy(JOY_BUTTON_START)
			await process_frame
			await process_frame
			if is_instance_valid(dialogs2[0]) and dialogs2[0].visible:
				var evs = InputEventJoypadButton.new()
				evs.button_index = JOY_BUTTON_START
				evs.pressed = true
				m._input(evs)
				await process_frame
				await process_frame
			check("start_closes_file_dialog", not is_instance_valid(dialogs2[0]) or not dialogs2[0].visible, "START dismisses FileDialog instead of resuming")
			check("start_dialog_no_resume", m.playing == false, "START on FileDialog must not resume")
	else:
		info("file_dialog_skipped", "FileDialog not visible headless")
	await free_main(m)

func group_focus_helpers() -> void:
	var m = make_main()
	init_ui(m)
	m.overlay.show()
	m.clear_menu("T", "S")
	var hidden_box = VBoxContainer.new()
	var hidden_btn = Button.new()
	hidden_btn.text = "hidden"
	hidden_box.add_child(hidden_btn)
	hidden_box.hide()
	m.menu.add_child(hidden_box)
	var visible_btn = Button.new()
	visible_btn.text = "visible"
	m.menu.add_child(visible_btn)
	var first = m._first_focusable(m.menu)
	check("first_focusable_skips_hidden", first == visible_btn, "D4: hidden container's button must not be chosen; got %s" % (first.text if first is BaseButton else str(first)))
	m.preferred_focus = hidden_btn
	m.focus_menu()
	check("preferred_focus_skips_hidden", m.get_viewport().gui_get_focus_owner() != hidden_btn, "D4: hidden preferred focus must fall back")
	var disabled_btn = Button.new()
	disabled_btn.text = "disabled"
	disabled_btn.disabled = true
	m.menu.add_child(disabled_btn)
	m.preferred_focus = disabled_btn
	m.focus_menu()
	check("preferred_focus_skips_disabled", m.get_viewport().gui_get_focus_owner() != disabled_btn, "disabled preferred focus falls back")
	var none_btn = Button.new()
	none_btn.text = "none"
	none_btn.focus_mode = Control.FOCUS_NONE
	m.menu.add_child(none_btn)
	m.preferred_focus = none_btn
	m.focus_menu()
	check("preferred_focus_skips_focus_none", m.get_viewport().gui_get_focus_owner() != none_btn, "D4: FOCUS_NONE preferred focus must fall back")
	var locked_slider = HSlider.new()
	locked_slider.editable = false
	m.menu.add_child(locked_slider)
	m.preferred_focus = null
	var first2 = m._first_focusable(m.menu)
	check("first_focusable_skips_locked_slider", first2 != locked_slider, "non-editable slider skipped")
	await free_main(m)

func group_unfocus_lifecycle() -> void:
	var m = make_main()
	init_ui(m)
	m.overlay.show()
	m.clear_menu("T", "S")
	# (a) deliberate FOCUS_NONE on an enabled button must survive focus_menu.
	var deliberate = Button.new()
	deliberate.text = "deliberate-none"
	deliberate.focus_mode = Control.FOCUS_NONE
	m.menu.add_child(deliberate)
	# (b) a disabled button is demoted to FOCUS_NONE and tagged.
	var cycled = Button.new()
	cycled.text = "cycled"
	cycled.disabled = true
	m.menu.add_child(cycled)
	m.preferred_focus = null
	m.focus_menu()
	check("unfocus_keeps_deliberate_none", deliberate.focus_mode == Control.FOCUS_NONE and not deliberate.has_meta("_auto_unfocused"), "D4a: enabled FOCUS_NONE button stays FOCUS_NONE (mode %d)" % deliberate.focus_mode)
	check("unfocus_demotes_disabled", cycled.focus_mode == Control.FOCUS_NONE and cycled.has_meta("_auto_unfocused"), "D4b: disabled button demoted to FOCUS_NONE with _auto_unfocused meta (mode %d)" % cycled.focus_mode)
	# (c) re-enable in place, no menu rebuild: next focus_menu restores focusability.
	cycled.disabled = false
	m.preferred_focus = cycled
	m.focus_menu()
	check("unfocus_restores_reenabled", cycled.focus_mode == Control.FOCUS_ALL and not cycled.has_meta("_auto_unfocused") and m.get_viewport().gui_get_focus_owner() == cycled, "D4c: re-enabled button focusable again and grabs focus (mode %d)" % cycled.focus_mode)
	await free_main(m)

func find_button(menu: Node, prefix: String) -> Button:
	for child in menu.get_children():
		if child is Button and str(child.text).begins_with(prefix):
			return child
		var nested = find_button(child, prefix)
		if nested != null:
			return nested
	return null

func group_scroll_restore() -> void:
	var m = make_main()
	init_ui(m)
	m.show_page("settings")
	await process_frame
	await process_frame
	await process_frame
	# Pick a same-page toggle well below the 1080p fold (975 px menu_scroll).
	# After #145 raised the canvas_items viewport from 1440x900 to 1920x1080,
	# "Controller vibration" sat above the fold with a 3-setup stub (scroll_vertical = 0).
	var target = find_button(m.menu, "Elite paddles")
	check("settings_page_built", target != null, "below-fold paddles toggle present")
	if target == null:
		var names := []
		for c in m.menu.get_children():
			if c is Button: names.append(str(c.text).substr(0,30))
		# Intermittent in full parallel runs only (2026-12-17, not reproduced alone): say what the page held.
		info("settings_page_buttons", "page=%s %s" % [str(m.current_page), str(names)])
	if target == null:
		await free_main(m)
		return
	target.grab_focus()
	await process_frame
	await process_frame
	info("scroll_geometry", "scroll=%s menu=%s" % [str(m.menu_scroll.size), str(m.menu.size)])
	var prev = m.menu_scroll.scroll_vertical
	info("scroll_before_toggle", prev)
	check("scroll_reached_content", prev > 0, "follow_focus scrolled to the below-fold control (scroll %d)" % prev)
	target.pressed.emit()
	await process_frame
	await process_frame
	await process_frame
	var after = m.menu_scroll.scroll_vertical
	info("scroll_after_toggle", after)
	check("scroll_restored_on_toggle", prev > 0 and after > 0 and absi(after - prev) <= 60, "D3: same-page rebuild keeps scroll near the toggled control (prev %d, after %d)" % [prev, after])
	var owner = m.get_viewport().gui_get_focus_owner()
	check("focus_restored_on_toggle", owner is Button and str(owner.text).begins_with("Elite paddles"), "keyed focus returns to the toggled control")
	await free_main(m)

func write_prefs(text: String) -> void:
	var f = FileAccess.open(TEMP_PREFS, FileAccess.WRITE)
	f.store_string(text)
	f.close()

func read_prefs() -> Dictionary:
	var f = FileAccess.open(TEMP_PREFS, FileAccess.READ)
	if f == null:
		return {}
	var d = JSON.parse_string(f.get_as_text())
	return d if d is Dictionary else {}

func group_prefs() -> void:
	var m = make_main()
	write_prefs("{definitely not json")
	m.load_preferences()
	check("prefs_malformed_no_crash", m.skating_setup == "explorer" and m.assistance == 0.75, "defaults kept on malformed JSON")
	write_prefs("[1,2,3]")
	m.load_preferences()
	check("prefs_nondict_ignored", m.skating_setup == "explorer", "non-dictionary JSON ignored")
	write_prefs(JSON.stringify({"setup": "diggate", "assistance": 0.9, "cruise": true}))
	m.load_preferences()
	check("prefs_diggate_persisted", m.skating_setup == "diggate" and m.assistance == 0.9, "Dig Gate setup loads")
	write_prefs(JSON.stringify({"setup": "bogus", "assistance": "abc", "scheme": "x", "track": 99, "sequence": "nope", "controllerProfile": "junk"}))
	m.load_preferences()
	check("prefs_bad_types_safe", m.skating_setup == "" and m.assistance >= 0.5 and m.assistance <= 1.0 and m.track <= 4 and m.saved_controller_profile.is_empty(), "bad types coerced or rejected without crash")
	m.controller_profile = {}
	m.saved_controller_profile = {"feet": "stickY"}
	m.boot_test = false
	m.save_preferences()
	var d = read_prefs()
	check("prefs_profile_fallback", d.get("controllerProfile", {}) == {"feet": "stickY"}, "early save keeps the stored tuning instead of wiping it")
	m.controller_profile = {"feet": "modifier"}
	m.save_preferences()
	d = read_prefs()
	check("prefs_profile_active", d.get("controllerProfile", {}) == {"feet": "modifier"}, "active profile persisted")
	m.boot_test = true
	m.save_preferences()
	d = read_prefs()
	check("prefs_smoke_guard", d.get("controllerProfile", {}) == {"feet": "modifier"}, "boot_test never writes preferences")
	m.boot_test = false
	await free_main(m)

class FakeLink extends Node:
	var operational := true
	var faulted := false
	var sent := []
	func send(op: String, payload: Dictionary = {}) -> void:
		sent.append([op, payload])

func group_controller_sync() -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEMP_PREFS))
	var m = make_main()
	init_ui(m)
	# Startup sync must not toast or save: it replays the stored profile, not a user edit.
	m.startup_controller_sync = true
	m.notice.text = ""
	m.on_engine("controller", {"profile": {"feet": "stickY"}})
	check("startup_sync_no_toast", m.notice.text == "", "no 'Controller tuning saved' toast on startup sync")
	check("startup_sync_no_save", not FileAccess.file_exists(TEMP_PREFS), "startup sync does not write preferences")
	check("startup_sync_flag_cleared", m.startup_controller_sync == false, "flag consumed")
	check("startup_sync_profile_adopted", m.controller_profile.get("feet", "") == "stickY", "stored profile adopted")
	# A user-driven save toasts and persists.
	m.on_engine("controller", {"profile": {"feet": "modifier"}})
	check("manual_save_toast", m.notice.text == "Controller tuning saved.", "user save confirms")
	check("manual_save_persisted", read_prefs().get("controllerProfile", {}).get("feet", "") == "modifier", "user save persists")
	# Operational link: apply sends the profile and clears dirty without touching setup.
	var fake = FakeLink.new()
	m.link = fake
	m.skating_setup = "diggate"
	m.controller_profile = {"feet": "dpad"}
	m.controller_dirty = true
	m.apply_controller_profile()
	check("apply_sends_profile", fake.sent.size() == 1 and fake.sent[0][0] == "controller" and fake.sent[0][1].profile.feet == "dpad", "apply sends controller profile to the engine")
	check("apply_clears_dirty", m.controller_dirty == false, "dirty cleared after apply")
	check("apply_keeps_setup", m.skating_setup == "diggate", "Save controller tuning must not switch setup to Full Repertoire")
	# Error path clears the startup flag so a later save is not swallowed.
	m.startup_controller_sync = true
	m.on_error("simulated engine rejection")
	check("error_clears_startup_sync", m.startup_controller_sync == false, "engine failure resets startup sync")
	fake.queue_free()
	await free_main(m)

func group_navigation() -> void:
	var m = make_main()
	init_ui(m)
	m.current_page = "settings"
	m.navigate_back()
	check("nav_settings_home", m.current_page == "home", "B path settings to home")
	check("nav_settings_saved", FileAccess.file_exists(TEMP_PREFS), "settings exit saves")
	m.current_page = "controller"
	m.controller_dirty = true
	m.controller_profile = {"feet": "stickY"}
	m.link = null
	m.leave_controller_page()
	var d = read_prefs()
	check("nav_controller_dirty_applied", d.get("controllerProfile", {}).get("feet", "") == "stickY", "leaving the tuning page persists dirty tuning")
	check("nav_controller_to_settings", m.current_page == "settings", "tuning exit lands on settings")
	m.current_page = "controller"
	m.controller_dirty = true
	m.controller_profile = {"feet": "modifier"}
	m.frame = running_frame(12)
	m.session_active = true
	m.overlay.show()
	m.resume_game()
	d = read_prefs()
	check("resume_controller_dirty_applied", d.get("controllerProfile", {}).get("feet", "") == "modifier" and m.playing == true, "resume applies dirty tuning")
	await free_main(m)

func new_link() -> Node:
	var l = Node.new()
	l.set_script(load("res://scripts/engine_link.gd"))
	return l

func await_fault(l: Node, frames: int) -> void:
	for i in frames:
		if l.faulted:
			return
		await process_frame

func await_operational(l: Node, frames: int) -> void:
	for i in frames:
		if l.operational:
			return
		await process_frame

func group_links() -> void:
	OS.set_environment("ICE_RUN_NODE", "/nonexistent-node-review")
	var l0 = new_link()
	var got0 := []
	l0.failed.connect(func(msg: String): got0.append(msg))
	get_root().add_child(l0)
	await await_fault(l0, 90)
	var msg0 = str(got0[0]) if got0.size() > 0 else "none"
	check("launch_failure_diagnostic", l0.faulted == true and msg0.contains("/nonexistent-node-review") and (msg0.contains("Could not launch Node") or msg0.contains("Could not create child process")), "missing node executable diagnosed promptly, naming the binary: %s" % msg0)
	l0.queue_free()
	await process_frame

	OS.set_environment("ICE_RUN_NODE", "/bin/false")
	var l = new_link()
	var got := []
	l.failed.connect(func(msg: String): got.append(msg))
	get_root().add_child(l)
	await await_fault(l, 90)
	check("early_exit_detected", l.faulted == true, "node exits before answering hello")
	check("early_exit_message", got.size() > 0 and str(got[0]).contains("exited before answering"), "diagnostic names the early exit: %s" % (str(got[0]) if got.size() > 0 else "none"))
	l.queue_free()
	await process_frame

	OS.set_environment("ICE_RUN_NODE", ProjectSettings.globalize_path("res://tests/fixtures/review-stderr-node.sh"))
	l = new_link()
	got = []
	l.failed.connect(func(msg: String): got.append(msg))
	get_root().add_child(l)
	await await_fault(l, 90)
	check("stderr_reaches_player", got.size() > 0 and str(got[0]).contains("REVIEW_STDERR_MARKER"), "child stderr surfaced in the failure message")
	l.queue_free()
	await process_frame

	OS.set_environment("ICE_RUN_NODE", "")
	l = new_link()
	get_root().add_child(l)
	await await_operational(l, 240)
	check("link_operational", l.operational == true, "real node host answers hello")
	l.pending[9999] = "frame"
	l.last_reply = Time.get_ticks_msec() - 11000
	await process_frame
	await process_frame
	check("timeout_detected", l.faulted == true, "outstanding request past 10 s faults the link")
	l.queue_free()
	await process_frame

	l = new_link()
	get_root().add_child(l)
	await await_operational(l, 240)
	var pid = l.process_id
	l.queue_free()
	await process_frame
	await process_frame
	check("child_killed_on_exit", pid > 0 and not OS.is_process_running(pid), "engine child cleaned up when the link leaves the tree")

	l = new_link()
	get_root().add_child(l)
	await await_operational(l, 240)
	OS.kill(l.process_id)
	for i in 10:
		await process_frame
	info("idle_exit_faulted", l.faulted)
	l.send("frame", {"ticks": 1})
	await await_fault(l, 30)
	check("exit_detected_on_next_send", l.faulted == true, "idle child exit is caught once a request is outstanding")
	l.queue_free()
	await process_frame

func group_missing_tracks() -> void:
	var l = new_link()
	# REVIEW_BASE_DIR is a throwaway folder the Node test builds without runtime/tracks.json;
	# the shared runtime/ stays in place for every other test running alongside.
	l.base_dir_override = OS.get_environment("REVIEW_BASE_DIR")
	var got := []
	l.failed.connect(func(msg: String): got.append(msg))
	get_root().add_child(l)
	await process_frame
	check("missing_tracks_diagnostic", l.faulted == true and got.size() > 0 and str(got[0]).contains("Missing simulation runtime file") and str(got[0]).contains("tracks.json"), "missing runtime/tracks.json diagnosed at startup: %s" % (str(got[0]) if got.size() > 0 else "none"))
	l.queue_free()
	await process_frame

func group_smoke_isolation() -> void:
	var l = new_link()
	get_root().add_child(l)
	await await_operational(l, 240)
	check("smoke_link_operational", l.operational == true, "host starts under --smoke-test")
	var dir = OS.get_user_data_dir().path_join("test-runs/%d" % OS.get_process_id())
	check("smoke_save_isolated", DirAccess.dir_exists_absolute(dir), "smoke saves under test-runs/<pid>: %s" % dir)
	l.queue_free()
	await process_frame

# The story that remembers (owner, 2026-12-16): the story page, drawn from the real bridge's
# catalog and career snapshot (tests/story-page.test.mjs writes them to REVIEW_STORY).
# The floating rink (game/floating.ts): main.gd tilts the deck by the sim's angle toward its low side,
# the HUD reads the drill and keeps a best, and the arena draws the beacons with the next one lit.
func menu_button(m: Node, prefix: String) -> Button:
	for child in m.menu.get_children():
		if child is Button and str(child.text).begins_with(prefix):
			return child
	return null

# The router's tiers on the settings page (game/tiers.ts): one button cycles Not chosen → Club → Novice →
# Senior; each moves the balance assist and lets the steadying hand follow the tier, inside the setup.
func group_tiers() -> void:
	var path := OS.get_environment("REVIEW_TIERS")
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	check("tiers_fixture_loaded", data is Dictionary and data.get("catalog",{}).get("tiers") is Array, path)
	if not (data is Dictionary and data.get("catalog",{}).get("tiers") is Array):
		return
	var m = make_main()
	# Its own prefs file: other harness runs in parallel share TEMP_PREFS.
	m.settings_path = "user://review-tiers-prefs.json"
	init_ui(m)
	m.catalog = data.catalog
	m.skating_setup = "explorer"
	m.tier_choice = ""
	m.steady_choice = ""
	m.assistance = .75
	m.show_page("settings")
	await process_frame
	var b := menu_button(m, "Assist tier:")
	check("tiers_button", b != null and str(b.text) == "Assist tier: Not chosen (plays as Novice)", str(b.text) if b else "none")
	if b == null:
		return
	var seen := []
	for i in 3:
		menu_button(m, "Assist tier:").pressed.emit()
		await process_frame
		var hand := menu_button(m, "Steadying hand:")
		seen.append("%s %.2f %s" % [m.tier_choice, m.assistance, str(hand.text) if hand else "?"])
	check("tiers_cycle_explorer", seen == ["club 1.00 Steadying hand: Tier default (Light)", "novice 0.75 Steadying hand: Tier default (Light)", "senior 0.50 Steadying hand: Tier default (Off)"], str(seen))
	menu_button(m, "Assist tier:").pressed.emit()
	await process_frame
	check("tiers_back_to_none", m.tier_choice == "" and str(menu_button(m, "Steadying hand:").text).begins_with("Steadying hand: Setup default"), "%s / %s" % [m.tier_choice, str(menu_button(m, "Steadying hand:").text)])
	m.skating_setup = "simulation"
	m.tier_choice = "club"
	m.show_page("settings")
	await process_frame
	check("tiers_minimal_setup_keeps_hand_off", str(menu_button(m, "Steadying hand:").text) == "Steadying hand: Tier default (Off)", str(menu_button(m, "Steadying hand:").text))
	m.save_preferences()
	var saved = JSON.parse_string(FileAccess.get_file_as_string(m.settings_path))
	check("tiers_saved", saved is Dictionary and str(saved.get("tier","")) == "club", str(saved.get("tier","")) if saved is Dictionary else "no prefs")

# The figure eight (game/carvefeel.ts) and the router's offer after it (game/tieroffer.ts): the HUD
# counts the stages down, the arena draws the two circles and lights the lobe being traced, and the
# result page offers every tier, recommended first; an answer goes to the bridge and the settings follow.
func group_carvefeel() -> void:
	var path := OS.get_environment("REVIEW_CARVE")
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	var ok: bool = data is Dictionary and data.has("catalog") and data.get("running",{}).get("carve") is Dictionary and data.get("offered",{}).get("result") is Dictionary
	check("carve_fixture_loaded", ok, path)
	if not ok:
		return
	var m = make_main()
	m.settings_path = "user://review-carve-prefs.json"
	init_ui(m)
	m.catalog = data.catalog
	var a = load("res://scripts/arena.gd").new()
	get_root().add_child(a)
	await process_frame
	m.arena = a
	m.deck = Node3D.new()
	m.add_child(m.deck)
	m.skater = Node3D.new()
	m.deck.add_child(m.skater)
	m.frame = data.running
	m.update_hud()
	check("carve_hud", str(m.coach_progress.text).begins_with("Stage 1 / 3   ·   LFO") and str(m.hud_time.text) == "%.1f s left" % float(data.running.carve.seconds), "%s | %s" % [m.coach_progress.text, m.hud_time.text])
	a.set_course("carvefeel", data.catalog)
	a.update_course(data.running)
	var lit := []
	for mat in a.target_materials: lit.append(mat.emission_energy_multiplier)
	check("carve_circles", a.targets.size() == 2 and lit.size() == 2 and lit[0] > lit[1], "%d rings, glow %s" % [a.targets.size(), str(lit)])
	m.active_mode = "carvefeel"
	m.frame = data.offered
	m.tier_choice = ""
	m.assistance = .75
	m.show_page("result")
	await process_frame
	var names := []
	for c in m.menu.get_children():
		if c is Button: names.append(str(c.text))
	check("carve_offer_buttons", names.slice(0, 3) == ["Skate as Club (recommended)", "Novice", "Senior"] and not names.any(func(n): return n.begins_with("Continue your career")), str(names))
	var fake = FakeLink.new()
	m.link = fake
	menu_button(m, "Senior").pressed.emit()
	await process_frame
	check("carve_answer_sent", fake.sent.size() == 1 and fake.sent[0][0] == "tierDecision" and str(fake.sent[0][1].options.chosen) == "senior", str(fake.sent))
	check("carve_settings_follow", m.tier_choice == "senior" and absf(m.assistance - .5) < 1e-6, "%s %.2f" % [m.tier_choice, m.assistance])
	m.link = null

# Easy mode (game/easy.ts; the owner, 2026-12-17/18): one row on Home and Settings, saved in the preferences;
# a paused free skate restarts with it on Continue; Easy runs are tagged on the board and the result.
func group_easy() -> void:
	var path := OS.get_environment("REVIEW_EASY")
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	check("easy_fixture_loaded", data is Dictionary and data.get("frame") is Dictionary and data.frame.get("board") is Array, path)
	if not (data is Dictionary and data.get("frame") is Dictionary):
		return
	var m = make_main()
	# Its own prefs file: other harness runs in parallel share TEMP_PREFS.
	m.settings_path = "user://review-easy-prefs.json"
	init_ui(m)
	m.catalog = data.catalog
	m.easy_mode = false
	m.show_page("settings")
	await process_frame
	var b := menu_button(m, "Easy mode:")
	check("easy_settings_button", b != null and str(b.text) == "Easy mode: Off", str(b.text) if b else "none")
	if b == null:
		return
	b.pressed.emit()
	await process_frame
	var saved = JSON.parse_string(FileAccess.get_file_as_string(m.settings_path))
	check("easy_toggles_and_saves", m.easy_mode and str(menu_button(m, "Easy mode:").text) == "Easy mode: On" and saved is Dictionary and saved.get("easy") == true, "%s / %s" % [m.easy_mode, str(saved.get("easy")) if saved is Dictionary else "no prefs"])
	m.show_page("home")
	await process_frame
	check("easy_home_button", menu_button(m, "Easy mode: On") != null, "home")
	# A free skate paused with Easy off: switching it on asks for a restart; switching back cancels it.
	m.session_active = true
	m.active_mode = "free"
	m.frame = {"finished": false, "easy": false}
	m.easy_mode = false
	m.toggle_easy()
	var asked: bool = m.easy_restart
	m.toggle_easy()
	check("easy_paused_free_restarts", asked and not m.easy_restart, "%s then %s" % [asked, m.easy_restart])
	m.session_active = false
	m.frame = data.frame
	m.show_page("arcade")
	await process_frame
	var tagged := false
	for child in m.menu.get_children():
		if child is Label and str(child.text).ends_with("/   Easy"): tagged = true
	check("easy_board_tag", tagged, "board rows")
	m.show_page("result")
	await process_frame
	var said := false
	for child in m.menu.get_children():
		if child is Label and str(child.text) == "Skated on Easy mode": said = true
	check("easy_result_tag", said, "result page")

func group_floating_rink() -> void:
	var path := OS.get_environment("REVIEW_FLOATING")
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	check("floating_fixture_loaded", data is Dictionary and data.has("catalog") and data.has("frame") and data.frame.get("floating") is Dictionary, path)
	if not (data is Dictionary and data.has("frame") and data.frame.get("floating") is Dictionary):
		return
	var m = make_main()
	# Its own prefs file: other harness runs in parallel share TEMP_PREFS.
	m.settings_path = "user://review-floating-prefs.json"
	init_ui(m)
	m.catalog = data.catalog
	m.frame = data.frame
	var a = load("res://scripts/arena.gd").new()
	get_root().add_child(a)
	await process_frame
	m.arena = a
	m.deck = Node3D.new()
	m.add_child(m.deck)
	m.skater = Node3D.new()
	m.deck.add_child(m.skater)
	var fl: Dictionary = data.frame.floating
	m.apply_floating_tilt()
	var basis: Basis = m.deck.transform.basis
	var tilt := basis.y.angle_to(Vector3.UP)
	check("floating_deck_angle", absf(tilt - float(fl.angle)) < 1e-4, "deck %.5f sim %.5f rad" % [tilt, float(fl.angle)])
	var dh := float(fl.downhill)
	var low: Vector3 = m.deck.transform * SimSpace.point(10.0 * cos(dh), 18.0 + 10.0 * sin(dh))
	var high: Vector3 = m.deck.transform * SimSpace.point(-10.0 * cos(dh), 18.0 - 10.0 * sin(dh))
	check("floating_low_side_downhill", low.y < -0.1 and high.y > 0.1, "low %.3f high %.3f m" % [low.y, high.y])
	m.skater.position = SimSpace.point(10.0 * cos(dh), 18.0 + 10.0 * sin(dh))
	check("floating_camera_follows_deck", m.skater_world().distance_to(low) < 1e-4, str(m.skater_world()))
	m.update_hud()
	check("floating_hud", str(m.coach_progress.text).begins_with("Beacons 0 / 8") and str(m.coach_progress.text).contains("tilt"), str(m.coach_progress.text))
	var done: Dictionary = data.frame.duplicate(true)
	done.floating.done = true
	done.floating.elapsed = 33.25
	m.frame = done
	m.floating_best = 0.0
	m.floating_recorded = false
	m.update_hud()
	check("floating_best_kept", absf(float(m.floating_best) - 33.25) < 1e-6, str(m.floating_best))
	var level: Dictionary = data.frame.duplicate(true)
	level.mode = "free"
	m.frame = level
	m.apply_floating_tilt()
	check("floating_level_elsewhere", m.deck.transform == Transform3D.IDENTITY, str(m.deck.transform))
	a.set_course("floating", data.catalog)
	a.update_course(data.frame)
	var lit: float = a.target_materials[0].emission_energy_multiplier if a.target_materials.size() > 0 else 0.0
	var dim: float = a.target_materials[1].emission_energy_multiplier if a.target_materials.size() > 1 else 9.0
	check("floating_beacons", a.targets.size() == 8 and lit > dim, "%d beacons, next %.2f, rest %.2f" % [a.targets.size(), lit, dim])

func group_story_page() -> void:
	var path := OS.get_environment("REVIEW_STORY")
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	check("story_fixture_loaded", data is Dictionary and data.has("catalog") and data.has("frame"), path)
	if not (data is Dictionary and data.has("catalog") and data.has("frame")):
		return
	var m = make_main()
	init_ui(m)
	m.catalog = data.catalog
	m.frame = data.frame
	m.show_page("story")
	await process_frame
	var text := ""
	for child in m.menu.get_children():
		if child is Label:
			text += str(child.text) + "\n"
	info("story_page_chars", text.length())
	var career: Dictionary = data.frame.career
	var coach: Dictionary = data.catalog.story.coachStory
	check("story_coach", text.contains(str(coach.origin)) and text.contains(str(coach.story)), str(coach.name))
	var lives_ok: bool = career.lives.size() > 0
	for life in career.lives:
		lives_ok = lives_ok and text.contains(str(life.life))
	check("story_lives", lives_ok, "%d lives" % career.lives.size())
	var says_ok: bool = career.rivalries.size() > 0
	var met := ""
	for r in career.rivalries:
		says_ok = says_ok and text.contains(str(r.says))
		if met.is_empty() and int(r.met) > 0:
			met = "you %d, %s %d" % [int(r.wins), str(r.name).split(" ")[0], int(r.losses)]
	check("story_rivals", says_ok, "%d rivals" % career.rivalries.size())
	check("story_record_with_rival", not met.is_empty() and text.contains(met), met)
	check("story_season_record", text.contains("Season 1   /   "), "archive rows")
	# The first event's briefing quotes your last time there and tells the rink's past.
	m.focus_event = 0
	m.show_page("event")
	await process_frame
	var briefing := ""
	for child in m.menu.get_children():
		if child is Label:
			briefing += str(child.text) + "\n"
	var first_id := str(data.catalog.events[0].id)
	check("briefing_memory", career.memories[0].size() > 0 and briefing.contains(str(career.memories[0][0])), str(career.memories[0]))
	check("briefing_past", briefing.contains(str(data.catalog.story.past[first_id].history)), first_id)
	await free_main(m)

func _run() -> void:
	get_root().size = Vector2i(1440, 900)
	info("user_data_dir", OS.get_user_data_dir())
	var mode = OS.get_environment("REVIEW_MODE")
	if mode == "":
		mode = "main"
	if mode == "probe":
		var m = make_main()
		info("ready_skipped", m.link == null)
		info("can_resume_empty", m.can_resume())
		await free_main(m)
	elif mode == "main":
		DirAccess.remove_absolute(ProjectSettings.globalize_path(TEMP_PREFS))
		await group_lifecycle()
		await group_hud_ownership()
		await group_popup_cancel()
		await group_focus_helpers()
		await group_unfocus_lifecycle()
		await group_scroll_restore()
		await group_prefs()
		await group_controller_sync()
		await group_navigation()
		DirAccess.remove_absolute(ProjectSettings.globalize_path(TEMP_PREFS))
	elif mode == "links":
		await group_links()
	elif mode == "missing-tracks":
		await group_missing_tracks()
	elif mode == "smoke-isolation":
		await group_smoke_isolation()
	elif mode == "story":
		await group_story_page()
	elif mode == "floating":
		await group_floating_rink()
	elif mode == "tiers":
		await group_tiers()
	elif mode == "easy":
		await group_easy()
	elif mode == "carvefeel":
		await group_carvefeel()
	print("SUMMARY checks=%d failures=%d" % [checks, failures])
	quit(1 if failures > 0 else 0)
