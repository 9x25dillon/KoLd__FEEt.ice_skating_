extends RefCounted
# The look of every screen in fx/ui: one palette, one set of shapes, and the controller's buttons drawn
# rather than typed. All static: a screen calls these from its own _draw() with itself as the first
# argument, so a screen can be lifted out with this one file and nothing else.
#
#   const Kit = preload("res://fx/ui/ui_kit.gd")
#   func _draw() -> void:
#       Kit.panel(self,Rect2(40,40,600,300))
#       Kit.text(self,Vector2(64,84),"Pairs",30,Kit.INK)
#       Kit.glyph(self,Vector2(80,120),"a",30)
#
# SCALE. Screens are drawn for 1920 x 1080 and fitted: call Kit.fit(self) in _draw() first. It returns
# the drawing size and sets the transform, so every number after it is in those units. Text is never
# under 20 units, which is what a television across a room needs, and nothing sits in the outer 5%.

const DESIGN := Vector2(1920,1080)
const SAFE := .05

const NIGHT := Color("070d16")
const PANEL := Color(.035,.062,.098,.94)
const PANEL_SOFT := Color(.060,.098,.146,.88)
const LINE := Color(.24,.33,.41,1.0)
const INK := Color("eaf1f4")
const MUTED := Color("93a6b3")
const FAINT := Color("5b6d7a")
const GOLD := Color("e3c98f")
const ICE := Color("8fd6ff")
const MINT := Color("86e6bd")
const ROSE := Color("ff7f97")
const AMBER := Color("ffc06a")
## Lead, partner, coach: used for that seat everywhere, with a shape as well so colour is never the only sign.
const SEAT_COLOR: Array[Color] = [Color("8fd6ff"),Color("ffb27d"),Color("c9a6ff")]
const SEAT_NAME: Array[String] = ["Lead","Partner","Coach"]

const FACE := {"a":Color("57c96f"),"b":Color("ee6a5f"),"x":Color("5b9eed"),"y":Color("efc34f")}
const FACE_LETTER := {"a":"A","b":"B","x":"X","y":"Y"}
const WORDS := {"lb":"LB","rb":"RB","lt":"LT","rt":"RT","l3":"L3","r3":"R3","view":"View","menu":"Menu","p1":"P1","p2":"P2","p3":"P3","p4":"P4"}

static var _title: Font
static func title_font() -> Font:
	if _title==null:
		_title = load("res://assets/fonts/title.ttf") if ResourceLoader.exists("res://assets/fonts/title.ttf") else ThemeDB.fallback_font
	return _title
static func body_font() -> Font:
	return ThemeDB.fallback_font

## Fit the design size into the control and centre it. Returns the design rect; draw in its units.
static func fit(c: Control) -> Rect2:
	var k := minf(c.size.x/DESIGN.x,c.size.y/DESIGN.y)
	c.draw_set_transform((c.size-DESIGN*k)*.5,0.0,Vector2(k,k))
	return Rect2(Vector2.ZERO,DESIGN)

static func safe_rect() -> Rect2:
	return Rect2(DESIGN*SAFE,DESIGN*(1.0-2.0*SAFE))

# ── type ────────────────────────────────────────────────────────────────────

## `at` is the left end of the baseline. With a width, align works inside it and long text is cut.
static func text(c: CanvasItem, at: Vector2, words: String, size: int = 22, color: Color = INK, align: int = HORIZONTAL_ALIGNMENT_LEFT, width: float = -1.0, titled: bool = false) -> void:
	var f := title_font() if titled else body_font()
	c.draw_string(f,at+Vector2(1.5,1.5),words,align,width,size,Color(.01,.02,.04,color.a*.7))
	c.draw_string(f,at,words,align,width,size,color)

