extends RefCounted
# Ice Show night helper (Goal 3): setup page, upcoming-trick HUD, crowd cheers,
# replay camera director (reusing director_cam.gd modes), and brief jump slow-mo.
# Presentation only: never modifies solver state, physics dt, or scores.

const SLOW_JUMP_RATE := 0.38
const SLOW_SETTLE_SECONDS := 0.28
const AUTO_CAM_SECONDS := 10.0

var venue := "gala"
var track := 0
var costume := -1
var style := "classical"
var saved := false
var slow_active := false
var replay_rate := 1.0
var replay_cam_override := false
var replay_clock := 0.0
var slow_tail := 0.0
var last_trick_tick := -1
var last_phase := ""
var bow_clips: Dictionary = {}
var bow_clock := 0.0
var bow_start_elapsed := -1.0
var bow_pending := ""


func ensure_costume(default_costume: int) -> int:
	if costume < 0:
		costume = maxi(0, default_costume)
	return costume


func start_options(default_costume: int) -> Dictionary:
	return {
		"venue": venue,
		"track": track,
		"costume": ensure_costume(default_costume),
		"style": style,
		"intro": false,
	}


func reset_run() -> void:
	slow_active = false
	replay_rate = 1.0
	replay_cam_override = false
	replay_clock = 0.0
	slow_tail = 0.0
	last_trick_tick = -1
	last_phase = ""
	bow_clock = 0.0
	bow_start_elapsed = -1.0
	bow_pending = ""


func bow_clip_id(frame: Dictionary) -> String:
	var style := str(frame.get("style", "classical"))
	if style == "showman":
		return "bow.wave-crowd"
	if style == "contemporary" or style == "athletic":
		return "bow.deep"
	return "bow.reverence"


func store_bow_clip(track_data: Dictionary) -> void:
	var cid := str(track_data.get("id", ""))
	if not cid.is_empty():
		bow_clips[cid] = track_data
	if cid == bow_pending:
		bow_pending = ""


func ensure_bow_clip(link: Node, frame: Dictionary) -> void:
	var cid := bow_clip_id(frame)
	if bow_clips.has(cid) or bow_pending == cid or link == null:
		return
	bow_pending = cid
	link.send("motionTrack", {"options": {"id": cid}})


func bow_frame(frame: Dictionary, _dt: float) -> Dictionary:
	if phase_of(frame) != "bow":
		bow_clock = 0.0
		bow_start_elapsed = -1.0
		return frame
	var cid := bow_clip_id(frame)
	if not bow_clips.has(cid):
		return frame
	var now := float(frame.get("elapsed", 0.0))
	if bow_start_elapsed < 0.0:
		bow_start_elapsed = now
	bow_clock = maxf(0.0, now - bow_start_elapsed)
	var track_data: Dictionary = bow_clips[cid]
	var frames: Array = track_data.get("poses", [])
	if frames.is_empty():
		return frame
	var fps := maxf(1.0, float(track_data.get("fps", 30.0)))
	var loop_clip := bool(track_data.get("loop", false))
	var idx := int(floor(bow_clock * fps))
	idx = (idx % frames.size()) if loop_clip else clampi(idx, 0, frames.size() - 1)
	var out := frame.duplicate(false)
	out["motion"] = {
		"layer": "full",
		"clip": cid,
		"t": bow_clock,
		"pose": frames[idx],
		"rate": 5.0,
	}
	return out


func is_replaying(frame: Dictionary) -> bool:
	var sh = frame.get("iceshow")
	return sh is Dictionary and bool(sh.get("replaying", false))


func phase_of(frame: Dictionary) -> String:
	var sh = frame.get("iceshow")
	return str(sh.get("phase", "")) if sh is Dictionary else ""


func lights_down_of(frame: Dictionary) -> float:
	var sh = frame.get("iceshow")
	return clampf(float(sh.get("lightsDown", 1.0)), 0.0, 1.0) if sh is Dictionary else 0.0


