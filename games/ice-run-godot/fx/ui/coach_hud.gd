extends Control
# The coach on the glass during a run: what to do now, what the next jump still needs, what was just done.
# There is one thing to look at at a time, the cue above the breath meter. The rest sits at the edge of the
# eye, comes in once and goes. With nothing to say it draws nothing.
#
#   var coach: Control = preload("res://fx/ui/coach_hud.gd").new()
#   coach.drive(frame,delta)     # every frame: reads frame.pack and frame.boost, changes neither
#   coach.clear()                # a new run: whatever the first frame already holds is old news
#   coach.detail = .5            # 0 only the cue, 1 everything; between, the parts come on one by one
#   coach.quiet = true           # photo mode and replays: gone at once
#
# HOW IT DRAWS. Each part is a page: a plain child control with one painter below. A page redraws only when
# its own numbers move, and it fades by its node's opacity, which redraws nothing.
#
# FROM THE SOLVER: the cue and its urgency, the three momenta, the plan, the ladder, names and results.
# AUTHORED HERE: the pictures, where things sit, how long words stay, and how the takeoff ring is shared out
# between wait, knee and up.

const Kit = preload("res://fx/ui/ui_kit.gd")

# ── where things sit, in the kit's 1920 x 1080 ──────────────────────────────

const CUE_FOOT := Vector2(960,932)      # the cue grows up from here, so it never reaches the lean panel at 932
const CUE_LIFT := 88.0                  # foot to the middle of the picture
const CUE_DISC := 50.0
const CUE_TYPE := 28                    # 22 when the cue is smallest, still over the kit's 20
const CUE_WIDE := 200.0                 # words wider than this would touch the triple
const TRIPLE_AT := Vector2(772,866)
const TRIPLE_RADIUS := 48.0
const PLAN_AT := Vector2(960,712)       # middle of the code's baseline, clear of the cue at its largest
const CAPTION_AT := Vector2(56,796)     # baseline of a flourish's name; its second line ends above the score card at 876
const CAPTION_WIDE := 430.0             # a longer name is set smaller: the chain and the triple are on its right
const CARD_RIGHT := 1824.0
const CARD_FOOT := 958.0
const CARD_PAD := 20.0
const CARD_LEAST := 320.0
const CARD_MOST := 520.0

# ── when, in seconds ────────────────────────────────────────────────────────

const DROP := .08                       # an old cue leaving
const LAND := .24                       # a new one landing
const OVERSHOOT := 2.6                  # of an ease-out-back: from .7 of its size a sign passes full by 6%, once
const BURST := .38                      # the takeoff ring breaking open
const COME := .25
const STAY := 1.6
const GO := .40
const BRUSH := .38                      # the line under a flourish being drawn
const CARD_STAY := 3.2                  # a result has a sentence to read
const FIRST_STAY := 4.4
const NEXT_STAY := 4.6
const NEXT_AFTER := 12.0                # quiet for this long before a suggestion
const RESULT_WAITS := 1.2               # a result holds back this long for a landing still being held
const LINE_RESTS := 8.0                 # the same pose is not named again within this
const PACK_GRACE := .25                 # a frame without a pack is a gap, not an ending, for this long
const GONE := 99.0

# ── how much ────────────────────────────────────────────────────────────────

const CUE_SMALL := .80                  # the cue's size at no urgency and at full
const CUE_LARGE := 1.15
const CUE_DIM := .66                    # its strength at no urgency: under this it is lost on white ice
const WAIT_ENDS := .72                  # share of the takeoff ring filled by the end of the wait
const KNEE_ENDS := .94                  # and of the knee; up closes it and breaks it
const SINK := .16                       # how far the ring sinks into the knee, of its height
const RING_RADIUS := 44.0
const ENOUGH := .985                    # of what the jump asks: an eased 1 may never quite arrive
const ARC := .288                       # one momentum's share of its ring
const ARC_TOP := 1.2                    # the value at the end of an arc, so the tick at 1 has room past it
const TRIPLE_FROM := .25                # the detail at which each part comes on
const PLAN_FROM := .50
const CAPTION_FROM := .75
const CARD_FROM := 1.0
const FIRST_RUNG := 1                   # the number the solver gives the lowest rung
const LADDER_MOST := 12
const CHAIN_MOST := 7
const BRUSH_STEPS := 26

const TAKEOFF: Array[String] = ["wait","knee","up"]
const MOMENTUM: Array[String] = ["up","round","along"]      # clockwise from the top of the ring
# The fewest words that go with each picture.
const SAY := {
	"push":"Push","ease":"Ease off","left":"Left","right":"Right","deeper":"Deeper edge","softer":"Softer edge",
	"wait":"Wait","knee":"Knee","up":"Up","in":"Pull in","open":"Open","hold":"Hold it","room":"Find room",
}

# What a caption and a card can be.
const NOTHING := 0
const FLOURISH := 1
const POSE := 2
const RESULT := 1
const NEXT := 2

## A few words that come in, stay to be read, and go.
class Slip:
	var kind := 0
	var age := 0.0
	var stay := 0.0
	var on := 0.0
	var cut := false      # sent away early

	func begin(what: int, seconds: float) -> void:
		kind = what
		age = 0.0
		stay = seconds
		on = 0.0
		cut = false

	func end() -> void:
		kind = 0
		on = 0.0

	func run(dt: float, come: float, go: float, drop: float) -> void:
		if kind==0:
			return
		age += dt
		if cut:
			on = move_toward(on,0.0,dt/drop)
		else:
			on = clampf(minf(age/come,(come+stay+go-age)/go),0.0,1.0)
		if age>=come+stay+go or cut and on<=0.0:
			end()

class Caption extends Slip:
	var words := ""
	var under := ""
	var tall := 40
	var wide := 0.0
	var main := Color.WHITE
	var accent := Color.WHITE
	var brush := 6.0
	var wave := 3.0
	var chain := 0
	var caps: Array = []      # a pose's words cut into small capitals: [letters, size, x, dim]

