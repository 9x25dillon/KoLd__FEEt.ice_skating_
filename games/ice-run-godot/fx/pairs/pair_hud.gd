extends Control
# What two or three players read while they skate the pairs event: docs/pairs-event.md. It is given the
# event's view once a frame (PairEventView in tools/ice-lab/game/pair-types.ts, as JSON) and draws it. It
# decides nothing, sends nothing, and takes no clicks.
#
#   const PairHud = preload("res://fx/pairs/pair_hud.gd")
#   var hud := PairHud.new()
#   add_child(hud)
#   hud.shared = false                      # one pad for both skaters: the prompts become LB and RB
#   hud.kinds = ["xbox","xbox","keyboard"]  # by seat, only to name the buttons the way that pad does
#   hud.update_state(view,dt)
#   hud.clear()
#
# WHERE THINGS ARE. Nobody looks at a corner to know when to press. So everything with a moment in it is in
# one place, the middle of the lower third: the cue, with the tension either side of it. What the two are to
# each other (unison, hold, breath) is top centre, with the programme and its clock either side; the wheel is
# at the left edge, the element at the right. When nothing is happening only the top row is there.
#
# THE RING IS TO SCALE. Half of it is one second, for the arcs coming in and for the gap between two presses
# alike. The lead's arc closes from the left and the partner's from the right; a press leaves that seat's mark
# where the arc had got to. What both were early or late by is not graded, so it comes off both marks, and the
# opening left between them is exactly the gap the event graded. A ring that closes is two people pressing as
# one. The green part of it is the real window, and widens when the coach counts.
#
# SHAPE BEFORE COLOUR. Slack tension is a thread with an arrow up, gripped tension is thorns with an arrow
# down, and the line between the two gauges hangs or bristles with them. A closed ring means ready, or
# together, wherever there is a ring. The lead is a disc, the partner a diamond, the coach a triangle.
#
# WHAT IT DOES NOT CLAIM. How long the second player has been waited for is this screen's own clock: the view
# says where a press landed, not when. Places, sizes and times are AUTHORED, judged on paper: nobody has yet
# seen this on a television.

const Kit = preload("res://fx/ui/ui_kit.gd")

const LEAD := 0
const PARTNER := 1
const COACH := 2
const SEAT_KEY: Array[String] = ["lead","partner"]
const DIRS: Array[String] = ["up","right","down","left"]
## The kit's floor for type, what a television across a room needs.
const LEAST_TYPE := 20

enum {P_TOP,P_WHEEL,P_CARD,P_RESULT,P_TENSION,P_CUE,P_SAY}

# ── where things sit ────────────────────────────────────────────────────────
# In the kit's 1920 x 1080. The game's own HUD keeps x 0..540 below y 828 and x 1653..1920 below y 807, so
# nothing of this one goes there. AUTHORED.

const CUE_AT := Vector2(960,846)
const RING := 90.0
## Half the room two landed marks take at the top of the ring, as a share of a turn: at no gap they just touch.
const CLEAR := .025
const CAPTION_RISE := 150.0
const GAUGE_OUT := 178.0
const GAUGE_WIDE := 22.0
const GAUGE_TALL := 172.0
const GAUGE_FOOT := 932.0
const SLATS := 20
const LEVEL_STEPS := 48
const LEVEL_MIDDLE := 24
const COUPLE_AT := Vector2(960,82)
const SEAT_OUT := 214.0
const BRAID_HALF := 172.0
const BRAID_STEPS := 84
const PROGRAM_AT := Vector2(96,56)
const SLOT := Vector2(184,66)
const SLOT_STEP := 194.0
const COMING := 3
const RIGHT := 1824.0
const CLOCK_LONG := 230.0
const WHEEL_AT := Vector2(306,540)
const PETAL := 46.0
const PETAL_AT: Array[Vector2] = [Vector2(0,-142),Vector2(134,-22),Vector2(0,92),Vector2(-134,-22)]
const PETAL_WIDE := 150.0
## Where the chosen one goes, and where the other three stand while it is being got ready.
const PICKED := 60.0
const PICK_AT := Vector2(0,-26)
const PICK_WIDE := 336.0
const ASIDE_AT: Array[Vector2] = [Vector2(0,-140),Vector2(142,-44),Vector2(0,178),Vector2(-142,-44)]
const CARD_AT := Vector2(1452,212)
const CARD_WIDE := 372.0
const MOST_FEATURES := 5
const SAY_AT := Vector2(960,1005)
const SAY_WIDE := 740.0

# ── time ────────────────────────────────────────────────────────────────────

const RING_SECONDS := 1.0
const TURN_A_SECOND := .5/RING_SECONDS
const WORD_LASTS := .5
## How long the way out of a hold is asked for in full before it stands aside. AUTHORED.
const STAND_ASIDE := .9
const WHEEL_LASTS := 3.5
## The wheel comes up by itself when the programme's next element is this near. AUTHORED.
const NEXT_SOON := 6.0
const CALL_LASTS := 4.0
## The event shows a result for a second or two; a line of advice takes a little longer to read. AUTHORED.
const RESULT_LASTS := 3.2
const NUDGE_AFTER := .35

# From docs/pairs-event.md, not judged here.
const GRADES: Array[String] = ["as one","together","close","apart"]
const GRADE_GAP: Array[float] = [.050,.110,.200,.450]
const BOOST_BAND := 1.2

## Under this share of the reserve a breath mark starts to warm. AUTHORED.
const LOW_BREATH := .4
## How far outside its band, of the whole trigger, before a gauge looks fully wrong. AUTHORED.
const OUT_FULL := .12

# ── words and buttons ───────────────────────────────────────────────────────

const HOLD_WORDS := {
	"handInHand":"Hand in hand","handToHand":"Both hands","waltz":"Waltz hold","foxtrot":"Foxtrot hold",
	"kilian":"Kilian hold","tandem":"Tandem hold","crossed":"Crossed arms","armpit":"Armpit hold",
	"waist":"Waist hold","handToHip":"Hand to hip","lasso":"Lasso grip","pivot":"One arm, on the pivot",
	"embrace":"Close hold","armToArm":"Arm to arm"}
const TAKE_HAND := "Take the hand"
const PHASE_WORDS := {"enter":"In","hold":"Hold","exit":"Out","air":"Air","catch":"Catch","land":"Land"}
## Families skated without touching: they have no tension to hold.
const NO_CONTACT: Array[String] = ["sideBySide","twizzles"]
## What else the pad does in a hold, by family: which control, and what to call it.
const CARD_HINT := {
	"lift":["next","Next position"],"danceLift":["next","Next position"],
	"pairSpin":["next","Next position"],"danceSpin":["next","Next position"],"deathSpiral":["knee","Deeper knee"]}

# A skater's pad, and the two halves of a shared one: docs/pairs-event.md, "Seats and pads".
const OWN_PAD := {"cue":"a","tension":"lt","join":"lb","next":"rb","go":"b","knee":"rt","arms":"rs"}
const SHARED_LEAD := {"cue":"lb","tension":"lt","join":"","next":"y","knee":""}
const SHARED_PARTNER := {"cue":"rb","tension":"rt","join":"","next":"y"}
const JOB_BUTTON := {"Arms in":"arms","Bend and hold":"knee"}

# The kit draws one maker's names. Other pads have the same buttons in the same places under other ones.
const SHAPE_PADS: Array[String] = ["playstation","dualsense","dualshock","ps4","ps5"]
const SHAPE_NAMES := {"a":"cross","b":"circle","x":"square","y":"triangle","lb":"l1","rb":"r1","lt":"l2","rt":"r2"}
const FACE_SHAPES: Array[String] = ["cross","circle","square","triangle"]
const SWAPPED_PADS: Array[String] = ["switch","nintendo","joy-con"]
const SWAPPED_NAMES := {"a":"b","b":"a","x":"y","y":"x","lb":"l","rb":"r","lt":"zl","rt":"zr"}
## Only the keys the project fixes (ui_accept, ui_cancel): a control with no key here is not prompted for.
const KEY_NAMES := {"a":"enter","b":"esc"}

# ── two small tools ─────────────────────────────────────────────────────────

## A sheet of the HUD that comes and goes as one thing: the kit's glyphs have no alpha of their own.
class Pane extends Control:
	var paint: Callable
	func _draw() -> void:
		if paint.is_valid(): paint.call(self)

## One line of words that changes by leaving and coming back. A figure ticking inside it ("4.1 of 5.5 m/s")
## changes where it stands, or the line would never finish arriving.
class Line extends RefCounted:
	var words := ""
	var seen := 0.0
	func follow(line: String, step: float) -> void:
		if gist(line)==gist(words) or seen<.05: words = line
		var want := 1.0 if words!="" and gist(line)==gist(words) else 0.0
		seen = lerpf(seen,want,1.0-exp(-16.0*step))
	func gist(line: String) -> String:
		var out := ""
		for i in line.length():
			var letter: String = line[i]
			if not "0123456789.".contains(letter): out += letter
		return out

# ── what it is told ─────────────────────────────────────────────────────────

## One pad plays both skaters: its left half is the lead, its right half the partner.
var shared := false
## What each seat's pad is, by seat: lead, partner, coach. Only the names on the buttons depend on it.
var kinds: Array = []
## 0..1: how much of a pulse or a swell the player allows. At 0 things still fade; nothing breathes.
var flash_policy := 1.0

# ── what it keeps ───────────────────────────────────────────────────────────

var _panes: Array[Pane] = []
var _fade: Array[float] = []
var _clock := 0.0
var _element: Dictionary = {}
var _phase := ""
var _was_phase := ""

