extends Control
# The breath on screen: a drawn wisp whose length is the reserve, for when the mist in the air
# (fx/breath_plume.gd) is against bright ice or behind her. It says the same thing three ways, length,
# shape and a word, so it never depends on colour alone.
#
# Reads frame.boost (tools/ice-lab/game/boost.ts BoostView) and draws; it changes nothing.

const WIDE := 300.0
const TALL := 54.0
const POINTS := 64
const RESTART := .15          # breath.ts BREATH.restartAt: a spent breath boosts again from here
const SPIN_GRACE := 4.687     # breath.ts SPIN_GRACE_SECONDS
const INK := Color(.035,.065,.10,.62)
const MIST := Color(.86,.93,1.0)
const FAINT := Color(.62,.74,.82,.34)
const MUTED := Color("9fb6c3")
const LOW := Color("f0a26a")
const Plume = preload("res://fx/breath_plume.gd")

# breath.ts moods, in the words a skater would use.
const WORDS := {
	"glide": "FILLING", "spin": "SPIN", "spinLong": "SPIN IS COSTING", "easy": "EASY AIR", "work": "WORKING",
	"air": "HELD", "down": "WINDED", "boost": "BOOST",
}

var font: Font
var view: Dictionary = {}
var style := "classical"
var clock := 0.0
var shown := 1.0
var level := 0.0
var wave := 0.0
var gain_pulse := 0.0
var spent_flash := 0.0
var was_spent := false
var hint := ". / L3"

func _ready() -> void:
	font = ThemeDB.fallback_font
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	custom_minimum_size = Vector2(WIDE,TALL)

func update_state(boost: Dictionary, style_id: String, dt: float) -> void:
	view = boost
	style = style_id
	if boost.is_empty():
		visible = false
		return
	visible = true
	clock += dt
	var breath: Dictionary = boost.get("breath",{})
	var reserve := clampf(float(breath.get("reserve",1.0)),0.0,1.0)
	shown = lerpf(shown,reserve,1.0-exp(-7.0*dt))
	level = lerpf(level,clampf(float(boost.get("level",0.0)),0.0,1.0),1.0-exp(-10.0*dt))
	# The wisp swells on the breath out and thins on the breath in.
	wave = lerpf(wave,clampf(float(breath.get("exhale",0.0)),0.0,1.0),1.0-exp(-8.0*dt))
	gain_pulse = lerpf(gain_pulse,clampf(float(breath.get("net",0.0))/.11,-1.0,1.0),1.0-exp(-4.0*dt))
	var spent := bool(breath.get("spent",false))
	if spent and not was_spent: spent_flash = 1.0
	was_spent = spent
	spent_flash = maxf(0.0,spent_flash-dt*1.6)
	queue_redraw()

func wisp(length: float, thick: float, colour: Color, phase: float, amplitude: float, y: float) -> void:
	if length<6.0:
		return
	var points := PackedVector2Array()
	var colours := PackedColorArray()
	var count := maxi(6,int(POINTS*length/(WIDE-28.0)))
	for i in count:
		var u := float(i)/float(count-1)
		var x := 14.0+u*length
		# Still at the lips, loose at the end, the way breath leaves a mouth.
		var loose := pow(u,1.3)*amplitude
		var lift := sin(x*.045-phase*2.2)*loose+sin(x*.017+phase*1.1)*loose*.6
		points.append(Vector2(x,y+lift))
		var fade := smoothstep(0.0,.04,u)*(1.0-.55*u)
		colours.append(Color(colour.r,colour.g,colour.b,colour.a*fade))
	draw_polyline_colors(points,colours,thick,true)