class Card extends Slip:
	var code := ""
	var title := ""
	var clean := false
	var first := false
	var quality := 0.0
	var says := PackedStringArray()
	var wide := 0.0

var detail := 1.0
var quiet := false:
	set(value):
		if value==quiet:
			return
		quiet = value
		clear()

var plan_page: Control
var triple_page: Control
var caption_page: Control
var card_page: Control
var cue_page: Control

var primed := false
var pack_kept: Dictionary = {}
var pack_gap := 0.0
var idle := 0.0

var cue_asked := "none"      # what the solver is saying, before it has said it long enough
var asked_for := 0.0
var cue_code := "none"
var cue_say := ""
var cue_words := ""
var cue_now := 0.0
var cue_for := GONE
var old_code := "none"
var old_words := ""
var old_for := GONE
var disc_on := 0.0
var take_fill := 0.0
var take_dip := 0.0
var take_for := GONE         # since the ring broke

var triple_on := 0.0
var amount: Array[float] = [0.0,0.0,0.0]
var over: Array[float] = [0.0,0.0,0.0]
var enough: Array[bool] = [false,false,false]
var amount_drawn: Array[float] = [-1.0,-1.0,-1.0]
var over_drawn: Array[float] = [-1.0,-1.0,-1.0]

var plan_on := 0.0
var plan_code := ""
var plan_label := ""
var plan_wide := 0.0
var ladder := Vector4i.ZERO  # rung, of, clean, climb

var cap := Caption.new()
var cap_due := Caption.new()
var flourish_seen := -1
var line_held := ""
var line_told := ""
var line_rest := 0.0

var card := Card.new()
var card_due := Card.new()
var card_waits := 0.0
var next_told := ""
var seen_id := ""
var seen_say := ""
var seen_clean := false
var seen_quality := 0.0

var signs: Dictionary = {}
var icons: Array = []
var brush_points := PackedVector2Array()
var brush_colors := PackedColorArray()
var brush_order := PackedInt32Array()

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	build_signs()
	build_brush()
	plan_page = add_page(paint_plan)
	triple_page = add_page(paint_triple)
	caption_page = add_page(paint_caption)
	card_page = add_page(paint_card)
	cue_page = add_page(paint_cue)

func add_page(painter: Callable) -> Control:
	var page := Control.new()
	page.mouse_filter = Control.MOUSE_FILTER_IGNORE
	page.visible = false
	add_child(page)
	page.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	page.draw.connect(painter.bind(page))
	return page

func clear() -> void:
	primed = false
	pack_kept = {}
	pack_gap = 0.0
	idle = 0.0
	cue_asked = "none"
	cue_code = "none"
	old_code = "none"
	cue_say = ""
	cue_words = ""
	cue_now = 0.0
	cue_for = GONE
	old_for = GONE
	take_for = GONE
	take_fill = 0.0
	take_dip = 0.0
	disc_on = 0.0
	triple_on = 0.0
	plan_on = 0.0
	plan_code = ""
	plan_label = ""
	cap.end()
	cap_due.end()
	card.end()
	card_due.end()
	flourish_seen = -1
	line_held = ""
	line_told = ""
	line_rest = 0.0
	next_told = ""
	if cue_page!=null:
		for page: Control in [plan_page,triple_page,caption_page,card_page,cue_page]:
			fade(page,0.0)

# ── each frame ──────────────────────────────────────────────────────────────

func drive(frame: Dictionary, dt: float) -> void:
	if quiet or cue_page==null:
		return
	var span := clampf(dt,0.0,.1)
	var pack := keep_pack(frame,span)
	if not primed and not pack.is_empty():
		primed = true
		take_as_read(pack)
	var route := dict_in(pack,"route")
	var phase := word(route,"phase","none")
	var busy := phase=="entry" or phase=="load" or phase=="air" or phase=="land"
	var mood := word(dict_in(dict_in(frame,"boost"),"breath"),"mood","glide")
	idle = 0.0 if busy else idle+span
	drive_cue(dict_in(route,"cue"),span)
	drive_triple(dict_in(route,"momentum"),phase,span)
	drive_plan(route,phase,span)
	drive_caption(dict_in(pack,"embellish"),dict_in(pack,"line"),busy,span)
	drive_card(dict_in(pack,"ledger"),mood=="glide",busy,span)

## The pack of this frame, or the last one while a gap is short, so a late one does not blink the cue away.
func keep_pack(frame: Dictionary, dt: float) -> Dictionary:
	var pack := dict_in(frame,"pack")
	if not pack.is_empty():
		pack_kept = pack
		pack_gap = 0.0
		return pack
	pack_gap += dt
	if pack_gap>PACK_GRACE:
		pack_kept = {}
	return pack_kept

## The first frame of a run may still hold the last run's flourish and result.
func take_as_read(pack: Dictionary) -> void:
	flourish_seen = int(num(dict_in(dict_in(pack,"embellish"),"flourish"),"id",-1.0))
	remember(dict_in(dict_in(pack,"ledger"),"last"))

func drive_cue(cue: Dictionary, dt: float) -> void:
	var code := word(cue,"code","none")
	var now := clampf(num(cue,"now"),0.0,1.0)
	if code==cue_asked:
		asked_for += dt
	else:
		cue_asked = code
		asked_for = 0.0
	if code!=cue_code and asked_for>=patience(code):
		change_cue(code,now)
	# Asked before the clocks move, so the frame that ends a movement is drawn too.
	var moving := cue_for<LAND or old_for<DROP or take_for<BURST
	var before := Vector4(cue_now,take_fill,take_dip,disc_on)
	cue_for += dt
	old_for += dt
	take_for += dt
	disc_on = move_toward(disc_on,0.0 if cue_code=="none" else 1.0,dt/DROP)
	if code==cue_code and code!="none":
		cue_now = settle(cue_now,now,18.0 if TAKEOFF.has(code) else 9.0,dt)
		var say := word(cue,"say")
		if say!=cue_say or cue_words.is_empty():
			cue_say = say
			cue_words = words_for(code,say)
			moving = true
	drive_takeoff(now,dt)
	cue_page.visible = disc_on>0.0 or old_for<DROP or take_for<BURST
	if moving or before!=Vector4(cue_now,take_fill,take_dip,disc_on):
		cue_page.queue_redraw()