# Advances playback slow-motion envelope for jumps (playback wall clock only; never solver dt).
func update_replay_speed(frame: Dictionary, dt: float) -> float:
	if not is_replaying(frame):
		slow_active = false
		replay_rate = 1.0
		slow_tail = 0.0
		return 1.0
	replay_clock += dt
	var s = frame.get("state")
	var j = s.get("jump") if s is Dictionary else null
	var airborne := j is Dictionary and int(j.get("phase", 0)) == 2
	var mot = frame.get("motion")
	var air_trick := mot is Dictionary and str(mot.get("clip", "")).begins_with("jump.")
	if airborne or air_trick:
		slow_tail = SLOW_SETTLE_SECONDS
	elif slow_tail > 0.0:
		slow_tail = maxf(0.0, slow_tail - dt)
	slow_active = airborne or air_trick or slow_tail > 0.0
	var target := SLOW_JUMP_RATE if slow_active else 1.0
	replay_rate = lerpf(replay_rate, target, 1.0 - exp(-clampf(dt, 0.001, 0.05) * 14.0))
	return replay_rate


# Chooses among director_cam.gd's existing camera modes (0 tracking, 1 broadcast, 2 high, 3 blade).
func replay_camera(frame: Dictionary, current_mode: int) -> int:
	if not is_replaying(frame) or replay_cam_override:
		return current_mode
	var ph := phase_of(frame)
	if ph == "lights-down":
		return 1
	if ph == "bow":
		return 0
	var s = frame.get("state")
	var j = s.get("jump") if s is Dictionary else null
	var airborne := j is Dictionary and int(j.get("phase", 0)) == 2
	var mot = frame.get("motion")
	var clip := str(mot.get("clip", "")) if mot is Dictionary else ""
	if airborne or clip.begins_with("jump."):
		return 0
	if not clip.is_empty():
		return 3
	return 0 if int(floor(replay_clock / AUTO_CAM_SECONDS)) % 2 == 0 else 1


# Returns events to announce / cheer on transitions without duplicating ticks.
func consume_events(frame: Dictionary) -> Dictionary:
	var out := {"phase_changed": "", "trick_started": false, "trick_name": ""}
	var sh = frame.get("iceshow")
	if not (sh is Dictionary):
		return out
	var ph := str(sh.get("phase", ""))
	if ph != last_phase:
		last_phase = ph
		out.phase_changed = ph
	var tt := int(sh.get("lastTrickTick", -1))
	if tt >= 0 and tt != last_trick_tick:
		last_trick_tick = tt
		out.trick_started = true
		out.trick_name = str(sh.get("lastTrickName", ""))
	return out


func controls_hint(frame: Dictionary) -> String:
	var sh = frame.get("iceshow")
	var line := "1 skating · 2 slow · 3 air · 0 auto · M perform"
	if sh is Dictionary and sh.get("picker") is Dictionary:
		var pk: Dictionary = sh.picker
		var parts: PackedStringArray = PackedStringArray()
		if pk.get("next") is Dictionary:
			parts.append("%s next" % str(pk.next.get("label", "")))
		if pk.get("set") is Dictionary:
			parts.append("%s set" % str(pk.set.get("label", "")))
		if not parts.is_empty():
			line += "\nPad: " + " · ".join(parts)
	return line


