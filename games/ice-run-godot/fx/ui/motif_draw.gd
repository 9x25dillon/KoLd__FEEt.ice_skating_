extends RefCounted
# A character's motif as vector shapes: one piece with draw(), or a slow drift of them with field().
# Twelve motifs: snow petals feathers sparks leaves notes ribbons stars ink water embers glass. Any other
# word draws a plain bead, so a new motif in the data never breaks a screen.
#
#   const Motif = preload("res://fx/ui/motif_draw.gd")
#   Motif.draw(self,"petals",Vector2(300,200),40.0,.3,main,accent)          # 40 units tall, turned .3 rad
#   Motif.field(self,Rect2(0,0,1920,900),"snow",clock,24,main,accent,1.0)   # from _draw(), every frame
#
# HOW IT IS DRAWN. Each shape is built once as triangles with a soft rim, which is what keeps its edge clean
# without multisampling, and after that is only moved, turned and tinted. A piece is one draw call. A field
# is two whatever its count, because all the pieces of one cut go out in the same arrays.
#
# DRIVEN BY the caller's clock, in seconds. There is no state and no random call: the same clock gives the
# same picture, so a paused screen and a replay both hold still.
#
# AUTHORED: every outline below (drawn in a box one unit tall, y down) and the WAY table. None is measured.

const MOTIFS: Array[String] = ["snow","petals","feathers","sparks","leaves","notes","ribbons","stars","ink","water","embers","glass"]
const MOST := 96       # pieces in one field, at most
const RIM := 1.3       # the soft edge, in canvas units
const SEEDS := 6       # fixed numbers kept for each piece

## How each one travels. go: units a second for the nearest piece. sway: units to either side, at `rate`
## radians a second. lean: the angle it hangs at, swing: how far it rocks from that, spin: radians a second
## for shapes with no right way up. flip: how fast it turns over. beat: how fast it brightens and dims.
const WAY := {
	"snow":{"go":Vector2(6,34),"sway":26.0,"rate":.50,"lean":0.0,"swing":0.0,"spin":.22,"flip":0.0,"beat":0.0,"small":12.0,"large":38.0,"ink":.62},
	"petals":{"go":Vector2(28,30),"sway":44.0,"rate":.60,"lean":.6,"swing":.7,"spin":.24,"flip":.85,"beat":0.0,"small":16.0,"large":40.0,"ink":.66},
	"feathers":{"go":Vector2(10,18),"sway":72.0,"rate":.42,"lean":1.0,"swing":.55,"spin":0.0,"flip":.30,"beat":0.0,"small":34.0,"large":88.0,"ink":.52},
	"sparks":{"go":Vector2(4,-30),"sway":14.0,"rate":1.10,"lean":0.0,"swing":.10,"spin":0.0,"flip":0.0,"beat":2.2,"small":12.0,"large":40.0,"ink":.85},
	"leaves":{"go":Vector2(36,26),"sway":54.0,"rate":.55,"lean":.8,"swing":.8,"spin":.26,"flip":.70,"beat":0.0,"small":20.0,"large":50.0,"ink":.60},
	"notes":{"go":Vector2(20,-16),"sway":22.0,"rate":.60,"lean":.06,"swing":.24,"spin":0.0,"flip":0.0,"beat":0.0,"small":22.0,"large":48.0,"ink":.52},
	"ribbons":{"go":Vector2(28,5),"sway":26.0,"rate":.45,"lean":-.2,"swing":.40,"spin":0.0,"flip":0.0,"beat":0.0,"small":46.0,"large":118.0,"ink":.44},
	"stars":{"go":Vector2(-5,3),"sway":6.0,"rate":.30,"lean":0.0,"swing":.25,"spin":.05,"flip":0.0,"beat":1.1,"small":10.0,"large":30.0,"ink":.74},
	"ink":{"go":Vector2(3,6),"sway":8.0,"rate":.25,"lean":0.0,"swing":.10,"spin":.03,"flip":0.0,"beat":.40,"small":26.0,"large":88.0,"ink":.44},
	"water":{"go":Vector2(0,38),"sway":4.0,"rate":.40,"lean":0.0,"swing":0.0,"spin":0.0,"flip":0.0,"beat":.50,"small":14.0,"large":36.0,"ink":.58},
	"embers":{"go":Vector2(8,-38),"sway":26.0,"rate":.90,"lean":0.0,"swing":.20,"spin":0.0,"flip":0.0,"beat":1.8,"small":12.0,"large":32.0,"ink":.88},
	"glass":{"go":Vector2(-8,14),"sway":12.0,"rate":.35,"lean":0.0,"swing":.20,"spin":.16,"flip":.45,"beat":.50,"small":20.0,"large":60.0,"ink":.55},
}