var _coached := false
var _played: Array[bool] = [true,true]
var _offered: Array[bool] = [false,false]
var _boosting: Array[bool] = [false,false]
var _join: Array[float] = [0.0,0.0]
var _boost: Array[float] = [0.0,0.0]
var _reserve: Array[float] = [1.0,1.0]
var _exhale: Array[float] = [0.0,0.0]

var _unison := 0.0
var _flow := 0.0
var _hold := ""
var _hold_moved := false
var _hold_good := 0.0
var _slipping := false
var _hold_line := Line.new()

var _planned := false
var _slots: Array = []
var _slot_at: Array[float] = []
var _song := 0.0
var _song_long := 0.0
var _next_in := INF
var _next_code := ""
var _total := 0.0
var _call := ""
var _call_slot := -1
var _call_left := 0.0
var _call_seen := 0.0

var _petal: Array[Dictionary] = [{},{},{},{}]
var _petal_in: Array[float] = [0.0,0.0,0.0,0.0]
var _petal_ready: Array[float] = [0.0,0.0,0.0,0.0]
var _pick: Dictionary = {}
var _pick_from := -1
var _pick_in := 0.0
var _pick_ready := 0.0
var _wheel_left := 0.0

var _card: Dictionary = {}
var _card_tall := 0.0
var _track_in: Array[float] = [0.0,0.0,0.0,0.0]
var _notch_in: Array[float] = [0.0,0.0,0.0,0.0]
var _feature_in: Array[float] = []
var _hint_in := 0.0
var _result: Dictionary = {}
var _result_key := ""
var _result_t := 0.0

var _band: Array[Vector2] = [Vector2(.4,.6),Vector2(.4,.6)]
var _level: Array[float] = [.5,.5]
var _out: Array[float] = [0.0,0.0]
var _out_for: Array[float] = [0.0,0.0]
var _nudge: Array[float] = [0.0,0.0]
var _nudge_firmer: Array[bool] = [true,true]
var _even := 0.0
var _steady := 0.0

# The ring. A tip is a share of a turn back from the mark, on its own side.
var _ring := 0.0
var _prompt := 0.0
var _small := 0.0
var _wait_in := 0.0
var _gap_in := 0.0
var _window := 0.0
var _counted := 0.0
var _waited := 0.0
var _landing := false
var _land_share := 0.0
var _pressed: Array[bool] = [false,false]
var _first := -1
var _first_at := 0.0
var _since_first := 0.0
var _tip: Array[float] = [.5,.5]
var _tip_off: Array[float] = [0.0,0.0]
var _landed_in: Array[float] = [0.0,0.0]
var _verdict := ""
var _verdict_key := ""
var _verdict_t := 9.0
var _verdict_at: Array[float] = [0.0,0.0]
var _moved_on := false
var _caption := Line.new()

var _say := Line.new()

# ── what others call ────────────────────────────────────────────────────────

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_build()

## `view` is PairEventView as JSON gave it; an empty one eases everything away.
func update_state(view: Dictionary, dt: float) -> void:
	_build()
	var step := clampf(dt,0.0,.1)
	_clock += step
	_element = _dict(view,"element")
	_phase = _word(_element,"phase")
	_read_seats(view,step)
	_read_couple(view,step)
	_read_program(view,step)
	_read_wheel(view,step)
	_read_card(step)
	_read_result(view,step)
	_read_tension(step)
	_read_cue(step)
	_read_say(view,step)
	_turn(P_TOP,not view.is_empty(),8.0,step)
	_was_phase = _phase
	for i in _panes.size():
		var pane := _panes[i]
		pane.visible = _fade[i]>.01
		pane.modulate = Color(1,1,1,_fade[i])
		if pane.visible: pane.queue_redraw()

## Everything away at once, and forgotten: the next view starts from nothing.
func clear() -> void:
	_build()
	for i in _panes.size():
		_fade[i] = 0.0
		_panes[i].visible = false
	_element = {}
	_phase = ""
	_was_phase = ""
	_join = [0.0,0.0]
	_boost = [0.0,0.0]
	_reserve = [1.0,1.0]
	_exhale = [0.0,0.0]
	_unison = 0.0
	_hold = ""
	_hold_good = 0.0
	_slipping = false
	_hold_line = Line.new()
	_planned = false
	_slots = []
	_slot_at.clear()
	_next_in = INF
	_next_code = ""
	_total = 0.0
	_call = ""
	_call_slot = -1
	_call_left = 0.0
	_call_seen = 0.0
	_petal = [{},{},{},{}]
	_petal_in = [0.0,0.0,0.0,0.0]
	_petal_ready = [0.0,0.0,0.0,0.0]
	_pick = {}
	_pick_from = -1
	_pick_in = 0.0
	_pick_ready = 0.0
	_wheel_left = 0.0
	_card = {}
	_card_tall = 0.0
	_track_in = [0.0,0.0,0.0,0.0]
	_notch_in = [0.0,0.0,0.0,0.0]
	_feature_in.clear()
	_hint_in = 0.0
	_result = {}
	_result_key = ""
	_result_t = 0.0
	_out = [0.0,0.0]
	_out_for = [0.0,0.0]
	_nudge = [0.0,0.0]
	_even = 0.0
	_steady = 0.0
	_ring = 0.0
	_prompt = 0.0
	_small = 0.0
	_wait_in = 0.0
	_gap_in = 0.0
	_counted = 0.0
	_waited = 0.0
	_landing = false
	_pressed = [false,false]
	_first = -1
	_since_first = 0.0
	_tip = [.5,.5]
	_tip_off = [0.0,0.0]
	_landed_in = [0.0,0.0]
	_verdict = ""
	_verdict_key = ""
	_verdict_t = 9.0
	_moved_on = false
	_caption = Line.new()
	_say = Line.new()

## The coach called what the wheel offers that way: "up" "right" "down" "left", or "" to take it back. The
## event's view says nothing of a call, so whoever reads the coach's pad tells the HUD.
func coach_called(dir: String) -> void:
	var slot := DIRS.find(dir)
	if slot<0 or _petal[slot].is_empty():
		_call_left = 0.0
		return
	_call = _word(_petal[slot],"code")+"  "+_word(_petal[slot],"name")
	_call_slot = slot
	_call_left = CALL_LASTS
	_wheel_left = WHEEL_LASTS

## Bring the wheel up without choosing from it. It also comes by itself: when hands change, when an element
## is chosen or ends, and when the programme's next one is near.
func wake_wheel() -> void:
	_wheel_left = WHEEL_LASTS

# ── reading the view ────────────────────────────────────────────────────────

func _build() -> void:
	if not _panes.is_empty(): return
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var painters: Array[Callable] = [_paint_top,_paint_wheel,_paint_card,_paint_result,_paint_tension,_paint_cue,_paint_say]
	for painter in painters:
		var pane := Pane.new()
		pane.paint = painter
		pane.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pane.visible = false
		add_child(pane)
		pane.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		_panes.append(pane)
		_fade.append(0.0)

func _turn(pane: int, on: bool, rate: float, step: float) -> void:
	_fade[pane] = Kit.ease_to(_fade[pane],1.0 if on else 0.0,rate,step)

func _read_seats(view: Dictionary, step: float) -> void:
	var seats := _dict(view,"seats")
	_coached = _yes(seats,"coach")
	for s in 2:
		var seat := _dict(seats,SEAT_KEY[s])
		var breath := _dict(seat,"breath")
		_played[s] = _word(seat,"by")!="event"
		_offered[s] = _yes(seat,"join")
		_boosting[s] = _yes(seat,"boost")
		_join[s] = Kit.ease_to(_join[s],1.0 if _offered[s] else 0.0,14.0,step)
		_boost[s] = Kit.ease_to(_boost[s],1.0 if _boosting[s] else 0.0,14.0,step)
		_reserve[s] = Kit.ease_to(_reserve[s],clampf(_num(breath,"reserve",1.0),0.0,1.0),8.0,step)
		_exhale[s] = Kit.ease_to(_exhale[s],clampf(_num(breath,"exhale"),0.0,1.0),16.0,step)

func _read_couple(view: Dictionary, step: float) -> void:
	_unison = Kit.ease_to(_unison,clampf(_num(view,"unison"),0.0,1.0),5.0,step)
	_flow = fposmod(_flow+step*lerpf(.20,.55,_unison)*flash_policy,2.0)
	var hold := _word(view,"hold")
	_hold_moved = hold!=_hold
	_hold = hold
	_hold_good = Kit.ease_to(_hold_good,clampf(_num(view,"holdQuality"),0.0,1.0),8.0,step)
	# Two thresholds, so a hold at the edge of slipping does not keep changing its mind.
	if _hold_good<.34: _slipping = true
	elif _hold_good>.44: _slipping = false
	_hold_line.follow(_hold_words(),step)

func _hold_words() -> String:
	if _hold=="" or _hold=="none":
		# On a shared pad hands join themselves, and the event's own skater needs no telling.
		if shared or _offered[LEAD]==_offered[PARTNER] or not _played[_waiting_hand()]: return ""
		return TAKE_HAND
	var words := str(HOLD_WORDS.get(_hold,_hold.capitalize()))
	return words+", slipping" if _slipping else words

func _waiting_hand() -> int:
	return PARTNER if _offered[LEAD] else LEAD