func update_hud(
	frame: Dictionary,
	coach_title: Label,
	coach_tip: Label,
	coach_progress: Label,
	hud_time: Label,
	hud_technical: Label
) -> void:
	var sh = frame.get("iceshow")
	if not (sh is Dictionary):
		return
	var ph := str(sh.get("phase", "perform"))
	var replaying := bool(sh.get("replaying", false))
	var rem := float(sh.get("remaining", 0.0))
	hud_technical.text = ""
	if ph == "lights-down":
		coach_title.text = "SHOW REPLAY · LIGHTS DOWN" if replaying else "LIGHTS DOWN"
		coach_tip.text = (
			"Watch the show back with no score."
			if replaying
			else "Spotlight up. One minute on the ice, no score."
		)
		hud_time.text = "LIGHTS"
	elif ph == "bow":
		coach_title.text = "TAKE A BOW"
		coach_tip.text = "Thank you for skating."
		hud_time.text = "BOW"
	else:
		coach_title.text = (
			("SHOW REPLAY · %.2f×" % replay_rate)
			if (replaying and slow_active)
			else ("SHOW REPLAY" if replaying else "ICE SHOW")
		)
		coach_tip.text = "V change camera · Esc pause" if replaying else controls_hint(frame)
		hud_time.text = (
			("%02d:%02d  SLOW" % [int(ceilf(rem)) / 60, int(ceilf(rem)) % 60])
			if (replaying and slow_active)
			else ("%02d:%02d" % [int(ceilf(rem)) / 60, int(ceilf(rem)) % 60])
		)
	var lines := PackedStringArray()
	var upcoming = sh.get("upcoming")
	var active_set := str(sh.get("activeSet", "skating"))
	var browsed_set := str(sh.get("browsedSet", active_set))
	if not replaying and upcoming is Dictionary:
		for set_id in ["skating", "slow", "air"]:
			var item = upcoming.get(set_id)
			if item is Dictionary:
				var mark := "▸ " if set_id == browsed_set else "  "
				var active_tag := " (now)" if set_id == active_set else ""
				var lock_tag := " *" if bool(item.get("chosen", false)) else ""
				lines.append(
					(
						"%s%s%s: %s%s"
						% [mark, set_id.to_upper(), active_tag, str(item.get("name", "")), lock_tag]
					)
				)
	var count := int(sh.get("tricksPerformed", 0))
	lines.append("%d %s · no score" % [count, "trick" if count == 1 else "tricks"])
	coach_progress.text = "\n".join(lines)


func legacy_pick(link: Node, frame: Dictionary, keycode: Key) -> void:
	if link == null or frame.is_empty():
		return
	var sh = frame.get("iceshow")
	if not (sh is Dictionary):
		return
	if keycode == KEY_0:
		for set_id in ["skating", "slow", "air"]:
			link.send("chooseTrick", {"set": set_id, "index": null})
		return
	var set_id := "skating" if keycode == KEY_1 else ("slow" if keycode == KEY_2 else "air")
	var upcoming = sh.get("upcoming")
	if not (upcoming is Dictionary) or not (upcoming.get(set_id) is Dictionary):
		return
	var lengths := {"skating": 16, "slow": 11, "air": 12}
	var next_idx := (int(upcoming[set_id].get("index", 0)) + 1) % int(lengths.get(set_id, 12))
	link.send("chooseTrick", {"set": set_id, "index": next_idx})


func legacy_cycle_active(link: Node, frame: Dictionary) -> void:
	var sh = frame.get("iceshow")
	if not (sh is Dictionary):
		return
	var active_set := str(sh.get("activeSet", "skating"))
	legacy_pick(
		link,
		frame,
		KEY_1 if active_set == "skating" else (KEY_2 if active_set == "slow" else KEY_3)
	)


func _cycle_costume(host: Node, count: int) -> void:
	costume = (costume + 1) % count
	host.apply_show_costume(costume)
	host.show_page("iceshow")


func _cycle_track(host: Node, count: int) -> void:
	track = (track + 1) % count
	host.show_page("iceshow")


func _cycle_style(host: Node, styles: Array) -> void:
	var ids: Array = styles.map(func(s): return str(s.id))
	style = str(ids[(ids.find(style) + 1) % ids.size()])
	host.show_page("iceshow")


func _cycle_venue(host: Node, venue_ids: Array) -> void:
	var idx := venue_ids.find(venue)
	venue = str(venue_ids[(idx + 1) % venue_ids.size()])
	host.show_page("iceshow")


