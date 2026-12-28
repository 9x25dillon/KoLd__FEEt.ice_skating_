extends Node3D
# The ice remembers, in light. Every edge leaves a line that stays lit for the whole programme; a jump takes
# the line off the ice as two strands that wind once round each other per turn, so a triple can be counted
# afterwards; a spin winds them upward; a landing sends a ring through the ice. At the end the drawing is
# lit again from the first push.
#
# READS ONLY what the bridge already sends: `trace` (both blades, every solver tick), the jump and the move.
# PRESENTATION ONLY. Three draw calls for the lines and one for the rings, whatever has been skated.
#
#   var ink = load("res://fx/light_ink.gd").new()
#   parent.add_child(ink)
#   ink.attach(main)            # scripts/main.gd: its link's replies, its skater
#   ink.drive(dt)               # each frame
#
# A pen is one blade on the ice, or one strand in the air. The newest piece's far heading is only a guess
# until the next piece comes, and is corrected then.

const SimSpace = preload("res://scripts/sim_space.gd")
const LINES := 16384            # pieces kept: about three minutes of two feet, then the oldest go
const CURTAINS := 1024
const STRANDS := 6144
const RINGS := 10
const STEP := .10               # m between points on the ice
const AIR_STEP := .045
const SKIP := .30               # m in one tick: she was put there, she did not skate there
const SIDESTEP := .05           # m across the heading in one tick: a foot set down, not a cut
const STRAND_WIDE := .25        # m from her axis to a strand
const FADE: Array[float] = [.24,.95,.30]  # m a line, a curtain and a strand take to come up and to go
const TAIL := 24                # pieces kept to fade: a metre of line and curtain together
const FINALE := 5.5             # s to light the whole programme again
const AIR := 2                  # tools/ice-lab/sim/jump.ts JUMP_PHASE.Air
const SPIN := 3                 # tools/ice-lab/sim/types.ts MOVE.Spin

class Pen:
	var on := false
	var tick := Vector3.ZERO      # where it was a solver tick ago
	var at := Vector3.ZERO        # the end of its newest piece
	var born := 0.0
	var aim := Vector3.ZERO       # the newest piece's direction, or zero before there is one
	var start := Vector3.ZERO     # and what it was made of, to write it again
	var start_born := 0.0
	var start_turn := 0.0
	var slot := -1
	var look := Color(0,0,0,0)
	var tall := 0.0
	var run := 0.0                # m drawn since it was set down
	var made := Color(0,0,0,0)    # the newest piece as written: look, with its strength at each end
	var made_tall := 0.0
	var tail: Array = []          # its last few pieces, to fade them out when it lifts

var main
var clock := 0.0
var flash_policy := 1.0
var surge := 0.0
var finale := -1.0
var layers: Array[MultiMesh] = []
var looks: Array[ShaderMaterial] = []
var used := [0,0,0]
var drawn_low := Vector3.INF     # the box round everything drawn: what the last shot has to hold
var drawn_high := -Vector3.INF
var pens: Array[Pen] = [Pen.new(),Pen.new()]
var strands: Array[Pen] = [Pen.new(),Pen.new()]
var companion := Pen.new()
var rings: MultiMesh
var ring_age: PackedFloat32Array = []
var ring_look: Array[Color] = []
var next_ring := 0
var flying := false
var spinning := false
var spin_turned := 0.0
var spin_high := 0.0
var yaw_was := 0.0
var place_was := Vector3.ZERO
var turned_in_air := 0.0

func _ready() -> void:
	var caps := [LINES,CURTAINS,STRANDS]
	for kind in 3:
		var strip := PlaneMesh.new()
		strip.size = Vector2.ONE
		strip.subdivide_depth = 6 if kind==1 else 0
		var batch := MultiMesh.new()
		batch.transform_format = MultiMesh.TRANSFORM_3D
		batch.use_custom_data = true
		batch.mesh = strip
		batch.instance_count = caps[kind]
		batch.visible_instance_count = 0
		var look := ShaderMaterial.new()
		look.shader = load("res://fx/light_ink.gdshader")
		look.set_shader_parameter("kind",kind)
		look.render_priority = 1
		layers.append(batch)
		looks.append(look)
		add_child(shown(batch,look))
	var disc := PlaneMesh.new()
	disc.size = Vector2.ONE
	rings = MultiMesh.new()
	rings.transform_format = MultiMesh.TRANSFORM_3D
	rings.use_custom_data = true
	rings.mesh = disc
	rings.instance_count = RINGS
	ring_age.resize(RINGS)
	ring_look.resize(RINGS)
	var ring_mat := ShaderMaterial.new()
	ring_mat.shader = load("res://fx/light_ink_ring.gdshader")
	add_child(shown(rings,ring_mat))
	clear()