func _read_program(view: Dictionary, step: float) -> void:
	var program := _dict(view,"program")
	_planned = not program.is_empty()
	_next_in = INF
	_next_code = ""
	_total = Kit.ease_to(_total,_num(_dict(view,"score"),"total"),7.0,step)
	_call_left = maxf(0.0,_call_left-step)
	_call_seen = Kit.ease_to(_call_seen,1.0 if _call_left>0.0 else 0.0,14.0,step)
	if not _planned:
		_slots = []
		_slot_at.clear()
		return
	_slots = _list(program,"slots")
	_song = _num(program,"clock")
	_song_long = _num(program,"seconds")
	var fresh := _slot_at.size()!=_slots.size()
	if fresh: _slot_at.resize(_slots.size())
	var order := 0
	for i in _slots.size():
		var slot := _row(_slots,i)
		var state := _word(slot,"state")
		var want := -1.0
		if state=="now" or state=="next" or state=="todo":
			want = float(mini(order,COMING))
			order += 1
		if state=="next":
			_next_in = _num(slot,"at")-_song
			_next_code = _word(slot,"code")
		_slot_at[i] = want if fresh else Kit.ease_to(_slot_at[i],want,9.0,step)

func _read_wheel(view: Dictionary, step: float) -> void:
	var fresh: Array[Dictionary] = [{},{},{},{}]
	for entry in _list(view,"offers"):
		if entry is Dictionary:
			var offer: Dictionary = entry
			var slot := DIRS.find(_word(offer,"dir"))
			if slot>=0: fresh[slot] = offer
	var any := false
	for i in 4:
		var same := _word(fresh[i],"id")==_word(_petal[i],"id")
		if same or _petal_in[i]<.05: _petal[i] = fresh[i]
		if not fresh[i].is_empty(): any = true
		var here := same and not fresh[i].is_empty()
		_petal_in[i] = Kit.ease_to(_petal_in[i],1.0 if here else 0.0,18.0,step)
		_petal_ready[i] = Kit.ease_to(_petal_ready[i],clampf(_num(_petal[i],"ready"),0.0,1.0),10.0,step)
	var choosing := _phase=="approach"
	var chosen := _word(_element,"id") if choosing else ""
	if chosen!=_word(_pick,"id") and _pick_in<.05:
		_pick = _bare_pick() if chosen!="" else {}
		_pick_from = -1
		_pick_ready = 0.0
	var kept := chosen!="" and chosen==_word(_pick,"id")
	if kept:
		var found := -1
		for i in 4:
			if _word(fresh[i],"id")==chosen: found = i
		if found>=0:
			_pick = fresh[found]
			_pick_from = found
		elif _pick.has("why"):
			# The offers moved on without it. What was missing a moment ago may not be now, so it says nothing.
			_pick = _bare_pick()
	_pick_in = Kit.ease_to(_pick_in,1.0 if kept else 0.0,15.0,step)
	_pick_ready = Kit.ease_to(_pick_ready,clampf(_num(_pick,"ready"),0.0,1.0),10.0,step)
	var idle := _element.is_empty()
	var wanted := _hold_moved or _was_phase!="" or _next_in<NEXT_SOON
	if choosing or (idle and wanted): _wheel_left = WHEEL_LASTS
	else: _wheel_left = maxf(0.0,_wheel_left-step)
	var on := (idle or choosing) and _wheel_left>0.0 and (any or kept)
	# It drifts away when nobody wants it, and gets out of the way when something starts.
	_turn(P_WHEEL,on,14.0 if on or not idle else 5.0,step)

func _bare_pick() -> Dictionary:
	return {"id":_word(_element,"id"),"code":_word(_element,"code"),"name":_word(_element,"name")}

func _busy() -> bool:
	return _phase!="" and _phase!="approach"

func _phases_of(family: String) -> Array[String]:
	var track: Array[String] = ["enter","hold","exit"]
	if family=="twist": track = ["enter","air","catch","exit"]
	elif family=="throw": track = ["enter","air","land","exit"]
	return track

func _read_card(step: float) -> void:
	if _busy():
		if _word(_card,"id")!=_word(_element,"id") or _fade[P_CARD]<.02:
			_feature_in.clear()
			_track_in = [0.0,0.0,0.0,0.0]
			_notch_in = [0.0,0.0,0.0,0.0]
		_card = _element
	_turn(P_CARD,_busy(),14.0,step)
	if _card.is_empty(): return
	var long := _num(_card,"of")
	var gone := _num(_card,"t")
	# `of` is 0 when only the players can end a phase: the bar then nears an end it never claims to know.
	var share := clampf(gone/long,0.0,1.0) if long>0.0 else 1.0-exp(-gone*.6)
	var now := _phases_of(_word(_card,"family")).find(_word(_card,"phase"))
	for i in 4:
		var want := 0.0
		if i<now: want = 1.0
		elif i==now: want = share
		_track_in[i] = Kit.ease_to(_track_in[i],want,20.0,step)
	var earned := int(_num(_card,"level"))
	for i in 4:
		_notch_in[i] = Kit.ease_to(_notch_in[i],1.0 if i<earned else 0.0,14.0,step)
	var features := _list(_card,"features")
	var rows := mini(features.size(),MOST_FEATURES)
	for i in rows:
		if i>=_feature_in.size(): _feature_in.append(0.0)
		_feature_in[i] = Kit.ease_to(_feature_in[i],1.0 if _yes(_row(features,i),"done") else 0.0,12.0,step)
	var hinting := _phase=="hold" and (_played[LEAD] or _played[PARTNER])
	_hint_in = Kit.ease_to(_hint_in,1.0 if hinting else 0.0,14.0,step)
	_card_tall = 214.0+34.0*float(rows)+48.0*_hint_in

func _read_result(view: Dictionary, step: float) -> void:
	var last := _dict(view,"last")
	var key := ""
	if not last.is_empty(): key = "%s %s %s" % [_word(last,"code"),_word(last,"points"),_word(last,"say")]
	if key!="" and key!=_result_key:
		_result = last
		_result_t = 0.0
	_result_key = key
	_result_t += step
	_turn(P_RESULT,not _result.is_empty() and not _busy() and (key!="" or _result_t<RESULT_LASTS),12.0,step)

func _read_tension(step: float) -> void:
	var pull := _dict(_element,"tension")
	var ends := _list(pull,"band")
	var on := (_phase=="enter" or _phase=="hold") and ends.size()==2 and not NO_CONTACT.has(_word(_element,"family"))
	var low := 0.0
	var high := 0.0
	if on:
		low = float(ends[0])
		high = float(ends[1])
		# A band as wide as the trigger asks for nothing, so there is nothing to show.
		on = high-low>.01 and high-low<.98
	var starting := _fade[P_TENSION]<.02
	_turn(P_TENSION,on,14.0,step)
	if not on: return
	var inside := 0
	for s in 2:
		var half := (high-low)*.5*(BOOST_BAND if _boosting[s] else 1.0)
		var want := Vector2(clampf((low+high)*.5-half,0.0,1.0),clampf((low+high)*.5+half,0.0,1.0))
		var pulled := clampf(_num(pull,SEAT_KEY[s],.5),0.0,1.0)
		if starting:
			_band[s] = want
			_level[s] = pulled
			_out[s] = 0.0
			_out_for[s] = 0.0
		_band[s] = _band[s].lerp(want,1.0-exp(-12.0*step))
		_level[s] = Kit.ease_to(_level[s],pulled,24.0,step)
		var beyond := 0.0
		if _level[s]>_band[s].y: beyond = (_level[s]-_band[s].y)/OUT_FULL
		elif _level[s]<_band[s].x: beyond = (_level[s]-_band[s].x)/OUT_FULL
		else: inside += 1
		_out[s] = Kit.ease_to(_out[s],clampf(beyond,-1.0,1.0),14.0,step)
		if absf(beyond)>.2:
			_out_for[s] += step
			_nudge_firmer[s] = beyond<0.0
		else:
			_out_for[s] = 0.0
		_nudge[s] = Kit.ease_to(_nudge[s],1.0 if _out_for[s]>NUDGE_AFTER and _played[s] else 0.0,12.0,step)
	_even = Kit.ease_to(_even,1.0 if inside==2 else 0.0,10.0,step)
	_steady = Kit.ease_to(_steady,clampf(_num(pull,"steady"),0.0,1.0),8.0,step)

## Which phases end in a pair of presses. The others may carry a cue in the view that is not due.
func _asks(ahead: float) -> bool:
	if ahead>RING_SECONDS: return false
	var family := _word(_element,"family")
	match _phase:
		"cue","catch": return true
		"enter": return family=="twist" or family=="throw"
		"air": return family=="twist"
		"hold":
			var long := _num(_element,"of")
			return long<=0.0 or _num(_element,"t")>=long*.5-RING_SECONDS
	return false