## Triangles for one shape. `tone` is 0 for the piece's colour and 1 for its edge colour, `alpha` its share
## of the opacity; both are only needed while it is being built, the run_ lists are what drawing reads.
class Shape extends RefCounted:
	var points := PackedVector2Array()
	var tone := PackedFloat32Array()
	var alpha := PackedFloat32Array()
	var indices := PackedInt32Array()
	var run_size := PackedInt32Array()
	var run_tone := PackedFloat32Array()
	var run_alpha := PackedFloat32Array()
	var many := PackedInt32Array()
	var copies := 0

static var _kept := {}
static var _seeds := PackedFloat32Array()
static var _points := PackedVector2Array()
static var _colors := PackedColorArray()
static var _run := PackedColorArray()

# ── drawing ─────────────────────────────────────────────────────────────────

## One piece. `size` is its height in canvas units, `turn` in radians clockwise, `edge` its trim.
static func draw(c: CanvasItem, motif: String, at: Vector2, size: float, turn: float, color: Color, edge: Color) -> void:
	if size<1.0 or maxf(color.a,edge.a)<=.004: return
	var s := _shape(motif,0,size)
	_colors.clear()
	_tint(s,color,edge,1.0)
	RenderingServer.canvas_item_add_triangle_array(c.get_canvas_item(),s.indices,Transform2D(turn,Vector2(size,size),0.0,at)*s.points,_colors)

## A slow drift of `count` pieces inside `rect`, fading before its sides so nothing is ever cut. `amount`
## is the opacity of the whole of it.
static func field(c: CanvasItem, rect: Rect2, motif: String, clock: float, count: int, main: Color, accent: Color, amount: float) -> void:
	if amount<=.004 or count<=0 or rect.size.x<1.0 or rect.size.y<1.0: return
	if _seeds.is_empty(): _sow()
	var many := mini(count,MOST)
	var way: Dictionary = WAY.get(motif,WAY["snow"])
	var go: Vector2 = way["go"]
	var sway: float = way["sway"]
	var rate: float = way["rate"]
	var lean: float = way["lean"]
	var swing: float = way["swing"]
	var spin: float = way["spin"]
	var flip: float = way["flip"]
	var beat: float = way["beat"]
	var small: float = way["small"]
	var large: float = way["large"]
	var ink: float = way["ink"]
	var wide := rect.size.x
	var high := rect.size.y
	for cut in 2:
		var s := _shape(motif,cut,large*.75)
		_points.clear()
		_colors.clear()
		var made := 0
		for i in range(cut,many,2):
			# Low numbers are far off: smaller, fainter and slower, which is all the depth it needs.
			var near := (float(i)+.5)/float(many)
			var k := i*SEEDS
			var phase := _seeds[k+2]*TAU
			var pace := .35+.65*near
			var x := fposmod(_seeds[k]*wide+go.x*pace*clock,wide)
			var y := fposmod(_seeds[k+1]*high+go.y*pace*clock,high)
			var inside := minf(minf(x,wide-x)/(wide*.12),minf(y,high-y)/(high*.14))
			var strength := amount*ink*pace*smoothstep(0.0,1.0,inside)
			if beat>0.0: strength *= .35+.65*(.5+.5*sin(clock*beat*(.7+.6*_seeds[k+3])+phase))
			if strength<=.01: continue
			var at := rect.position+Vector2(x+sin(clock*rate+phase)*sway*pace,y)
			var turn := lean+sin(clock*rate*.8+phase*1.7)*swing
			if spin!=0.0: turn += phase+clock*spin*(1.0 if _seeds[k+3]>.5 else -1.0)
			var tall := lerpf(small,large,near*near*.6+_seeds[k+4]*.4)
			var broad := tall*cos(clock*flip+phase) if flip>0.0 else tall
			_points.append_array(Transform2D(turn,Vector2(broad,tall),0.0,at)*s.points)
			if _seeds[k+5]<.34: _tint(s,accent,main,strength)
			else: _tint(s,main,accent,strength)
			made += 1
		if made>0:
			RenderingServer.canvas_item_add_triangle_array(c.get_canvas_item(),_copies(s,made),_points,_colors)

