extends RefCounted
# The locked Serac LUT is the one source for the downhill presentation.
# The solver stays in its unrolled plane; this class only maps that plane onto
# a world whose fall line has the authored grade.

const RINK_CENTRE_Y := 18.0
const TRACK_PATH := "res://runtime/game/tracks/serac-act1-v2.json"

var lut: Array = []
var _along: Array[float] = []
var _height: Array[float] = []
var cursor_x := 0.0

func _init(path: String = TRACK_PATH) -> void:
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
	for i in range(lut.size()-1):
		var a := float(lut[i].get("x",0.0))
		var b := float(lut[i+1].get("x",a))
		if x<=b:
			var t := (x-a)/(b-a) if b>a else 0.0
			return [i,clampf(t,0.0,1.0)]
	return [lut.size()-2,1.0]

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

func mesh(width: float = 18.0) -> ArrayMesh:
	var result := ArrayMesh.new()
	if lut.size()<2:
		return result
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	for i in range(lut.size()):
		var sample: Dictionary = lut[i]
		var x := float(sample.get("x",0.0))
		var centre_y := float(sample.get("y",0.0))
		var half_width := maxf(width,maxf(float(sample.get("widthLeft",0.0))+2.0,float(sample.get("widthRight",0.0))+2.0))
		vertices.append(point(x,centre_y-half_width))
		vertices.append(point(x,centre_y+half_width))
	for i in range(lut.size()-1):
		var n := i*2
		indices.append_array([n,n+2,n+1,n+1,n+2,n+3])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_INDEX] = indices
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	return result