func _read_cue(step: float) -> void:
	var cue := _dict(_element,"cue")
	var lead_at: Variant = cue.get("lead")
	var partner_at: Variant = cue.get("partner")
	var grade := _word(cue,"grade")
	var ahead := _num(cue,"inSeconds")
	var width := _num(cue,"width")
	if width<=0.0 and _phase=="cue": width = GRADE_GAP[3]
	var seen_first := _first
	var seen_gap := _since_first
	_pressed = [lead_at!=null,partner_at!=null]
	var landed := int(_pressed[LEAD])+int(_pressed[PARTNER])
	if landed==1:
		var who := LEAD if _pressed[LEAD] else PARTNER
		_since_first = _since_first+step if who==_first else 0.0
		_first = who
		_first_at = float(lead_at) if who==LEAD else float(partner_at)
	elif landed==0:
		_first = -1
		_since_first = 0.0

	_verdict_t += step
	var key := ""
	if landed==2 and grade!="": key = "%s %s %s" % [grade,str(lead_at),str(partner_at)]
	if key!="" and key!=_verdict_key:
		_judge(grade,_rest_of(float(lead_at),float(partner_at)))
	elif landed<2 and _was_phase=="cue" and _phase=="enter" and _verdict_t>WORD_LASTS:
		# It started, so both pressed, but the event is already on its next pair (a throw's release comes half
		# a second later). The gap is then the one this screen saw, good to a frame.
		var rest: Array[float] = [0.0,0.0]
		if seen_first>=0: rest[1-seen_first] = seen_gap*TURN_A_SECOND
		_judge(grade if grade!="" else _grade_of(seen_gap),rest)
	_verdict_key = key

	var asking := landed<2 and width>0.0 and _asks(ahead)
	# In a hold the way out is offered, not asked for: once seen, it stands aside until somebody presses.
	_waited = _waited+step if asking and _phase=="hold" and landed==0 and ahead<=0.0 else 0.0
	var aside := _waited>STAND_ASIDE
	var judged := _verdict_t<WORD_LASTS
	var landing := _phase=="land" and _played[PARTNER]
	if landing:
		_landing = true
		var long := _num(_element,"of")
		_land_share = clampf(_num(_element,"t")/long,0.0,1.0) if long>0.0 else 0.0
	elif asking or judged or _ring<=0.0:
		_landing = false
	_moved_on = judged and asking and landed==0

	var ring := 1.0 if landing or (asking and not aside) else 0.0
	if judged: ring = maxf(ring,1.0-smoothstep(WORD_LASTS-.16,WORD_LASTS,_verdict_t))
	_aim_tips(landed,asking,judged,ahead,lead_at,partner_at,step)
	if asking: _window = Kit.ease_to(_window,minf(width*TURN_A_SECOND,.46),16.0 if _ring>.02 else 1000.0,step)
	_ring = move_toward(_ring,ring,8.0*step)
	_prompt = move_toward(_prompt,1.0 if asking and not aside and not judged else 0.0,8.0*step)
	_small = move_toward(_small,1.0 if asking and aside else 0.0,7.0*step)
	_wait_in = Kit.ease_to(_wait_in,1.0 if asking and landed==0 and ahead<=0.0 else 0.0,10.0,step)
	_gap_in = Kit.ease_to(_gap_in,1.0 if landed>0 or (judged and not _moved_on) else 0.0,20.0,step)
	_counted = Kit.ease_to(_counted,1.0 if _coached and asking and width>GRADE_GAP[3]*1.05 else 0.0,14.0,step)
	_caption.follow(_caption_now(asking and not aside),step)
	_fade[P_CUE] = 1.0 if maxf(maxf(_ring,_small),_caption.seen)>.01 else 0.0

## The tips are exact while they run and blended only when they are sent somewhere new: a tip that is eased
## all the time is a tip that is late, and this is the one thing on the screen people time themselves by.
func _aim_tips(landed: int, asking: bool, judged: bool, ahead: float, lead_at: Variant, partner_at: Variant, step: float) -> void:
	var aim: Array[float] = [_tip[LEAD],_tip[PARTNER]]
	var run: Array[float] = [0.0,0.0]
	if landed==2:
		aim = _rest_of(float(lead_at),float(partner_at))
	elif landed==1:
		var now := _first_at+_since_first
		aim[_first] = minf(absf(_first_at)*TURN_A_SECOND,.5)
		aim[1-_first] = minf(absf(now)*TURN_A_SECOND,.5)
		run[1-_first] = signf(now)*step*TURN_A_SECOND
	elif asking:
		var to_go := clampf(ahead*TURN_A_SECOND,0.0,.5)
		aim = [to_go,to_go]
		if to_go>0.0 and to_go<.5: run = [-step*TURN_A_SECOND,-step*TURN_A_SECOND]
	elif judged:
		aim = [_verdict_at[LEAD],_verdict_at[PARTNER]]
	elif _ring<=0.0:
		# Away: the next ring sweeps in from the foot.
		_tip = [.5,.5]
		_tip_off = [0.0,0.0]
		aim = [.5,.5]
	for s in 2:
		_tip_off[s] = Kit.ease_to(_tip_off[s]+_tip[s]+run[s]-aim[s],0.0,16.0,step)
		_tip[s] = aim[s]
		var down := _pressed[s] or (judged and not _moved_on)
		_landed_in[s] = Kit.ease_to(_landed_in[s],1.0 if down else 0.0,20.0,step)

## Where two presses come to rest, each on its own side. What both were early or late by is nobody's mistake
## and is not graded, so it comes off both: what stays open between them is the gap, whichever way it fell.
func _rest_of(lead_at: float, partner_at: float) -> Array[float]:
	var common := 0.0
	if lead_at*partner_at>0.0: common = minf(absf(lead_at),absf(partner_at))
	var rest: Array[float] = [minf((absf(lead_at)-common)*TURN_A_SECOND,.46),minf((absf(partner_at)-common)*TURN_A_SECOND,.46)]
	return rest

func _judge(grade: String, rest: Array[float]) -> void:
	_verdict = grade
	_verdict_at = rest
	_verdict_t = 0.0

func _grade_of(gap: float) -> String:
	for i in GRADES.size():
		if gap<=GRADE_GAP[i]: return GRADES[i]
	return GRADES[3]

## What this press does, over the ring; in a throw's flight, the one thing the partner has to do.
func _caption_now(asking: bool) -> String:
	if _word(_element,"family")=="throw" and _played[PARTNER]:
		if _phase=="air": return "Arms in"
		if _phase=="land": return "Bend and hold"
	if not asking: return ""
	match _phase:
		"cue": return _word(_element,"name")
		"enter": return "Release"
		"air","catch": return "Catch"
		"hold": return "Finish"
	return ""

func _read_say(view: Dictionary, step: float) -> void:
	var line := _word(view,"say")
	# Never the same line twice on one screen: the wheel and the result each carry their own.
	if _pick_in>.5 and line==_word(_pick,"why"): line = ""
	if _fade[P_RESULT]>.5 and line==_word(_result,"say"): line = ""
	_say.follow(line,step)
	_fade[P_SAY] = _say.seen

# ── the top row ─────────────────────────────────────────────────────────────

func _paint_top(c: Control) -> void:
	Kit.fit(c)
	# Dark enough to read white on white ice, and gone before it reaches the skaters. It runs past the design's
	# edges, so a wider or taller screen has no seam.
	var dark := Color(Kit.NIGHT,.58)
	var gone := Color(Kit.NIGHT,0.0)
	c.draw_rect(Rect2(-2000,-800,5920,840),dark)
	c.draw_polygon(PackedVector2Array([Vector2(-2000,40),Vector2(3920,40),Vector2(3920,206),Vector2(-2000,206)]),PackedColorArray([dark,dark,gone,gone]))
	_paint_program(c)
	_paint_clock(c)
	_paint_couple(c)
	_paint_call(c)

func _paint_program(c: CanvasItem) -> void:
	for i in mini(_slot_at.size(),_slots.size()):
		var u := _slot_at[i]
		var seen := clampf(u+1.0,0.0,1.0)*clampf(float(COMING)-u,0.0,1.0)
		if seen<.02: continue
		var slot := _row(_slots,i)
		var state := _word(slot,"state")
		var r := Rect2(PROGRAM_AT+Vector2(maxf(u,-.12)*SLOT_STEP,0),SLOT)
		var tint := Kit.MUTED
		if state=="now": tint = Kit.MINT
		elif state=="next": tint = Kit.GOLD
		Kit.panel(c,r,Color(Kit.PANEL,.74*seen),Color(Kit.LINE,.7*seen))
		# The bar marks the one that counts; the colour only says it again.
		if state=="now" or state=="next":
			c.draw_rect(Rect2(r.position+Vector2(0,10),Vector2(6,r.size.y-20.0)),Color(tint,seen))
		var code := _word(slot,"code")
		Kit.text(c,r.position+Vector2(20,32),code,_fitted(code,28,SLOT.x-34.0,true),Color(Kit.INK,seen),HORIZONTAL_ALIGNMENT_LEFT,-1.0,true)
		Kit.text(c,r.position+Vector2(20,56),_when(slot,state),20,Color(tint,seen))

func _when(slot: Dictionary, state: String) -> String:
	if state=="now": return "now"
	var to_go := _num(slot,"at")-_song
	if state=="next" and to_go<=0.0: return "any time now"
	if state=="next" and to_go<60.0: return "in %d s" % int(ceilf(to_go))
	return "at "+_time_of(_num(slot,"at"))

func _time_of(seconds: float) -> String:
	var whole := maxf(0.0,floorf(seconds))
	return "%d:%02d" % [int(floorf(whole/60.0)),int(fmod(whole,60.0))]

func _paint_clock(c: CanvasItem) -> void:
	var foot := 92.0
	if _planned:
		Kit.text(c,Vector2(RIGHT-300.0,foot),_time_of(_song),44,Kit.INK,HORIZONTAL_ALIGNMENT_RIGHT,300.0,true)
		var from := Vector2(RIGHT-CLOCK_LONG,106)
		c.draw_rect(Rect2(from,Vector2(CLOCK_LONG,4)),Color(Kit.INK,.22))
		if _song_long>0.0:
			c.draw_rect(Rect2(from,Vector2(CLOCK_LONG*clampf(_song/_song_long,0.0,1.0),4)),Kit.ICE)
			for i in _slots.size():
				var slot := _row(_slots,i)
				var state := _word(slot,"state")
				if state!="next" and state!="todo": continue
				var x := from.x+CLOCK_LONG*clampf(_num(slot,"at")/_song_long,0.0,1.0)
				var up := 9.0 if state=="next" else 5.0
				c.draw_line(Vector2(x,from.y+2.0-up),Vector2(x,from.y+2.0+up),Kit.GOLD if state=="next" else Kit.MUTED,2.5,true)
		foot = 142.0
	Kit.text(c,Vector2(RIGHT-300.0,foot),"%.1f points" % _total,22,Kit.MUTED,HORIZONTAL_ALIGNMENT_RIGHT,300.0)

