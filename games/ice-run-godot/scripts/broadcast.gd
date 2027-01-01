extends Control
const SimSpace = preload("res://scripts/sim_space.gd")
# sim/params.ts twistMax: how far the shoulders can wind against the hips, radians.
const TWIST_MAX := .8
# sim/jump.ts load window (seconds): mirrors tools/ice-lab/game/main.ts charge-label.
const JUMP_LOAD_MIN := .18
const JUMP_LOAD_MAX := .60
# docs/reports/career-difficulty-2026-11-23.md / game/fatigue.ts leg-fatigue bands.
const LEGS_TIRED := .85
const LEGS_SPENT := .72
# The presentation reads the solver; none of these meters alters skating.
var data: Dictionary = {}
var setup_name := "BLADE EXPLORER"
var camera_name := "TRACKING"
var announcement := ""
var announcement_detail := ""
var announce_time := 0.0
var pulse_time := 0.0
var legs_jump_risk := false
var rink_path := PackedVector2Array()
var last_tick := -1
# The element card (game/elementstats.ts): a broadcast graphic that slides in after a jump, spin or step.
# Every number is read from the solver by the bridge; the style words are authored (STYLE_RULES).
const CARD_SLIDE := .4
const CARD_HOLD := 8.0
var card: Dictionary = {}
var card_key := ""
var card_time := 99.0
const INK := Color(.035,.065,.10,.9)
const GHOST_INK := Color(.035,.085,.135,.88)
const TRACK_BG := Color("30424f")
const WHITE := Color("e5edf0")
const MUTED := Color("9fb6c3")
const GOLD := Color("d9bc84")
const AMBER := Color("e0a34d")
const CORAL := Color("e0635a")
const FLOW_CYAN := Color("7cc5d8")
const GHOST_CYAN := Color("8fd0ff")
var font: Font
var screen_fx_rect: ColorRect
var screen_fx_mat: ShaderMaterial
var replay_state: Dictionary = {}
var replay_blink := 0.0

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	font = ThemeDB.fallback_font
	screen_fx_rect = ColorRect.new()
	screen_fx_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	screen_fx_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	screen_fx_rect.color = Color.WHITE
	screen_fx_mat = ShaderMaterial.new()
	screen_fx_mat.shader = load("res://shaders/speed_fx.gdshader")
	screen_fx_rect.material = screen_fx_mat
	add_child(screen_fx_rect)
	move_child(screen_fx_rect,0)

var flash_policy := 1.0

func set_screen_fx(fx: Dictionary) -> void:
	if screen_fx_mat == null:
		return
	screen_fx_mat.set_shader_parameter("speed_norm",float(fx.get("speed_norm",0.0)))
	screen_fx_mat.set_shader_parameter("celebrate",float(fx.get("celebrate",0.0))*flash_policy)
	screen_fx_mat.set_shader_parameter("impact",float(fx.get("impact",0.0))*flash_policy)
	screen_fx_mat.set_shader_parameter("vignette",float(fx.get("vignette",0.26)))

func set_replay_state(st: Dictionary) -> void:
	var was_active := bool(replay_state.get("active",false))
	var was_ready := bool(replay_state.get("ready_banner",false))
	replay_state = st
	var now_active := bool(st.get("active",false))
	var now_ready := bool(st.get("ready_banner",false))
	if screen_fx_mat != null:
		screen_fx_mat.set_shader_parameter("replay_mode",1.0 if now_active else 0.0)
	if now_active or was_active or now_ready != was_ready:
		queue_redraw()

# The map is the rink seen from above, the same way round as the arena.
func plan(p: Dictionary) -> Vector2:
	return Vector2(p.x,SimSpace.RINK_CENTRE_Y-float(p.y))

func update_state(frame: Dictionary, setup: String, camera: String) -> void:
	data = frame
	setup_name = setup.replace("_"," ").to_upper()
	camera_name = camera
	var tick := int(frame.state.tick)
	if tick < last_tick: rink_path.clear()
	if tick != last_tick and tick%8<3:
		rink_path.append(plan(frame.state.pos))
		if rink_path.size()>900: rink_path.remove_at(0)
	last_tick = tick
	var cue = frame.get("legsCue")
	legs_jump_risk = cue is Dictionary and bool(cue.get("jumpRisk",false))
	var c = frame.get("elementCard")
	if c == null:
		card_key = ""
		card = {}
	elif card_key != "%s:%s" % [c.id,c.tick]:
		card_key = "%s:%s" % [c.id,c.tick]
		card = c
		card_time = 0.0
	queue_redraw()

func announce(title: String, detail: String) -> void:
	announcement = title
	announcement_detail = detail
	announce_time = 3.5

