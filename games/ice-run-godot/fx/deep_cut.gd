extends Node3D
# The deeper cut, seen: the groove a loaded blade leaves in the ice, the shavings it throws, and the
# bite under the blade that tells the player how much of the grip is left.
#
# Add it to the world, not under the skater, and give it one frame at a time with drive(). It reads
# frame.pack.cut {foot, depth, press, used} and the blades' contacts in frame.state, and writes nothing
# back. There is no _process: every age is measured on `clock`, which only drive() moves, so a paused
# game is a still one.
#
# Three draw calls: one mesh for the grooves of both blades, one MultiMesh of flakes, and one MultiMesh
# of a single quad drawn for each blade, so a step can cool on the foot it left while it warms on the new
# one. The shaders do the fading, the flight and the melting; a point or a flake is written when it is
# born and then left alone.
#
# From the engine: which blade, how deep, how hard, how much of its grip. Authored: every constant below,
# the look of the groove (fx/deep_groove.gdshader), of the flakes (fx/ice_shaving.gdshader) and of the
# bite (fx/bite_glow.gdshader).
const SimSpace = preload("res://scripts/sim_space.gd")

# The groove.
const POINTS := 260            # both blades together
const POINT_GAP := .04         # m between points
const POINT_GAP_FAST := .085   # m; one frame's travel longer than this is filled in along its curve
const GAP_NEVER := .35         # m; further than this in one frame is a jump, a fall or a reset
const STILL := .0015           # m; less than this is not travel, and has no direction to trust
const CUT_ON := .12            # press that opens a groove
const CUT_OFF := .08           # and the lower one that closes it, so it does not stutter at the edge
const DEPTH_LIGHT := .0002     # m
const DEPTH_DEEP := .0012      # m
const GROOVE_LASTS := 9.0      # s
const GROOVE_FADES := 3.0      # s, the last of them
const TAPER := .14             # m over which either end comes to a point
const GROOVE_LIFT := .004      # m above the ice
const BEND_OVER := .22         # m of travel the curve is averaged over
const BEND_FULL := .16         # 1/m; a curve tighter than about 6 m throws everything to the outside

# The shavings.
const FLAKES := 260
const FLAKE_BENDS := 7         # segments along a curl
const FLAKES_FOR := 16.0       # flakes a second for each unit of press x speed x used
const FLAKES_MOST := 105.0     # a second
const FLAKES_A_FRAME := 7
const POWDER_SHARE := .6       # the rest are curls

# The bite.
const BITE_LONG := .52         # m along the blade
const BITE_WIDE := .42         # m across it
const BITE_LIFT := .007        # m above the ice
const BITE_FROM := .04         # press below this leaves the ice alone
const BITE_WARMS := 15.0       # heat gained a second
const BITE_COOLS := .25        # s from full to nothing once released
const SLIP_AT := .92           # of the grip in use
const SLIP_CLEAR := .88        # it has to come back to here before the warning lifts

# Drawn in this order, under the light of the boost (fx/boost_fx.gd leaves its own at 0).
const GROOVE_ORDER := -3
const BITE_ORDER := -2
const FLAKE_ORDER := -1

const P_NOW := &"now"
const P_TINT := &"ice_tint"
const P_TAIL_BORN := &"tail_born"
const P_TAIL_SPAN := &"tail_span"
const P_CROWD := &"crowd"
const P_GLINT := &"glint"
const P_TREMBLE := &"tremble"

## Photosensitivity: arena.gd's flash_policy. 0 takes away the glints and the trembling; the frayed
## shape of the warning stays.
var flash_policy := 1.0
## The colour of the light inside the ice.
var ice_tint := Color("bfe6ff")

var clock := 0.0
var rng := RandomNumberGenerator.new()

# What the engine says this frame.
var foot := -1
var press := 0.0
var used := 0.0
var depth := 0.0
var pace := 0.0
var touching: Array[bool] = [false,false]
var touch_at: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]

# What each blade has been doing.
var tracked: Array[bool] = [false,false]
var last_at: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var way: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var bend: Array[float] = [0.0,0.0]          # 1/m, positive to the left
var ran: Array[float] = [0.0,0.0]           # m since this groove opened
var began: Array[float] = [0.0,0.0]         # where its pattern starts, so no two grooves are chipped alike
var tip_of: Array[int] = [-1,-1]            # the point still under the blade, -1 when it is not cutting