## A correction has to be meant before it is shown. What is timed is shown at once.
static func patience(code: String) -> float:
	match code:
		"none": return .12
		"wait","knee","up","in","open","hold": return 0.0
	return .07

func change_cue(code: String, now: float) -> void:
	if cue_code=="none":
		cue_now = now
	if TAKEOFF.has(code) and not TAKEOFF.has(cue_code):
		take_fill = 0.0 if code=="wait" else WAIT_ENDS
		take_dip = 0.0
		take_for = GONE
	if code=="up":
		take_for = 0.0
	old_code = cue_code
	old_words = cue_words
	old_for = 0.0
	cue_code = code
	cue_words = ""
	cue_for = 0.0

## One ring for the whole takeoff: it fills through the wait, sinks with the knee and is let go by up.
func drive_takeoff(now: float, dt: float) -> void:
	match cue_code:
		"wait":
			var to := lerpf(.03,WAIT_ENDS,now)
			# Slipping back a little would read as a mistake. A long way back means it was called off.
			if to>take_fill or take_fill-to>.15:
				take_fill = settle(take_fill,to,28.0,dt)
			take_dip = settle(take_dip,0.0,14.0,dt)
		"knee":
			take_fill = settle(take_fill,maxf(take_fill,lerpf(WAIT_ENDS,KNEE_ENDS,now)),28.0,dt)
			take_dip = settle(take_dip,1.0,20.0,dt)
		"up":
			take_fill = 1.0
			take_dip = settle(take_dip,-.35 if take_for<.10 else 0.0,30.0,dt)
		_:
			take_dip = settle(take_dip,0.0,14.0,dt)

func drive_triple(momentum: Dictionary, phase: String, dt: float) -> void:
	var before_takeoff := phase=="build" or phase=="set" or phase=="entry" or phase=="load"
	var live := detail>=TRIPLE_FROM and before_takeoff and not momentum.is_empty()
	if live:
		for i in 3:
			var value := clampf(num(momentum,MOMENTUM[i]),0.0,ARC_TOP)
			# Shown from nothing it starts where it is: a needle sweeping up from zero is only movement.
			amount[i] = value if triple_on<=0.0 else settle(amount[i],value,10.0,dt)
			if value>=ENOUGH:
				enough[i] = true
			elif value<ENOUGH-.06:
				enough[i] = false
	var to := 0.0
	if live:
		to = .62 if TAKEOFF.has(cue_code) else 1.0      # the takeoff ring has the eye
	triple_on = settle(triple_on,to,9.0,dt)
	var changed := false
	for i in 3:
		over[i] = settle(over[i],1.0 if enough[i] else 0.0,12.0,dt)
		if absf(amount[i]-amount_drawn[i])>.005 or absf(over[i]-over_drawn[i])>.01:
			changed = true
	fade(triple_page,triple_on)
	if changed and triple_on>0.0:
		for i in 3:
			amount_drawn[i] = amount[i]
			over_drawn[i] = over[i]
		triple_page.queue_redraw()

func drive_plan(route: Dictionary, phase: String, dt: float) -> void:
	var code := word(route,"code")
	var label := word(route,"label")
	var live := detail>=PLAN_FROM and (phase=="build" or phase=="set") and not code.is_empty()
	if live and plan_on<=0.0 and (code!=plan_code or label!=plan_label):
		plan_code = code
		plan_label = label
		plan_wide = maxf(Kit.width_of(code,46,true),Kit.width_of(label,22))
		plan_page.queue_redraw()
	var same := code==plan_code and label==plan_label
	if live and same:
		var steps := dict_in(route,"ladder")
		var rungs := Vector4i(int(num(steps,"rung")),int(num(steps,"of")),int(num(steps,"clean")),int(num(steps,"climb")))
		if rungs!=ladder:
			ladder = rungs
			plan_page.queue_redraw()
		plan_on = move_toward(plan_on,1.0,dt/COME)
	else:
		# Through the entry it goes slowly. A new plan, or the knee, takes it away at once.
		plan_on = move_toward(plan_on,0.0,dt/(.6 if phase=="entry" else DROP))
	fade(plan_page,smooth(plan_on))

func drive_caption(showy: Dictionary, line: Dictionary, busy: bool, dt: float) -> void:
	var wanted := detail>=CAPTION_FROM
	var flourish := dict_in(showy,"flourish")
	var chain := int(num(showy,"chain"))
	var id := int(num(flourish,"id",-1.0))
	if id>=0 and id!=flourish_seen and num(flourish,"on",1.0)>0.0:
		flourish_seen = id
		idle = 0.0
		if wanted:
			write_flourish(cap_due,flourish,dict_in(showy,"character"),chain)
	line_rest = maxf(0.0,line_rest-dt)
	var pose := word(line,"id",word(line,"name"))
	if num(line,"arrived")<.95:
		line_held = ""
	elif pose!=line_held and not busy and cap.kind==NOTHING and cap_due.kind==NOTHING:
		line_held = pose
		if wanted and (pose!=line_told or line_rest<=0.0):
			line_told = pose
			line_rest = LINE_RESTS
			write_pose(cap_due,line)
	# One place, one caption: the old one is sent off before the new one starts.
	if cap_due.kind!=NOTHING:
		if cap.kind==NOTHING:
			var spare := cap
			cap = cap_due
			cap_due = spare
			caption_page.queue_redraw()
		else:
			cap.cut = true
	if not wanted:
		cap.cut = true
	if cap.kind==FLOURISH and (cap.age<BRUSH or chain>cap.chain):
		cap.chain = maxi(cap.chain,chain)
		caption_page.queue_redraw()
	cap.run(dt,COME,GO,DROP)
	fade(caption_page,smooth(cap.on))