func _paint_couple(c: CanvasItem) -> void:
	_paint_braid(c,COUPLE_AT-Vector2(BRAID_HALF,0),COUPLE_AT+Vector2(BRAID_HALF,0))
	for s in 2:
		var side := -1.0 if s==LEAD else 1.0
		var at := COUPLE_AT+Vector2(side*SEAT_OUT,0)
		# A hand that is offered reaches the thread; one that is not stops short of it.
		if _join[s]>.02:
			var from := at-Vector2(side*24.0,0)
			var tint: Color = Kit.SEAT_COLOR[s]
			Kit.rule(c,from,from.lerp(COUPLE_AT+Vector2(side*BRAID_HALF,0),_join[s]),tint,3.5)
		_paint_breath(c,at,s)
	_paint_hold(c,COUPLE_AT+Vector2(0,54))

## Two threads that lie apart in lazy loops, and wind tighter and closer as the skaters become one.
func _paint_braid(c: CanvasItem, from: Vector2, to: Vector2) -> void:
	var halves := lerpf(2.2,9.4,_unison)
	var loose := lerpf(18.0,7.0,_unison)
	var thick := lerpf(2.6,4.2,_unison)
	var lead_run := PackedVector2Array()
	var partner_run := PackedVector2Array()
	var crossing := 0
	for i in BRAID_STEPS+1:
		var u := float(i)/float(BRAID_STEPS)
		var halfway := halves*(u-.5)+_flow
		var near := int(floorf(halfway+.5))
		if i==0: crossing = near
		var middle := from.lerp(to,u)
		var off := Vector2(0,loose*minf(1.0,3.2*sin(PI*u))*sin(PI*halfway))
		lead_run.append(middle+off)
		partner_run.append(middle-off)
		if near!=crossing:
			_paint_crossing(c,lead_run,partner_run,crossing,thick)
			lead_run = PackedVector2Array([middle+off])
			partner_run = PackedVector2Array([middle-off])
			crossing = near
	_paint_crossing(c,lead_run,partner_run,crossing,thick)

## One crossing of the braid: over and under by turns, with a dark edge to the upper thread so it reads as over.
func _paint_crossing(c: CanvasItem, lead_run: PackedVector2Array, partner_run: PackedVector2Array, crossing: int, thick: float) -> void:
	if lead_run.size()<2: return
	var lead_over := posmod(crossing,2)==0
	var over := lead_run if lead_over else partner_run
	var under := partner_run if lead_over else lead_run
	var over_tint: Color = Kit.SEAT_COLOR[LEAD if lead_over else PARTNER]
	var under_tint: Color = Kit.SEAT_COLOR[PARTNER if lead_over else LEAD]
	c.draw_polyline(under,under_tint,thick,true)
	c.draw_polyline(over,Color(Kit.NIGHT,.85),thick+4.0,true)
	c.draw_polyline(over,over_tint,thick,true)

## The reserve is the ring round the seat's mark; the ring outside it is the breath going out. That is the
## event's own breathing, so it quickens because the skater tires and not by a rule of this screen's.
func _paint_breath(c: CanvasItem, at: Vector2, s: int) -> void:
	var low := clampf(1.0-_reserve[s]/LOW_BREATH,0.0,1.0)
	var tint: Color = Kit.SEAT_COLOR[s]
	tint = tint.lerp(Kit.AMBER,minf(1.0,low*2.0)).lerp(Kit.ROSE,maxf(0.0,low*2.0-1.0))
	var puff := _exhale[s]
	c.draw_arc(at,23.0+(6.0+5.0*low)*puff,0.0,TAU,40,Color(tint,.14+.36*puff),1.5+2.0*puff,true)
	Kit.ring(c,at,17.5,4.0,0.0,1.0,Color(Kit.INK,.20))
	Kit.ring(c,at,17.5,4.0+3.0*_boost[s],0.0,_reserve[s],tint)
	Kit.seat_mark(c,at,s,8.0,1.0 if _played[s] else .2)

func _paint_hold(c: CanvasItem, at: Vector2) -> void:
	var seen := _hold_line.seen
	if seen<.02: return
	var words := _hold_line.words
	if words==TAKE_HAND:
		var seat := _waiting_hand()
		var id := _button(seat,"join")
		var tab := _glyph_width(id,32.0)
		var x := at.x-(28.0+tab+12.0+Kit.width_of(words,24))*.5
		_mark(c,Vector2(x+8.0,at.y-8.0),seat,8.0*seen)
		_paint_button(c,Vector2(x+28.0+tab*.5,at.y-8.0),id,32.0*seen)
		Kit.text(c,Vector2(x+40.0+tab,at.y),words,24,Color(Kit.INK,seen))
		return
	var tint := Kit.AMBER if _slipping else Kit.MINT
	_mid(c,at,words,22,Color(Kit.AMBER if _slipping else Kit.INK,seen))
	var under := at+Vector2(0,14)
	Kit.rule(c,under-Vector2(66,0),under+Vector2(66,0),Color(Kit.INK,.22*seen),3.0)
	if _hold_good>.02:
		Kit.rule(c,under-Vector2(66.0*_hold_good,0),under+Vector2(66.0*_hold_good,0),Color(tint,seen),3.5)

func _paint_call(c: CanvasItem) -> void:
	if _call_seen<.02: return
	var words := "Coach calls "+_call
	var r := Rect2(PROGRAM_AT+Vector2(0,SLOT.y+12.0),Vector2(Kit.width_of(words,22)+64.0,42))
	Kit.panel(c,r,Color(Kit.PANEL,.84*_call_seen),Color(Kit.SEAT_COLOR[COACH],.7*_call_seen),21.0)
	_mark(c,r.position+Vector2(24,21),COACH,10.0*_call_seen)
	Kit.text(c,r.position+Vector2(44,29),words,22,Color(Kit.INK,_call_seen))

# ── the wheel ───────────────────────────────────────────────────────────────

func _paint_wheel(c: Control) -> void:
	Kit.fit(c)
	_shade(c,WHEEL_AT,Vector2(290,268),.70)
	var browsing := 1.0-_pick_in
	if browsing>.08: Kit.glyph(c,WHEEL_AT,"dpad",54.0*browsing)
	for i in 4:
		var seen := _petal_in[i]
		if seen<.02 or (i==_pick_from and _pick_in>.02): continue
		var offer := _petal[i]
		var code := _word(offer,"code")
		var here := seen*browsing
		if here>.02:
			var at := WHEEL_AT+PETAL_AT[i]
			_paint_petal(c,at,PETAL,code,30,_petal_ready[i],here)
			_mid_lines(c,at+Vector2(0,PETAL+26.0),_word(offer,"name"),PETAL_WIDE,20,Color(Kit.INK,.92*here),2)
			if i==0 and code!="" and code==_next_code:
				_mid(c,at-Vector2(0,PETAL+14.0),"next",20,Color(Kit.GOLD,here))
			if i==_call_slot:
				_mark(c,at+Vector2(PETAL,-PETAL)*.8,COACH,11.0*_call_seen*here)
		# The other three keep their places and their codes: choosing again is one press away.
		var aside := seen*_pick_in
		if aside>.08:
			Kit.glyph(c,WHEEL_AT+ASIDE_AT[i],DIRS[i],26.0*aside)
			_mid(c,WHEEL_AT+ASIDE_AT[i]+Vector2(0,37),code,22,Color(Kit.MUTED,aside),true)
	if _pick_in>.02: _paint_pick(c)

## The chosen one comes to the middle, and the one thing it still needs is written under it.
func _paint_pick(c: CanvasItem) -> void:
	var home := PETAL_AT[_pick_from] if _pick_from>=0 else PICK_AT
	var at := WHEEL_AT+home.lerp(PICK_AT,_pick_in)
	var radius := lerpf(PETAL,PICKED,_pick_in)
	_paint_petal(c,at,radius,_word(_pick,"code"),int(lerpf(30.0,38.0,_pick_in)),_pick_ready,1.0 if _pick_from>=0 else _pick_in)
	var called := _word(_pick,"name")
	var foot := at.y+radius+34.0
	_mid(c,Vector2(at.x,foot),called,_fitted(called,24,PICK_WIDE),Color(Kit.INK,_pick_in))
	var why := _word(_pick,"why")
	var need := Kit.lines(why,PICK_WIDE,24,2)
	for i in need.size():
		_mid(c,Vector2(at.x,foot+36.0+31.0*float(i)),need[i],24,Color(Kit.AMBER,_pick_in))
	# Hands are the one need that a button answers.
	if not need.is_empty() and not shared and why.to_lower().contains("hand"):
		var seat := LEAD if _played[LEAD] and not _offered[LEAD] else PARTNER
		var id := _button(seat,"join")
		_paint_button(c,Vector2(at.x-Kit.width_of(need[0],24)*.5-18.0-_glyph_width(id,32.0)*.5,foot+28.0),id,32.0*_pick_in)