# The groove's points, by seat in the ring.
var next_seat := 0
var held := 0
var last_cut_at := -1000.0
var stale := false
var at_of := PackedVector3Array()
var way_of := PackedVector3Array()
var far_of := PackedFloat32Array()
var born_of := PackedFloat32Array()
var depth_of := PackedFloat32Array()
var press_of := PackedFloat32Array()
var used_of := PackedFloat32Array()
var lean_of := PackedFloat32Array()
var taper_of := PackedFloat32Array()
var prev_of := PackedInt32Array()
var next_of := PackedInt32Array()

# The same points as the mesh wants them, two vertices each; only what changed is written.
var g_vertex := PackedVector3Array()
var g_normal := PackedVector3Array()
var g_tangent := PackedFloat32Array()
var g_uv := PackedVector2Array()
var g_uv2 := PackedVector2Array()
var g_colour := PackedColorArray()
var g_index := PackedInt32Array()
var g_arrays: Array = []
var groove_mesh: ArrayMesh
var groove_node: MeshInstance3D
var groove_material: ShaderMaterial

var flakes: MultiMesh
var flake_node: MultiMeshInstance3D
var flake_material: ShaderMaterial
var flake_seat := 0
var flakes_held := 0
var flake_born := PackedFloat32Array()
var flakes_until := -1000.0
var owed := 0.0

var bite: MultiMesh
var bite_node: MultiMeshInstance3D
var bite_material: ShaderMaterial
var heat: Array[float] = [0.0,0.0]
var fray: Array[float] = [0.0,0.0]
var bite_press: Array[float] = [0.0,0.0]
var bite_lean: Array[float] = [0.0,0.0]
var bite_way: Array[Vector3] = [Vector3.FORWARD,Vector3.FORWARD]
var bite_at: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]

var slipping := false
var felt_press := 0.0
var felt_used := 0.0

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	rng.seed = 41
	make_groove()
	make_flakes()
	make_bite()
	clear()

func make_groove() -> void:
	groove_material = ShaderMaterial.new()
	groove_material.shader = load("res://fx/deep_groove.gdshader")
	groove_material.render_priority = GROOVE_ORDER
	groove_material.set_shader_parameter(&"lasts",GROOVE_LASTS)
	groove_material.set_shader_parameter(&"fades",GROOVE_FADES)
	groove_mesh = ArrayMesh.new()
	groove_node = MeshInstance3D.new()
	groove_node.mesh = groove_mesh
	groove_node.material_override = groove_material
	groove_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	groove_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,4,120))
	add_child(groove_node)
	at_of.resize(POINTS)
	way_of.resize(POINTS)
	far_of.resize(POINTS)
	born_of.resize(POINTS)
	depth_of.resize(POINTS)
	press_of.resize(POINTS)
	used_of.resize(POINTS)
	lean_of.resize(POINTS)
	taper_of.resize(POINTS)
	prev_of.resize(POINTS)
	next_of.resize(POINTS)
	g_vertex.resize(POINTS*2)
	g_normal.resize(POINTS*2)
	g_tangent.resize(POINTS*8)
	g_uv.resize(POINTS*2)
	g_uv2.resize(POINTS*2)
	g_colour.resize(POINTS*2)
	g_index.resize(POINTS*6)
	g_normal.fill(Vector3.UP)
	# An empty seat still needs a tangent of length one: nothing can be packed from a zero.
	for i in POINTS*2:
		g_tangent[i*4] = 1.0
		g_tangent[i*4+3] = 1.0
	g_arrays.resize(Mesh.ARRAY_MAX)

func make_flakes() -> void:
	flake_material = ShaderMaterial.new()
	flake_material.shader = load("res://fx/ice_shaving.gdshader")
	flake_material.render_priority = FLAKE_ORDER
	flakes = MultiMesh.new()
	flakes.transform_format = MultiMesh.TRANSFORM_3D
	flakes.use_custom_data = true
	flakes.mesh = flake_strip()
	flakes.instance_count = FLAKES
	flake_node = MultiMeshInstance3D.new()
	flake_node.multimesh = flakes
	flake_node.material_override = flake_material
	flake_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	flake_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,6,120))
	add_child(flake_node)
	flake_born.resize(FLAKES)