func drive_card(ledger: Dictionary, gliding: bool, busy: bool, dt: float) -> void:
	var wanted := detail>=CARD_FROM
	var last := dict_in(ledger,"last")
	if not last.is_empty() and is_news(last):
		remember(last)
		idle = 0.0
		if wanted:
			write_result(card_due,last)
			card_waits = 0.0
	var calm := not busy and cap.kind==NOTHING and (cue_code=="none" or cue_now<.35)
	var next := dict_in(ledger,"next")
	if wanted and gliding and calm and idle>=NEXT_AFTER and not next.is_empty() and card.kind==NOTHING and card_due.kind==NOTHING:
		var id := word(next,"id",word(next,"code"))
		if id!=next_told:
			next_told = id
			write_next(card_due,next)
			card_waits = RESULT_WAITS
	if card_due.kind!=NOTHING:
		card_waits += dt
		if card.kind!=NOTHING:
			card.cut = true
		elif not busy or card_waits>=RESULT_WAITS:
			var spare := card
			card = card_due
			card_due = spare
			card_page.queue_redraw()
	if card.kind==NEXT and not calm and not card.cut:
		# A suggestion gives way to anything that is happening, and gets its turn again if it was not read.
		card.cut = true
		if card.age<1.5:
			next_told = ""
			idle = 0.0
	if not wanted:
		card.cut = true
	card.run(dt,COME,GO,DROP)
	fade(card_page,smooth(card.on))

# ── what the slips say ──────────────────────────────────────────────────────

func write_flourish(into: Caption, flourish: Dictionary, who: Dictionary, chain: int) -> void:
	var words := word(flourish,"name")
	if words.is_empty():
		return
	var palette := dict_in(who,"palette")
	var trail := dict_in(who,"trail")
	into.begin(FLOURISH,STAY)
	into.words = words
	into.under = one_line(word(who,"title",word(who,"name")),CAPTION_WIDE+120.0,22)
	into.tall = 40
	into.wide = Kit.width_of(words,40,true)
	if into.wide>CAPTION_WIDE:
		into.tall = maxi(24,int(40.0*CAPTION_WIDE/into.wide))
		into.wide = Kit.width_of(words,into.tall,true)
	into.main = legible(Color.from_string(word(palette,"main"),Kit.INK))
	into.accent = legible(Color.from_string(word(palette,"accent"),into.main))
	into.brush = lerpf(4.0,14.0,clampf(num(trail,"width",.4),0.0,1.0))
	into.wave = lerpf(0.0,7.0,clampf(num(trail,"wave",.4),0.0,1.0))
	into.chain = chain

func write_pose(into: Caption, line: Dictionary) -> void:
	var words := word(line,"name")
	if words.is_empty():
		return
	var era := word(line,"era")
	if era.is_empty() and num(line,"own")>.5:
		era = "your own"
	into.begin(POSE,STAY)
	into.words = words
	into.under = era
	into.caps = []
	var x := cut_caps(into.caps,words,30,0.0,false)
	if not era.is_empty():
		cut_caps(into.caps,era,30,x+22.0,true)

func write_result(into: Card, last: Dictionary) -> void:
	into.clean = num(last,"clean")>.5
	into.first = into.clean and num(last,"first")>.5
	into.begin(RESULT,FIRST_STAY if into.first else CARD_STAY)
	into.code = word(last,"code")
	into.title = word(last,"name")
	into.quality = clampf(num(last,"quality"),0.0,1.0)
	var row := 38.0+Kit.width_of(into.code,32,true)+(94.0 if into.first else 0.0)
	measure(into,maxf(row,Kit.width_of(into.title,22)),word(last,"say"))

func write_next(into: Card, next: Dictionary) -> void:
	into.begin(NEXT,NEXT_STAY)
	into.code = word(next,"code")
	into.title = word(next,"name")
	var row := 58.0+Kit.width_of(into.code,24,true)+14.0+Kit.width_of(into.title,22)
	measure(into,row,word(next,"why"))

## As wide as its longest line. A long sentence takes a second line, not a wider card.
func measure(into: Card, row: float, sentence: String) -> void:
	var said := Kit.width_of(sentence,20)
	var need := said+2.0 if said<=320.0 else said*.5+60.0
	into.wide = clampf(maxf(row,need)+CARD_PAD*2.0,CARD_LEAST,CARD_MOST)
	into.says = Kit.lines(sentence,into.wide-CARD_PAD*2.0,20,2)

## Its id may be the element's, so a second try at the same one is told apart by how it went.
func is_news(last: Dictionary) -> bool:
	return word(last,"id")!=seen_id or word(last,"say")!=seen_say or (num(last,"clean")>.5)!=seen_clean or absf(num(last,"quality")-seen_quality)>.0001

func remember(last: Dictionary) -> void:
	seen_id = word(last,"id")
	seen_say = word(last,"say")
	seen_clean = num(last,"clean")>.5
	seen_quality = num(last,"quality")

## Three words at the most. The solver's own when they are that short, the picture's when they are not.
static func words_for(code: String, say: String) -> String:
	var said := say.strip_edges().trim_suffix(".").split(" ",false)
	var short := " ".join(said)
	if said.size()>=1 and said.size()<=3 and Kit.width_of(short,CUE_TYPE)<=CUE_WIDE:
		return short
	return str(SAY.get(code,said[0] if said.size()>0 else ""))

static func one_line(words: String, width: float, tall: int) -> String:
	var cut := Kit.lines(words,width,tall,1)
	return cut[0] if cut.size()>0 else ""

# ── the pages ───────────────────────────────────────────────────────────────