func build_setup_page(host: Node) -> void:
	ensure_costume(host.costume)
	var blurb := "Lights down, spotlight, music, and a crowd that reacts. "
	blurb += "One minute with tricks you choose, then a bow and replay. No score."
	host.clear_menu("Ice Show", blurb)
	var preview_desc := "Pick tricks with 1/2/3 (or your setup pad chord), "
	preview_desc += "0 for auto-cycle, M to perform and hold."
	host.set_preview("ICE SHOW NIGHT", "No score · All show", preview_desc)
	var skins: Array = host.costume_skins()
	if skins.is_empty():
		host.menu.add_child(host.paragraph("Connecting to Ice Lab…"))
		host.menu.add_child(host.button("← Back", func(): host.show_page("play")))
		return
	costume = clampi(costume, 0, skins.size() - 1)
	var worn_name := str(skins[costume].get("name", "Costume %d" % (costume + 1)))
	var skin_count := skins.size()
	var c_btn = host.button("Costume: %s" % worn_name, func(): _cycle_costume(host, skin_count))
	host.menu.add_child(c_btn)
	# game/choreo.ts: how she carries her arms and lands, and which bow she takes at the end.
	var styles: Array = host.catalog.get("choreoStyles", [])
	for s in styles:
		if str(s.get("id", "")) == style:
			var label := "Skating style: %s" % str(s.get("title", style))
			host.menu.add_child(host.button(label, func(): _cycle_style(host, styles)))
			host.menu.add_child(host.paragraph(str(s.get("blurb", "")), 12))
	var tracks: Array = host.catalog.get("tracks", [])
	if not tracks.is_empty():
		track = clampi(track, 0, tracks.size() - 1)
		var song := str(tracks[track].get("title", "Track %d" % (track + 1)))
		var track_count := tracks.size()
		var s_btn = host.button("Song: %s" % song, func(): _cycle_track(host, track_count))
		host.menu.add_child(s_btn)
	var venues: Array = host.catalog.get("venues", [])
	var venue_ids: Array = []
	var venue_name := venue
	for v in venues:
		var vid := str(v.get("id", ""))
		if not vid.is_empty():
			venue_ids.append(vid)
			if vid == venue:
				venue_name = str(v.get("name", vid))
	if not venue_ids.is_empty():
		var r_btn = host.button("Rink: %s" % venue_name, func(): _cycle_venue(host, venue_ids))
		host.menu.add_child(r_btn)
	var help := "Controls: 1 skating · 2 slow · 3 air · 0 auto · M perform / hold. "
	help += "Pad chords avoid your setup turns and show on screen while skating."
	host.menu.add_child(host.paragraph(help, 12))
	host.menu.add_child(host.button("Take the ice →", func(): host.start_iceshow(), true))
	var save_path := OS.get_user_data_dir().path_join("ice-show-replay.json")
	if saved or FileAccess.file_exists(save_path):
		var w_btn = host.button("Watch last saved show →", func(): host.watch_iceshow_replay())
		host.menu.add_child(w_btn)
	host.menu.add_child(host.button("← Play", func(): host.show_page("play")))


func build_result_page(host: Node, mismatch: bool, replaying: bool) -> void:
	if not mismatch:
		var w_btn = host.button("Watch it back →", func(): host.watch_iceshow_replay(), true)
		host.menu.add_child(w_btn)
	host.menu.add_child(host.button("Skate another show", func(): host.start_iceshow(), mismatch))
	host.menu.add_child(host.button("← Ice Show setup", func(): host.show_page("iceshow")))
	host.menu.add_child(host.button("Return to the rink menu", func(): host.show_page("home")))
	if replaying:
		var note := "Replay keeps the saved rink, song, costume, and trick presses, "
		note += "with brief slow motion on jumps."
		host.menu.add_child(host.paragraph(note, 12))