# A flat strip one metre long and one across; the shader curls it and gives it its size.
func flake_strip() -> ArrayMesh:
	var spots := PackedVector3Array()
	var ups := PackedVector3Array()
	var order := PackedInt32Array()
	for k in FLAKE_BENDS+1:
		var x := float(k)/float(FLAKE_BENDS)-.5
		spots.append(Vector3(x,0,-.5))
		spots.append(Vector3(x,0,.5))
		ups.append(Vector3.UP)
		ups.append(Vector3.UP)
		if k>0:
			var i := k*2
			order.append_array(PackedInt32Array([i-2,i,i-1,i-1,i,i+1]))
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = spots
	arrays[Mesh.ARRAY_NORMAL] = ups
	arrays[Mesh.ARRAY_INDEX] = order
	var strip := ArrayMesh.new()
	strip.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	return strip

func make_bite() -> void:
	bite_material = ShaderMaterial.new()
	bite_material.shader = load("res://fx/bite_glow.gdshader")
	bite_material.render_priority = BITE_ORDER
	var plane := PlaneMesh.new()
	plane.size = Vector2(BITE_LONG,BITE_WIDE)
	bite = MultiMesh.new()
	bite.transform_format = MultiMesh.TRANSFORM_3D
	bite.use_custom_data = true
	bite.mesh = plane
	bite.instance_count = 2
	bite_node = MultiMeshInstance3D.new()
	bite_node.multimesh = bite
	bite_node.material_override = bite_material
	bite_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	bite_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,4,120))
	add_child(bite_node)

func clear() -> void:
	if groove_mesh==null:
		return
	clock = 0.0
	foot = -1
	press = 0.0
	used = 0.0
	depth = 0.0
	for side in 2:
		touching[side] = false
		tracked[side] = false
		way[side] = Vector3.ZERO
		bend[side] = 0.0
		ran[side] = 0.0
		tip_of[side] = -1
		heat[side] = 0.0
		fray[side] = 0.0
		hide_bite(side)
	next_seat = 0
	held = 0
	last_cut_at = -1000.0
	stale = false
	prev_of.fill(-1)
	next_of.fill(-1)
	g_index.fill(0)
	groove_mesh.clear_surfaces()
	groove_node.visible = false
	flake_seat = 0
	flakes_held = 0
	flakes_until = -1000.0
	owed = 0.0
	for i in FLAKES:
		# Born long ago and with no size: the shader folds it away.
		flakes.set_instance_transform(i,Transform3D(Basis(Vector3.ZERO,Vector3.ZERO,Vector3(-1000,1,0)),Vector3.ZERO))
		flakes.set_instance_custom_data(i,Color(0,0,0,0))
	flake_node.visible = false
	bite_node.visible = false
	slipping = false
	felt_press = 0.0
	felt_used = 0.0

func drive(frame: Dictionary, skater: Node3D, camera: Camera3D, dt: float) -> void:
	if groove_mesh==null:
		return
	var passed := clampf(dt,0.0,.05)
	clock += passed
	var s := part(frame,"state")
	read_cut(part(part(frame,"pack"),"cut"),passed)
	read_blades(s,skater)
	var vel := part(s,"vel")
	pace = Vector2(number(vel,"x"),number(vel,"y")).length()
	for side in 2:
		follow(side)
	feel(passed)
	lay_groove()
	throw_flakes(camera,passed)
	show_bite(skater,passed)

## For the rumble and the sound to follow: how hard the blade is in the ice, how much of its grip is in
## use, and whether the warning is showing.
func grip_hint() -> Dictionary:
	return {"press":felt_press,"used":felt_used,"near_slip":slipping}

# ── what the engine says ────────────────────────────────────────────────────

# A part of the frame that may be missing, or null.
func part(from: Dictionary, key: String) -> Dictionary:
	var found: Variant = from.get(key)
	if found is Dictionary:
		return found
	return {}