## A fixed number in 0..1 for an index and a salt: the same on every run and every machine.
static func chance(index: int, salt: int) -> float:
	var n := (index*374761393+salt*668265263+1442695040) & 0x7fffffff
	n = ((n^(n>>13))*1274126177) & 0x7fffffff
	return float((n^(n>>16)) & 0xffff)/65535.0

## Places are spread by a fixed stride with a little of the hash on top: a hash alone leaves clumps and holes.
static func _sow() -> void:
	_seeds.resize(MOST*SEEDS)
	for i in MOST:
		for k in SEEDS:
			_seeds[i*SEEDS+k] = chance(i,k)
		_seeds[i*SEEDS] = fposmod(.5+float(i)*.7548776662+.10*chance(i,11),1.0)
		_seeds[i*SEEDS+1] = fposmod(.5+float(i)*.5698402910+.10*chance(i,12),1.0)

## Adds one piece's colours to _colors.
static func _tint(s: Shape, color: Color, edge: Color, amount: float) -> void:
	for k in s.run_size.size():
		var tone := color.lerp(edge,s.run_tone[k])
		tone.a *= s.run_alpha[k]*amount
		_run.resize(s.run_size[k])
		_run.fill(tone)
		_colors.append_array(_run)

## The index list for `made` pieces laid end to end. Kept, because it only depends on the count.
static func _copies(s: Shape, made: int) -> PackedInt32Array:
	if s.copies<made:
		for n in range(s.copies,made):
			var base := n*s.points.size()
			for k in s.indices:
				s.many.append(base+k)
		s.copies = made
	return s.many if s.copies==made else s.many.slice(0,made*s.indices.size())

# ── building ────────────────────────────────────────────────────────────────

## The rim is a fixed width on the screen, so a shape is kept once for each half octave of size.
static func _shape(motif: String, cut: int, tall: float) -> Shape:
	var octave := clampi(roundi(log(maxf(tall,1.0))/log(2.0)*2.0),4,18)
	var key := motif+str(cut*100+octave)
	var kept: Shape = _kept.get(key)
	if kept!=null: return kept
	var s := Shape.new()
	var soft := RIM/pow(2.0,float(octave)*.5)
	match motif:
		"snow": _snow(s,cut,soft)
		"petals": _petal(s,cut,soft)
		"feathers": _feather(s,cut,soft)
		"sparks": _spark(s,cut,soft)
		"leaves": _leaf(s,cut,soft)
		"notes": _note(s,cut,soft)
		"ribbons": _ribbon(s,cut,soft)
		"stars": _star(s,cut,soft)
		"ink": _ink(s,cut,soft)
		"water": _water(s,cut,soft)
		"embers": _ember(s,cut,soft)
		"glass": _glass(s,cut,soft)
		_:
			_disc(s,Vector2.ZERO,.34,soft,0.0,.9)
			_disc(s,Vector2(-.08,-.08),.12,soft,1.0,.7)
	_sort(s)
	_kept[key] = s
	return s