func _process(dt: float) -> void:
	var dirty := false
	if not card.is_empty() and card_time<CARD_HOLD+CARD_SLIDE*2:
		card_time += dt
		dirty = true
	if announce_time>0:
		announce_time = maxf(0,announce_time-dt)
		dirty = true
	if legs_jump_risk:
		pulse_time += dt
		dirty = true
	if bool(replay_state.get("active",false)):
		replay_blink += dt
		dirty = true
	if dirty:
		queue_redraw()

func text(at: Vector2, value: String, height: int = 14, color: Color = WHITE) -> void:
	draw_string(font,at+Vector2(0.0,1.0),value,HORIZONTAL_ALIGNMENT_LEFT,-1,height,Color(0.01,0.02,0.04,color.a*0.65))
	draw_string(font,at,value,HORIZONTAL_ALIGNMENT_LEFT,-1,height,color)

func plate(rect: Rect2, accent: bool = false) -> void:
	# Architectural broadcast frosted-glass panel: deep ink backing, subtle upper sheen band,
	# hairline perimeter border, left status accent rail, and precision corner ticks.
	draw_rect(rect,INK)
	var sheen_h := minf(rect.size.y*0.36,28.0)
	draw_rect(Rect2(rect.position,Vector2(rect.size.x,sheen_h)),Color(0.55,0.74,0.88,0.055))
	var border_col := Color(.4,.6,.7,.35)
	draw_rect(rect,border_col,false,1.0)
	var top_col := GOLD if accent else border_col
	draw_line(rect.position,rect.position+Vector2(rect.size.x,0),top_col,2.0 if accent else 1.5)
	if accent:
		draw_rect(Rect2(rect.position+Vector2(0.0,2.0),Vector2(3.0,maxf(0.0,rect.size.y-2.0))),Color(GOLD.r,GOLD.g,GOLD.b,0.85))
	# Subtle bottom-right broadcast corner tick.
	var br := rect.position+rect.size
	draw_line(br-Vector2(8.0,0.0),br,Color(top_col.r,top_col.g,top_col.b,0.75),1.5)
	draw_line(br-Vector2(0.0,8.0),br,Color(top_col.r,top_col.g,top_col.b,0.75),1.5)

func meter(at: Vector2, width: float, fill: float, color: Color, height: float = 3.5) -> void:
	var f := clampf(fill,0.0,1.0)
	draw_rect(Rect2(at,Vector2(width,height)),TRACK_BG)
	if f > 0.005:
		var fw := width*f
		draw_rect(Rect2(at,Vector2(fw,height)),color)
		draw_rect(Rect2(at+Vector2(maxf(0.0,fw-2.0),-0.5),Vector2(2.0,height+1.0)),color.lightened(0.32))

func draw_live_bug() -> void:
	var mode_lbl := str(data.get("mode","free")).to_upper()
	var sh = data.get("iceshow")
	var rep := str(data.get("mode","")) == "iceshow" and sh is Dictionary and bool(sh.get("replaying",false))
	var bug_str := ("REPLAY" if rep else "LIVE") + "   ·   EDGEWORK  /  " + mode_lbl
	var bw := font.get_string_size(bug_str,HORIZONTAL_ALIGNMENT_LEFT,-1,10).x + 40.0
	var rect := Rect2(32.0,22.0,bw,24.0)
	draw_rect(rect,Color(INK.r,INK.g,INK.b,0.82))
	draw_rect(rect,Color(.4,.6,.7,.35),false,1.0)
	draw_rect(Rect2(rect.position,Vector2(3.0,rect.size.y)),GOLD)
	draw_circle(Vector2(47.0,34.0),3.5,Color(0.85,0.74,0.52,0.92) if rep else Color(0.28,0.92,0.68,0.92))
	text(Vector2(57.0,38.0),bug_str,10,WHITE)