func shown(batch: MultiMesh, look: ShaderMaterial) -> MultiMeshInstance3D:
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	node.material_override = look
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# The pieces are placed by the shader, so the renderer cannot know where they are.
	node.custom_aabb = AABB(Vector3(-40,-1,-40),Vector3(80,12,80))
	return node

func attach(host) -> void:
	main = host
	main.link.received.connect(on_reply)

func clear() -> void:
	clock = 0.0
	surge = 0.0
	finale = -1.0
	used = [0,0,0]
	for batch in layers: batch.visible_instance_count = 0
	drawn_low = Vector3.INF
	drawn_high = -Vector3.INF
	for pen in pens+strands+[companion]:
		pen.on = false
		pen.tail.clear()
	for i in RINGS:
		ring_age[i] = 99.0
		rings.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))
		rings.set_instance_custom_data(i,Color(99,0,0,1))
	flying = false
	spinning = false

# ── what the bridge sends ───────────────────────────────────────────────────

func on_reply(op: String, data: Dictionary) -> void:
	match op:
		"start","replay","endWarmup","arcade": clear()
		"frame": take(data)

func take(data: Dictionary) -> void:
	var state = data.get("state")
	var trace = data.get("trace")
	if not state is Dictionary or not trace is Array:
		return
	if data.get("finished",false)==true:
		if finale<0.0 and used[0]>0: finale = 0.0
		return
	var lifted: int = main.arena.trace_lifted
	var ticks: int = trace.size()
	for t in ticks:
		# Ticks inside one reply are 1/120 s apart; the newest is now.
		var when := clock-float(ticks-1-t)/120.0
		for foot in 2:
			var b: Dictionary = trace[t][foot]
			var pen := pens[foot]
			if b.get("contact",false)!=true or foot==lifted:
				lift(pen)
				continue
			var blade: Dictionary = state.blade[foot]
			var deep := clampf(absf(float(blade.get("tilt",0.0)))/.62,0.0,1.0)
			var load_share := clampf(float(blade.get("normalLoad",0.0))/600.0,0.0,1.3)
			cut(pen,SimSpace.point(b.x,b.y,.02)+main.arena.trace_shift[foot],when,foot,load_share,deep)

func cut(pen: Pen, p: Vector3, when: float, foot: int, load_share: float, deep: float) -> void:
	if pen.on:
		var step := p-pen.tick
		var across := absf(step.cross(pen.aim).y) if pen.aim!=Vector3.ZERO else 0.0
		if step.length()>SKIP or across>SIDESTEP: lift(pen)
	if not pen.on:
		begin(pen,p,when)
		return
	pen.tick = p
	if p.distance_to(pen.at)<STEP:
		return
	var speed := p.distance_to(pen.at)/maxf(when-pen.born,.004)
	pen.look = Color(load_share,deep,lerpf(.50,1.0,clampf(load_share,0.0,1.0)),0)
	pen.tall = clampf(.12+speed*.075+deep*.55,0.0,1.25)
	extend(pen,p,when,float(foot),0,true)

func begin(pen: Pen, p: Vector3, when: float) -> void:
	pen.on = true
	pen.tick = p
	pen.at = p
	pen.born = when
	pen.aim = Vector3.ZERO
	pen.slot = -1
	pen.run = 0.0
	pen.tail.clear()