## Vertices of one tint are put side by side, so a piece is coloured by a few fills and not a loop.
static func _sort(s: Shape) -> void:
	var groups := {}
	for i in s.points.size():
		var tint := Vector2(s.tone[i],s.alpha[i])
		if not groups.has(tint): groups[tint] = []
		var same: Array = groups[tint]
		same.append(i)
	var moved := PackedInt32Array()
	moved.resize(s.points.size())
	var ordered := PackedVector2Array()
	for tint: Vector2 in groups:
		var same: Array = groups[tint]
		s.run_size.append(same.size())
		s.run_tone.append(tint.x)
		s.run_alpha.append(tint.y)
		for old: int in same:
			moved[old] = ordered.size()
			ordered.append(s.points[old])
	for k in s.indices.size():
		s.indices[k] = moved[s.indices[k]]
	s.points = ordered

static func _add(s: Shape, at: Vector2, tone: float, alpha: float) -> int:
	s.points.append(at)
	s.tone.append(tone)
	s.alpha.append(alpha)
	return s.points.size()-1

static func _tri(s: Shape, a: int, b: int, c: int) -> void:
	s.indices.append(a)
	s.indices.append(b)
	s.indices.append(c)

## A closed outline, filled, with a soft rim outside it. The outline may run either way round.
static func _fill(s: Shape, outline: PackedVector2Array, soft: float, tone: float, alpha: float) -> void:
	var line := outline.duplicate()
	var n := line.size()
	if n<3: return
	var area := 0.0
	for i in n:
		area += line[i].cross(line[(i+1)%n])
	if area<0.0: line.reverse()
	var base := s.points.size()
	for i in n:
		_add(s,line[i],tone,alpha)
	for i in n:
		var along := (line[(i+1)%n]-line[(i+n-1)%n]).normalized()
		_add(s,line[i]+Vector2(along.y,-along.x)*soft,tone,0.0)
	for k in Geometry2D.triangulate_polygon(line):
		s.indices.append(base+k)
	for i in n:
		var j := (i+1)%n
		_tri(s,base+i,base+j,base+n+i)
		_tri(s,base+n+i,base+j,base+n+j)

## Quads between rows of four points: rim, side, side, rim. Shared by strokes and bands.
static func _weave(s: Shape, base: int, rows: int, closed: bool) -> void:
	for i in (rows if closed else rows-1):
		var a := base+i*4
		var b := base+((i+1)%rows)*4
		for k in 3:
			_tri(s,a+k,a+k+1,b+k)
			_tri(s,b+k,a+k+1,b+k+1)

## A line that goes from one width to another, soft on both sides.
static func _stroke(s: Shape, path: PackedVector2Array, from_width: float, to_width: float, soft: float, tone: float, alpha: float, closed: bool = false) -> void:
	var n := path.size()
	if n<2: return
	var base := s.points.size()
	for i in n:
		var before := path[(i+n-1)%n] if closed else path[maxi(i-1,0)]
		var after := path[(i+1)%n] if closed else path[mini(i+1,n-1)]
		var along := (after-before).normalized()
		var out := Vector2(-along.y,along.x)
		var half := lerpf(from_width,to_width,float(i)/float(n-1))*.5
		_add(s,path[i]-out*(half+soft),tone,0.0)
		_add(s,path[i]-out*half,tone,alpha)
		_add(s,path[i]+out*half,tone,alpha)
		_add(s,path[i]+out*(half+soft),tone,0.0)
	_weave(s,base,n,closed)

## The cloth between two lines of the same length.
static func _band(s: Shape, one: PackedVector2Array, two: PackedVector2Array, soft: float, tone: float, alpha: float) -> void:
	var base := s.points.size()
	for i in one.size():
		var across := (two[i]-one[i]).normalized()
		_add(s,one[i]-across*soft,tone,0.0)
		_add(s,one[i],tone,alpha)
		_add(s,two[i],tone,alpha)
		_add(s,two[i]+across*soft,tone,0.0)
	_weave(s,base,one.size(),false)

static func _facet(s: Shape, a: Vector2, b: Vector2, c: Vector2, tone: float, alpha: float) -> void:
	var first := _add(s,a,tone,alpha)
	_add(s,b,tone,alpha)
	_add(s,c,tone,alpha)
	_tri(s,first,first+1,first+2)

