extends RefCounted
# The locked Serac LUT is the one source for the downhill presentation.
# The solver stays in its unrolled plane; this class only maps that plane onto
# a world whose fall line has the authored grade.

const RINK_CENTRE_Y := 18.0
const TRACK_FILE := "runtime/game/tracks/serac-act1-v2.json"

var lut: Array = []
var _along: Array[float] = []
var _height: Array[float] = []
var cursor_x := 0.0

# A packaged game carries runtime/ beside its program, not inside the package (tools/playtest.mjs, engine_link.gd).
static func track_path() -> String:
	var inside := "res://".path_join(TRACK_FILE)
	return inside if FileAccess.file_exists(inside) else OS.get_executable_path().get_base_dir().path_join(TRACK_FILE)

func _init(path: String = track_path()) -> void:
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null:
		push_error("Serac track is not packaged: %s" % path)
		return
	var root = JSON.parse_string(file.get_as_text())
	if root is Dictionary and root.get("lut") is Array:
		lut = root.lut
	_build_integrals()

func _build_integrals() -> void:
	_along.clear()
	_height.clear()
	if lut.is_empty():
		return
	_along.append(0.0)
	_height.append(0.0)
	for i in range(1,lut.size()):
		var a: Dictionary = lut[i-1]
		var b: Dictionary = lut[i]
		var dx := float(b.get("x",0.0))-float(a.get("x",0.0))
		var grade := (float(a.get("grade",0.0))+float(b.get("grade",0.0)))*.5
		_along.append(_along[-1]+dx*cos(grade))
		_height.append(_height[-1]-dx*sin(grade))

func _segment(x: float) -> Array:
	if lut.size()<2:
		return [0,0.0]
	if x<=float(lut[0].get("x",0.0)):
		return [0,0.0]
	if x>=float(lut[-1].get("x",0.0)):
		return [lut.size()-2,1.0]
	# The course never turns back uphill, so x only grows: halve, several lookups a frame and thousands for the mesh.
	var low := 0
	var high := lut.size()-1
	while high-low>1:
		var middle := (low+high)>>1
		if float(lut[middle].get("x",0.0))<x: low = middle
		else: high = middle
	var a := float(lut[low].get("x",0.0))
	var b := float(lut[high].get("x",a))
	return [low,clampf((x-a)/(b-a) if b>a else 0.0,0.0,1.0)]

func grade_at(x: float) -> float:
	if lut.is_empty():
		return 0.0
	var pair := _segment(x)
	var i: int = pair[0]
	var t: float = pair[1]
	var a: Dictionary = lut[i]
	var b: Dictionary = lut[mini(i+1,lut.size()-1)]
	return lerpf(float(a.get("grade",0.0)),float(b.get("grade",0.0)),t)

func _integral(values: Array[float], x: float) -> float:
	if lut.size()<2 or values.is_empty():
		return x
	# Before the first sample and past the last the slope carries on at that end's grade: the corridor's corners at the
	# finish lie beyond the centreline's last x, and she must not stand still there.
	for k in [0,-1]:
		var end: Dictionary = lut[k]
		var past := x-float(end.get("x",0.0))
		if (k==0 and past<0.0) or (k==-1 and past>0.0):
			var slope := float(end.get("grade",0.0))
			return float(values[k])+(past*cos(slope) if values == _along else -past*sin(slope))
	var pair := _segment(x)
	var i: int = pair[0]
	var t: float = pair[1]
	var a: Dictionary = lut[i]
	var b: Dictionary = lut[mini(i+1,lut.size()-1)]
	var xa := float(a.get("x",0.0))
	var xb := float(b.get("x",xa))
	var dx := (xb-xa)*t
	var grade_a := float(a.get("grade",0.0))
	var grade_b := float(b.get("grade",grade_a))
	var grade := lerpf(grade_a,grade_b,t)
	var partial := dx*cos(grade) if values == _along else -dx*sin(grade)
	return float(values[i])+partial

func set_cursor(x: float) -> void:
	cursor_x = x

func point(x: float, y: float, offset_height: float = 0.0) -> Vector3:
	set_cursor(x)
	return Vector3(_integral(_along,x),_integral(_height,x)+offset_height,RINK_CENTRE_Y-y)

func direction(x: float, y: float) -> Vector3:
	var grade := grade_at(cursor_x)
	return Vector3(float(x)*cos(grade),-float(x)*sin(grade),-float(y))