func number(from: Dictionary, key: String, otherwise := 0.0) -> float:
	var found: Variant = from.get(key)
	if found is float or found is int:
		return float(found)
	return otherwise

func read_cut(cut: Dictionary, passed: float) -> void:
	foot = int(number(cut,"foot",-1.0))
	press = clampf(number(cut,"press"),0.0,1.0)
	used = clampf(number(cut,"used"),0.0,1.0)
	var deep := number(cut,"depth",lerpf(DEPTH_LIGHT,DEPTH_DEEP,press))
	# Eased, so the groove widens along its length and never in a step.
	depth = lerpf(depth,maxf(deep,0.0),1.0-exp(-16.0*passed))

func read_blades(s: Dictionary, skater: Node3D) -> void:
	touching[0] = false
	touching[1] = false
	if bool(s.get("fallen",false)) or int(number(part(s,"jump"),"phase"))==2:
		return
	# A stroke draws her blades where a skater's are, not where the solver stands them (skater.gd trace_shift): the cut
	# goes with them, and stops with one she has lifted.
	var lifted: int = skater.lifted_blade() if skater!=null else -1
	var blades: Variant = s.get("blade")
	if not (blades is Array):
		return
	var pair: Array = blades
	for side in mini(2,pair.size()):
		if not (pair[side] is Dictionary):
			continue
		var blade: Dictionary = pair[side]
		if side==lifted or not bool(blade.get("inContact",false)):
			continue
		var contact := part(blade,"contact")
		if contact.is_empty():
			continue
		touching[side] = true
		touch_at[side] = SimSpace.point(number(contact,"x"),number(contact,"y"),0.0)
		if skater!=null: touch_at[side] += skater.trace_shift[side]

# ── the groove ──────────────────────────────────────────────────────────────

# One blade, one frame: where it went, which way it is bending, and whether it is cutting.
func follow(side: int) -> void:
	if not touching[side]:
		end_groove(side)
		tracked[side] = false
		return
	var at := touch_at[side]
	if not tracked[side]:
		tracked[side] = true
		last_at[side] = at
		way[side] = Vector3.ZERO
		bend[side] = 0.0
	var moved := at-last_at[side]
	var gone := moved.length()
	var joint := way[side]
	if gone>GAP_NEVER:
		# Put somewhere else: a new groove, never a strip across the ice between.
		end_groove(side)
		last_at[side] = at
		way[side] = Vector3.ZERO
		bend[side] = 0.0
		gone = 0.0
	elif gone>STILL:
		var heading := moved/gone
		if way[side]==Vector3.ZERO:
			joint = heading
		elif way[side].dot(heading)<.25:
			# A turn on the spot, or a rebound off the boards: the cusp belongs to two grooves.
			end_groove(side)
			joint = heading
			bend[side] = 0.0
		else:
			joint = (way[side]+heading).normalized()
			var curve := way[side].cross(heading).y/gone
			bend[side] = lerpf(bend[side],clampf(curve,-3.0,3.0),1.0-exp(-gone/BEND_OVER))
		way[side] = heading
	var open := tip_of[side]>=0
	if side!=foot or press<(CUT_OFF if open else CUT_ON):
		end_groove(side)
	elif not open:
		open_groove(side,at)
	elif gone>STILL:
		carry_groove(side,last_at[side],at,joint,gone)
	else:
		# Standing on it still presses it deeper.
		set_point(tip_of[side],at_of[tip_of[side]],way_of[tip_of[side]],ran[side],side,1.0)
	if gone>STILL:
		last_at[side] = at

func outside_of(side: int) -> float:
	# Bending left puts the load, and everything thrown, on the right.
	return clampf(bend[side]/BEND_FULL,-1.0,1.0)

func open_groove(side: int, at: Vector3) -> void:
	ran[side] = 0.0
	began[side] = rng.randf_range(0.0,60.0)
	var seat := take_seat()
	press_of[seat] = press
	used_of[seat] = used
	depth_of[seat] = depth
	lean_of[seat] = outside_of(side)
	tip_of[side] = seat
	set_point(seat,at,way[side] if way[side]!=Vector3.ZERO else Vector3.FORWARD,0.0,side,1.0)

