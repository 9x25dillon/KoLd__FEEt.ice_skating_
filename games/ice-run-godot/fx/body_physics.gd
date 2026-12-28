extends "res://fx/rig.gd"
# Weight for the body: a physics layer over the pose skater.gd has just made.
#
# Add it as a CHILD of the skater. Godot runs a parent's _process before its children's, so this reads
# the finished pose, moves it, and writes it back before the frame is drawn.
#
#   SKATING   every loose part (chest, head, arms, hands, the free leg) is a weight on a spring that
#             pulls it to its pose. The ice's own accelerations throw it: a push leaves the hands
#             behind, a landing drops them, a spin carries them out. More with the boost, and each
#             style of skater swings in its own way.
#   FALLING   only a little give. She keeps her muscles, so the limbs yield to the ice and hold their
#             line; nothing goes limp. The hips stay where the solver has them.
#
# The owner, 2026-12-25: go easy on the ragdoll. Nobody flops about under her own weight: momentum
# starts a movement and gives it its direction, and the arms arrive and stop. So every spring here is
# damped at least critically (calm >= 2 sqrt(hold)) and the cones are small.
#
# PRESENTATION ONLY. The skating foot and leg, the hips and the boot roll are the solver's and are never
# touched. In a spin and in the air the arms' reach IS the physics (their inertia), so the layer keeps
# to a small share there, and lets go of a hand that is holding a blade.
#
# Every number is AUTHORED: judged by what a coach would call loose or stiff, not measured.
const SimSpace = preload("res://scripts/sim_space.gd")

const SUBSTEP := 1.0/240.0
const FADE := .40             # s the muscles take to let go after the hit
const LIMP := .85             # what is left of them on the ice: nearly all
const GET_UP := .55           # s for them to come back
const GRAVITY := 9.81
const KICK_MOST := 2.6        # m/s: the biggest jolt one frame can hand a limb
const THROW_MOST := 26.0      # m/s^2: the most a turn can pull with
const ICE_GRIP := 3.4         # 1/s a limb on the ice is dragged back at
const SKIN := .045            # m a limb's middle rides above the ice

# hold: spring, 1/s^2.  calm: damping, 1/s.  cone: radians off its pose at most.  throw: how much of the
# ice's accelerations it feels.  flop: the cone on the ice after a fall.
const PART := {
	SPINE: {"hold":520.0,"calm":47.4,"cone":0.050,"throw":.16,"flop":0.084,"end":.37},
	HEAD: {"hold":380.0,"calm":40.5,"cone":0.085,"throw":.20,"flop":0.140,"end":.20},
	ARM_L: {"hold":210.0,"calm":30.1,"cone":0.150,"throw":.34,"flop":0.220,"end":.29},
	ARM_R: {"hold":210.0,"calm":30.1,"cone":0.150,"throw":.34,"flop":0.220,"end":.29},
	FORE_L: {"hold":170.0,"calm":27.1,"cone":0.210,"throw":.36,"flop":0.220,"end":.21},
	FORE_R: {"hold":170.0,"calm":27.1,"cone":0.210,"throw":.36,"flop":0.220,"end":.21},
	HAND_L: {"hold":260.0,"calm":33.5,"cone":0.275,"throw":.22,"flop":0.180,"end":.10},
	HAND_R: {"hold":260.0,"calm":33.5,"cone":0.275,"throw":.22,"flop":0.180,"end":.10},
	THIGH_L: {"hold":330.0,"calm":37.8,"cone":0.055,"throw":.16,"flop":0.110,"end":.41},
	THIGH_R: {"hold":330.0,"calm":37.8,"cone":0.055,"throw":.16,"flop":0.110,"end":.41},
	SHIN_L: {"hold":240.0,"calm":32.2,"cone":0.110,"throw":.24,"flop":0.170,"end":.375},
	SHIN_R: {"hold":240.0,"calm":32.2,"cone":0.110,"throw":.24,"flop":0.170,"end":.375},
	FOOT_L: {"hold":300.0,"calm":36.0,"cone":0.060,"throw":.10,"flop":0.080,"end":.20},
	FOOT_R: {"hold":300.0,"calm":36.0,"cone":0.060,"throw":.10,"flop":0.080,"end":.20},
}
# game/choreo.ts STYLES, as a way of moving. hold, calm, cone and throw scale the table above;
# lift, reach and turn are what the chest and head do under a boost: radians back, forward, round.
const STYLE := {
	# Slow follow-through, everything arriving a little late and very softly.
	"classical": {"hold":.72,"calm":1.05,"cone":1.05,"throw":1.0,"lift":.055,"reach":0.0,"turn":.03,"chin":.10},
	# Loose through the spine, the two sides out of step.
	"contemporary": {"hold":.58,"calm":.90,"cone":1.20,"throw":1.25,"lift":.02,"reach":.03,"turn":.11,"chin":.03},
	# Firm: it moves with her and stops with her.
	"athletic": {"hold":1.35,"calm":1.15,"cone":.72,"throw":.85,"lift":-.01,"reach":.085,"turn":0.0,"chin":.02},
	# Quick to the mark, and it stays there.
	"showman": {"hold":1.10,"calm":1.10,"cone":1.25,"throw":1.2,"lift":.075,"reach":0.0,"turn":.06,"chin":.13},
}