func paint_cue(c: Control) -> void:
	var grow := lerpf(CUE_SMALL,CUE_LARGE,cue_now)
	var middle := CUE_FOOT-Vector2(0,CUE_LIFT-CUE_DISC*SINK*take_dip)*grow
	# Urgency goes into the colour's strength, not into see-through: strokes that cross would show their joins.
	var warm := Kit.INK.lerp(Kit.AMBER if cue_code=="room" else Kit.GOLD,smoothstep(.5,1.0,cue_now))
	var tint := Kit.NIGHT.lerp(warm,lerpf(CUE_DIM,1.0,cue_now))
	lay(c,middle,grow,take_dip)
	c.draw_circle(Vector2.ZERO,CUE_DISC,Color(Kit.NIGHT,.74*disc_on),true,-1.0,true)
	c.draw_arc(Vector2.ZERO,CUE_DISC,0.0,TAU,64,Color(tint,.34*disc_on),1.6,true)
	if old_for<DROP and old_code!="none":
		var left := 1.0-old_for/DROP
		if TAKEOFF.has(old_code) and old_code!="up" and not TAKEOFF.has(cue_code):
			draw_takeoff(c,Color(tint,left))
		lay(c,middle+Vector2(0,16.0*(1.0-left))*grow,grow*lerpf(.9,1.0,left),take_dip)
		draw_sign(c,old_code,Color(tint,left))
		draw_cue_words(c,old_words,grow,Color(tint,left))
	if take_for<BURST:
		lay(c,middle,grow)
		draw_burst(c,tint)
	if cue_code=="none":
		return
	var seen := clampf(cue_for/.05,0.0,1.0)
	if TAKEOFF.has(cue_code) and cue_code!="up":
		lay(c,middle,grow,take_dip)
		draw_takeoff(c,tint)
	var rise := 10.0*smooth(take_for/BURST) if cue_code=="up" else 0.0
	lay(c,middle-Vector2(0,rise)*grow,grow*lerpf(.7,1.0,land(cue_for/LAND)),take_dip)
	draw_sign(c,cue_code,Color(tint,seen))
	draw_cue_words(c,cue_words,grow,Color(tint,seen))

func draw_cue_words(c: Control, words: String, grow: float, color: Color) -> void:
	lay(c,CUE_FOOT,grow)
	edged(c,Vector2(-Kit.width_of(words,CUE_TYPE)*.5,-9.0),words,CUE_TYPE,color)

func draw_takeoff(c: Control, color: Color) -> void:
	Kit.ring(c,Vector2.ZERO,RING_RADIUS,8.0,0.0,1.0,Color(Kit.LINE,.8*color.a))
	Kit.ring(c,Vector2.ZERO,RING_RADIUS,8.0,0.0,take_fill,color)
	# A mark where the knee comes, so it can be seen coming.
	var way := Vector2.UP.rotated(WAIT_ENDS*TAU)
	c.draw_line(way*(RING_RADIUS-8.0),way*(RING_RADIUS+6.0),Color(Kit.INK,color.a),3.0,true)

## The ring opens at the top and the jump goes out through it.
func draw_burst(c: Control, color: Color) -> void:
	var u := clampf(take_for/BURST,0.0,1.0)
	var out := 1.0-(1.0-u)*(1.0-u)
	var gap := .03+.21*out
	var wide := lerpf(8.0,2.5,u)
	Kit.ring(c,Vector2.ZERO,RING_RADIUS*(1.0+.34*out),wide+3.0,gap,1.0-gap,Color(Kit.NIGHT,.6*(1.0-u)))
	Kit.ring(c,Vector2.ZERO,RING_RADIUS*(1.0+.34*out),wide,gap,1.0-gap,Color(color,1.0-u))
	for i in 5:
		var way := Vector2.UP.rotated((float(i)-2.0)*.40)
		trace(c,way*lerpf(48.0,74.0,out),way*lerpf(56.0,98.0,out),Color(color,1.0-u),lerpf(5.0,2.0,u))

func paint_triple(c: Control) -> void:
	Kit.fit(c)
	c.draw_circle(TRIPLE_AT,TRIPLE_RADIUS+14.0,Color(Kit.NIGHT,.66),true,-1.0,true)
	for i in 3:
		var from := float(i)/3.0-ARC*.5
		var mark := from+ARC/ARC_TOP
		var color := Color(Kit.ICE,.85).lerp(Kit.MINT.lightened(.35),over[i])
		Kit.ring(c,TRIPLE_AT,TRIPLE_RADIUS,7.0,from,from+ARC,Kit.LINE)
		Kit.ring(c,TRIPLE_AT,TRIPLE_RADIUS,7.0,from,from+ARC*clampf(amount[i]/ARC_TOP,0.0,1.0),color)
		Kit.ring(c,TRIPLE_AT,TRIPLE_RADIUS+9.0,2.6,from,from+(mark-from)*over[i],color)
		var way := Vector2.UP.rotated(mark*TAU)
		c.draw_line(TRIPLE_AT+way*(TRIPLE_RADIUS-8.0),TRIPLE_AT+way*(TRIPLE_RADIUS+7.0),Kit.INK,3.0,true)
		lay(c,TRIPLE_AT+Vector2.UP.rotated(float(i)/3.0*TAU)*25.0)
		draw_parts(c,icons[i],Kit.MUTED.lerp(Kit.INK,over[i]))
		Kit.fit(c)

func paint_plan(c: Control) -> void:
	Kit.fit(c)
	edged(c,PLAN_AT-Vector2(Kit.width_of(plan_code,46,true)*.5,0),plan_code,46,Kit.INK,true)
	edged(c,PLAN_AT+Vector2(-Kit.width_of(plan_label,22)*.5,33),plan_label,22,Kit.INK)
	draw_ladder(c,PLAN_AT+Vector2(plan_wide*.5+32.0,32.0))