func carry_groove(side: int, start: Vector3, finish: Vector3, joint: Vector3, gone: float) -> void:
	var tip := tip_of[side]
	var before := prev_of[tip]
	if before>=0 and gone<=POINT_GAP_FAST and at_of[tip].distance_to(at_of[before])<POINT_GAP:
		# Not far enough for a point of its own yet: the end goes along with the blade.
		ran[side] += gone
		set_point(tip,finish,way[side],ran[side],side,1.0)
		return
	# The point it leaves behind faces halfway between how it came and how it went.
	way_of[tip] = joint
	write_point(tip)
	var press_was := press_of[tip]
	var used_was := used_of[tip]
	var depth_was := depth_of[tip]
	var lean_was := lean_of[tip]
	# One frame's travel as a curve that leaves along the joint and ends where the blade is.
	var lead := joint*gone
	var rest := finish-start-lead
	var pieces := maxi(1,ceili(gone/POINT_GAP_FAST))
	for k in pieces:
		var t := float(k+1)/float(pieces)
		var seat := take_seat()
		press_of[seat] = press_was
		used_of[seat] = used_was
		depth_of[seat] = depth_was
		lean_of[seat] = lean_was
		join(tip,seat)
		tip_of[side] = seat
		set_point(seat,start+lead*t+rest*t*t,(lead+rest*2.0*t).normalized(),ran[side]+gone*t,side,t)
		tip = seat
	ran[side] += gone

# Puts a point down, its load `t` of the way from what it already holds to what the blade carries now.
func set_point(seat: int, at: Vector3, along: Vector3, far: float, side: int, t: float) -> void:
	at_of[seat] = Vector3(at.x,GROOVE_LIFT,at.z)
	way_of[seat] = along
	far_of[seat] = began[side]+far
	born_of[seat] = clock
	press_of[seat] = lerpf(press_of[seat],press,t)
	used_of[seat] = lerpf(used_of[seat],used,t)
	depth_of[seat] = lerpf(depth_of[seat],depth,t)
	lean_of[seat] = lerpf(lean_of[seat],outside_of(side),t)
	taper_of[seat] = smoothstep(0.0,TAPER,far)
	last_cut_at = clock
	write_point(seat)

func end_groove(side: int) -> void:
	var seat := tip_of[side]
	tip_of[side] = -1
	if seat<0:
		return
	# The blade leaves the ice over a hand's width, not at a wall.
	var last := far_of[seat]
	while seat>=0 and last-far_of[seat]<TAPER:
		taper_of[seat] = minf(taper_of[seat],smoothstep(0.0,TAPER,last-far_of[seat]))
		write_point(seat)
		seat = prev_of[seat]

func take_seat() -> int:
	var seat := next_seat
	next_seat = (next_seat+1)%POINTS
	held = mini(held+1,POINTS)
	# Whatever came after the point that sat here starts its groove without it.
	var after := next_of[seat]
	if after>=0:
		prev_of[after] = -1
		unlink(after)
	for side in 2:
		if tip_of[side]==seat:
			tip_of[side] = -1
	prev_of[seat] = -1
	next_of[seat] = -1
	unlink(seat)
	return seat

# Two triangles a seat, for the piece of groove that ends there.
func join(before: int, seat: int) -> void:
	prev_of[seat] = before
	next_of[before] = seat
	var i := seat*6
	var a := before*2
	var b := seat*2
	g_index[i] = a
	g_index[i+1] = b
	g_index[i+2] = a+1
	g_index[i+3] = a+1
	g_index[i+4] = b
	g_index[i+5] = b+1
	stale = true

func unlink(seat: int) -> void:
	for i in 6:
		g_index[seat*6+i] = 0
	stale = true

func write_point(seat: int) -> void:
	var along := way_of[seat]
	var load_here := Color(press_of[seat],used_of[seat],lean_of[seat]*.5+.5,taper_of[seat])
	for k in 2:
		var v := seat*2+k
		g_vertex[v] = at_of[seat]
		g_uv[v] = Vector2(far_of[seat],-1.0 if k==0 else 1.0)
		g_uv2[v] = Vector2(born_of[seat],depth_of[seat])
		g_colour[v] = load_here
		g_tangent[v*4] = along.x
		g_tangent[v*4+1] = 0.0
		g_tangent[v*4+2] = along.z
	stale = true