func _draw() -> void:
	if font == null: return
	if bool(replay_state.get("active",false)):
		draw_replay_hud()
		return
	if data.is_empty(): return
	var s: Dictionary = data.state
	var bottom := size.y-32.0
	var speed := Vector2(float(s.vel.x),float(s.vel.y)).length()*3.6
	var legs := clampf(float(s.get("legs",1.0)),0.0,1.0)
	var wind := clampf(float(s.get("wind",1.0)),0.0,1.0)
	var flow := clampf(float(s.get("flow",0.0)),0.0,1.0)
	var music_credit := maxf(0.0,float(s.get("musicCredit",0.0)))
	var legs_color := CORAL if legs < LEGS_SPENT else AMBER if legs < LEGS_TIRED else GOLD
	var legs_alpha := (0.68+0.32*sin(pulse_time*6.0)) if legs_jump_risk else 1.0
	# Left broadcast plate: stamina, edge flow, musical timing, live event badges, move, score & speed.
	var left_w := 360.0
	var left_h := 168.0
	plate(Rect2(32.0,bottom-left_h,left_w,left_h),true)
	text(Vector2(48.0,bottom-147.0),"WIND",9,MUTED)
	meter(Vector2(84.0,bottom-154.0),96.0,wind,WHITE)
	text(Vector2(196.0,bottom-147.0),"LEGS",9,Color(legs_color,legs_alpha) if legs < LEGS_TIRED else MUTED)
	meter(Vector2(232.0,bottom-154.0),104.0,legs,Color(legs_color,legs_alpha))
	draw_string(font,Vector2(338.0,bottom-147.0),"%d%%" % roundi(legs*100.0),HORIZONTAL_ALIGNMENT_RIGHT,40.0,9,Color(legs_color,legs_alpha) if legs < LEGS_TIRED else MUTED)
	# Skating Skills edge flow + Presentation musical credit (mirrors browser HUD telemetry).
	text(Vector2(48.0,bottom-126.0),"EDGE",9,MUTED)
	meter(Vector2(84.0,bottom-133.0),136.0,flow,FLOW_CYAN)
	text(Vector2(226.0,bottom-126.0),"%d" % roundi(flow*100.0),9,FLOW_CYAN if flow > 0.05 else MUTED)
	draw_string(font,Vector2(256.0,bottom-126.0),"♪ %.0f" % music_credit,HORIZONTAL_ALIGNMENT_RIGHT,122.0,10,GOLD if music_credit >= 0.5 else MUTED)
	text(Vector2(48.0,bottom-96.0),"EDGEWORK  /  "+str(data.mode).to_upper(),11,GOLD)
	# Surface live spin foot-change and jump-combination flashes that used to target hidden labels.
	var combo_label := str(data.get("combo",""))
	var badge_text := ""
	var badge_color := GOLD
	if not combo_label.is_empty():
		badge_text = "COMBO "+combo_label.to_upper()
		badge_color = GOLD
	elif bool(data.get("footChange",false)):
		badge_text = "FOOT CHANGE"
		badge_color = GHOST_CYAN
	if not badge_text.is_empty():
		var bw := font.get_string_size(badge_text,HORIZONTAL_ALIGNMENT_LEFT,-1,9).x+12.0
		var bx := 32.0+left_w-16.0-bw
		draw_rect(Rect2(bx,bottom-108.0,bw,15.0),Color(badge_color.r,badge_color.g,badge_color.b,0.18))
		text(Vector2(bx+6.0,bottom-97.0),badge_text,9,badge_color)
	var move_str := str(data.move).to_upper()
	var move_size := 16 if move_str.length()>22 else 20
	text(Vector2(48.0,bottom-62.0),move_str,move_size)
	# Score line: Pairs unison score, or Jump TES (+ finalized PCS when present).
	var mode_str := str(data.get("mode",""))
	var pairs_data = data.get("pairs")
	var routine_data = data.get("routine")
	if mode_str == "iceshow":
		var sh = data.get("iceshow")
		var rep := sh is Dictionary and bool(sh.get("replaying",false))
		text(Vector2(48.0,bottom-31.0),"REPLAY   ·   NO SCORE" if rep else "NO SCORE   ·   SHOW",14,GOLD)
	elif mode_str == "pairs" and pairs_data is Dictionary:
		text(Vector2(48.0,bottom-31.0),"PAIRS %d · %d%%" % [int(pairs_data.get("score",0)),roundi(float(pairs_data.get("sync",0.0))*100.0)],15)
	else:
		var pcs_data = routine_data.get("pcsScore") if routine_data is Dictionary else null
		if pcs_data is Dictionary:
			text(Vector2(48.0,bottom-31.0),"TES %.2f · PCS %.2f" % [float(data.get("technical",0.0)),float(pcs_data.get("total",0.0))],14)
		else:
			text(Vector2(48.0,bottom-31.0),"TES  %.2f" % float(data.get("technical",0.0)),16)
	draw_string(font,Vector2(240.0,bottom-31.0),"%04.1f  KM/H" % speed,HORIZONTAL_ALIGNMENT_RIGHT,138.0,15,MUTED)
	text(Vector2(48.0,bottom-10.0),setup_name+"   /   "+camera_name,9,MUTED)
	# Center telemetry plate: balance/edge envelope, shoulder coil, blade support weights, and jump-load knee bar.
	var bal = data.get("balance")
	var has_balance := bal is Dictionary and float(bal.get("fallLean",0.0)) > 0.05
	var coiled: bool = s.has("twist")
	var center_w := 308.0
	var center_x := size.x*0.5-center_w*0.5
	var center_h := 70.0+(22.0 if coiled else 0.0)+(24.0 if has_balance else 0.0)
	plate(Rect2(center_x,bottom-center_h,center_w,center_h))
	var bar_cx := size.x*0.5+22.0
	var bar_hw := 104.0
	if has_balance:
		var lean_val := float(bal.get("lean",0.0))
		var edge_lim := maxf(0.0,float(bal.get("edge",0.0)))
		var fall_lim := maxf(0.25,float(bal.get("fallLean",1.1)))
		var hand_lim = bal.get("limit")
		var steady_data = data.get("steady")
		var steady_held := steady_data is Dictionary and bool(steady_data.get("held",false))
		var by := bottom-center_h+16.0
		var abs_lean := absf(lean_val)
		var lean_color := CORAL if abs_lean >= fall_lim*0.88 else AMBER if abs_lean > edge_lim else GOLD
		var bal_label := "HAND" if steady_held else "LEAN"
		var bal_label_color := GHOST_CYAN if steady_held else (lean_color if abs_lean > edge_lim else MUTED)
		text(Vector2(center_x+17.0,by+3.0),bal_label,9,bal_label_color)
		draw_rect(Rect2(bar_cx-bar_hw,by-4.0,bar_hw*2.0,4.0),TRACK_BG)
		var edge_px := clampf(edge_lim/fall_lim,0.0,1.0)*bar_hw
		if edge_px > 1.0:
			draw_rect(Rect2(bar_cx-edge_px,by-4.0,edge_px*2.0,4.0),Color(0.50,0.72,0.80,0.28))
			draw_rect(Rect2(bar_cx-edge_px-0.5,by-6.0,1.0,8.0),Color(GOLD.r,GOLD.g,GOLD.b,0.65))
			draw_rect(Rect2(bar_cx+edge_px-0.5,by-6.0,1.0,8.0),Color(GOLD.r,GOLD.g,GOLD.b,0.65))
		if hand_lim != null:
			var lim_px := clampf(float(hand_lim)/fall_lim,0.0,1.0)*bar_hw
			var lim_col := GHOST_CYAN if steady_held else Color(GHOST_CYAN.r,GHOST_CYAN.g,GHOST_CYAN.b,0.55)
			draw_rect(Rect2(bar_cx-lim_px-0.5,by-7.0,1.5,10.0),lim_col)
			draw_rect(Rect2(bar_cx+lim_px-1.0,by-7.0,1.5,10.0),lim_col)
		draw_rect(Rect2(bar_cx-0.5,by-6.0,1.0,8.0),MUTED)
		var lean_px := clampf(lean_val/fall_lim,-1.0,1.0)*bar_hw
		draw_rect(Rect2(minf(bar_cx,bar_cx+lean_px),by-4.0,absf(lean_px),4.0),lean_color)
		draw_rect(Rect2(bar_cx+lean_px-1.5,by-6.5,3.0,9.0),lean_color)
	# The shoulders against the hips, the sim's own twist: left or right of centre by
	# which way they are wound. It only stores rotation while the feet hold the ice,
	# so it dims the moment the feet are pivoting and the wind is going nowhere.
	if coiled:
		var feet_holding: bool = absf(float(s.get("yawDev",0)))<1.5
		var wound := clampf(float(s.twist)/TWIST_MAX,-1,1)
		text(Vector2(center_x+17.0,bottom-69.0),"COIL",9,GOLD if feet_holding else MUTED)
		draw_rect(Rect2(bar_cx-bar_hw,bottom-77.0,bar_hw*2.0,3.0),TRACK_BG)
		draw_rect(Rect2(minf(bar_cx,bar_cx+bar_hw*wound),bottom-77.0,bar_hw*absf(wound),3.0),GOLD if feet_holding else MUTED)
		draw_rect(Rect2(bar_cx-0.5,bottom-79.0,1.0,7.0),MUTED)
	for i in 2:
		var x := center_x+17.0+i*146.0
		var weight := clampf(float(s.blade[i].weight),0,1)
		text(Vector2(x,bottom-47.0),("L  " if i==0 else "R  ")+str(data.edge[i]),11,MUTED)
		meter(Vector2(x,bottom-35.0),128.0,weight,GOLD)
	var knee_label := "KNEE"
	var knee_label_color := MUTED
	var knee_bar_color := WHITE
	var jump_data = s.get("jump")
	if jump_data is Dictionary and int(jump_data.get("phase",0)) == 1:
		var load_t := float(jump_data.get("t",0.0))
		if load_t < JUMP_LOAD_MIN:
			knee_label = "LOAD"
			knee_label_color = WHITE
			knee_bar_color = WHITE
		elif load_t <= JUMP_LOAD_MAX:
			knee_label = "JUMP"
			knee_label_color = GOLD
			knee_bar_color = GOLD
		else:
			knee_label = "HELD"
			knee_label_color = CORAL
			knee_bar_color = CORAL
	text(Vector2(center_x+17.0,bottom-13.0),knee_label,9,knee_label_color)
	meter(Vector2(bar_cx-bar_hw,bottom-21.0),bar_hw*2.0,clampf(float(s.knee),0,1),knee_bar_color)
	# The race is not on the rink this map draws.
	if str(data.get("mode","")) != "serac":
		# Rink navigator preserves the unusual rounded-square physical boundary.
		var map_pos := Vector2(size.x-118.0,bottom-81.0)
		plate(Rect2(size.x-210.0,bottom-182.0,178.0,182.0))
		text(Vector2(size.x-194.0,bottom-159.0),"YOUR LINE",10,GOLD)
		var line_stats = data.get("lineStats")
		if line_stats is Dictionary and str(data.get("mode","")) != "free":
			var cov_pct := roundi(clampf(float(line_stats.get("coverage",0.0)),0.0,1.0)*100.0)
			draw_string(font,Vector2(size.x-194.0,bottom-159.0),"%d%% ICE" % cov_pct,HORIZONTAL_ALIGNMENT_RIGHT,146.0,9,MUTED)
		var outline := PackedVector2Array()
		for corner in 4:
			var center := Vector2(19 if corner in [0,3] else -19,19 if corner<2 else -19)
			for j in 25:
				var a := float(corner)*PI*.5+float(j)*PI/48
				outline.append(map_pos+(center+Vector2(cos(a),sin(a))*9)*2.12)
		outline.append(outline[0])
		draw_polyline(outline,Color("647e91"),1,true)
		if rink_path.size()>1:
			var points := PackedVector2Array()
			for p in rink_path: points.append(map_pos+p*2.12)
			draw_polyline(points,Color(.6,.77,.83,.4),1,true)
		var ghost_data = data.get("ghost")
		if ghost_data is Dictionary and ghost_data.has("state"):
			var ga := clampf(float(ghost_data.get("alpha",1.0)),0.0,1.0)
			if ga > 0.02:
				var gs: Dictionary = ghost_data.state
				var gp := map_pos+plan(gs.pos)*2.12
				draw_circle(gp,3.0,Color(GHOST_CYAN,0.88*ga))
				draw_line(gp,gp+Vector2(float(gs.heading.x),-float(gs.heading.y))*8.0,Color("dff4ff",0.88*ga),1.3,true)
		var current := map_pos+plan(s.pos)*2.12
		draw_circle(current,3,GOLD)
		draw_line(current,current+Vector2(float(s.heading.x),-float(s.heading.y))*9,WHITE,1.5,true)
	if int(data.get("spinLevel",-1))>=0:
		# Gold on white ice is unreadable from the high camera: give it the same plate as the rest.
		var spin_str := "LAST SPIN  /  LEVEL "+("B" if int(data.spinLevel)==0 else str(data.spinLevel))
		var spin_w := font.get_string_size(spin_str,HORIZONTAL_ALIGNMENT_LEFT,-1,12).x
		plate(Rect2(32.0,bottom-196.0,spin_w+32.0,26.0))
		text(Vector2(48.0,bottom-180.0),spin_str,12,GOLD)
	if data.get("intro") != null:
		var who = data.get("who")
		var skater_name := str(who.name) if who is Dictionary and str(who.get("name","")) != "" else "Your career skater"
		var r = data.get("routine")
		var program_title := str(r.title) if r is Dictionary and str(r.get("title","")) != "" else "Your program"
		var w := maxf(380.0, maxf(font.get_string_size(skater_name,HORIZONTAL_ALIGNMENT_LEFT,-1,22).x,font.get_string_size(program_title,HORIZONTAL_ALIGNMENT_LEFT,-1,13).x)+40.0)
		var x := size.x*.5-w*.5
		plate(Rect2(x,105,w,96),true)
		text(Vector2(x+20,135),skater_name,22,GOLD)
		text(Vector2(x+20,163),program_title,13)
		text(Vector2(x+20,186),"A  Begin",11,MUTED)
	elif announce_time>0:
		var x := size.x*.5-190
		plate(Rect2(x,105,380,77),true)
		text(Vector2(x+20,135),announcement,22,GOLD)
		text(Vector2(x+20,163),announcement_detail,13)
	draw_live_bug()
	draw_ghost_plate()
	draw_commentary_plate(bottom-center_h)
	draw_element_card()
	if bool(replay_state.get("ready_banner",false)):
		var rw := 312.0
		var rx := size.x - rw - 32.0
		var ry := 76.0
		plate(Rect2(rx,ry,rw,30.0),true)
		text(Vector2(rx+12.0,ry+20.0),"★ HIGHLIGHT READY  ·  PRESS F9 FOR REPLAY",10,GOLD)