static func _disc(s: Shape, at: Vector2, radius: float, soft: float, tone: float, alpha: float, sides: int = 18, squash: float = 1.0, turn: float = 0.0) -> void:
	_fill(s,_oval(at,radius,sides,squash,turn),soft,tone,alpha)

static func _oval(at: Vector2, radius: float, sides: int, squash: float, turn: float) -> PackedVector2Array:
	var line := PackedVector2Array()
	for i in sides:
		var a := TAU*float(i)/float(sides)
		line.append(at+Vector2(cos(a)*radius,sin(a)*radius*squash).rotated(turn))
	return line

static func _glow(s: Shape, at: Vector2, radius: float, tone: float, alpha: float) -> void:
	var middle := _add(s,at,tone,alpha)
	for i in 14:
		_add(s,at+Vector2.from_angle(TAU*float(i)/14.0)*radius,tone,0.0)
	for i in 14:
		_tri(s,middle,middle+1+i,middle+1+(i+1)%14)

## Carries a line on from its last point along a cubic curve.
static func _curve(line: PackedVector2Array, b: Vector2, c: Vector2, d: Vector2, parts: int) -> void:
	var a := line[line.size()-1]
	for i in range(1,parts+1):
		line.append(a.bezier_interpolate(b,c,d,float(i)/float(parts)))

# ── the twelve ──────────────────────────────────────────────────────────────
# Each has two cuts, so a field does not look like one stamp. draw() always uses the first.

static func _snow(s: Shape, cut: int, soft: float) -> void:
	for arm in 6:
		var turn := TAU*float(arm)/6.0+PI/6.0
		var out := Vector2.from_angle(turn)
		_stroke(s,PackedVector2Array([out*.06,out*.5]),.050,.028,soft,0.0,1.0)
		for side: float in [-1.0,1.0]:
			var lean := Vector2.from_angle(turn+side*TAU/6.0)
			if cut==0:
				_stroke(s,PackedVector2Array([out*.23,out*.23+lean*.16]),.036,.018,soft,0.0,1.0)
				_stroke(s,PackedVector2Array([out*.36,out*.36+lean*.09]),.030,.016,soft,0.0,1.0)
			else:
				_stroke(s,PackedVector2Array([out*.32,out*.32+lean*.13]),.042,.018,soft,0.0,1.0)
	_fill(s,_oval(Vector2.ZERO,.095 if cut==0 else .15,6,1.0,0.0),soft,1.0,.95)

static func _petal(s: Shape, cut: int, soft: float) -> void:
	if cut==0:
		var line := PackedVector2Array([Vector2(.02,.5)])
		_curve(line,Vector2(.20,.34),Vector2(.46,-.02),Vector2(.24,-.42),9)
		_curve(line,Vector2(.19,-.51),Vector2(.07,-.49),Vector2(.01,-.35),5)
		_curve(line,Vector2(-.05,-.50),Vector2(-.17,-.52),Vector2(-.23,-.42),5)
		_curve(line,Vector2(-.42,-.04),Vector2(-.16,.32),Vector2(.02,.5),9)
		line.remove_at(line.size()-1)
		_fill(s,line,soft,0.0,.92)
		# The colour runs in from the base, as it does in a real one.
		var flush := PackedVector2Array([Vector2(.02,.46)])
		_curve(flush,Vector2(.12,.30),Vector2(.14,.10),Vector2(.01,-.04),6)
		_curve(flush,Vector2(-.12,.10),Vector2(-.08,.30),Vector2(.02,.46),6)
		flush.remove_at(flush.size()-1)
		_fill(s,flush,soft*2.0,1.0,.42)
		_stroke(s,PackedVector2Array([Vector2(.02,.42),Vector2(.03,.12),Vector2(.01,-.18)]),.024,.006,soft,1.0,.6)
	else:
		# The same petal seen from its side.
		var side := PackedVector2Array([Vector2(-.04,.5)])
		_curve(side,Vector2(.24,.28),Vector2(.32,-.16),Vector2(.06,-.5),10)
		var outer := side.duplicate()
		_curve(side,Vector2(.12,-.16),Vector2(.05,.20),Vector2(-.04,.5),10)
		side.remove_at(side.size()-1)
		_fill(s,side,soft,0.0,.92)
		_stroke(s,outer,.030,.010,soft,1.0,.55)