## Rungs from the bottom up: those climbed, the one being stood on, those still over it. The pips beside the
## lit rung are the clean ones it takes to leave it.
func draw_ladder(c: Control, foot: Vector2) -> void:
	if ladder.y<=0:
		return
	var here := clampi(ladder.x-FIRST_RUNG,0,ladder.y-1)
	var count := mini(ladder.y,LADDER_MOST)
	var lowest := clampi(here-int(count*.5),0,ladder.y-count)
	var gap := clampf(62.0/float(maxi(1,count-1)),5.6,13.0)
	for i in count:
		var y := foot.y-gap*float(i)
		if lowest+i==here:
			trace(c,Vector2(foot.x-5.0,y),Vector2(foot.x+27.0,y),Kit.GOLD,5.0)
			for pip in mini(ladder.w,8):
				draw_pip(c,Vector2(foot.x+44.0+16.0*float(pip),y),pip<ladder.z)
		else:
			trace(c,Vector2(foot.x,y),Vector2(foot.x+22.0,y),Color(Kit.INK,.85 if lowest+i<here else .38),2.4)

func draw_pip(c: Control, at: Vector2, full: bool) -> void:
	c.draw_circle(at,6.8,Color(Kit.NIGHT,.7),true,-1.0,true)
	if full:
		c.draw_circle(at,5.0,Kit.GOLD,true,-1.0,true)
	else:
		c.draw_arc(at,4.2,0.0,TAU,20,Kit.INK,1.6,true)

func paint_caption(c: Control) -> void:
	Kit.fit(c)
	if cap.kind==FLOURISH:
		edged(c,CAPTION_AT,cap.words,cap.tall,cap.main,true)
		draw_brush(c,CAPTION_AT+Vector2(-2,18),clampf(cap.wide,130.0,CAPTION_WIDE),smooth(cap.age/BRUSH))
		edged(c,CAPTION_AT+Vector2(0,52),cap.under,22,Kit.INK)
		draw_chain(c,CAPTION_AT+Vector2(cap.wide+30.0,-float(cap.tall)*.34))
	elif cap.kind==POSE:
		draw_caps(c,CAPTION_AT+Vector2(0,16),cap.caps)

## A stroke that lands with weight, runs, and lifts off to a hair, in the character's own width and wave.
func draw_brush(c: Control, from: Vector2, length: float, drawn: float) -> void:
	if drawn<=.01:
		return
	for coat in 2:      # a dark one first, so the stroke holds on white ice
		for i in BRUSH_STEPS:
			var u := drawn*float(i)/float(BRUSH_STEPS-1)
			var press := smoothstep(0.0,.08,u)*(1.0-.9*smoothstep(.35,1.0,u))
			var half := maxf(.7,cap.brush*.5*press)+(2.0 if coat==0 else 0.0)
			var at := from+Vector2(length*u,sin(u*TAU*1.15+.5)*cap.wave*(.3+.7*u))
			var color := Color(Kit.NIGHT,.62) if coat==0 else cap.main.lerp(cap.accent,u)
			var k := i*4
			brush_points[k] = at-Vector2(0,half+1.4)
			brush_points[k+1] = at-Vector2(0,half)
			brush_points[k+2] = at+Vector2(0,half)
			brush_points[k+3] = at+Vector2(0,half+1.4)
			brush_colors[k] = Color(color,0.0)
			brush_colors[k+1] = color
			brush_colors[k+2] = color
			brush_colors[k+3] = Color(color,0.0)
		RenderingServer.canvas_item_add_triangle_array(c.get_canvas_item(),brush_order,brush_points,brush_colors)

func draw_chain(c: Control, at: Vector2) -> void:
	if cap.chain<2:
		return
	var count := mini(cap.chain,CHAIN_MOST)
	for i in count:
		var newest := i==count-1
		var p := at+Vector2(17.0*float(i),0)
		draw_diamond(c,p,10.5 if newest else 8.0,Color(Kit.NIGHT,.7))
		draw_diamond(c,p,8.0 if newest else 5.5,cap.accent if newest else cap.main)
	if cap.chain>CHAIN_MOST:
		edged(c,at+Vector2(17.0*float(count),8.0),"x%d" % cap.chain,22,Kit.INK)

func draw_diamond(c: Control, at: Vector2, r: float, color: Color) -> void:
	c.draw_colored_polygon(PackedVector2Array([at+Vector2(0,-r),at+Vector2(r,0),at+Vector2(0,r),at+Vector2(-r,0)]),color)

func paint_card(c: Control) -> void:
	Kit.fit(c)
	if card.kind==RESULT:
		paint_result(c)
	elif card.kind==NEXT:
		paint_next(c)

func paint_result(c: Control) -> void:
	var tall := 88.0+24.0*float(card.says.size())
	var r := Rect2(CARD_RIGHT-card.wide,CARD_FOOT-tall,card.wide,tall)
	var at := r.position+Vector2(CARD_PAD,0)
	var inner := card.wide-CARD_PAD*2.0
	Kit.panel(c,r,Kit.PANEL,Kit.GOLD if card.first else Kit.LINE)
	if card.first:
		Kit.focus(c,r.grow(-2.0),Kit.GOLD,1.0)
		Kit.text(c,at+Vector2(0,35),"First",24,Kit.GOLD,HORIZONTAL_ALIGNMENT_RIGHT,inner,true)
	draw_mark(c,at+Vector2(13,25),card.clean)
	Kit.text(c,at+Vector2(38,36),card.code,32,Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,-1,true)
	Kit.text(c,at+Vector2(0,62),card.title,22,Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,inner)
	Kit.bar(c,Rect2(at+Vector2(0,71),Vector2(inner,7)),card.quality,Kit.MINT if card.clean else Kit.MUTED)
	draw_says(c,at+Vector2(0,100))

func paint_next(c: Control) -> void:
	var tall := 50.0+24.0*float(card.says.size())
	var r := Rect2(CARD_RIGHT-card.wide,CARD_FOOT-tall,card.wide,tall)
	var at := r.position+Vector2(CARD_PAD,0)
	Kit.panel(c,r,Kit.PANEL_SOFT,Color(Kit.LINE,.6))
	Kit.text(c,at+Vector2(0,33),"Next",20,Kit.MUTED)
	Kit.text(c,at+Vector2(58,33),card.code,24,Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,-1,true)
	var x := 72.0+Kit.width_of(card.code,24,true)
	Kit.text(c,at+Vector2(x,33),card.title,22,Kit.INK,HORIZONTAL_ALIGNMENT_LEFT,card.wide-CARD_PAD*2.0-x)
	draw_says(c,at+Vector2(0,62))