func lay_groove() -> void:
	var showing := held>1 and clock-last_cut_at<GROOVE_LASTS
	groove_node.visible = showing
	if not showing:
		return
	if stale:
		stale = false
		# Oldest first, so where two grooves cross the new one is cut through the old.
		var order := g_index.slice(next_seat*6)
		order.append_array(g_index.slice(0,next_seat*6))
		g_arrays[Mesh.ARRAY_VERTEX] = g_vertex
		g_arrays[Mesh.ARRAY_NORMAL] = g_normal
		g_arrays[Mesh.ARRAY_TANGENT] = g_tangent
		g_arrays[Mesh.ARRAY_TEX_UV] = g_uv
		g_arrays[Mesh.ARRAY_TEX_UV2] = g_uv2
		g_arrays[Mesh.ARRAY_COLOR] = g_colour
		g_arrays[Mesh.ARRAY_INDEX] = order
		groove_mesh.clear_surfaces()
		groove_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,g_arrays)
		# Let go of them, or the next write to each would copy it whole.
		g_arrays.fill(null)
	# When the ring is full its oldest points are taken before their nine seconds are up. They are faded
	# out first, by how near they are to being taken.
	var oldest := next_seat if held==POINTS else 0
	var spread := clock-born_of[oldest]
	groove_material.set_shader_parameter(P_NOW,clock)
	groove_material.set_shader_parameter(P_TINT,ice_tint)
	groove_material.set_shader_parameter(P_TAIL_BORN,born_of[oldest])
	groove_material.set_shader_parameter(P_TAIL_SPAN,clampf(spread*.22,.12,1.4))
	groove_material.set_shader_parameter(P_CROWD,smoothstep(.72,1.0,float(held)/float(POINTS)))

# ── the shavings ────────────────────────────────────────────────────────────

func throw_flakes(camera: Camera3D, passed: float) -> void:
	var cutting := foot>=0 and foot<2 and touching[foot] and tip_of[foot]>=0 and way[foot]!=Vector3.ZERO
	if cutting:
		var rate := minf(FLAKES_FOR*press*pace*used,FLAKES_MOST)
		if camera!=null:
			# From across the rink a flake is less than a pixel.
			rate *= 1.0-.75*smoothstep(16.0,42.0,camera.global_position.distance_to(touch_at[foot]))
		owed = minf(owed+rate*passed,float(FLAKES_A_FRAME))
		while owed>=1.0:
			owed -= 1.0
			throw_one(foot,passed)
	else:
		owed = 0.0
	flake_node.visible = clock<flakes_until
	if not flake_node.visible:
		return
	var oldest := flake_seat if flakes_held==FLAKES else 0
	flake_material.set_shader_parameter(P_NOW,clock)
	flake_material.set_shader_parameter(P_TINT,ice_tint)
	flake_material.set_shader_parameter(P_GLINT,clampf(flash_policy,0.0,1.0))
	flake_material.set_shader_parameter(P_TAIL_BORN,flake_born[oldest])
	flake_material.set_shader_parameter(P_CROWD,smoothstep(.8,1.0,float(flakes_held)/float(FLAKES)))