static func _feather(s: Shape, cut: int, soft: float) -> void:
	var foot := Vector2(-.11,.5)
	var low := Vector2(-.03,.22)
	var mid := Vector2(-.02,-.18)
	var tip := Vector2(.11,-.46)
	var full := .15 if cut==0 else .20
	var parts := 15
	var quill := PackedVector2Array()
	var vane := PackedVector2Array()
	var left := PackedVector2Array()
	for i in parts+1:
		var u := float(i)/float(parts)
		var at := foot.bezier_interpolate(low,mid,tip,u)
		quill.append(at)
		var t := (u-.2)/.8
		if t<-.001: continue
		var along := foot.bezier_derivative(low,mid,tip,u).normalized()
		var out := Vector2(-along.y,along.x)
		var broad := full*sin(PI*pow(clampf(t,0.0,1.0),.72))
		# Three places where the vane has parted: without them it reads as a leaf.
		var parted := .45 if i==7 or i==11 else 1.0
		vane.append(at+(out+along*.6)*broad*parted)
		if broad>.004: left.append(at+(along*.6-out)*broad*.78*(.5 if i==9 else 1.0))
		if broad>.05 and i%2==0:
			_stroke(s,PackedVector2Array([at,at+(out+along*.8)*broad*.8*parted]),.010,.004,soft,1.0,.30)
	left.reverse()
	vane.append_array(left)
	_fill(s,vane,soft,0.0,.86)
	_stroke(s,quill,.032,.008,soft,1.0,1.0)

static func _spark(s: Shape, cut: int, soft: float) -> void:
	_glow(s,Vector2.ZERO,.36,0.0,.42)
	if cut==0:
		var line := PackedVector2Array()
		for k in 4:
			var turn := TAU*float(k)/4.0-PI*.5
			var reach := .5 if k%2==0 else .32
			var following := .32 if k%2==0 else .5
			line.append(Vector2.from_angle(turn)*reach)
			line.append(Vector2.from_angle(turn+.17)*reach*.44)
			line.append(Vector2.from_angle(turn+PI*.25)*.075)
			line.append(Vector2.from_angle(turn+PI*.5-.17)*following*.44)
		_fill(s,line,soft,0.0,1.0)
		_disc(s,Vector2.ZERO,.07,soft,1.0,1.0,10)
	else:
		for k in 8:
			var out := Vector2.from_angle(TAU*float(k)/8.0)
			_stroke(s,PackedVector2Array([out*.15,out*(.5 if k%2==0 else .34)]),.050,.012,soft,0.0,1.0)
		_disc(s,Vector2.ZERO,.075,soft,1.0,1.0,10)

static func _leaf(s: Shape, cut: int, soft: float) -> void:
	var full := .25 if cut==0 else .125
	var bend := .03 if cut==0 else .10
	var parts := 14
	var rib := PackedVector2Array()
	var blade := PackedVector2Array()
	var left := PackedVector2Array()
	for i in parts+1:
		var t := float(i)/float(parts)
		var at := Vector2(bend*sin(t*PI),lerpf(.30,-.5,t))
		rib.append(at)
		# Every other point sits in a little: a cut edge, not a smooth one.
		var reach := full*sin(PI*pow(t,.66))*(1.0 if i%2==0 else .91)
		blade.append(at+Vector2(reach,0.0))
		if reach>.004: left.append(at-Vector2(reach,0.0))
	left.reverse()
	blade.append_array(left)
	_fill(s,blade,soft,0.0,.90)
	_stroke(s,PackedVector2Array([Vector2(-.05,.5),Vector2(-.01,.40),Vector2(0.0,.30)]),.034,.024,soft,1.0,.9)
	_stroke(s,rib,.026,.006,soft,1.0,.8)
	for k in 4:
		var t := .16+.18*float(k)
		var from := Vector2(bend*sin(t*PI),lerpf(.30,-.5,t))
		var reach := full*sin(PI*pow(t+.13,.66))*.80
		for side: float in [-1.0,1.0]:
			_stroke(s,PackedVector2Array([from,from+Vector2(side*reach,-.10)]),.016,.004,soft,1.0,.5)