func draw_says(c: Control, at: Vector2) -> void:
	for i in card.says.size():
		Kit.text(c,at+Vector2(0,24.0*float(i)),card.says[i],20,Kit.MUTED)

## Clean is a full disc with a tick in it, a miss an open circle: told apart by shape before colour.
func draw_mark(c: Control, at: Vector2, clean: bool) -> void:
	if clean:
		c.draw_circle(at,13.0,Kit.MINT,true,-1.0,true)
		c.draw_polyline(PackedVector2Array([at+Vector2(-6.5,.5),at+Vector2(-1.5,5.5),at+Vector2(7,-5)]),Kit.NIGHT,3.6,true)
	else:
		c.draw_arc(at,11.0,0.0,TAU,32,Kit.AMBER,3.4,true)

# ── the pictures ────────────────────────────────────────────────────────────

func draw_sign(c: Control, code: String, color: Color) -> void:
	var parts: Array = signs.get(code,signs["wait"])
	draw_parts(c,parts,color)

## Each part is a line [width, points] with round ends, or a solid [0, points, the same closed].
func draw_parts(c: Control, parts: Array, color: Color) -> void:
	for part: Array in parts:
		var wide: float = part[0]
		var points: PackedVector2Array = part[1]
		if wide>0.0:
			c.draw_polyline(points,color,wide,true)
			c.draw_circle(points[0],wide*.5,color,true,-1.0,true)
			c.draw_circle(points[points.size()-1],wide*.5,color,true,-1.0,true)
		else:
			var outline: PackedVector2Array = part[2]
			c.draw_colored_polygon(points,color)
			c.draw_polyline(outline,color,1.6,true)

## Drawn about their own middle, within 44 units, 36 for the three inside the takeoff ring.
func build_signs() -> void:
	var bend := arrow([Vector2(-14,32)]+oval(Vector2(10,8),Vector2(24,24),PI,PI*1.5,9),Vector2(37,-16),8.0,18.0)
	var closing := arrow([Vector2(-42,0)],Vector2(-7,0),7.0,16.0)
	var opening := arrow(curve(Vector2(-5,30),Vector2(-7,-6),Vector2(-24,-15),9),Vector2(-40,-23),7.0,16.0)
	signs = {
		# Two chevrons lying on the ice and going away; one of them stopped by a bar.
		"push":[stroke(8.0,[Vector2(-34,28),Vector2(0,4),Vector2(34,28)]),stroke(7.0,[Vector2(-25,-3),Vector2(0,-22),Vector2(25,-3)])],
		"ease":[stroke(8.0,[Vector2(-31,27),Vector2(0,4),Vector2(31,27)]),stroke(8.0,[Vector2(-28,-18),Vector2(28,-18)])],
		"right":bend,
		"left":mirrored(bend),
		# The same blade and the same ice: leaning into a notch, or standing in a shallow one.
		"deeper":[stroke(4.5,[Vector2(-41,10),Vector2(-13,10),Vector2(-1,30),Vector2(15,10),Vector2(41,10)]),solid([Vector2(23,-29),Vector2(36,-20),Vector2(-1,27)]),stroke(6.0,[Vector2(-34,-18),Vector2(-23,-7),Vector2(-12,-18)])],
		"softer":[stroke(4.5,curve(Vector2(-41,20),Vector2(0,30),Vector2(41,20),10)),solid([Vector2(3,-34),Vector2(18,-32),Vector2(5,21)]),stroke(6.0,[Vector2(-34,1),Vector2(-23,-10),Vector2(-12,1)])],
		"wait":[solid(oval(Vector2.ZERO,Vector2(9,9),0.0,TAU*.95,19))],
		"knee":[stroke(8.0,[Vector2(-8,-26),Vector2(15,-4),Vector2(-5,14),Vector2(9,15)]),stroke(4.0,[Vector2(-13,25),Vector2(17,25)])],
		"up":arrow([Vector2(0,24)],Vector2(0,-35),8.0,22.0)+[stroke(5.0,[Vector2(-15,23),Vector2(-21,8)]),stroke(5.0,[Vector2(15,23),Vector2(21,8)])],
		"in":closing+mirrored(closing)+[stroke(4.0,[Vector2(0,-34),Vector2(0,34)])],
		"open":opening+mirrored(opening),
		"hold":[stroke(6.0,oval(Vector2(0,8),Vector2(32,33),PI,TAU,18)),stroke(8.0,[Vector2(-35,26),Vector2(35,26)])],
		# The boards are ahead, so the arrow comes back: to one side it would read as a turn.
		"room":arrow([Vector2(0,-5)],Vector2(0,35),8.0,18.0)+[stroke(8.0,[Vector2(-32,-19),Vector2(32,-19)]),stroke(4.0,[Vector2(-24,-28),Vector2(-16,-37)]),stroke(4.0,[Vector2(-4,-28),Vector2(4,-37)]),stroke(4.0,[Vector2(16,-28),Vector2(24,-37)])],
	}
	# The three momenta, in the order of MOMENTUM: off the ice, round the edge, along the ice.
	icons = [
		arrow([Vector2(0,6)],Vector2(0,-13),3.4,10.0)+[stroke(3.4,[Vector2(-9,12),Vector2(9,12)])],
		arrow(oval(Vector2.ZERO,Vector2(9.5,9.5),-PI*.35,PI*1.12,16),Vector2(-4.8,-13.7),3.4,8.5),
		arrow([Vector2(-12,0)],Vector2(13,0),3.4,10.0),
	]

static func stroke(wide: float, points: Array) -> Array:
	return [wide,PackedVector2Array(points)]