func yaw(x: float, y: float) -> float:
	return atan2(-float(x),float(y))

# One row across the slope: a place on the sheet `side` metres left of the centreline at a sample, and on past
# both ends of the track, where the fall line simply carries on.
func _across(sample: Dictionary, side: float, beyond: float = 0.0) -> Vector3:
	var along := Vector2(float(sample.get("hx",1.0)),float(sample.get("hy",0.0)))
	var at := Vector2(float(sample.get("x",0.0)),float(sample.get("y",0.0)))+Vector2(-along.y,along.x)*side
	var place := point(at.x,at.y)
	if beyond != 0.0:
		var grade := float(sample.get("grade",0.0))
		place += Vector3(along.x*cos(grade),-along.x*sin(grade),-along.y)*beyond
	return place

func _quad(tool: SurfaceTool, near: Array, far: Array, color: Color) -> void:
	# near and far are [left, right]. Godot draws the side a triangle is seen clockwise from: here, from above.
	var normal: Vector3 = (far[0]-near[0]).cross(near[0]-near[1]).normalized()
	if normal.y < 0.0: normal = -normal
	for corner in [near[1],near[0],far[1],near[0],far[0],far[1]]:
		tool.set_normal(normal)
		tool.set_color(color)
		tool.add_vertex(corner)

const ICE := Color("a9b4bc")
const BAND := Color("7d8a94")
const OUTSIDE := Color("4c565f")
const EDGE := Color("ff8a3d")
const FINISH_DARK := Color("1d242b")
const FINISH_LIGHT := Color("f2f6f8")
const EDGE_WIDTH := .45
const BAND_EVERY := 10.0
const RUN_IN := 40.0
const RUN_OUT := 60.0

# The slope, with what the race rules use drawn on it: the corridor the edge rule holds her to, a band every ten
# metres, and the finish. Vertex colours, so it is one surface.
func mesh(width: float = 18.0) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	if lut.size()<2:
		return ArrayMesh.new()
	var rows: Array = [[lut[0],-RUN_IN]]
	for sample in lut: rows.append([sample,0.0])
	rows.append([lut[-1],RUN_OUT])
	for i in range(rows.size()-1):
		var a: Dictionary = rows[i][0]
		var b: Dictionary = rows[i+1][0]
		var from := float(a.get("s",0.0))
		var on_track := i>0 and i<rows.size()-2
		var banded := on_track and fmod(from+.001,BAND_EVERY)<.5 and from>1.0
		var la := float(a.get("widthLeft",0.0))
		var lb := float(b.get("widthLeft",0.0))
		var ra := float(a.get("widthRight",0.0))
		var rb := float(b.get("widthRight",0.0))
		var half := maxf(width,maxf(maxf(la,lb),maxf(ra,rb))+2.0)
		var strips := [[half,half,la,lb,OUTSIDE],[la,lb,la-EDGE_WIDTH,lb-EDGE_WIDTH,EDGE],
			[-ra+EDGE_WIDTH,-rb+EDGE_WIDTH,-ra,-rb,EDGE],[-ra,-rb,-half,-half,OUTSIDE]]
		if i>=rows.size()-4 and on_track:
			# The last metre is the finish, chequered.
			for k in 20:
				var u := float(k)/20.0
				var v := float(k+1)/20.0
				strips.append([lerpf(la,-ra,u),lerpf(lb,-rb,u),lerpf(la,-ra,v),lerpf(lb,-rb,v),FINISH_LIGHT if (k+i)%2==0 else FINISH_DARK])
		else:
			strips.append([la-EDGE_WIDTH,lb-EDGE_WIDTH,-ra+EDGE_WIDTH,-rb+EDGE_WIDTH,BAND if banded else ICE])
		for t in strips:
			_quad(tool,[_across(a,t[0],rows[i][1]),_across(a,t[2],rows[i][1])],
				[_across(b,t[1],rows[i+1][1]),_across(b,t[3],rows[i+1][1])],t[4])
	return tool.commit()

# Where a marker pole stands: both edges of the corridor every `every` metres, so a turn shows before she is in it.
func edge_places(every: float = 8.0) -> Array[Vector3]:
	var places: Array[Vector3] = []
	var next := 0.0
	for sample in lut:
		if float(sample.get("s",0.0))+.001<next: continue
		next += every
		places.append(_across(sample,float(sample.get("widthLeft",0.0))))
		places.append(_across(sample,-float(sample.get("widthRight",0.0))))
	return places