func draw_replay_hud() -> void:
	var bar_h := 58.0
	var bar_col := Color(.02,.03,.05,.94)
	draw_rect(Rect2(0.0,0.0,size.x,bar_h),bar_col)
	draw_rect(Rect2(0.0,size.y-bar_h,size.x,bar_h),bar_col)
	draw_line(Vector2(0.0,bar_h),Vector2(size.x,bar_h),Color(GOLD,.62),2.0)
	draw_line(Vector2(0.0,size.y-bar_h),Vector2(size.x,size.y-bar_h),Color(GOLD,.62),2.0)
	# Subtle broadcast optical viewfinder corner brackets inside the letterbox frame.
	var bracket := Color(GOLD.r,GOLD.g,GOLD.b,0.32)
	var pad := 22.0
	var bl := 18.0
	draw_line(Vector2(pad,bar_h+pad),Vector2(pad+bl,bar_h+pad),bracket,1.5)
	draw_line(Vector2(pad,bar_h+pad),Vector2(pad,bar_h+pad+bl),bracket,1.5)
	draw_line(Vector2(size.x-pad,bar_h+pad),Vector2(size.x-pad-bl,bar_h+pad),bracket,1.5)
	draw_line(Vector2(size.x-pad,bar_h+pad),Vector2(size.x-pad,bar_h+pad+bl),bracket,1.5)
	draw_line(Vector2(pad,size.y-bar_h-pad),Vector2(pad+bl,size.y-bar_h-pad),bracket,1.5)
	draw_line(Vector2(pad,size.y-bar_h-pad),Vector2(pad,size.y-bar_h-pad-bl),bracket,1.5)
	draw_line(Vector2(size.x-pad,size.y-bar_h-pad),Vector2(size.x-pad-bl,size.y-bar_h-pad),bracket,1.5)
	draw_line(Vector2(size.x-pad,size.y-bar_h-pad),Vector2(size.x-pad,size.y-bar_h-pad-bl),bracket,1.5)
	# Live red broadcast replay bug top-left.
	var dot_a := .45 + .55 * absf(sin(replay_blink * 3.8))
	draw_circle(Vector2(36.0,29.0),5.5,Color(.95,.22,.22,dot_a))
	var bug := "INSTANT REPLAY   ·   %s   ·   %s" % [str(replay_state.get("speed_label","0.32× SLOW-MO")),str(replay_state.get("angle_name","AUTO DIRECTOR"))]
	text(Vector2(50.0,34.0),bug,13,WHITE)
	# Olympic live athletic telemetry readout top-right inside letterbox.
	var apex_h := float(replay_state.get("apex_height_m",0.0))
	var peak_yaw := float(replay_state.get("peak_yaw_deg_s",0.0))
	var peak_kmh := float(replay_state.get("peak_speed_kmh",0.0))
	if apex_h > 0.05 or peak_yaw > 60.0 or peak_kmh > 1.0:
		var telem := "APEX %.2f M   ·   PEAK %d°/S   ·   %.1f KM/H" % [apex_h,roundi(peak_yaw),peak_kmh]
		draw_string(font,Vector2(36.0,34.0),telem,HORIZONTAL_ALIGNMENT_RIGHT,size.x-72.0,11,GOLD)
	var title := str(replay_state.get("title","HIGHLIGHT"))
	var detail := str(replay_state.get("detail",""))
	text(Vector2(36.0,size.y-30.0),title if detail.is_empty() else "%s   /   %s" % [title,detail],14,GOLD)
	draw_string(font,Vector2(36.0,size.y-30.0),"SPACE PAUSE  ·  ←/→ SCRUB  ·  V ANGLE  ·  ESC / B EXIT",HORIZONTAL_ALIGNMENT_RIGHT,size.x-72.0,11,MUTED)
	# Scrubber bar along the lower letterbox seam with chapter dividers & athletic apex marker.
	var prog := clampf(float(replay_state.get("progress",0.0)),0.0,1.0)
	var peak_p := clampf(float(replay_state.get("peak_progress",0.5)),0.0,1.0)
	var track_w := size.x - 72.0
	var ty := size.y - 14.0
	draw_rect(Rect2(36.0,ty,track_w,4.0),TRACK_BG)
	# Auto-director cut dividers at 38% and 72%.
	draw_rect(Rect2(36.0+track_w*0.38,ty-2.0,1.5,8.0),Color(MUTED.r,MUTED.g,MUTED.b,0.55))
	draw_rect(Rect2(36.0+track_w*0.72,ty-2.0,1.5,8.0),Color(MUTED.r,MUTED.g,MUTED.b,0.55))
	# Climax apex diamond tick on the timeline.
	var ax := 36.0 + track_w * peak_p
	draw_colored_polygon(PackedVector2Array([Vector2(ax,ty-5.0),Vector2(ax+4.0,ty+2.0),Vector2(ax,ty+9.0),Vector2(ax-4.0,ty+2.0)]),FLOW_CYAN)
	draw_rect(Rect2(36.0,ty,track_w*prog,4.0),GOLD)
	draw_circle(Vector2(36.0+track_w*prog,ty+2.0),4.5,WHITE)