## 0 takes the layer away, 1 is as designed, up to 2 for a stylised look.
@export_range(0.0,2.0) var amount := 1.0
## Hands joined to a partner or a prop are not swung.
var hands_held := false
## Set by fx_pack.gd each frame: frame.boost's level and breath, and the skater's style.
var boost := 0.0
var reserve := 1.0
var exhale := 0.0
var style := "classical"

var dir: Array[Vector3] = []
var rate: Array[Vector3] = []
var aim_was: Array[Vector3] = []
var share := PackedFloat32Array()
var started := false
var velocity_was := Vector3.ZERO
var yaw_was := 0.0
var spin_was := 0.0
var spin_rate := 0.0
var muscles := 1.0
var down_for := -1.0
var loose := 0.0
var lungs := .5
var accent := 0.0

func _ready() -> void:
	setup_rig()
	share.resize(BONES.size())
	for i in BONES.size():
		dir.append(Vector3.UP)
		rate.append(Vector3.ZERO)
		aim_was.append(Vector3.UP)
		share[i] = 0.0

## Forget the motion: a restart, a replay's cut, a new model.
func reset() -> void:
	started = false
	muscles = 1.0
	down_for = -1.0
	for i in BONES.size():
		rate[i] = Vector3.ZERO
		share[i] = 0.0

func _process(dt: float) -> void:
	if amount<=.001 or not rig_ready():
		started = false
		return
	var step := clampf(dt,.0005,.05)
	var s: Dictionary = skater.state
	read_pose()
	if ids[SPINE]<0:
		return
	# What the ice is doing to her, in her own frame.
	var facing := skater.global_basis.orthonormalized()
	var air := int(s.jump.phase)==2
	var velocity := SimSpace.direction(s.vel.x,s.vel.y)+Vector3.UP*(float(s.jump.vz) if air else 0.0)
	var yaw := skater.global_rotation.y
	var spin := wrapf(yaw-yaw_was,-PI,PI)/step
	yaw_was = yaw
	if not started:
		start(velocity,spin)
	spin_rate = lerpf(spin_rate,clampf(spin,-45.0,45.0),1.0-exp(-22.0*step))
	var kick := facing.inverse()*(velocity-velocity_was)
	velocity_was = velocity
	kick = kick.limit_length(KICK_MOST)
	var twist := clampf(spin_rate-spin_was,-6.0,6.0)
	spin_was = spin_rate
	follow_fall(bool(s.fallen),step)
	var spinning := int(s.move)==3
	var way: Dictionary = STYLE.get(style,STYLE.classical)
	loose = lerpf(loose,.45+.55*clampf(boost,0.0,1.0)+.12*float(skater.arm_style),1.0-exp(-5.0*step))
	breathe(s,way,air,spinning,step)
	# How much of the layer each part gets just now.
	var truth := .30 if spinning or air else 1.0
	var holding := clampf(maxf(float(skater.catch_w),float(skater.biellmann_w)),0.0,1.0)
	var fallen := 1.0-muscles
	for part in ORDER:
		var wanted := 1.0
		match part:
			SPINE,HEAD: wanted = lerpf(truth,1.0,.4)
			ARM_L,FORE_L,HAND_L,ARM_R,FORE_R,HAND_R:
				wanted = 0.0 if hands_held else truth*(1.0-holding)
			THIGH_L,SHIN_L,FOOT_L: wanted = leg_share(s,0,air)*(1.0-holding)
			THIGH_R,SHIN_R,FOOT_R: wanted = leg_share(s,1,air)*(1.0-holding)
		wanted = maxf(wanted,fallen)
		# In gently, out at once: a foot about to take the ice must be exactly where the solver has it.
		share[part] = lerpf(share[part],wanted,1.0-exp(-(9.0 if wanted>share[part] else 34.0)*step))
		swing(part,way,kick,twist,velocity,facing,fallen,step)
	write_pose()