## `ready` fills the ring; when it closes it gets a second one, so ready is a shape and not only a green.
func _paint_petal(c: CanvasItem, at: Vector2, radius: float, code: String, px: int, ready: float, seen: float) -> void:
	var done := smoothstep(.95,1.0,ready)
	var tint := Color(Kit.ICE.lerp(Kit.MINT,done),seen)
	c.draw_circle(at,radius,Color(Kit.PANEL,.92*seen))
	Kit.ring(c,at,radius-4.0,5.0,0.0,1.0,Color(Kit.INK,.18*seen))
	Kit.ring(c,at,radius-4.0,6.0,0.0,ready,tint)
	if done>.02: c.draw_arc(at,radius+5.0,0.0,TAU,56,Color(tint,.7*done*seen),2.5,true)
	# On two lines when it is two words ("SBS CCoSp"), and no wider than the ring while the type allows.
	var wide := (radius-11.0)*2.0
	var ink := Color(Kit.INK,seen)
	var parts := code.split(" ",false)
	if parts.size()<2:
		var one := _fitted(code,px,wide,true)
		_mid(c,at+Vector2(0,float(one)*.36),code,one,ink,true)
		return
	var two := mini(_fitted(parts[0],px-6,wide,true),_fitted(parts[1],px-6,wide,true))
	_mid(c,at-Vector2(0,float(two)*.10),parts[0],two,ink,true)
	_mid(c,at+Vector2(0,float(two)*.90),parts[1],two,ink,true)

# ── the element, and what it earned ─────────────────────────────────────────

func _paint_card(c: Control) -> void:
	Kit.fit(c)
	var x := CARD_AT.x+26.0*(1.0-_fade[P_CARD])
	var y := CARD_AT.y
	var wide := CARD_WIDE-48.0
	Kit.panel(c,Rect2(x,y,CARD_WIDE,_card_tall),Color(Kit.PANEL,.88))
	x += 24.0
	var code := _word(_card,"code")
	var called := _word(_card,"name")
	Kit.text(c,Vector2(x,y+52.0),code,_fitted(code,42,wide,true),Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,-1.0,true)
	Kit.text(c,Vector2(x,y+84.0),called,_fitted(called,24,wide),Kit.MUTED,HORIZONTAL_ALIGNMENT_LEFT,wide)
	_paint_track(c,Vector2(x,y+106.0),wide)
	_paint_notches(c,Vector2(x,y+170.0),_notch_in)
	Kit.text(c,Vector2(x+222.0,y+184.0),"Level %d" % int(_num(_card,"level")),22,Kit.INK)
	y += 226.0
	var features := _list(_card,"features")
	for i in mini(features.size(),_feature_in.size()):
		var row := _row(features,i)
		var done := _feature_in[i]
		var at := Vector2(x+10.0,y-7.0)
		if done<.98: c.draw_arc(at,7.5,0.0,TAU,24,Color(Kit.MUTED,.8*(1.0-done)),2.0,true)
		_paint_tick(c,at,done)
		var words := _word(row,"name")
		Kit.text(c,Vector2(x+32.0,y),words,_fitted(words,22,wide-32.0),Kit.MUTED.lerp(Kit.INK,done),HORIZONTAL_ALIGNMENT_LEFT,wide-32.0)
		y += 34.0
	if _hint_in>.05: _paint_card_hints(c,Vector2(x,y+6.0))

func _paint_track(c: CanvasItem, at: Vector2, wide: float) -> void:
	var track := _phases_of(_word(_card,"family"))
	var now := track.find(_word(_card,"phase"))
	var long := (wide-8.0*float(track.size()-1))/float(track.size())
	for i in track.size():
		var from := at+Vector2((long+8.0)*float(i),0)
		var here := i==now
		# The phase they are in stands taller than the ones before and after it.
		var r := Rect2(from-Vector2(0,3.0 if here else 0.0),Vector2(long,14.0 if here else 8.0))
		c.draw_rect(r,Color(Kit.INK,.17))
		c.draw_rect(Rect2(r.position,Vector2(r.size.x*_track_in[i],r.size.y)),Kit.MINT if here else Color(Kit.INK,.6))
		# Half of a hold is where the way out opens.
		if track[i]=="hold": c.draw_line(from+Vector2(long*.5,-7),from+Vector2(long*.5,15),Color(Kit.INK,.75),2.0,true)
		Kit.text(c,from+Vector2(0,36),str(PHASE_WORDS.get(track[i],track[i])),20,Kit.INK if here else Kit.MUTED)

func _paint_notches(c: CanvasItem, at: Vector2, filled: Array[float]) -> void:
	for i in 4:
		var r := Rect2(at+Vector2(54.0*float(i),0),Vector2(46,14))
		c.draw_rect(r,Color(Kit.INK,.14))
		if filled[i]>.02: c.draw_rect(Rect2(r.position,Vector2(r.size.x*filled[i],r.size.y)),Kit.GOLD)
		c.draw_rect(r,Color(Kit.INK,.45),false,1.5)

## A tick that is drawn rather than shown: down, then up.
func _paint_tick(c: CanvasItem, at: Vector2, done: float) -> void:
	if done<.03: return
	var low := at+Vector2(-2,6)
	c.draw_line(at+Vector2(-8,0),(at+Vector2(-8,0)).lerp(low,clampf(done/.35,0.0,1.0)),Kit.MINT,3.5,true)
	if done>.36: c.draw_line(low,low.lerp(at+Vector2(9,-7),clampf((done-.35)/.60,0.0,1.0)),Kit.MINT,3.5,true)

func _paint_card_hints(c: CanvasItem, at: Vector2) -> void:
	var seat := LEAD if _played[LEAD] else PARTNER
	var x := at.x
	var hint: Variant = CARD_HINT.get(_word(_card,"family"))
	if hint is Array:
		var pair: Array = hint
		x = _paint_hint(c,Vector2(x,at.y),_button(seat,str(pair[0])),str(pair[1]))
	_paint_hint(c,Vector2(x,at.y),_button(seat,"go"),"Let go")

func _paint_hint(c: CanvasItem, at: Vector2, id: String, words: String) -> float:
	if id=="": return at.x
	var tab := _glyph_width(id,28.0)
	_paint_button(c,at+Vector2(tab*.5,-7),id,28.0*_hint_in)
	Kit.text(c,at+Vector2(tab+10.0,0),words,20,Color(Kit.MUTED,_hint_in))
	return at.x+tab+10.0+Kit.width_of(words,20)+22.0

func _paint_result(c: Control) -> void:
	Kit.fit(c)
	var x := CARD_AT.x+26.0*(1.0-_fade[P_RESULT])
	var y := CARD_AT.y
	var wide := CARD_WIDE-48.0
	var advice := Kit.lines(_word(_result,"say"),wide,24,3)
	Kit.panel(c,Rect2(x,y,CARD_WIDE,190.0+32.0*float(advice.size())),Color(Kit.PANEL,.90),Color(Kit.GOLD,.55))
	x += 24.0
	var called := _word(_result,"code")+"  "+_word(_result,"name")
	Kit.text(c,Vector2(x,y+42.0),called,_fitted(called,24,wide),Kit.MUTED,HORIZONTAL_ALIGNMENT_LEFT,wide)
	var points := _num(_result,"points")
	var counted := 1.0-pow(1.0-clampf(_result_t/.5,0.0,1.0),3.0)
	Kit.text(c,Vector2(x,y+114.0),"%.1f" % (points*counted),68,Kit.GOLD,HORIZONTAL_ALIGNMENT_LEFT,-1.0,true)
	var grade := _word(_result,"grade")
	if grade!="": Kit.chip(c,Vector2(x+Kit.width_of("%.1f" % points,68,true)+24.0,y+108.0),grade,_grade_color(grade),24)
	var earned := int(_num(_result,"level"))
	var filled: Array[float] = [0.0,0.0,0.0,0.0]
	for i in 4: filled[i] = 1.0 if i<earned else 0.0
	_paint_notches(c,Vector2(x,y+136.0),filled)
	Kit.text(c,Vector2(x+222.0,y+150.0),"Level %d" % earned,22,Kit.INK)
	for i in advice.size():
		Kit.text(c,Vector2(x,y+192.0+32.0*float(i)),advice[i],24,Kit.INK)

# ── the tension ─────────────────────────────────────────────────────────────

func _level_y(level: float) -> float:
	return GAUGE_FOOT-clampf(level,0.0,1.0)*GAUGE_TALL

func _paint_tension(c: Control) -> void:
	Kit.fit(c)
	_paint_level(c)
	for s in 2: _paint_gauge(c,s)

## The line between them: level and straight when they are steady. It hangs when they are slack and bristles
## where one of them grips, so what is wrong can be seen at the middle of the screen without reading a gauge.
func _paint_level(c: CanvasItem) -> void:
	var reach := GAUGE_OUT-GAUGE_WIDE*.5-42.0
	var lead_y := _level_y(_level[LEAD])
	var partner_y := _level_y(_level[PARTNER])
	var slack := (clampf(-_out[LEAD],0.0,1.0)+clampf(-_out[PARTNER],0.0,1.0))*.5
	var run := PackedVector2Array()
	for i in LEVEL_STEPS+1:
		var u := float(i)/float(LEVEL_STEPS)
		var grip := lerpf(clampf(_out[LEAD],0.0,1.0),clampf(_out[PARTNER],0.0,1.0),u)
		var bristle := (absf(fposmod(u*14.0,2.0)-1.0)-.5)*14.0*grip*minf(1.0,8.0*u*(1.0-u))
		run.append(Vector2(CUE_AT.x+lerpf(-reach,reach,u),lerpf(lead_y,partner_y,u)+slack*120.0*u*(1.0-u)+bristle))
	var tint := Kit.INK.lerp(Kit.MINT,_even)
	# The ring has the middle when it is there: the line then stops at its edge.
	var open := 1.0-_ring
	_paint_strand(c,run.slice(0,4),tint,1.0)
	_paint_strand(c,run.slice(3,LEVEL_STEPS-2),tint,open)
	_paint_strand(c,run.slice(LEVEL_STEPS-3),tint,1.0)
	if open<.02: return
	var middle := run[LEVEL_MIDDLE]
	c.draw_circle(middle,17.0,Color(Kit.NIGHT,.9*open))
	Kit.ring(c,middle,13.0,4.0,0.0,1.0,Color(Kit.INK,.22*open))
	Kit.ring(c,middle,13.0,5.0,0.0,_steady,Color(Kit.MINT,open))

