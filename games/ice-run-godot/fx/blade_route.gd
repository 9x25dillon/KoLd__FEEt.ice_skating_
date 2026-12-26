extends Node3D
# Draws the blade route (tools/ice-lab/game/route.ts, sent as frame.pack.route): the line on the ice,
# the arc of the flight above it, and the marks where something happens. It lives in the world.
#
# The points come only when the line is new; between those frames this keeps its own copy and moves
# along it. Nothing here steers her: it is paint.
const SimSpace = preload("res://scripts/sim_space.gd")

const LIFT := .016            # m above the ice, under the boost's own line
const HALF_WIDE := .155       # m: about a boot either side of the blade
const MARKS := 10
const MARK_SIZE := {"load":.62,"pick":.95,"takeoff":.95,"land":.85,"centre":1.1,"change":.5}
const MARK_KIND := {"load":0,"pick":1,"takeoff":2,"land":3,"centre":4,"change":5}
const MARK_TINT := {"load":Color("ff7088"),"pick":Color("fff4dc"),"takeoff":Color("fff4dc"),"land":Color("9effcc"),"centre":Color("bfe8ff"),"change":Color("bfe8ff")}
const FIELDS := 6             # numbers to a point: x, y, z, speed, curve, phase
const AIR := 4                # route.ts PHASES

var route_id := -1
var at_points: PackedVector3Array = []
var far: PackedFloat32Array = []
var line_node: MeshInstance3D
var line_material: ShaderMaterial
var arc_node: MeshInstance3D
var arc_material: StandardMaterial3D
var marks: Array[MeshInstance3D] = []
var labels: Array[Label3D] = []
var mark_far := PackedFloat32Array()
var travelled := 0.0
var shown := 0.0
var on_line := 1.0
## Drawn for a player who asked for less: 0..1.
var strength := 1.0

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	line_material = ShaderMaterial.new()
	line_material.shader = load("res://fx/blade_route.gdshader")
	line_node = MeshInstance3D.new()
	line_node.material_override = line_material
	line_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(line_node)
	arc_material = StandardMaterial3D.new()
	arc_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	arc_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	arc_material.vertex_color_use_as_albedo = true
	arc_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	arc_material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	arc_node = MeshInstance3D.new()
	arc_node.material_override = arc_material
	arc_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(arc_node)
	var mark_material := ShaderMaterial.new()
	mark_material.shader = load("res://fx/route_mark.gdshader")
	mark_far.resize(MARKS)
	for i in MARKS:
		var plane := PlaneMesh.new()
		plane.size = Vector2(1,1)
		var mark := MeshInstance3D.new()
		mark.mesh = plane
		mark.material_override = mark_material
		mark.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mark.visible = false
		add_child(mark)
		marks.append(mark)
		var sign := Label3D.new()
		sign.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		sign.no_depth_test = false
		sign.pixel_size = .0032
		sign.font_size = 48
		sign.outline_size = 10
		sign.outline_modulate = Color(.02,.05,.09,.75)
		sign.visible = false
		add_child(sign)
		labels.append(sign)

func clear() -> void:
	route_id = -1
	shown = 0.0
	visible = false

func drive(route: Dictionary, state: Dictionary, beat: float, dt: float) -> void:
	var step := clampf(dt,.0001,.05)
	var there := not route.is_empty()
	if there and route.has("points") and int(route.id)!=route_id:
		build(route)
	# Until this line's points have arrived there is nothing true to draw.
	there = there and int(route.get("id",-1))==route_id and at_points.size()>2
	shown = move_toward(shown,1.0 if there else 0.0,step*(2.2 if there else 4.0))
	visible = shown>.01
	if not visible or not there:
		apply_strength(beat)
		return
	var index := clampi(int(route.get("at",0)),0,far.size()-1)
	# The route counts whole points; she moves between them.
	var target := far[index]
	travelled = target if absf(target-travelled)>3.0 else lerpf(travelled,target,1.0-exp(-14.0*step))
	on_line = lerpf(on_line,clampf(float(route.get("on",1.0)),0.0,1.0),1.0-exp(-6.0*step))
	line_material.set_shader_parameter("speed_now",Vector2(float(state.vel.x),float(state.vel.y)).length())
	apply_strength(beat)
	place_marks(route)

func apply_strength(beat: float) -> void:
	line_material.set_shader_parameter("at",travelled)
	line_material.set_shader_parameter("on_line",on_line)
	line_material.set_shader_parameter("gain",shown*strength)
	line_material.set_shader_parameter("beat",beat)
	arc_material.albedo_color = Color(1,1,1,shown*strength)