static func width_of(words: String, size: int = 22, titled: bool = false) -> float:
	return (title_font() if titled else body_font()).get_string_size(words,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x

## Words broken into lines no wider than `width`.
static func lines(words: String, width: float, size: int = 22, most: int = 6) -> PackedStringArray:
	var out := PackedStringArray()
	var line := ""
	for word in words.split(" ",false):
		var longer := word if line.is_empty() else line+" "+word
		if not line.is_empty() and width_of(longer,size)>width:
			out.append(line)
			line = word
			if out.size()==most: return out
		else:
			line = longer
	if not line.is_empty() and out.size()<most: out.append(line)
	return out

## Wrapped text; returns the y under its last line.
static func paragraph(c: CanvasItem, at: Vector2, words: String, width: float, size: int = 22, color: Color = MUTED, most: int = 6) -> float:
	var y := at.y
	for line in lines(words,width,size,most):
		text(c,Vector2(at.x,y),line,size,color)
		y += size*1.36
	return y

# ── surfaces ────────────────────────────────────────────────────────────────

static func panel(c: CanvasItem, r: Rect2, tone: Color = PANEL, edge: Color = LINE, radius: float = 10.0) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = tone
	s.set_corner_radius_all(int(radius))
	s.set_border_width_all(1)
	s.border_color = edge
	s.anti_aliasing = true
	c.draw_style_box(s,r)

## The one thing on the screen that has the focus: a bright edge, a bar at its left, never colour alone.
static func focus(c: CanvasItem, r: Rect2, color: Color = GOLD, pulse: float = 1.0) -> void:
	var s := StyleBoxFlat.new()
	s.draw_center = false
	s.set_corner_radius_all(10)
	s.set_border_width_all(2)
	s.border_width_left = 7
	s.border_color = Color(color,.75+.25*pulse)
	s.anti_aliasing = true
	c.draw_style_box(s,r.grow(2))

static func rule(c: CanvasItem, from: Vector2, to: Vector2, color: Color = LINE, width: float = 1.0) -> void:
	c.draw_line(from,to,color,width,true)

## A level bar with a tick for each of `ticks` divisions and a band marked where it should sit.
static func bar(c: CanvasItem, r: Rect2, value: float, color: Color = ICE, band: Vector2 = Vector2(-1,-1)) -> void:
	c.draw_rect(r,Color(.02,.04,.07,.9))
	if band.x>=0.0:
		c.draw_rect(Rect2(r.position+Vector2(r.size.x*band.x,0),Vector2(r.size.x*(band.y-band.x),r.size.y)),Color(MINT,.28))
	c.draw_rect(Rect2(r.position,Vector2(r.size.x*clampf(value,0.0,1.0),r.size.y)),color)
	c.draw_rect(r,LINE,false,1.0)

## Part of a ring, from the top, clockwise. `from` and `to` are shares of the way round.
static func ring(c: CanvasItem, at: Vector2, radius: float, width: float, from: float, to: float, color: Color) -> void:
	if to-from<=.0005: return
	c.draw_arc(at,radius,from*TAU-PI*.5,to*TAU-PI*.5,maxi(6,int(72.0*(to-from))),color,width,true)

static func chip(c: CanvasItem, at: Vector2, words: String, color: Color = GOLD, size: int = 20, solid: bool = false) -> float:
	var w := width_of(words,size)+size*1.2
	var r := Rect2(at-Vector2(0,size*1.05),Vector2(w,size*1.5))
	var s := StyleBoxFlat.new()
	s.bg_color = color if solid else Color(color,.14)
	s.set_corner_radius_all(int(size*.75))
	s.set_border_width_all(0 if solid else 1)
	s.border_color = Color(color,.65)
	s.anti_aliasing = true
	c.draw_style_box(s,r)
	c.draw_string(body_font(),at+Vector2(size*.6,0),words,HORIZONTAL_ALIGNMENT_LEFT,-1,size,NIGHT if solid else color)
	return w

## A seat's own mark: a disc for the lead, a diamond for the partner, a triangle for the coach.
static func seat_mark(c: CanvasItem, at: Vector2, seat: int, radius: float = 12.0, lit: float = 1.0) -> void:
	var color := Color(SEAT_COLOR[clampi(seat,0,2)],.35+.65*lit)
	match seat:
		0: c.draw_circle(at,radius,color)
		1: c.draw_colored_polygon(PackedVector2Array([at+Vector2(0,-radius*1.2),at+Vector2(radius*1.2,0),at+Vector2(0,radius*1.2),at+Vector2(-radius*1.2,0)]),color)
		_: c.draw_colored_polygon(PackedVector2Array([at+Vector2(0,-radius*1.15),at+Vector2(radius*1.1,radius*.8),at+Vector2(-radius*1.1,radius*.8)]),color)

# ── the controller's buttons ────────────────────────────────────────────────

## One control: "a" "b" "x" "y" "lb" "rb" "lt" "rt" "l3" "r3" "ls" "rs" "up" "down" "left" "right" "dpad" "view" "menu"
## "p1".."p4". `at` is its centre, `size` its height, `lit` 0..1 how pressed it is. Returns its width.
static func glyph(c: CanvasItem, at: Vector2, id: String, size: float = 30.0, lit: float = 0.0) -> float:
	var r := size*.5
	var rim := INK.lerp(GOLD,lit)
	if FACE.has(id):
		var face: Color = FACE[id]
		c.draw_circle(at,r,face if lit>.5 else Color(.08,.12,.17))
		c.draw_arc(at,r-1.0,0,TAU,40,face,2.2,true)
		centred(c,at,str(FACE_LETTER[id]),size*.62,NIGHT if lit>.5 else face)
		return size
	match id:
		"ls","rs":
			c.draw_circle(at,r,Color(.08,.12,.17))
			c.draw_arc(at,r-1.0,0,TAU,40,rim,2.0,true)
			c.draw_circle(at,r*.52,Color(rim,.30+.70*lit))
			centred(c,at,"L" if id=="ls" else "R",size*.42,INK)
			return size
		"dpad","up","down","left","right":
			var a := r*.36
			for dir in ["up","right","down","left"]:
				var on: bool = id==dir or id=="dpad" and lit>.5
				var v: Vector2 = {"up":Vector2(0,-1),"right":Vector2(1,0),"down":Vector2(0,1),"left":Vector2(-1,0)}[dir]
				var middle: Vector2 = at+v*r*.62
				var half := Vector2(a,r*.40) if v.x==0.0 else Vector2(r*.40,a)
				c.draw_rect(Rect2(middle-half,half*2.0),GOLD if on else Color(.30,.40,.48))
			c.draw_rect(Rect2(at-Vector2(a,a),Vector2(a,a)*2.0),Color(.30,.40,.48))
			return size
	# Bumpers, triggers, paddles and the small ones: a tab with its name on it.
	var word := str(WORDS.get(id,id.to_upper()))
	var w := maxf(size*1.3,width_of(word,int(size*.56))+size*.6)
	var box := StyleBoxFlat.new()
	box.bg_color = GOLD if lit>.5 else Color(.08,.12,.17)
	box.set_border_width_all(2)
	box.border_color = rim
	box.set_corner_radius_all(int(size*.26))
	if id=="lt" or id=="rt":
		box.corner_radius_top_left = int(size*.5)
		box.corner_radius_top_right = int(size*.5)
	box.anti_aliasing = true
	c.draw_style_box(box,Rect2(at-Vector2(w*.5,r),Vector2(w,size)))
	centred(c,at,word,size*.56,NIGHT if lit>.5 else INK)
	return w

static func centred(c: CanvasItem, at: Vector2, words: String, size: float, color: Color) -> void:
	var f := body_font()
	var px := maxi(8,int(size))
	var box := f.get_string_size(words,HORIZONTAL_ALIGNMENT_LEFT,-1,px)
	c.draw_string(f,at+Vector2(-box.x*.5,(f.get_ascent(px)-f.get_descent(px))*.5),words,HORIZONTAL_ALIGNMENT_LEFT,-1,px,color)

## "A  Select    B  Back": the row along the bottom of a screen. `pairs` is [["a","Select"],["b","Back"]].
static func hints(c: CanvasItem, at: Vector2, pairs: Array, size: int = 22) -> void:
	var x := at.x
	for p in pairs:
		var w := glyph(c,Vector2(x+size*.9,at.y),str(p[0]),size*1.4)
		x += maxf(w,size*1.4)+size*.7
		text(c,Vector2(x,at.y+size*.36),str(p[1]),size,MUTED)
		x += width_of(str(p[1]),size)+size*1.5

# ── motion ──────────────────────────────────────────────────────────────────

## Ease toward a target at `rate` 1/s, the same at any frame rate.
static func ease_to(from: float, to: float, rate: float, dt: float) -> float:
	return lerpf(from,to,1.0-exp(-rate*dt))
## 0..1..0 once every `period` seconds, for the focus: slow, never a flash.
static func pulse(clock: float, period: float = 1.8) -> float:
	return .5-.5*cos(TAU*clock/period)