func _paint_strand(c: CanvasItem, run: PackedVector2Array, tint: Color, seen: float) -> void:
	if run.size()<2 or seen<.02: return
	c.draw_polyline(run,Color(Kit.NIGHT,.60*seen),9.0,true)
	c.draw_polyline(run,Color(tint,seen),3.8,true)

func _paint_gauge(c: CanvasItem, s: int) -> void:
	var side := -1.0 if s==LEAD else 1.0
	var x := CUE_AT.x+side*GAUGE_OUT
	var half := GAUGE_WIDE*.5
	var slack := clampf(-_out[s],0.0,1.0)
	var grip := clampf(_out[s],0.0,1.0)
	var seat_tint: Color = Kit.SEAT_COLOR[s]
	Kit.panel(c,Rect2(x-half-10.0,GAUGE_FOOT-GAUGE_TALL-10.0,GAUGE_WIDE+20.0,GAUGE_TALL+20.0),Color(Kit.NIGHT,.76),Color(Kit.LINE,.8),12.0)
	var high := _level_y(_band[s].y)
	var low := _level_y(_band[s].x)
	c.draw_rect(Rect2(x-half-10.0,high,GAUGE_WIDE+20.0,low-high),Color(Kit.MINT,.20+.12*_steady))
	for i in 2:
		var y := high if i==0 else low
		c.draw_line(Vector2(x-half-16.0,y),Vector2(x+half+16.0,y),Color(Kit.MINT,.9),2.5,true)
	for i in SLATS:
		var share := (float(i)+.5)/float(SLATS)
		var lit := clampf((_level[s]-share)*float(SLATS)+.5,0.0,1.0)
		if lit<=0.0: break
		var over := clampf((share-_band[s].y)*float(SLATS)*.5,0.0,1.0)*grip
		var tint := seat_tint.lerp(Kit.AMBER,.6*slack).lerp(Kit.ROSE,over)
		_paint_slat(c,Vector2(x,_level_y(share)),half*lerpf(1.0,.30,slack),13.0*over,Color(tint,lit))
	var at := Vector2(x-side*(half+28.0),_level_y(_level[s]))
	_mark(c,at,s,9.0)
	# The arrows point the way back into the band.
	for i in 2:
		var off := Vector2(0,20.0+11.0*float(i))
		if slack>.05: _paint_chevron(c,at-off,-1.0,Color(Kit.AMBER,slack))
		if grip>.05: _paint_chevron(c,at+off,1.0,Color(Kit.ROSE,grip))
	if _played[s]: _paint_button(c,Vector2(x,GAUGE_FOOT+30.0),_button(s,"tension"),30.0)
	if _nudge[s]>.02:
		var words := "Firmer" if _nudge_firmer[s] else "Ease off"
		var out := half+34.0+Kit.width_of(words,22)*.5+14.0
		_plate(c,Vector2(x+side*out,at.y),words,22,Kit.AMBER if _nudge_firmer[s] else Kit.ROSE,_nudge[s])

## One rung of a gauge: a thread when slack, a bar when right, a thorn when gripped.
func _paint_slat(c: CanvasItem, at: Vector2, half: float, thorn: float, tint: Color) -> void:
	var rise := 2.9
	if thorn<1.0:
		c.draw_rect(Rect2(at.x-half,at.y-rise,half*2.0,rise*2.0),tint)
		return
	c.draw_colored_polygon(PackedVector2Array([at+Vector2(-half-thorn,0),at+Vector2(-half,-rise),at+Vector2(half,-rise),at+Vector2(half+thorn,0),at+Vector2(half,rise),at+Vector2(-half,rise)]),tint)

func _paint_chevron(c: CanvasItem, at: Vector2, way: float, tint: Color) -> void:
	c.draw_polyline(PackedVector2Array([at+Vector2(-9,-4.0*way),at+Vector2(0,5.0*way),at+Vector2(9,-4.0*way)]),tint,3.5,true)

# ── the cue ─────────────────────────────────────────────────────────────────

## A direction out from the ring's middle: `share` of a turn clockwise from the mark.
func _spoke(share: float) -> Vector2:
	return Vector2(sin(share*TAU),-cos(share*TAU))

func _paint_cue(c: Control) -> void:
	Kit.fit(c)
	_paint_caption(c)
	if _small>.02: _paint_finish(c)
	if _ring<.01: return
	c.draw_circle(CUE_AT,RING+24.0,Color(Kit.NIGHT,.68*_ring))
	Kit.ring(c,CUE_AT,RING,6.0,0.0,1.0,Color(Kit.INK,.18*_ring))
	if _landing:
		_paint_landing(c)
		return
	var edge := _window+CLEAR
	Kit.ring(c,CUE_AT,RING,24.0,-edge,edge,Color(Kit.MINT,.20*_ring))
	var back: Array[float] = [.5,.5]
	var glow := 1.0-.24*Kit.pulse(_clock,1.6)*_wait_in*flash_policy
	for s in 2:
		var side := -1.0 if s==LEAD else 1.0
		var out := _spoke(side*edge)
		c.draw_line(CUE_AT+out*(RING-14.0),CUE_AT+out*(RING+14.0),Color(Kit.MINT,.85*_ring),2.5,true)
		back[s] = clampf(CLEAR+_tip[s]+_tip_off[s],CLEAR,.5)
		var tint := Color(Kit.SEAT_COLOR[s],_ring*glow)
		if s==LEAD: Kit.ring(c,CUE_AT,RING,10.0,-.5,-back[s],tint)
		else: Kit.ring(c,CUE_AT,RING,10.0,back[s],.5,tint)
	var judged := _verdict_t<WORD_LASTS
	if _gap_in>.02:
		Kit.ring(c,CUE_AT,RING,4.0,-back[LEAD],back[PARTNER],Color(_grade_color(_verdict) if judged else Kit.AMBER,_gap_in*_ring))
	c.draw_colored_polygon(PackedVector2Array([CUE_AT+Vector2(0,-RING-15.0),CUE_AT+Vector2(-9,-RING-30.0),CUE_AT+Vector2(9,-RING-30.0)]),Color(Kit.GOLD,_ring))
	_mark(c,CUE_AT+Vector2(28,-RING-22.0),COACH,9.0*_counted*_ring)
	for s in 2:
		var side := -1.0 if s==LEAD else 1.0
		_paint_press(c,side*back[s],s,lerpf(8.0,13.0,_landed_in[s])*_ring)
		# The next pair is already coming: the last one's marks stay where they landed until its word is gone.
		if _moved_on: _paint_press(c,side*(CLEAR+_verdict_at[s]),s,11.0*_word_seen())
	_paint_middle(c)
	if judged and _verdict=="as one":
		var u := _verdict_t/WORD_LASTS
		c.draw_arc(CUE_AT,RING+17.0+16.0*u,0.0,TAU,64,Color(Kit.GOLD,.55*smoothstep(0.0,.2,u)*(1.0-u)*flash_policy),3.0,true)

func _paint_press(c: CanvasItem, share: float, s: int, radius: float) -> void:
	if radius<1.0: return
	var at := CUE_AT+_spoke(share)*RING
	c.draw_circle(at,radius+4.0,Color(Kit.NIGHT,.92*_ring))
	_mark(c,at,s,radius)

## The middle of the ring: which button, then how it went.
func _paint_middle(c: CanvasItem) -> void:
	var said := _word_seen()
	if said>.01:
		var px := _fitted(_verdict,38,146.0,true)
		_mid(c,CUE_AT+Vector2(0,float(px)*.34+7.0*(1.0-said)),_verdict,px,Color(_grade_color(_verdict),said),true)
	if _prompt>.08: _paint_prompts(c,CUE_AT-Vector2(0,8),46.0*_prompt,true)

## 0..1 over the half second a word has.
func _word_seen() -> float:
	if _verdict_t>=WORD_LASTS: return 0.0
	return smoothstep(0.0,.08,_verdict_t)*(1.0-smoothstep(WORD_LASTS-.14,WORD_LASTS,_verdict_t))

func _grade_color(grade: String) -> Color:
	match grade:
		"as one": return Kit.GOLD
		"together": return Kit.MINT
		"close": return Kit.AMBER
		"apart": return Kit.ROSE
	return Kit.MUTED

const PROMPT_GAP := 14.0

func _prompts_width(tall: float) -> float:
	var wide := 0.0
	for s in 2:
		var id := _button(s,"cue")
		if not _played[s] or id=="": continue
		wide += _glyph_width(id,tall)+(PROMPT_GAP if wide>0.0 else 0.0)
	return wide

## The cue's button for whoever is playing, the lead's on the left. A seat the event skates is asked nothing.
func _paint_prompts(c: CanvasItem, at: Vector2, tall: float, marked: bool) -> void:
	var x := at.x-_prompts_width(tall)*.5
	for s in 2:
		var id := _button(s,"cue")
		if not _played[s] or id=="": continue
		var wide := _glyph_width(id,tall)
		_paint_button(c,Vector2(x+wide*.5,at.y),id,tall,1.0 if _pressed[s] else 0.0)
		if marked: _mark(c,Vector2(x+wide*.5,at.y+tall*.5+15.0),s,6.5)
		x += wide+PROMPT_GAP