func start(velocity: Vector3, _spin: float) -> void:
	started = true
	velocity_was = velocity
	spin_rate = 0.0
	spin_was = 0.0
	for part in ORDER:
		dir[part] = pose[part].basis.y.normalized()
		aim_was[part] = dir[part]
		rate[part] = Vector3.ZERO

# A free leg may swing; the one she stands on may not, nor one being readied for the ice, nor either in a stroke
# (scripts/stride.gd), which has a blade down that the solver has up, and the other way about.
func leg_share(s: Dictionary, side: int, air: bool) -> float:
	if air:
		return .35
	if bool(s.blade[side].inContact) or float(skater.stride.legs[side])>.01:
		return 0.0
	return 1.0-clampf(float(skater.prep_amount[side]),0.0,1.0)

func follow_fall(fallen: bool, dt: float) -> void:
	if fallen:
		down_for = 0.0 if down_for<0.0 else down_for+dt
		# The body braces for the hit, then lets go.
		var gone := smoothstep(.10,.10+FADE,down_for)
		muscles = minf(muscles,lerpf(1.0,LIMP,gone))
	else:
		down_for = -1.0
		muscles = move_toward(muscles,1.0,dt/GET_UP)

# The chest fills and empties with her breath, harder when she has little left; under a boost each
# style of skater carries the chest and head in its own way.
func breathe(s: Dictionary, way: Dictionary, air: bool, spinning: bool, dt: float) -> void:
	lungs = lerpf(lungs,1.0-exhale,1.0-exp(-6.0*dt))
	var effort := 1.0-reserve
	var heave := (lungs-.5)*lerpf(.018,.062,effort)*amount
	var tired := smoothstep(.55,1.0,effort)*.075*amount
	var gliding := not air and not spinning and not bool(s.fallen)
	accent = lerpf(accent,clampf(boost,0.0,1.0) if gliding else 0.0,1.0-exp(-4.5*dt))
	var sway := sin(float(s.get("tick",0))/120.0*1.9)
	# Positive about x leans her back, negative forward (she faces -z).
	var pitch := heave-tired+accent*(float(way.lift)-float(way.reach))*amount
	var about := accent*float(way.turn)*sway*amount
	turn(SPINE,Quaternion(Vector3.UP,about)*Quaternion(Vector3.RIGHT,pitch))
	turn(HEAD,Quaternion(Vector3.RIGHT,accent*float(way.chin)*amount-heave*.7-tired*.8))
	# Shoulders ride up on the breath in, a few millimetres, a centimetre and a half when she is gasping.
	var rise := (lungs-.5)*lerpf(.006,.024,effort)*amount
	for i in [CLAV_L,CLAV_R,ARM_L,FORE_L,HAND_L,ARM_R,FORE_R,HAND_R]:
		if ids[i]>=0:
			pose[i].origin.y += rise