func _wrap_lines(value: String, max_w: float, height: int, max_lines: int) -> PackedStringArray:
	var lines := PackedStringArray()
	var current := ""
	var words := value.split(" ", false)
	for i in words.size():
		var word := words[i]
		var candidate := word if current.is_empty() else current + " " + word
		if not current.is_empty() and font.get_string_size(candidate, HORIZONTAL_ALIGNMENT_LEFT, -1, height).x > max_w:
			if lines.size() + 1 >= max_lines:
				lines.append(current + "…")
				return lines
			lines.append(current)
			current = word
		else:
			current = candidate
	if not current.is_empty():
		lines.append(current)
	return lines

# bridge/own-ghost.mjs: ahead of or behind the player's own best run. The sign and the word say it as well as the colour.
func draw_race_gap(race: Dictionary) -> void:
	var gap = race.get("gap")
	if not bool(race.get("enabled",false)) or race.get("best") == null:
		return
	var best := ("%d points" % int(race.best)) if bool(race.get("points",false)) else "%.2f s" % float(race.best)
	var w := 250.0
	var x := size.x*.5-w*.5
	plate(Rect2(x,20.0,w,58.0),true)
	text(Vector2(x+16,39),"YOUR BEST  /  "+best,10,GHOST_CYAN)
	if gap is Dictionary:
		var ahead := bool(gap.get("ahead",false))
		var behind := bool(gap.get("behind",false))
		var word := "AHEAD" if ahead else "BEHIND" if behind else ""
		text(Vector2(x+16,66),str(gap.get("label","")),21,GOLD if ahead else CORAL if behind else WHITE)
		draw_string(font,Vector2(x+16,64),word,HORIZONTAL_ALIGNMENT_RIGHT,w-32.0,12,MUTED)
	else:
		text(Vector2(x+16,64),"Race her to the first mark",12,MUTED)