func throw_one(side: int, passed: float) -> void:
	var along := way[side]
	var right := Vector3(-along.z,0,along.x)
	# On a straight edge they go either way; on a curve, to the outside of it.
	var out := right*(1.0 if rng.randf()<.5+.5*outside_of(side) else -1.0)
	var vigour := clampf(.35+.45*press+.35*used,0.0,1.15)*clampf(.45+pace*.12,.45,1.4)
	var powder := rng.randf()<POWDER_SHARE
	# Off the back half of the blade, anywhere in the ground it covered this frame.
	var behind := rng.randf()
	var start := touch_at[side]-along*(rng.randf_range(-.05,.12)+pace*passed*behind)+out*.006
	start.y = .006
	var throw := out*rng.randf_range(.55,2.1)*vigour
	throw -= along*rng.randf_range(.15,.75)*vigour
	throw.y = rng.randf_range(.55,1.75)*(.45+.55*vigour)
	if powder:
		throw *= Vector3(1.25,.85,1.25)
	var tumble := Vector3(rng.randf_range(-1.0,1.0),rng.randf_range(-.4,.4),rng.randf_range(-1.0,1.0))
	tumble = (tumble.normalized() if tumble.length()>.05 else Vector3.RIGHT)*rng.randf_range(9.0,26.0)
	var lies := rng.randf_range(2.0,2.8) if powder else rng.randf_range(2.7,4.0)
	var deep := clampf(inverse_lerp(DEPTH_LIGHT,DEPTH_DEEP,depth),0.0,1.0)
	var size := rng.randf_range(.016,.040) if powder else rng.randf_range(.010,.024)*(1.0+.7*deep)
	var born := clock-passed*behind
	var i := flake_seat
	flake_seat = (flake_seat+1)%FLAKES
	flakes_held = mini(flakes_held+1,FLAKES)
	flake_born[i] = born
	# Not a place and a turn but the terms of a flight: fx/ice_shaving.gdshader works out the rest.
	flakes.set_instance_transform(i,Transform3D(Basis(throw,tumble,Vector3(born,lies,rng.randf_range(0.0,TAU))),start))
	flakes.set_instance_custom_data(i,Color(size,0.0 if powder else rng.randf_range(.35,1.0),rng.randf(),1.0 if powder else 0.0))
	flakes_until = maxf(flakes_until,born+lies+1.2)

# ── the bite ────────────────────────────────────────────────────────────────

func feel(passed: float) -> void:
	var loaded := foot>=0 and foot<2 and touching[foot] and press>BITE_FROM
	if not loaded:
		slipping = false
	elif used>SLIP_AT:
		slipping = true
	elif used<SLIP_CLEAR:
		slipping = false
	var follow_by := 1.0-exp(-14.0*passed)
	felt_press = lerpf(felt_press,press if loaded else 0.0,follow_by)
	felt_used = lerpf(felt_used,used if loaded else 0.0,follow_by)

func show_bite(skater: Node3D, passed: float) -> void:
	var warm := false
	for side in 2:
		var loaded := side==foot and touching[side] and press>BITE_FROM
		var want := press if loaded else 0.0
		heat[side] = move_toward(heat[side],want,passed*(BITE_WARMS if want>heat[side] else 1.0/BITE_COOLS))
		var frayed := lerpf(.6,1.0,clampf((used-SLIP_AT)/(1.0-SLIP_AT),0.0,1.0)) if loaded and slipping else 0.0
		fray[side] = move_toward(fray[side],frayed,passed*(14.0 if frayed>fray[side] else 5.0))
		if loaded:
			# Let go of, it cools where it was: the ice does not come along with the blade.
			bite_press[side] = press
			bite_lean[side] = lerpf(bite_lean[side],outside_of(side),1.0-exp(-10.0*passed))
			bite_at[side] = Vector3(touch_at[side].x,BITE_LIFT,touch_at[side].z)
			bite_way[side] = blade_line(side,skater)
		if heat[side]<.004:
			hide_bite(side)
			continue
		warm = true
		var along := bite_way[side]
		bite.set_instance_transform(side,Transform3D(Basis(along,Vector3.UP,Vector3(-along.z,0,along.x)),bite_at[side]))
		bite.set_instance_custom_data(side,Color(bite_press[side],fray[side],bite_lean[side],heat[side]))
	bite_node.visible = warm
	if not warm:
		return
	bite_material.set_shader_parameter(P_NOW,clock)
	bite_material.set_shader_parameter(P_TINT,ice_tint)
	bite_material.set_shader_parameter(P_TREMBLE,clampf(flash_policy,0.0,1.0))

# Which way the blade lies. Its travel says so while it travels; in a spin the body does.
func blade_line(side: int, skater: Node3D) -> Vector3:
	if pace>.6 and way[side]!=Vector3.ZERO:
		return way[side]
	if skater!=null:
		var ahead := -skater.global_transform.basis.z
		ahead.y = 0.0
		if ahead.length()>.1:
			return ahead.normalized()
	return bite_way[side]

func hide_bite(side: int) -> void:
	bite.set_instance_transform(side,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))
	bite.set_instance_custom_data(side,Color(0,0,0,0))