static func solid(points: Array) -> Array:
	return [0.0,PackedVector2Array(points),PackedVector2Array(points+[points[0]])]

## A path that ends in a solid head at `tip`.
static func arrow(path: Array, tip: Vector2, wide: float, reach: float) -> Array:
	var tail: Vector2 = path[path.size()-1]
	var way := (tip-tail).normalized()
	var base := tip-way*reach
	var side := way.orthogonal()*reach*.74
	return [stroke(wide,path+[base]),solid([tip,base+side,base-side])]

static func oval(at: Vector2, reach: Vector2, from: float, to: float, count: int) -> Array:
	var out: Array = []
	for i in count+1:
		var a := lerpf(from,to,float(i)/float(count))
		out.append(at+Vector2(cos(a)*reach.x,sin(a)*reach.y))
	return out

static func curve(from: Vector2, by: Vector2, to: Vector2, count: int) -> Array:
	var out: Array = []
	for i in count+1:
		var u := float(i)/float(count)
		out.append(from.lerp(by,u).lerp(by.lerp(to,u),u))
	return out

static func mirrored(parts: Array) -> Array:
	var out: Array = []
	for part: Array in parts:
		var wide: float = part[0]
		var points: PackedVector2Array = part[1]
		var flipped: Array = []
		for p in points:
			flipped.append(Vector2(-p.x,p.y))
		out.append(stroke(wide,flipped) if wide>0.0 else solid(flipped))
	return out

## The brush is always the same strip of triangles; only its corners move.
func build_brush() -> void:
	brush_points.resize(BRUSH_STEPS*4)
	brush_colors.resize(BRUSH_STEPS*4)
	for i in BRUSH_STEPS-1:
		for row in 3:
			var a := i*4+row
			brush_order.append_array(PackedInt32Array([a,a+4,a+1,a+1,a+4,a+5]))

# ── type and lines that hold on white ice ───────────────────────────────────

func rim(c: Control, at: Vector2, words: String, tall: int, alpha: float, titled: bool = false) -> void:
	var f := Kit.title_font() if titled else Kit.body_font()
	c.draw_string_outline(f,at,words,HORIZONTAL_ALIGNMENT_LEFT,-1,tall,7,Color(Kit.NIGHT,.78*alpha))

func edged(c: Control, at: Vector2, words: String, tall: int, color: Color, titled: bool = false) -> void:
	rim(c,at,words,tall,color.a,titled)
	Kit.text(c,at,words,tall,color,HORIZONTAL_ALIGNMENT_LEFT,-1,titled)

func trace(c: Control, from: Vector2, to: Vector2, color: Color, wide: float) -> void:
	c.draw_line(from,to,Color(Kit.NIGHT,.7*color.a),wide+3.0,true)
	c.draw_line(from,to,color,wide,true)

## Small capitals by hand, since the body font has none: capitals and figures at `tall`, the rest smaller.
## Adds [letters, size, x, dim] to `into` and returns the x where the words end.
static func cut_caps(into: Array, words: String, tall: int, x: float, dim: bool) -> float:
	var low := maxi(20,int(tall*.76))
	var run := ""
	var run_tall := tall
	for i in words.length()+1:
		var letter := words.substr(i,1)
		var letter_tall := tall if letter==letter.to_upper() else low
		if not run.is_empty() and (i==words.length() or letter_tall!=run_tall):
			into.append([run,run_tall,x,dim])
			x += Kit.width_of(run,run_tall)
			run = ""
		run_tall = letter_tall
		run += letter.to_upper()
	return x

## Every edge before any face, or one run's edge would lie on the letters before it.
func draw_caps(c: Control, at: Vector2, caps: Array) -> void:
	for run: Array in caps:
		rim(c,at+Vector2(float(run[2]),0),str(run[0]),int(run[1]),1.0)
	for run: Array in caps:
		Kit.text(c,at+Vector2(float(run[2]),0),str(run[0]),int(run[1]),Kit.MUTED if bool(run[3]) else Kit.INK)

# ── small things ────────────────────────────────────────────────────────────

## Put the pen at `at` on the kit's page, `grow` times its size, sunk by `sink`.
func lay(c: Control, at: Vector2, grow: float = 1.0, sink: float = 0.0) -> void:
	var k := minf(c.size.x/Kit.DESIGN.x,c.size.y/Kit.DESIGN.y)
	c.draw_set_transform((c.size-Kit.DESIGN*k)*.5+at*k,0.0,Vector2(1.0+.06*sink,1.0-SINK*sink)*k*grow)

static func fade(page: Control, on: float) -> void:
	page.visible = on>.004
	page.modulate.a = on

## Kit.ease_to that arrives, so a page can come to rest.
static func settle(from: float, to: float, rate: float, dt: float) -> float:
	var value := Kit.ease_to(from,to,rate,dt)
	return to if absf(to-value)<.002 else value

static func smooth(u: float) -> float:
	return smoothstep(0.0,1.0,u)

## 0 to 1 with one pass over the top.
static func land(u: float) -> float:
	var v := clampf(u,0.0,1.0)-1.0
	return 1.0+(OVERSHOOT+1.0)*v*v*v+OVERSHOOT*v*v

## A palette is made for costume and light. Here a dark one is lifted until it reads inside a dark edge.
static func legible(color: Color) -> Color:
	var short := .5-color.get_luminance()
	return color if short<=0.0 else color.lerp(Kit.INK,clampf(short*1.5,0.0,.8))

# JSON gives null as often as nothing, so a default alone is not enough.
static func dict_in(from: Dictionary, key: String) -> Dictionary:
	var value: Variant = from.get(key)
	if value is Dictionary:
		return value
	return {}

static func num(from: Dictionary, key: String, other: float = 0.0) -> float:
	var value: Variant = from.get(key)
	if value is float or value is int or value is bool:
		return float(value)
	return other

static func word(from: Dictionary, key: String, other: String = "") -> String:
	var value: Variant = from.get(key)
	return other if value==null else str(value)