func draw_ghost_plate() -> void:
	if data.get("raceGhost") is Dictionary:
		draw_race_gap(data.raceGhost)
		return
	var g = data.get("ghost")
	var w := 520.0
	var x := size.x * 0.5 - w * 0.5
	var y := 20.0
	if g is Dictionary:
		var ga := clampf(float(g.get("alpha", 1.0)), 0.0, 1.0)
		var pressing := str(g.get("pressing", ""))
		var how_lines := _wrap_lines(str(g.get("how", "")), w - 28.0, 11, 3)
		var h := 54.0 + how_lines.size() * 14.0
		var fade := 0.55 + 0.45 * ga
		draw_rect(Rect2(x, y, w, h), Color(GHOST_INK.r, GHOST_INK.g, GHOST_INK.b, GHOST_INK.a * fade))
		draw_line(Vector2(x, y), Vector2(x + w, y), Color(GHOST_CYAN, fade), 2.0)
		var header := "AI GHOST  /  %s  ·  %s" % [str(g.get("name", "")).to_upper(), str(g.get("setup", "")).to_upper()]
		text(Vector2(x + 14, y + 18), header, 10, Color(GHOST_CYAN, fade))
		text(Vector2(x + 14, y + 38), pressing if not pressing.is_empty() else "Gliding / settling", 14, Color(WHITE, fade))
		var ly := y + 54.0
		for line in how_lines:
			text(Vector2(x + 14, ly), line, 11, Color(MUTED, fade))
			ly += 14.0
		return
	var gs = data.get("ghostStatus")
	if gs is Dictionary and bool(gs.get("enabled", false)) and str(data.get("mode", "")) == "free" and not bool(gs.get("setupSupported", true)):
		var reason_lines := _wrap_lines(str(gs.get("reason", "")), w - 28.0, 11, 3)
		var h := 34.0 + reason_lines.size() * 14.0
		draw_rect(Rect2(x, y, w, h), GHOST_INK)
		draw_line(Vector2(x, y), Vector2(x + w, y), Color(MUTED, 0.7), 2.0)
		text(Vector2(x + 14, y + 18), "AI GHOST  /  UNSUPPORTED SETUP", 10, GHOST_CYAN)
		var ly := y + 34.0
		for line in reason_lines:
			text(Vector2(x + 14, ly), line, 11, MUTED)
			ly += 14.0

