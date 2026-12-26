extends Control
const Kit = preload("res://fx/ui/ui_kit.gd")
var reading: Dictionary = {}
var title := "Controller"

func _ready() -> void:
	custom_minimum_size = Vector2(440,220)

func _draw() -> void:
	var k := minf(size.x/440.0,size.y/220.0)
	draw_set_transform(Vector2((size.x-440*k)*.5,0),0,Vector2.ONE*k)
	Kit.panel(self,Rect2(10,26,420,174),Kit.PANEL_SOFT,Kit.LINE,35)
	Kit.text(self,Vector2(24,22),title,20)
	var axes: Array = reading.get("axes",[0,0,0,0])
	var buttons: Array = reading.get("buttons",[])
	for i in 2:
		var at := Vector2(110+i*155,126)
		draw_circle(at,34,Kit.NIGHT)
		draw_circle(at+Vector2(float(axes[i*2]),float(axes[i*2+1]))*22,13,Kit.ICE)
	for i in 4:
		var at := Vector2(352,115)+Vector2(sin(i*PI*.5),cos(i*PI*.5))*24
		var active := buttons.size()>i and float(buttons[i])>.5
		draw_circle(at,12,Kit.GOLD if active else Kit.LINE)
		Kit.text(self,at+Vector2(-6,7),["A","B","Y","X"][i],18,Kit.NIGHT)
	for i in 2:
		var held := float(buttons[6+i]) if buttons.size()>7 else 0.0
		draw_rect(Rect2(38+i*275,45,90,8),Kit.LINE)
		draw_rect(Rect2(38+i*275,45,90*held,8),Kit.MINT)