# The pen comes up. What it drew last fades to nothing, so no line and no curtain ends in a cut edge.
func lift(pen: Pen) -> void:
	if not pen.on:
		return
	pen.on = false
	var past := [0.0,0.0,0.0]
	for i in range(pen.tail.size()-1,-1,-1):
		var piece: Array = pen.tail[i]
		var layer: int = piece[0]
		var long: float = piece[2].distance_to(piece[3])
		var look: Color = piece[10]
		look.a *= smoothstep(0.0,FADE[layer],past[layer])
		past[layer] += long
		look.b *= smoothstep(0.0,FADE[layer],past[layer])
		write(layer,piece[1],piece[2],piece[3],piece[4],piece[5],piece[6],piece[7],piece[8],piece[9],look)
	pen.tail.clear()

# One more piece on a pen's line, sharing its heading with the piece before it.
func extend(pen: Pen, p: Vector3, when: float, hue: float, layer: int, curtain: bool = false) -> void:
	var run := p-pen.at
	var aim := run.normalized()
	var turn := atan2(aim.x,aim.z)
	var joint := turn
	if pen.slot>=0:
		joint = lerp_angle(pen_turn(pen),turn,.5)
		write(layer,pen.slot,pen.start,pen.at,pen.start_born,pen.born,hue,pen.start_turn,near_angle(joint,pen.start_turn),pen.made_tall,pen.made)
		for piece in pen.tail:
			if piece[0]==layer and piece[1]==pen.slot: piece[8] = near_angle(joint,pen.start_turn)
	var was := pen.run
	pen.run += run.length()
	var slot := place(layer)
	pen.made = faded(pen.look,FADE[layer],was,pen.run)
	pen.made_tall = pen.tall
	keep(pen,[layer,slot,pen.at,p,pen.born,when,hue,joint,near_angle(turn,joint),pen.tall,pen.made])
	if curtain: keep(pen,[1,place(1),pen.at,p,pen.born,when,hue,joint,near_angle(turn,joint),pen.tall,faded(pen.look,FADE[1],was,pen.run)])
	drawn_low = drawn_low.min(p)
	drawn_high = drawn_high.max(p)
	pen.start = pen.at
	pen.start_born = pen.born
	pen.start_turn = joint
	pen.slot = slot
	pen.aim = aim
	pen.at = p
	pen.born = when

# The next free piece of a layer, or the oldest once it is full.
func place(layer: int) -> int:
	var slot: int = used[layer]%layers[layer].instance_count
	used[layer] += 1
	layers[layer].visible_instance_count = mini(used[layer],layers[layer].instance_count)
	return slot

# Strength at the two ends of a piece: a line comes up from nothing over its first stretch.
static func faded(look: Color, over: float, from: float, to: float) -> Color:
	return Color(look.r,look.g,look.b*smoothstep(0.0,over,from),look.b*smoothstep(0.0,over,to))

func keep(pen: Pen, piece: Array) -> void:
	write(piece[0],piece[1],piece[2],piece[3],piece[4],piece[5],piece[6],piece[7],piece[8],piece[9],piece[10])
	pen.tail.append(piece)
	if pen.tail.size()>TAIL: pen.tail.pop_front()

func pen_turn(pen: Pen) -> float:
	return atan2(pen.aim.x,pen.aim.z)

static func near_angle(angle: float, other: float) -> float:
	return other+angle_difference(other,angle)

func write(layer: int, slot: int, from: Vector3, to: Vector3, born_a: float, born_b: float, hue: float, turn_a: float, turn_b: float, tall: float, look: Color) -> void:
	layers[layer].set_instance_transform(slot,Transform3D(Basis(to-from,Vector3(born_a,born_b,hue),Vector3(turn_a,turn_b,tall)),from))
	layers[layer].set_instance_custom_data(slot,look)

# ── what she does ───────────────────────────────────────────────────────────

func drive(dt: float) -> void:
	if main==null or main.frame.is_empty():
		return
	var live: bool = main.playing and not main.overlay.visible
	if live or finale>=0.0: clock += dt
	surge = move_toward(surge,0.0,dt*.55)
	if live:
		follow(main.frame.state)
		follow_partner()
	for i in RINGS:
		if ring_age[i]>6.0: continue
		ring_age[i] += dt
		var look := ring_look[i]
		rings.set_instance_custom_data(i,Color(ring_age[i],look.r if ring_age[i]<=6.0 else 0.0,look.g,look.b))
	var head := -1.0
	if finale>=0.0:
		finale = minf(finale+dt/FINALE,1.0)
		head = lerpf(-.5,clock+1.0,finale)
	for look in looks:
		look.set_shader_parameter("now",clock)
		look.set_shader_parameter("playhead",head)
		look.set_shader_parameter("calm",flash_policy)