static func _note(s: Shape, cut: int, soft: float) -> void:
	if cut==0:
		_disc(s,Vector2(-.10,.36),.155,soft,0.0,1.0,18,.72,-.36)
		_stroke(s,PackedVector2Array([Vector2(.035,.33),Vector2(.035,-.5)]),.042,.042,soft,0.0,1.0)
		var flag := PackedVector2Array([Vector2(.03,-.5)])
		_curve(flag,Vector2(.05,-.34),Vector2(.30,-.26),Vector2(.22,.06),8)
		_curve(flag,Vector2(.22,-.10),Vector2(.14,-.18),Vector2(.03,-.22),6)
		_fill(s,flag,soft,1.0,1.0)
	else:
		_disc(s,Vector2(-.33,.34),.135,soft,0.0,1.0,16,.72,-.36)
		_disc(s,Vector2(.21,.26),.135,soft,0.0,1.0,16,.72,-.36)
		_stroke(s,PackedVector2Array([Vector2(-.215,.31),Vector2(-.215,-.32)]),.038,.038,soft,0.0,1.0)
		_stroke(s,PackedVector2Array([Vector2(.325,.23),Vector2(.325,-.42)]),.038,.038,soft,0.0,1.0)
		_fill(s,PackedVector2Array([Vector2(-.234,-.36),Vector2(.344,-.46),Vector2(.344,-.33),Vector2(-.234,-.23)]),soft,1.0,1.0)

static func _ribbon(s: Shape, cut: int, soft: float) -> void:
	if cut==0:
		# It turns over twice along its length; the middle third shows its back.
		for part: Vector2i in [Vector2i(6,18),Vector2i(0,6),Vector2i(18,24)]:
			var one := PackedVector2Array()
			var two := PackedVector2Array()
			for i in range(part.x,part.y+1):
				var u := float(i)/24.0
				var at := Vector2(lerpf(-.5,.5,u),.15*sin(u*TAU*.9+.5))
				var half := Vector2(.34,.94)*.125*cos(u*TAU)
				one.append(at-half)
				two.append(at+half)
			if part.x==6: _band(s,one,two,soft,1.0,.80)
			else: _band(s,one,two,soft,0.0,.94)
	else:
		var curl := PackedVector2Array()
		for i in 33:
			var u := float(i)/32.0
			curl.append(Vector2.from_angle(u*TAU*1.55-.6)*lerpf(.44,.06,pow(u,.85)))
		_stroke(s,curl,.115,.030,soft,0.0,.90)
		_stroke(s,curl,.022,.010,soft,1.0,.55)

static func _star(s: Shape, cut: int, soft: float) -> void:
	var line := PackedVector2Array()
	for k in 10:
		line.append(Vector2.from_angle(TAU*float(k)/10.0-PI*.5)*(.5 if k%2==0 else .205))
	if cut==0:
		_fill(s,line,soft,0.0,1.0)
		for k in 5:
			_facet(s,Vector2.ZERO,line[k*2],line[k*2+1],1.0,.34)
	else:
		_stroke(s,line,.052,.052,soft,0.0,1.0,true)

static func _ink(s: Shape, cut: int, soft: float) -> void:
	if cut==0:
		var line := PackedVector2Array()
		for k in 40:
			var a := TAU*float(k)/40.0
			line.append(Vector2(-.04,.04)+Vector2.from_angle(a)*.30*(1.0+.15*sin(3.0*a+.6)+.10*sin(5.0*a+2.1)+.07*sin(8.0*a+.3)))
		_fill(s,line,soft,0.0,.86)
		_glow(s,Vector2(-.08,.07),.24,1.0,.40)
		_disc(s,Vector2(.36,-.24),.055,soft,0.0,.86,12)
		_disc(s,Vector2(.43,-.04),.026,soft,0.0,.86,10)
		_disc(s,Vector2(-.30,-.38),.040,soft,0.0,.86,10)
	else:
		# One press of a brush, heavy where it lands and dry where it leaves.
		var press := PackedVector2Array([Vector2(-.44,.12)])
		_curve(press,Vector2(-.12,-.36),Vector2(.22,-.18),Vector2(.47,.22),16)
		_stroke(s,press,.22,.015,soft,0.0,.86)
		_disc(s,Vector2(-.44,.12),.105,soft,0.0,.86,16,.86,.5)
		_disc(s,Vector2(.30,.24),.030,soft,1.0,.70,10)
		_disc(s,Vector2(.16,.33),.018,soft,1.0,.70,8)