# Slides in from the right edge, holds, slides out. Display only: it never touches a score.
func draw_element_card() -> void:
	if card.is_empty() or card_time>=CARD_HOLD+CARD_SLIDE*2: return
	var rows: Array = card.rows
	var words: Array = card.style
	var w := 318.0
	var h := 66.0+rows.size()*21.0+(30.0 if not words.is_empty() else 8.0)
	var slide := clampf(card_time/CARD_SLIDE,0,1)
	if card_time>CARD_HOLD+CARD_SLIDE: slide = clampf((CARD_HOLD+CARD_SLIDE*2-card_time)/CARD_SLIDE,0,1)
	slide = 1.0-pow(1.0-slide,3)
	var x := size.x-w-32.0+(1.0-slide)*(w+40.0)
	var y := 96.0
	plate(Rect2(x,y,w,h),true)
	text(Vector2(x+16,y+26),str(card.name),19,GOLD)
	draw_string(font,Vector2(x+16,y+26),str(card.call),HORIZONTAL_ALIGNMENT_RIGHT,w-32,13,WHITE)
	draw_line(Vector2(x+16,y+36),Vector2(x+w-16,y+36),Color(.4,.6,.7,.35),1)
	var ry := y+56.0
	for row in rows:
		text(Vector2(x+16,ry),str(row[0]),10,MUTED)
		draw_string(font,Vector2(x+16,ry),str(row[1]),HORIZONTAL_ALIGNMENT_RIGHT,w-32,13,WHITE)
		ry += 21.0
	if not words.is_empty():
		var wx := x+16.0
		for word in words:
			var tw := font.get_string_size(str(word),HORIZONTAL_ALIGNMENT_LEFT,-1,10).x
			if wx+tw+14>x+w-12: break
			draw_rect(Rect2(wx,ry-4,tw+12,18),Color(.85,.74,.52,.18))
			text(Vector2(wx+6,ry+9),str(word),10,GOLD)
			wx += tw+18.0

