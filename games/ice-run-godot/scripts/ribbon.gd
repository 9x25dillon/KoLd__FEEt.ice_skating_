extends Control
var lean := 0.0
var knee := 0.0
var edge := ""
var on_circuit := false

func _draw() -> void:
	var center := Vector2(size.x*.5,size.y-32)
	var points := PackedVector2Array()
	for i in range(61):
		var x := (float(i)/60.0-.5)*210
		points.append(center+Vector2(x,-lean*x*x*.009))
	var line_col := Color("44f5ff") if on_circuit else Color("b1cbd3")
	var dot_col := Color("ffd66b") if on_circuit else Color("e0c6a0")
	var text_col := Color("7fe8dc") if on_circuit else Color("99acb8")
	draw_polyline(points,line_col,1.8+absf(lean)*2,true)
	draw_circle(center+Vector2((knee-.5)*210,-lean*pow((knee-.5)*210,2)*.009),3.4 if on_circuit else 3.0,dot_col)
	var font := ThemeDB.fallback_font
	draw_string(font,center+Vector2(-60,23),edge,HORIZONTAL_ALIGNMENT_CENTER,120,11,text_col)

func update_state(frame: Dictionary) -> void:
	lean = float(frame.state.lean)
	knee = float(frame.state.knee)
	edge = "  /  ".join(frame.edge)
	on_circuit = str(frame.get("venue","")) == "silicon-bus"
	queue_redraw()