func _paint_caption(c: CanvasItem) -> void:
	var seen := _caption.seen
	if seen<.02: return
	var words := _caption.words
	var px := _fitted(words,26,420.0,true)
	var id := ""
	var tab := 0.0
	if JOB_BUTTON.has(words):
		id = _button(PARTNER,str(JOB_BUTTON[words]))
		tab = 34.0+_glyph_width(id,32.0)+12.0
	var wide := Kit.width_of(words,px,true)+tab
	var r := Rect2(CUE_AT.x-wide*.5-20.0,CUE_AT.y-CAPTION_RISE-22.0,wide+40.0,44.0)
	Kit.panel(c,r,Color(Kit.PANEL,.86*seen),Color(Kit.LINE,.7*seen),22.0)
	if tab>0.0:
		_mark(c,r.position+Vector2(28,22),PARTNER,8.0*seen)
		_paint_button(c,r.position+Vector2(20.0+34.0+_glyph_width(id,32.0)*.5,22),id,32.0*seen)
	Kit.text(c,r.position+Vector2(20.0+tab,22.0+float(px)*.36),words,px,Color(Kit.INK,seen),HORIZONTAL_ALIGNMENT_LEFT,-1.0,true)

## The way out of a hold, standing aside: small, in the caption's place, until somebody takes it.
func _paint_finish(c: CanvasItem) -> void:
	var buttons := _prompts_width(30.0)
	if buttons<=0.0: return
	var words := "Together to finish" if _played[LEAD] and _played[PARTNER] else "To finish"
	var wide := buttons+12.0+Kit.width_of(words,22)
	var r := Rect2(CUE_AT.x-wide*.5-18.0,CUE_AT.y-CAPTION_RISE-22.0,wide+36.0,44.0)
	Kit.panel(c,r,Color(Kit.PANEL,.80*_small),Color(Kit.LINE,.6*_small),22.0)
	_paint_prompts(c,r.position+Vector2(18.0+buttons*.5,22),30.0*_small,false)
	Kit.text(c,r.position+Vector2(30.0+buttons,30),words,22,Color(Kit.INK,.86*_small))

## A throw is landed by one of them: bend, and hold the edge until the ring has closed.
func _paint_landing(c: CanvasItem) -> void:
	Kit.ring(c,CUE_AT,RING,11.0,0.0,_land_share,Color(Kit.SEAT_COLOR[PARTNER],_ring))
	_paint_button(c,CUE_AT-Vector2(0,8),_button(PARTNER,"knee"),50.0*_ring)
	_mark(c,CUE_AT+Vector2(0,34),PARTNER,7.0*_ring)

# ── the one line ────────────────────────────────────────────────────────────

func _paint_say(c: Control) -> void:
	Kit.fit(c)
	var px := _fitted(_say.words,26,SAY_WIDE)
	var line := Kit.lines(_say.words,SAY_WIDE,px,1)
	if not line.is_empty(): _plate(c,SAY_AT,line[0],px,Kit.INK)

# ── drawing that the kit does not have ──────────────────────────────────────

func _mid(c: CanvasItem, at: Vector2, words: String, px: int, tint: Color, titled: bool = false) -> void:
	Kit.text(c,at-Vector2(Kit.width_of(words,px,titled)*.5,0),words,px,tint,HORIZONTAL_ALIGNMENT_LEFT,-1.0,titled)

func _mid_lines(c: CanvasItem, at: Vector2, words: String, wide: float, px: int, tint: Color, most: int) -> void:
	var y := at.y
	for line in Kit.lines(words,wide,px,most):
		_mid(c,Vector2(at.x,y),line,px,tint)
		y += float(px)*1.28

## The largest type, no larger than `px` and never under the sofa's least, at which the words fit.
func _fitted(words: String, px: int, wide: float, titled: bool = false) -> int:
	var full := Kit.width_of(words,px,titled)
	if full<=wide: return px
	return maxi(LEAST_TYPE,int(float(px)*wide/full))

## Words on a small dark plate, centred: the ice behind them is nearly white.
func _plate(c: CanvasItem, at: Vector2, words: String, px: int, tint: Color, seen: float = 1.0) -> void:
	var wide := Kit.width_of(words,px)+float(px)*1.3
	var tall := float(px)*1.62
	Kit.panel(c,Rect2(at.x-wide*.5,at.y-tall*.5,wide,tall),Color(Kit.PANEL,.84*seen),Color(Kit.LINE,.6*seen),tall*.5)
	_mid(c,at+Vector2(0,float(px)*.36),words,px,Color(tint,seen))

## A shade with no edge to it, for things that sit straight on the ice.
func _shade(c: CanvasItem, at: Vector2, reach: Vector2, dark: float) -> void:
	var colors := PackedColorArray([Color(Kit.NIGHT,dark),Color(Kit.NIGHT,0.0),Color(Kit.NIGHT,0.0)])
	var from := at+Vector2(reach.x,0)
	for i in 36:
		var angle := TAU*float(i+1)/36.0
		var to := at+Vector2(cos(angle)*reach.x,sin(angle)*reach.y)
		c.draw_polygon(PackedVector2Array([at,from,to]),colors)
		from = to

## The kit's seat mark, which has no size too small to draw and no way to fade: here it grows in instead.
func _mark(c: CanvasItem, at: Vector2, seat: int, radius: float) -> void:
	if radius>=1.0: Kit.seat_mark(c,at,seat,radius)

# ── the right button ────────────────────────────────────────────────────────

## What a seat presses for a job, named as its own pad names it; "" when it has nothing to press.
func _button(seat: int, job: String) -> String:
	var id := str(OWN_PAD.get(job,""))
	if shared:
		var halves: Dictionary = SHARED_LEAD if seat==LEAD else SHARED_PARTNER
		id = str(halves.get(job,id))
	match _maker(LEAD if shared else seat):
		"keys": return str(KEY_NAMES.get(id,""))
		"shapes": return str(SHAPE_NAMES.get(id,id))
		"swapped": return str(SWAPPED_NAMES.get(id,id))
	return id

func _maker(seat: int) -> String:
	if seat>=kinds.size() or kinds[seat]==null: return ""
	var kind := str(kinds[seat]).to_lower()
	if kind.contains("key"): return "keys"
	for mark in SHAPE_PADS:
		if kind.contains(mark): return "shapes"
	for mark in SWAPPED_PADS:
		if kind.contains(mark): return "swapped"
	return ""

## How wide the kit will draw a control: Kit.glyph's own sum, needed before it is drawn to centre a row.
func _glyph_width(id: String, tall: float) -> float:
	if id=="": return 0.0
	if Kit.FACE.has(id) or FACE_SHAPES.has(id) or DIRS.has(id) or id=="ls" or id=="rs" or id=="dpad": return tall
	return maxf(tall*1.3,Kit.width_of(str(Kit.WORDS.get(id,id.to_upper())),int(tall*.56))+tall*.6)

## The kit's glyph, or a face button that has a shape on it where the kit's have letters.
func _paint_button(c: CanvasItem, at: Vector2, id: String, tall: float, lit: float = 0.0) -> void:
	if id=="" or tall<4.0: return
	if not FACE_SHAPES.has(id):
		Kit.glyph(c,at,id,tall,lit)
		return
	var ink := Kit.NIGHT if lit>.5 else Kit.INK
	var radius := tall*.5
	var reach := radius*.42
	c.draw_circle(at,radius,Kit.GOLD if lit>.5 else Color(.08,.12,.17))
	c.draw_arc(at,radius-1.0,0.0,TAU,40,Kit.INK.lerp(Kit.GOLD,lit),2.2,true)
	match id:
		"cross":
			c.draw_line(at-Vector2(reach,reach),at+Vector2(reach,reach),ink,3.0,true)
			c.draw_line(at+Vector2(-reach,reach),at+Vector2(reach,-reach),ink,3.0,true)
		"circle":
			c.draw_arc(at,reach*1.15,0.0,TAU,28,ink,3.0,true)
		"square":
			c.draw_rect(Rect2(at-Vector2(reach,reach),Vector2(reach,reach)*2.0),ink,false,3.0)
		"triangle":
			c.draw_polyline(PackedVector2Array([at+Vector2(0,-reach*1.2),at+Vector2(reach*1.1,reach*.8),at+Vector2(-reach*1.1,reach*.8),at+Vector2(0,-reach*1.2)]),ink,3.0,true)

# ── reading JSON without trusting it ────────────────────────────────────────

func _dict(from: Dictionary, key: String) -> Dictionary:
	var v: Variant = from.get(key)
	if v is Dictionary: return v
	return {}

func _list(from: Dictionary, key: String) -> Array:
	var v: Variant = from.get(key)
	if v is Array: return v
	return []

func _row(from: Array, i: int) -> Dictionary:
	if i<0 or i>=from.size(): return {}
	var v: Variant = from[i]
	if v is Dictionary: return v
	return {}

func _num(from: Dictionary, key: String, otherwise: float = 0.0) -> float:
	var v: Variant = from.get(key)
	if v is float or v is int: return float(v)
	return otherwise

func _word(from: Dictionary, key: String) -> String:
	var v: Variant = from.get(key)
	if v==null: return ""
	return str(v)

func _yes(from: Dictionary, key: String) -> bool:
	var v: Variant = from.get(key)
	if v is bool: return v
	return false