# Design Bible §09 C: two-person broadcast commentary lower-third above the centre telemetry plate.
# Silent in Free Skate, lessons, rookie, timed and drills (engine omits commentary there).
func draw_commentary_plate(center_top: float) -> void:
	if data.get("intro") != null: return
	var cue = data.get("commentary")
	if not (cue is Dictionary): return
	var cue_text := str(cue.get("text","")).strip_edges()
	if cue_text.is_empty(): return
	var alpha := clampf(float(cue.get("alpha",1.0)),0.0,1.0)
	if alpha <= 0.02: return
	var safe_left := 412.0
	var safe_right := size.x - 230.0
	var avail := maxf(320.0, safe_right - safe_left)
	var w := minf(560.0, avail)
	var x := clampf(size.x * 0.5 - w * 0.5, safe_left, maxf(safe_left, safe_right - w))
	var lines := _wrap_lines(cue_text, w - 32.0, 13, 2)
	if lines.is_empty(): return
	var h := 28.0 + lines.size() * 17.0
	var y := maxf(212.0, center_top - h - 12.0)
	var speaker_id := str(cue.get("speaker","play"))
	var accent := FLOW_CYAN if speaker_id == "color" else GOLD
	var speaker_name := str(cue.get("speakerName","BOOTH")).to_upper()
	var role := str(cue.get("role","")).to_upper()
	var header := speaker_name if role.is_empty() else "%s  ·  %s" % [speaker_name, role]
	draw_rect(Rect2(x, y, w, h), Color(INK.r, INK.g, INK.b, INK.a * alpha))
	draw_line(Vector2(x, y), Vector2(x + w, y), Color(accent.r, accent.g, accent.b, alpha), 2.0)
	text(Vector2(x + 16.0, y + 17.0), header, 9, Color(accent.r, accent.g, accent.b, alpha))
	var ly := y + 36.0
	for line in lines:
		text(Vector2(x + 16.0, ly), line, 13, Color(WHITE.r, WHITE.g, WHITE.b, alpha))
		ly += 17.0