func build(route: Dictionary) -> void:
	route_id = int(route.id)
	travelled = 0.0
	var raw: Array = route.points
	var count := raw.size()/FIELDS
	at_points.clear()
	far.clear()
	if count<3:
		return
	var on_ice := PackedVector3Array()
	var total := 0.0
	for i in count:
		var k := i*FIELDS
		var p := SimSpace.point(raw[k],raw[k+1],LIFT)
		if i>0: total += p.distance_to(on_ice[i-1])
		on_ice.append(p)
		far.append(total)
		at_points.append(p+Vector3.UP*float(raw[k+2]))
	var vertices := PackedVector3Array()
	var uvs := PackedVector2Array()
	var custom := PackedFloat32Array()
	var indices := PackedInt32Array()
	for i in count:
		var k := i*FIELDS
		var along := on_ice[mini(i+1,count-1)]-on_ice[maxi(i-1,0)]
		var side := Vector3(-along.z,0,along.x).normalized()
		# It tapers in from her feet and out at the end.
		var wide := HALF_WIDE*smoothstep(0.0,1.2,far[i]+.25)*(1.0-.7*smoothstep(total-1.5,total,far[i]))
		for e in 2:
			vertices.append(on_ice[i]+side*wide*(1.0 if e==1 else -1.0))
			uvs.append(Vector2(far[i],float(e)))
			custom.append_array(PackedFloat32Array([float(raw[k+5]),float(raw[k+4]),float(raw[k+3]),far[i]/maxf(total,.01)]))
		if i>0:
			var b := i*2
			indices.append_array(PackedInt32Array([b-2,b-1,b,b-1,b+1,b]))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_CUSTOM0] = custom
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays,[],{},Mesh.ARRAY_CUSTOM_RGBA_FLOAT<<Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
	line_node.mesh = mesh
	build_arcs(raw,count)

# The flights: a thread through the air where her hips should pass, brightest at the top, and droplines.
func build_arcs(raw: Array, count: int) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var any := false
	for i in range(1,count):
		if int(raw[i*FIELDS+5])!=AIR or int(raw[(i-1)*FIELDS+5])!=AIR:
			continue
		any = true
		var a := at_points[i-1]
		var b := at_points[i]
		var rise := clampf(float(raw[i*FIELDS+2])*2.2,.15,1.0)
		var along := (b-a).normalized()
		var side := along.cross(Vector3.UP).normalized()*.014
		var up := side.cross(along).normalized()*.014
		var colour := Color(1.0,.92,.70,.35+.45*rise)
		for edge in [side,up]:
			for v in [a-edge,a+edge,b+edge,a-edge,b+edge,b-edge]:
				st.set_color(colour)
				st.add_vertex(v)
		if i%3==0:
			var foot := Vector3(b.x,LIFT,b.z)
			var thin := along*.004
			for v in [foot-thin,foot+thin,b+thin,foot-thin,b+thin,b-thin]:
				st.set_color(Color(1.0,.92,.70,.16))
				st.add_vertex(v)
	arc_node.mesh = st.commit() if any else null

func place_marks(route: Dictionary) -> void:
	var list: Array = route.get("marks",[])
	var momentum: Dictionary = route.get("momentum",{})
	var brought := Vector3(float(momentum.get("along",0)),float(momentum.get("round",0)),float(momentum.get("up",0)))
	var next_takeoff := true
	for i in MARKS:
		if i>=list.size():
			marks[i].visible = false
			labels[i].visible = false
			continue
		var m: Dictionary = list[i]
		var kind := str(m.kind)
		var at := SimSpace.point(m.x,m.y,LIFT+.004+.0007*float(i))
		var way := SimSpace.direction(m.dx,m.dy)
		var here := far_of(at)
		var ahead := here-travelled
		var mark := marks[i]
		mark.visible = ahead>-.6 and ahead<20.0
		labels[i].visible = false
		if not mark.visible:
			continue
		var size: float = MARK_SIZE.get(kind,.8)
		# The quad's top edge (its -z) lies along her way.
		mark.global_transform = Transform3D(Basis.looking_at(way,Vector3.UP).scaled_local(Vector3(size,1,size)),at)
		var near := 1.0-smoothstep(0.0,5.0,maxf(ahead,0.0))
		mark.set_instance_shader_parameter("kind",int(MARK_KIND.get(kind,2)))
		mark.set_instance_shader_parameter("turns",clampf(float(m.get("turns",1)),0.0,4.0))
		mark.set_instance_shader_parameter("near",near)
		mark.set_instance_shader_parameter("tint",MARK_TINT.get(kind,Color.WHITE))
		mark.set_instance_shader_parameter("fade",shown*strength*smoothstep(-.6,0.0,ahead)*(1.0-smoothstep(14.0,20.0,ahead)))
		var takeoff := kind=="pick" or kind=="takeoff"
		# Only the takeoff she is coming to shows what she is bringing to it.
		mark.set_instance_shader_parameter("momentum",brought if takeoff and next_takeoff else Vector3.ZERO)
		if takeoff and next_takeoff and ahead>-.3:
			next_takeoff = false
			labels[i].visible = true
			labels[i].text = str(m.get("label",""))
			labels[i].global_position = at+Vector3(0,.42,0)
			labels[i].modulate = Color(1.0,.95,.82,shown*strength*(.35+.65*near))

# Metres along the line of the point nearest a place on it.
func far_of(at: Vector3) -> float:
	var best := INF
	var out := 0.0
	for i in at_points.size():
		var p := at_points[i]
		var d := Vector2(p.x-at.x,p.z-at.z).length_squared()
		if d<best:
			best = d
			out = far[i]
	return out