func _draw() -> void:
	if font==null or view.is_empty():
		return
	var breath: Dictionary = view.get("breath",{})
	var mood := str(breath.get("mood","easy"))
	var spent := bool(breath.get("spent",false))
	var tint: Color = MIST.lerp(Plume.tint_of(style),clampf(level*1.2,0.0,1.0))
	var low := 1.0-smoothstep(.0,.28,shown)
	tint = tint.lerp(LOW,low*.8)
	var full := WIDE-28.0
	var length := full*shown
	var y := 32.0
	draw_rect(Rect2(0,0,WIDE,TALL),INK)
	# The whole breath, faint, so the length can be read against something.
	draw_line(Vector2(14.0,y),Vector2(14.0+full,y),FAINT,1.0,true)
	for i in 5:
		var x := 14.0+full*float(i)/4.0
		draw_line(Vector2(x,y-3.0),Vector2(x,y+3.0),FAINT,1.0)
	# The wisp: a wide soft one, a middle one and a bright thread, each a little out of step.
	var swing := lerpf(2.0,6.5,wave)*(1.0+level*.5)
	wisp(length,lerpf(9.0,15.0,wave)*(1.0+level*.3),Color(tint,.13),clock,swing*1.2,y)
	wisp(length,lerpf(4.5,7.5,wave),Color(tint,.30),clock*1.12+1.0,swing,y)
	wisp(length,1.8+level*.8,Color(tint,.95),clock*1.2+2.0,swing*.8,y)
	# The bead at the end is the reading.
	if length>4.0:
		var u_end := 14.0+length
		var end_lift := sin(u_end*.045-(clock*1.2+2.0)*2.2)*swing*.8+sin(u_end*.017+(clock*1.2+2.0)*1.1)*swing*.48
		draw_circle(Vector2(u_end,y+end_lift),3.2+1.6*wave+level,Color(tint,.95))
		draw_circle(Vector2(u_end,y+end_lift),7.0+3.0*wave,Color(tint,.18))
	# Filling or emptying: chevrons that move the way the breath is going.
	if absf(gain_pulse)>.06:
		var way := signf(gain_pulse)
		for i in 3:
			var march := fposmod(clock*1.4*way+float(i)/3.0,1.0)
			var x := 14.0+length+way*(10.0+march*18.0)
			if x>14.0 and x<WIDE-6.0:
				var a := sin(march*PI)*clampf(absf(gain_pulse),0.0,1.0)*.8
				draw_polyline(PackedVector2Array([Vector2(x-way*3.0,y-4.0),Vector2(x,y),Vector2(x-way*3.0,y+4.0)]),Color(tint,a),1.5,true)
	# Run dry: where it has to come back to.
	if spent:
		var gate := 14.0+full*RESTART
		draw_line(Vector2(gate,y-9.0),Vector2(gate,y+9.0),Color(LOW,.9),1.6)
	if spent_flash>0.0:
		draw_rect(Rect2(0,0,WIDE,TALL),Color(LOW,.22*spent_flash))
	label(Vector2(14.0,13.0),"BREATH",MUTED,9)
	var word: String = WORDS.get(mood,mood.to_upper())
	if spent: word = "OUT OF BREATH"
	elif mood=="spin": word = "SPIN  %.1f s" % maxf(0.0,float(breath.get("spinLeft",0.0)))
	draw_string(font,Vector2(WIDE-154.0,13.0),word,HORIZONTAL_ALIGNMENT_RIGHT,140.0,9,tint if level>.05 or spent else MUTED)
	if mood=="spin":
		# The spin's free seconds, as a line that closes.
		var left := clampf(float(breath.get("spinLeft",0.0))/SPIN_GRACE,0.0,1.0)
		draw_line(Vector2(WIDE-14.0-126.0*left,18.0),Vector2(WIDE-14.0,18.0),Color(tint,.7),1.4)
	draw_bottom_row(tint)

func draw_bottom_row(tint: Color) -> void:
	var y := TALL-5.0
	var flow := clampf(float(view.get("flow",0.0)),0.0,1.0)
	var aiming := float(view.get("aiming",0.0))
	if aiming>=.5:
		# The guided flight's turns: one ring each, filled.
		for i in int(round(aiming)):
			draw_arc(Vector2(20.0+float(i)*13.0,y-3.0),4.0,0.0,TAU,16,Color(tint,.95),1.6,true)
		label(Vector2(20.0+float(int(round(aiming)))*13.0,y),"TURNS",MUTED,8)
	elif bool(view.get("easing",false)) and flow>.01:
		label(Vector2(14.0,y),"FLOW",MUTED,8)
		for i in 8:
			var on := float(i)<roundf(flow*8.0)
			draw_rect(Rect2(44.0+float(i)*9.0,y-6.0,7.0,5.0),Color(tint,.85) if on else Color(FAINT,.25))
	elif level<.02 and not bool(view.get("latched",false)):
		label(Vector2(14.0,y),"BOOST  "+hint,Color(MUTED,.75),8)
	if bool(view.get("latched",false)):
		draw_string(font,Vector2(WIDE-94.0,y),"ON · TAP TO END",HORIZONTAL_ALIGNMENT_RIGHT,80.0,8,Color(tint,.9))

func label(at: Vector2, value: String, colour: Color, height: int) -> void:
	draw_string(font,at+Vector2(0,1),value,HORIZONTAL_ALIGNMENT_LEFT,-1,height,Color(0,0,0,.5*colour.a))
	draw_string(font,at,value,HORIZONTAL_ALIGNMENT_LEFT,-1,height,colour)