func swing(part: int, way: Dictionary, kick: Vector3, twist: float, velocity: Vector3, facing: Basis, fallen: float, dt: float) -> void:
	if ids[part]<0:
		return
	var how: Dictionary = PART[part]
	var joint := pose[part].origin
	var aim := pose[part].basis.y.normalized()
	var length: float = how.end
	var after: int = NEXT[part]
	if after>=0 and ids[after]>=0:
		length = maxf(.05,joint.distance_to(pose[after].origin))
	var given := share[part]
	if given<=.002 and fallen<=.001:
		dir[part] = aim
		aim_was[part] = aim
		rate[part] = Vector3.ZERO
		return
	var ease := lerpf(1.0,.55,clampf(loose,0.0,1.0))
	var hold := float(how.hold)*float(way.hold)*ease*lerpf(LIMP*LIMP,1.0,muscles*muscles)
	var calm := float(how.calm)*float(way.calm)*lerpf(.75,1.0,ease)
	var feel := float(how.throw)*float(way.throw)*lerpf(.7,1.5,clampf(loose,0.0,1.0))
	var cone := lerpf(float(how.cone)*float(way.cone)*lerpf(.7,1.5,clampf(loose,0.0,1.0))*given*amount,float(how.flop),fallen)
	var d := dir[part]
	var v := rate[part]
	var tip := joint+d*length
	# One frame's jolt: she sped up, stopped or landed, and the weight did not.
	v -= kick*(feel/length)
	v -= Vector3(0,twist,0).cross(tip)*(feel/length)*.35
	# The pose's own swing, so an arm that is being moved does not trail hopelessly.
	var led := ((aim-aim_was[part])/dt).limit_length(9.0)*.5*muscles
	aim_was[part] = aim
	# A turn throws outward from the axis she turns about.
	var out := Vector3(tip.x,0,tip.z)*spin_rate*spin_rate
	var push := (out*.09*feel).limit_length(THROW_MOST)/length
	# Gravity only shows where muscle does not hold it up: on the ice, and a little when she is spent.
	var weight := maxf(fallen,smoothstep(.6,1.0,1.0-reserve)*.05)
	push += facing.inverse()*Vector3.DOWN*(GRAVITY*weight/length)
	var left := dt
	while left>.00001:
		var h := minf(left,SUBSTEP)
		left -= h
		v += ((aim-d)*hold-(v-led)*calm+push)*h
		v -= d*v.dot(d)
		d = (d+v*h).normalized()
	# On the ice: it rests on it, and the ice drags it.
	if fallen>.02:
		var low := SKIN
		var joint_up := (skater.global_transform*joint).y
		var tip_up := joint_up+(facing*d).y*length
		if tip_up<low:
			var world_d := facing*d
			var up := clampf((low-joint_up)/length,-1.0,1.0)
			var flat := Vector3(world_d.x,0,world_d.z)
			flat = flat.normalized()*sqrt(maxf(0.0,1.0-up*up)) if flat.length_squared()>.0001 else Vector3(sqrt(maxf(0.0,1.0-up*up)),0,0)
			d = (facing.inverse()*(flat+Vector3.UP*up)).normalized()
			var slide := facing.inverse()*Vector3(velocity.x,0,velocity.z)
			v = v*.35-slide*(ICE_GRIP*dt/length)*fallen
			v -= d*v.dot(d)
	# A joint only goes so far from where the pose has it.
	var off := aim.angle_to(d)
	if off>cone:
		var axis := aim.cross(d)
		if axis.length_squared()>.0000001:
			d = aim.rotated(axis.normalized(),cone)
			# What was carrying it further out stops; what brings it back stays.
			var outward := axis.normalized().cross(d)
			v -= outward*maxf(0.0,v.dot(outward))
		else:
			d = aim
			v = Vector3.ZERO
	d = no_backward_bend(part,d,aim)
	dir[part] = d
	rate[part] = v.limit_length(40.0)
	if aim.dot(d)<.999999:
		turn(part,between(aim,d))

# Elbows and knees straighten, they do not fold the other way.
func no_backward_bend(part: int, d: Vector3, aim: Vector3) -> Vector3:
	if not HINGE.has(part):
		return d
	var upper: Vector3 = pose[HINGE[part]].basis.y.normalized()
	var bent := aim-upper*aim.dot(upper)
	if bent.length_squared()<.0004:
		return d
	bent = bent.normalized()
	var over := d.dot(bent)
	if over>=0.0:
		return d
	return (d-bent*over).normalized()