func follow(state: Dictionary) -> void:
	var skater = main.skater
	var here: Vector3 = skater.global_position
	var yaw: float = atan2(-skater.global_basis.x.z,skater.global_basis.x.x)
	var in_air: bool = int(state.jump.phase)==AIR
	var in_spin: bool = int(state.move)==SPIN and not in_air and state.get("fallen",false)!=true
	if (flying and not in_air) or (spinning and not in_spin):
		for strand in strands: lift(strand)
	if in_air and not flying:
		turned_in_air = 0.0
		for strand in strands: lift(strand)
	elif flying and not in_air:
		landed(here,state)
	if in_spin and not spinning:
		spin_turned = 0.0
		spin_high = .05
		for strand in strands: lift(strand)
	if (in_air and flying) or (in_spin and spinning):
		var swung := angle_difference(yaw_was,yaw)
		# Between two frames she may have turned a sixth of a circle: draw the way round, not the chord.
		var parts := clampi(int(ceil(absf(swung)/.16)),1,8)
		for k in range(1,parts+1):
			var u := float(k)/float(parts)
			var angle := yaw_was+swung*u
			var centre := place_was.lerp(here,u)
			var wide := STRAND_WIDE
			if in_spin:
				spin_high += absf(swung)/float(parts)*.028
				if spin_high>2.5:
					spin_high = .05
					for strand in strands: lift(strand)
				centre.y = here.y+spin_high
				wide = .62-.30*smoothstep(.2,2.2,spin_high)
			else:
				centre.y += .10
			for i in 2:
				var out := Vector3(cos(angle),0,-sin(angle))*(wide if i==1 else -wide)
				wind(strands[i],centre+out,clock,float(i),.42 if in_spin else 1.0)
		if in_air: turned_in_air += absf(swung)
		if in_spin:
			var before := floorf(spin_turned/TAU)
			spin_turned += absf(swung)
			if floorf(spin_turned/TAU)>before and int(spin_turned/TAU)%2==1: ring(here,.30,.5,3.2)
	flying = in_air
	spinning = in_spin
	yaw_was = yaw
	place_was = here

# Two on the ice: the partner's way is one gold line under them, from where they are drawn each frame, so a
# pairs programme leaves two hands in one drawing.
func follow_partner() -> void:
	var other = main.get("partner")
	if not other is Node3D or not other.visible or other.global_position.y>.12 or float(other.get("lift_height"))>.05:
		lift(companion)
		return
	var p := Vector3(other.global_position.x,.021,other.global_position.z)
	if companion.on and p.distance_to(companion.tick)>1.0: lift(companion)
	if not companion.on:
		begin(companion,p,clock)
		return
	companion.tick = p
	if p.distance_to(companion.at)<STEP:
		return
	companion.look = Color(.7,1.0,.95,0)
	companion.tall = .55
	extend(companion,p,clock,.5,0,true)

func wind(strand: Pen, p: Vector3, when: float, hue: float, strong: float) -> void:
	if not strand.on:
		begin(strand,p,when)
		return
	if p.distance_to(strand.at)<AIR_STEP:
		return
	strand.look = Color(.6,0,strong,0)
	extend(strand,p,when,hue,2)

func landed(at: Vector3, state: Dictionary) -> void:
	var turns := turned_in_air/TAU
	var clean: bool = state.get("fallen",false)!=true
	var strong := clampf(.45+turns*.18,.45,1.0)*(1.0 if clean else .45)
	ring(at,strong,.5 if clean else 1.0,5.0+turns*1.6)
	if clean: surge = maxf(surge,strong*flash_policy)

func ring(at: Vector3, strong: float, hue: float, goes: float) -> void:
	var i := next_ring
	next_ring = (next_ring+1)%RINGS
	ring_age[i] = 0.0
	ring_look[i] = Color(strong*lerpf(.4,1.0,flash_policy),hue,goes)
	rings.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3(goes*2.0,1,goes*2.0)),Vector3(at.x,.024,at.z)))
	rings.set_instance_custom_data(i,Color(0,ring_look[i].r,hue,goes))
