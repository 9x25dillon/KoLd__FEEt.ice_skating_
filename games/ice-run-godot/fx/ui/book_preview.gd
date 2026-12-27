extends Control
const Figure = preload("res://fx/ui/figure_draw.gd")
const Motif = preload("res://fx/ui/motif_draw.gd")
var clip: Dictionary = {}
var motif := ""
var tint := Color("a8d9ef")
var accent := Color("e3c98f")
var clock := 0.0

func _ready() -> void:
	custom_minimum_size = Vector2(320,270)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func _process(dt: float) -> void:
	clock += minf(dt,.05)
	queue_redraw()

func _draw() -> void:
	if not motif.is_empty():
		Motif.field(self,Rect2(Vector2.ZERO,size),motif,clock,18,tint,accent,.6)
	var seconds := maxf(.1,float(clip.get("duration",2.0)))
	var pose: Dictionary = Figure.pose_at(clip,fmod(clock,seconds)) if not clip.is_empty() else {}
	# The costume is the page's tint in shade and the light on it the tint itself: both light, they washed out.
	Figure.draw(self,Vector2(size.x*.5,size.y*.94),size.y*.88,pose,-18,Color(tint.lerp(Color("1d3358"),.80),1.0),tint.lerp(accent,.25))