static func _water(s: Shape, cut: int, soft: float) -> void:
	if cut==0:
		var line := PackedVector2Array([Vector2(0.0,-.5)])
		_curve(line,Vector2(.06,-.26),Vector2(.27,-.05),Vector2(.27,.20),8)
		_curve(line,Vector2(.27,.36),Vector2(.15,.47),Vector2(0.0,.47),7)
		_curve(line,Vector2(-.15,.47),Vector2(-.27,.36),Vector2(-.27,.20),7)
		_curve(line,Vector2(-.27,-.05),Vector2(-.06,-.26),Vector2(0.0,-.5),8)
		line.remove_at(line.size()-1)
		_fill(s,line,soft,0.0,.80)
		var shine := PackedVector2Array()
		for i in 9:
			shine.append(Vector2(0.0,.20)+Vector2.from_angle(lerpf(PI*.58,PI*1.08,float(i)/8.0))*.175)
		_stroke(s,shine,.020,.060,soft,1.0,.85)
	else:
		_stroke(s,_oval(Vector2.ZERO,.48,30,.34,0.0),.030,.030,soft,0.0,.75,true)
		_stroke(s,_oval(Vector2.ZERO,.27,24,.34,0.0),.026,.026,soft,1.0,.55,true)

static func _ember(s: Shape, cut: int, soft: float) -> void:
	_glow(s,Vector2.ZERO,.5,0.0,.50)
	if cut==0:
		var flake := PackedVector2Array([Vector2(-.05,-.24),Vector2(.13,-.15),Vector2(.20,.04),Vector2(.05,.22),Vector2(-.13,.14),Vector2(-.19,-.05)])
		var heart := PackedVector2Array()
		for p in flake:
			heart.append(p*.55)
		_fill(s,flake,soft,0.0,1.0)
		_fill(s,heart,soft,1.0,.95)
	else:
		_fill(s,PackedVector2Array([Vector2(0.0,-.13),Vector2(.085,-.02),Vector2(.03,.14),Vector2(0.0,.46),Vector2(-.03,.14),Vector2(-.085,-.02)]),soft,0.0,.85)
		_disc(s,Vector2(0.0,-.03),.055,soft,1.0,1.0,10)

static func _glass(s: Shape, cut: int, soft: float) -> void:
	if cut==0:
		var line := PackedVector2Array([Vector2(-.16,-.5),Vector2(.22,-.28),Vector2(.30,.20),Vector2(-.02,.5),Vector2(-.30,.04)])
		var ridge := Vector2(.03,.02)
		_fill(s,line,soft,0.0,.36)
		_facet(s,line[0],line[1],ridge,1.0,.34)
		_facet(s,line[2],line[3],ridge,1.0,.14)
		_facet(s,line[4],line[0],ridge,0.0,.28)
		_stroke(s,line,.024,.024,soft,1.0,.90,true)
		for k: int in [0,2,3]:
			_stroke(s,PackedVector2Array([line[k],ridge]),.014,.008,soft,1.0,.50)
	else:
		var splinter := PackedVector2Array([Vector2(-.10,-.5),Vector2(.17,.24),Vector2(-.14,.46)])
		_fill(s,splinter,soft,0.0,.40)
		_facet(s,splinter[0],splinter[1],Vector2(-.04,.18),1.0,.32)
		_stroke(s,splinter,.024,.024,soft,1.0,.85,true)
