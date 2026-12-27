extends RefCounted
# FORWARD STROKING, DRAWN: load, push, glide, recover, left and right in turn.
#
# To the solver a push is a third of a second of force from one blade. Both blades stay where they stand, 12 cm
# either side of her, and nothing in it moves a leg; so nothing did, and she gathered speed on two parallel sticks.
# This is the missing stride. It reads each push as the solver takes it and says, from one push to the next, where
# both feet, the hips, the trunk and the arms are:
#
#   LOAD      feet together, knees and ankles at their deepest, as the push comes
#   PUSH      out to the side and back off the inside edge, the whole blade down; her weight goes to the other foot
#   GLIDE     over one bent knee, the free leg long behind her, turned out and pointed
#   RECOVER   the free foot in beside the skating foot, that knee rising softly, then bending to load again
#
# THE PUSH IS THE SOLVER'S. A leg lengthens only while the solver is driving her from that blade, so no stroke is
# ever played over a glide. With no push to come she glides on, and in the end stands easy on both feet.
#
# NO BLADE SKIDS. A blade on the ice is always drawn pointing the way it is going. For the pushing blade that is
# what sets the size of a stroke: turned out by a, at speed v, the leg can lengthen at v sin a and no faster. So
# she takes short steps from a standstill and long strokes at speed, until the leg runs out; then faster is deeper.
#
# THE LEAN IS THE SOLVER'S, and all of her has it. On a curve it stands her balance over a spot to one side of her;
# feet, hips and trunk are placed from that spot and along that line, and the stride goes on top.
#
# PRESENTATION ONLY: it reads the state and writes nothing back. Distances are in her own frame (x her right, y up,
# z behind her), the feet and hips from that spot. Its numbers are AUTHORED, judged as a coach would, except where a
# comment says one is the solver's.

enum { CARRY, PUSH, FREE, RETURN, GIVE_BACK }

const TICKS := 120.0
const SOLVER_PUSH := .30     # s: the solver's strokeDuration
const LETS_GO := .32         # s into a push that its blade leaves the ice, as the solver's force ends
const TOGETHER := .06        # m each blade stands off her line with the feet together
const BACK_IN := .25         # s before the next push that the free foot starts in
const LANDS := .04           # s into a push that the new skating foot is down: until then she is on the pushing one
const LANDS_LATE := .09      # and when the pushes come as quickly as the boost takes them
const HOLD := 1.35           # s after a push that nothing follows before the free foot comes home by itself
const HOME := .46            # s that takes
const REACH := .985          # of a leg's length: a knee is never drawn locked, 20 degrees at the least
const SOFT := .968           # of it for a leg she stands on
const TURN_MOST := .72       # rad a pushing blade is turned out at speed; more from a standstill, as a T-push is
const EASY := .078           # m each blade stands off her line gliding on two feet
const EASY_LEAD := .045      # m the foot she last glided on stays ahead of the other then
const ON_ICE := .004         # m off the ice that is still on it

# What it says; scripts/skater.gd draws it.
var weight := 0.0                                                  # 0..1: how much of the body is the stride's
var legs := PackedFloat32Array([0,0])                              # and of each leg, let go of only where it is wanted next
var stand := Vector3.ZERO                                          # the spot on the ice her balance is over
var axis := Vector3.UP                                             # the line she leans along, up from it
var at: Array[Vector3] = [Vector3(-.12,0,0),Vector3(.12,0,0)]      # each blade under its ankle; y its height off the ice
var yaw := PackedFloat32Array([0,0])                               # rad each blade points off her facing, + to her left
var edge := PackedFloat32Array([0,0])                              # rad each blade is rolled over, + toward her left
var flat := PackedFloat32Array([1,1])                              # 1 on its blade .. 0 hanging from its leg
var share := PackedFloat32Array([.5,.5])                           # how her weight is shared
var hips := Vector3.ZERO                                           # the pelvis, off where the solver's balance puts it
var chest_x := 0.0                                                 # the shoulders, m past the pelvis to her right
var fold := 0.0                                                    # rad forward from the hips
var hollow := 0.0                                                  # rad forward in the back above them: less, the chest is open
var hips_turn := 0.0                                               # rad, + to her left
var chest_turn := 0.0
var swing := 0.0                                                   # -1..1: the arms against the legs, + her right arm forward

# Where the rest of the game has each blade, the same way (skater.gd, every frame): a stroke takes a foot over from
# there and gives it back there.
var theirs: Array[Vector3] = [Vector3(-.12,0,0),Vector3(.12,0,0)]
var their_yaw := PackedFloat32Array([0,0])
var their_edge := PackedFloat32Array([0,0])
var their_flat := PackedFloat32Array([1,1])

# The rig (skater.gd measure_rig).
var thigh := .37
var shin := .40
var ankle := .12
var hip_width := .093
var hip_drop := .062         # m from her centre of mass down to her hips

var live := false
var away := 0.0              # s since something else took her from it
var foot := 0                # the one that pushed last
var t := 99.0                # s since that push began
var due := INF               # s to the next, when one is known to be coming
var period := .75
var steady := false          # the last two came in time, so a third may be expected
var told := false            # the engine has been counting down to its own next push
var length := 1.0            # how much of the leg this push uses
var reach_back := 1.0        # 0..1: how long it then trails; a small step trails a short leg
var doing := PackedInt32Array([CARRY,CARRY])
var rate: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var push_tick := -100000
var tick_was := -1
var stroke_was := 0.0
var lean_was := 0.0
var lean_rate := 0.0
var speed_was := 0.0
var slowing := 0.0
var one_foot := 0.0          # 0 the solver has two blades down .. 1 only one, and it is right under her
var lands := LANDS
var home_from := Vector3.ZERO
var home_to := Vector3.ZERO
var home_rate := Vector3.ZERO
var home_time := .3
var home_flat := 0.0
var home_u := 0.0
var going_home := false
var hips_rate := Vector3.ZERO
var chest_rate := 0.0
var turn_rate := Vector2.ZERO
var swing_rate := 0.0

func fit(thigh_long: float, shin_long: float, ankle_high: float, hip_half: float, com_above_hip: float) -> void:
	thigh = thigh_long
	shin = shin_long
	ankle = ankle_high
	hip_width = hip_half
	hip_drop = com_above_hip

func reset() -> void:
	weight = 0.0
	legs.fill(0.0)
	t = 99.0
	due = INF
	period = .75
	steady = false
	told = false
	push_tick = -100000
	tick_was = -1
	stroke_was = 0.0
	lean_rate = 0.0
	slowing = 0.0
	settle()

# Standing still inside itself: nothing left over for the next stroke to start from.
func settle() -> void:
	live = false
	going_home = false
	hips = Vector3.ZERO
	hips_rate = Vector3.ZERO
	chest_x = 0.0
	chest_rate = 0.0
	fold = 0.0
	hollow = 0.0
	hips_turn = 0.0
	chest_turn = 0.0
	turn_rate = Vector2.ZERO
	swing = 0.0
	swing_rate = 0.0
	for i in 2:
		doing[i] = CARRY
		rate[i] = Vector3.ZERO
		flat[i] = 1.0
		share[i] = .5

## Once a drawn frame. `age` is how long ago the state arrived; `beat` the ticks to the engine's own next push, or
## null; `may` whether she is free to stroke; `contacts` where the solver has the blades and `v` how fast she is
## going, both in her own frame. `drawn` and `turn` are what this frame really moves and turns her: a blade on the ice
## goes by those.
func follow(dt: float, state: Dictionary, age: float, beat: Variant, may: bool, contacts: Array[Vector3], v: Vector3, drawn: Vector3, turn: float) -> void:
	var tick := int(state.tick)
	if tick<tick_was: reset()
	var left := float(state.strokeTime)
	var from := int(state.strokeFoot)
	var began := left>stroke_was+.02
	stroke_was = left
	var speed := v.length()
	if tick>tick_was and tick_was>=0:
		var gone := (tick-tick_was)/TICKS
		lean_rate = lerpf(lean_rate,clampf((float(state.lean)-lean_was)/gone,-4.0,4.0),1.0-exp(-18.0*gone))
		slowing = lerpf(slowing,(speed_was-speed)/gone,1.0-exp(-8.0*gone))
	if tick!=tick_was:
		lean_was = float(state.lean)
		speed_was = speed
	tick_was = tick
	var sway := base_rate(state)
	var lean := float(state.lean)+lean_rate*age
	stand = Vector3(float(state.comZ)*tan(lean),0,0)
	axis = Vector3(-sin(lean),cos(lean),0)
	var hip := Vector3(0,float(state.comZ),float(state.knee)*.035)-axis*hip_drop-stand
	var stands: Array[Vector3] = [contacts[0]-stand,contacts[1]-stand]
	away = 0.0 if may else away+dt
	if not may:
		weight = move_toward(weight,0.0,dt/.16)
		for i in 2: give_back(i,dt,drawn,sway,turn,int(state.jump.phase)!=2 and not bool(state.fallen))
		if weight<=0.0 and legs[0]<=0.0 and legs[1]<=0.0: settle()
		return
	for i in 2:
		if legs[i]<=0.0: take_over(i)
	if began and bool(state.blade[from].inContact):
		push(from,tick,left)
	elif not live and speed>.9:
		# Gliding, with no stroke behind it: a landing ridden out, a turn. She stands easy on both feet.
		live = true
		going_home = true
		t = 99.0
	if not live:
		weight = move_toward(weight,0.0,dt/.2)
		for i in 2: legs[i] = minf(legs[i],weight)
		return
	weight = move_toward(weight,1.0,dt/(.12 if not going_home else .4))
	for i in 2:
		legs[i] = maxf(legs[i],weight)
		if doing[i]==GIVE_BACK: doing[i] = CARRY
	clock(dt,tick,age,beat)
	var two := bool(state.blade[0].inContact) and bool(state.blade[1].inContact)
	one_foot = lerpf(one_foot,0.0 if two else 1.0,1.0-exp(-4.0*dt))
	var quick := smoothstep(1.6,6.4,speed)
	var moving := smoothstep(.4,1.5,speed)
	carry_hips(dt,quick,moving,hip)
	for i in 2:
		var was := at[i]
		match doing[i]:
			PUSH: drive(i,dt,speed,drawn.length(),hip)
			FREE: trail(i,dt,hip,quick,two)
			RETURN: come_back(i,dt,hip,stands,moving)
			_: carry(i,dt,stands,moving)
		if dt>0.0: rate[i] = (at[i]-was)/dt
		point(i,dt,drawn,sway,turn)
	carry_arms(dt,quick)
	if going_home and moving<=0.0 and at[0].distance_to(stands[0])+at[1].distance_to(stands[1])+hips.length()<.012:
		settle()

# A stroke starts from where the foot is, on the ice or off it.
func take_over(i: int) -> void:
	at[i] = Vector3(theirs[i].x,maxf(0.0,theirs[i].y),theirs[i].z)
	if at[i].y<=ON_ICE: at[i].y = 0.0
	rate[i] = Vector3.ZERO
	yaw[i] = their_yaw[i]
	edge[i] = their_edge[i]
	flat[i] = their_flat[i]

# Called away in the middle of one, to a jump or a turn. A foot in the air, or far out, steps to where it is wanted
# next; one on the ice near there is steered to it along its own blade. Neither is dragged over.
func give_back(i: int, dt: float, v: Vector3, sway: float, spin: float, on_feet: bool) -> void:
	if legs[i]<=0.0: return
	doing[i] = GIVE_BACK
	var gap := Vector2(at[i].x-theirs[i].x,at[i].z-theirs[i].z).length()
	if not on_feet or absf(spin)>1.5 or away>.4 or maxf(gap,absf(at[i].y-theirs[i].y))<.008:
		legs[i] = move_toward(legs[i],0.0,dt/(.10 if on_feet else .14))
	var was := at[i]
	var steered := at[i].y<=ON_ICE and theirs[i].y<=ON_ICE and gap<.10
	var omega := 10.0 if steered else 18.0
	var high := theirs[i].y+(0.0 if steered else clampf((gap-.02)*.4,0.0,.05))
	var x := damped(at[i].x,rate[i].x,theirs[i].x,omega,dt)
	var y := damped(at[i].y,maxf(rate[i].y,.4) if high>ON_ICE and at[i].y<=ON_ICE else rate[i].y,high,22.0,dt)
	var z := damped(at[i].z,rate[i].z,theirs[i].z,omega,dt)
	at[i] = Vector3(x.x,maxf(0.0,y.x) if y.x>.0015 else 0.0,z.x)
	if dt>0.0: rate[i] = (at[i]-was)/dt
	point(i,dt,v,sway,spin)

# A push has begun: that foot drives, and the other has her.
func push(from: int, tick: int, left: float) -> void:
	var started := tick-roundi((SOLVER_PUSH-left)*TICKS)
	var gap := (started-push_tick)/TICKS
	if live and gap>.28 and gap<2.2:
		steady = absf(gap-period)<.25*period and not told
		period = clampf(gap,.4,1.6)
	else:
		steady = false
		period = .75
	push_tick = started
	foot = from
	t = SOLVER_PUSH-left
	live = true
	# The other foot takes her. On its way in already, it is set down as this push gets under way; called early, while
	# it is still out behind her, it comes in as quickly as a leg can and she is on the pushing one until then.
	going_home = false
	if at[1-from].y<=ON_ICE: doing[1-from] = CARRY
	elif doing[1-from]!=RETURN: bring_in(1-from,.20,.20)
	doing[from] = PUSH
	length = (1.0+.07*odd(1))*lerpf(.62,1.0,smoothstep(.42,.72,period))*lerpf(1.0,.42,inner(from))

# 0..1: how much this is the inside foot of a curve, by how far she leans to its side. Its push is short, for there is
# nowhere to go on that side but in under her.
func inner(i: int) -> float:
	return smoothstep(.02,.20,lean_was if i==0 else -lean_was)

# How far off the last push is, and the next.
func clock(dt: float, tick: int, age: float, beat: Variant) -> void:
	var truth := (tick-push_tick)/TICKS+age
	t = truth if absf(t+dt-truth)>.1 else lerpf(t+dt,truth,1.0-exp(-14.0*dt))
	told = beat!=null
	if told:
		due = maxf(0.0,float(beat)/TICKS-age)
	elif steady and period-t>-.14:
		due = maxf(0.0,period-t)
	else:
		due = INF

# 0..1 along a push: off slowly, quickest two thirds through, and still going as the blade comes up. A push that died
# away at its end would turn the blade in straight again before it left the ice. For the same reason it runs on past its
# end, through the frame the blade leaves in.
static func stretch(u: float) -> float:
	u = clampf(u,0.0,1.25)
	return u*u*(2.0-u)

# -1..1: how this stroke differs from the rest in one thing or another, the same wherever and whenever it is drawn. Her
# left leg is a little the stronger. And none is like the same foot's last, 180 ticks before at her usual beat: real
# dice would now and then throw the same again, but steps of the golden ratio round a circle never come near it.
func odd(salt: int) -> float:
	return .75*(fposmod(push_tick*.6180340/180.0+salt*.7548777,1.0)*2.0-1.0)+(.25 if foot==0 else -.25)

# One step of a spring that never overshoots: [where, how fast].
static func damped(x: float, v: float, to: float, omega: float, dt: float) -> Vector2:
	var off := x-to
	var push_on := v+omega*off
	var fade := exp(-omega*dt)
	return Vector2(to+(off+push_on*dt)*fade,(v-omega*push_on*dt)*fade)

# Something of her own, carried over with her lean.
func tilted(v: Vector3) -> Vector3:
	return Vector3(v.x*axis.y+v.y*axis.x,v.y*axis.y-v.x*axis.x,v.z)

func hip_joint(i: int, hip: Vector3) -> Vector3:
	var side := -1.0 if i==0 else 1.0
	return hip+hips+tilted(Vector3(side*hip_width,(share[i]-.5)*.024,0).rotated(Vector3.UP,hips_turn))

func carry_hips(dt: float, quick: float, moving: float, hip: Vector3) -> void:
	var g := 1-foot
	# Over the foot she is on, or the spot it is coming down on; toward the next one as its turn comes. One that has to
	# take her straight from its own push is still far out: she draws it in under her, and does not go out to it.
	var over := home_to.x if doing[g]==RETURN else clampf(at[g].x,-.14,.14)
	if doing[foot]==RETURN and not going_home: over = lerpf(over,home_to.x,smoothstep(.07,-.02,due))
	if going_home: over = 0.0
	# A little past it while the pushing leg is out there on the other side, for that has weight too; and further on a
	# curve, where the shoulders do not go to balance it.
	else: over += clampf((over-at[foot].x)*(.05+.05*inner(foot)),-.05,.05)
	var x := damped(hips.x,hips_rate.x,over,12.0,dt)
	# Deepest as the push comes and through it; up a little as the free foot passes; down again to load.
	var low := maxf(smoothstep(.24,.05,due),1.0-smoothstep(.20,.44,t))
	var up := smoothstep(.52,.25,due)*(1.0-low)
	var sink := (lerpf(.018,.050,quick)+lerpf(.022,.042,quick)*(low-up))*(1.0+.09*odd(5))
	if going_home: sink = .014*moving
	# A leg with weight on it keeps its knee soft, however tall she is asked to stand.
	sink = maxf(sink,hip.y-ankle-(thigh+shin)*SOFT)
	var y := damped(hips.y,hips_rate.y,-sink,12.0,dt)
	var z := damped(hips.z,hips_rate.z,.012*moving+sink*.45,9.0,dt)
	hips = Vector3(x.x,y.x,z.x)
	hips_rate = Vector3(x.y,y.y,z.y)
	# The shoulders go over with the hips, and past them for as long as the other leg is out to its side: that is what
	# balances it, and what makes one long line of her from the pushing foot to the head. On a curve they stay in over
	# it, and hardly answer the inside foot: that would stand her up.
	var past := 0.0 if going_home else (hips.x-at[foot].x)*(.13+.02*odd(6))*lerpf(1.0,.35,smoothstep(0.0,.35,inner(foot)))
	var after := damped(chest_x,chest_rate,past,25.0,dt)
	chest_x = after.x
	chest_rate = after.y
	var ease := 1.0-exp(-6.0*dt)
	fold = lerpf(fold,.07*moving if going_home else lerpf(.10,.20,quick)+.05*low,ease)
	hollow = lerpf(hollow,.06*moving if going_home else lerpf(.09,.15,quick)+.02*low,ease)
	var given := .5 if going_home and doing[foot]==CARRY else smoothstep(lands-.04,lands+.17,t)
	share[g] = lerpf(share[g],given,1.0-exp(-20.0*dt))
	share[foot] = 1.0-share[g]

# m/s the spot under her balance is moving sideways: the solver steers the blades out from under her to lean.
func base_rate(state: Dictionary) -> float:
	var c := cos(float(state.lean))
	return float(state.comZ)*lean_rate/maxf(.2,c*c)

# Gliding on two feet: close, one a little ahead. Standing still, the solver's own stance.
func easy(i: int, stands: Array[Vector3], moving: float) -> Vector3:
	var side := -1.0 if i==0 else 1.0
	return Vector3(stands[i].x,0,stands[i].z).lerp(Vector3(side*EASY,0,EASY_LEAD if i==foot else -EASY_LEAD),moving)

# The foot she is on, or that is coming down to be.
func carry(i: int, dt: float, stands: Array[Vector3], moving: float) -> void:
	var side := -1.0 if i==0 else 1.0
	var goal := Vector3(side*TOGETHER*(1.0-one_foot),0,-.012+.032*smoothstep(.05,.65,t))
	var quick := 8.0
	if going_home:
		goal = easy(i,stands,moving)
		quick = 4.0
	var down := at[i].y<.01
	var x := damped(at[i].x,rate[i].x,goal.x,quick if down else 15.0,dt)
	var y := damped(at[i].y,rate[i].y,0.0,24.0,dt)
	var z := damped(at[i].z,rate[i].z,goal.z,quick if down else 18.0,dt)
	at[i] = Vector3(x.x,maxf(0.0,y.x) if y.x>.0015 else 0.0,z.x)

# The pushing foot. Its blade runs along its own length, so the leg lengthens square to the blade: out to the side
# as it begins, and more and more behind her as the blade turns out.
func drive(i: int, dt: float, speed: float, drawn: float, hip: Vector3) -> void:
	var side := -1.0 if i==0 else 1.0
	var most := longest(i,hip)
	if at[i].y>ON_ICE:
		# Called on while it was still in the air: down first, beside the other.
		var x := damped(at[i].x,rate[i].x,side*TOGETHER,22.0,dt)
		var y := damped(at[i].y,rate[i].y,0.0,26.0,dt)
		var z := damped(at[i].z,rate[i].z,.02,22.0,dt)
		at[i] = Vector3(x.x,maxf(0.0,y.x) if y.x>.003 else 0.0,z.x)
	else:
		# Not quite all of the leg: the last of it goes on in the air, as the foot follows through.
		var grow := most*minf(.99,length*.97)*(stretch(t/LETS_GO)-stretch((t-dt)/LETS_GO))
		var run := speed*dt
		# As far out as the blade has been turned by now, which from a standstill takes a moment.
		var turned := minf(lerpf(1.05,TURN_MOST,smoothstep(0.0,2.4,speed)),maxf(0.0,-side*yaw[i])+.10+9.0*dt)
		# Called on while she stands tall, she has no leg to give until she has sunk into her knees.
		grow *= lerpf(smoothstep(REACH,REACH-.02,spent(i,hip)),1.0,smoothstep(.25,.55,t/LETS_GO))
		var a := asin(clampf(grow/maxf(run,.00001),0.0,sin(turned)))
		# The angle is the stroke's own; the step along it is as long as this frame moves her.
		at[i] += Vector3(side*cos(a),0,sin(a))*minf(grow,run*sin(a))*clampf(drawn/maxf(speed,.05),.6,1.5)
	# It lets go as the solver's force does, or a little before if there is no more leg.
	if t>=LETS_GO or t>LETS_GO*.6 and at[i].y<=ON_ICE and spent(i,hip)>REACH:
		doing[i] = FREE
		reach_back = clampf(Vector2(at[i].x-side*TOGETHER,at[i].z).length()/maxf(most*.8,.05),.3,1.0)

# How much of a leg's length is out, 1 being all of it, to a foot on its blade and rolled in over it.
func spent(i: int, hip: Vector3) -> float:
	return (at[i]+Vector3.UP*ankle*.9).distance_to(hip_joint(i,hip))/(thigh+shin)

# m the pushing leg has to give, from feet together to nearly straight, at the height her hips are now.
func longest(i: int, hip: Vector3) -> float:
	var side := -1.0 if i==0 else 1.0
	var joint := hip+Vector3(-side*TOGETHER*.7,hips.y,hips.z)+tilted(Vector3(side*hip_width,-.012,0))
	var drop := joint.y-ankle*.88
	var out := sqrt(maxf(.0025,pow((thigh+shin)*.98,2)-drop*drop))
	# The boot rolls in over its edge, so its ankle is nearer to her than its blade is.
	return out+(joint.x*side+ankle*.45-TOGETHER)

# The free leg, long behind her: out to the side as it leaves the push, then in toward the line she is on.
func trail(i: int, dt: float, hip: Vector3, quick: float, two: bool) -> void:
	var held := t-LETS_GO
	var side := -1.0 if i==0 else 1.0
	# Round the hip at the leg's own length, so it stays long on its way behind her. Below the hip is along the line she
	# leans on: on a curve the free leg leans in with the rest of her.
	var joint := hip_joint(i,hip)
	var leg := at[i]+Vector3.UP*ankle-joint
	var tip := -axis.x/axis.y
	var aside := leg.x+leg.y*tip
	var flat_leg := maxf(.05,Vector2(aside,leg.z).length())
	var round_rate := (rate[i].x*side*leg.z-rate[i].z*aside*side)/(flat_leg*flat_leg)
	# The inside foot of a curve has only been under her: it goes round behind first, and lengthens as it gets there.
	var under := inner(i)
	var long := damped(leg.length(),rate[i].dot(leg.normalized()),(thigh+shin)*lerpf(.88,REACH,reach_back),lerpf(20.0,9.0,under),dt)
	var round_ := damped(atan2(aside*side,leg.z),round_rate,lerpf(.50,.20,smoothstep(0.0,.60,held))+.05*odd(4)-.35*under,lerpf(13.0,19.0,under),dt)
	# Off the ice cleanly, blade level, and in one frame however short: from here on it no longer goes the way it points.
	var lift := maxf(rate[i].y,.55) if at[i].y<=ON_ICE else rate[i].y
	var high := (lerpf(.10,.155,quick)+.045*smoothstep(0.0,.9,held))*(1.0+.10*odd(2))*lerpf(.45,1.0,reach_back)
	var y := maxf(ON_ICE+.001,damped(at[i].y,lift,high,17.0,dt).x)
	var drop := joint.y-y-ankle
	var over := drop*tip
	var askew := over*side*sin(round_.x)
	var out := sqrt(maxf(.0025,askew*askew+pow(minf(long.x,(thigh+shin)*REACH),2)-drop*drop-over*over))-askew
	at[i] = Vector3(joint.x+over+side*sin(round_.x)*out,y,joint.z+cos(round_.x)*out)
	var alone := due==INF
	if due<=BACK_IN*lerpf(.72,1.0,smoothstep(.45,.75,period)) or alone and two and (held>HOLD-LETS_GO or slowing>1.3 and held>.2):
		going_home = alone
		var late := lerpf(LANDS_LATE,LANDS,smoothstep(.50,.72,period))
		bring_in(i,HOME if alone else maxf(.14,due+late),late)

# The free foot starts in: it takes `time`, and is due down `late` into the push it comes in for.
func bring_in(i: int, time: float, late: float) -> void:
	doing[i] = RETURN
	lands = late
	home_from = at[i]
	home_to = Vector3((-TOGETHER if i==0 else TOGETHER),0,0)
	home_rate = rate[i]
	home_time = time
	home_flat = flat[i]
	home_u = 0.0

# No leg is drawn longer than it is, nor locked: a foot in the air comes in along its own leg.
func within(i: int, hip: Vector3, foot_at: Vector3) -> Vector3:
	var joint := hip_joint(i,hip)
	var leg := foot_at+Vector3.UP*ankle-joint
	var most := (thigh+shin)*REACH
	if leg.length()<=most: return foot_at
	var held := joint+leg.normalized()*most-Vector3.UP*ankle
	return Vector3(held.x,maxf(0.0,held.y),held.z)

# The free foot comes in low beside the skating foot, and is set down there just as that one gets its push under way.
func come_back(i: int, dt: float, hip: Vector3, stands: Array[Vector3], moving: float) -> void:
	var side := -1.0 if i==0 else 1.0
	var g := 1-i
	var by := home_u+dt/home_time
	var called := i!=foot
	if called or due!=INF and not going_home:
		# In time with the push that is coming, and never by a jump if it moves.
		by = clampf(1.0-(lands-t if called else due+lands)/home_time,home_u,home_u+dt*1.7/home_time)
	home_u = minf(by,1.0)
	var u := home_u
	if going_home: home_to = easy(i,stands,moving)
	elif not called: home_to = Vector3(at[g].x+side*2.0*TOGETHER,0,at[g].z-.024)
	var goal := home_to
	# There first and only then set down, so that it lands going her way and not still coming in.
	var h := minf(1.0,u/.90)
	var h1 := h*h*(3.0-2.0*h)
	var h2 := h*(1.0-h)*(1.0-h)*home_time*.90
	var to := home_from.lerp(goal,h1)+home_rate*h2
	# Down quickly to skim the ice, then along it.
	to.y = maxf(home_from.y*(1.0-smoothstep(0.0,.80,u))+home_rate.y*h2,.022*(1.0-smoothstep(.80,1.0,u)))
	at[i] = within(i,hip,to) if u<1.0 else goal
	if u>=1.0 and (called or going_home or due==INF):
		doing[i] = CARRY
		going_home = not called

# Which way a boot points and how it is rolled. On the ice, along the way it is going, always.
func point(i: int, dt: float, v: Vector3, sway: float, spin: float) -> void:
	var side := -1.0 if i==0 else 1.0
	var down := at[i].y<=ON_ICE
	# Off it, the foot hangs from its leg by the time that is behind her, and is level again before it lands: a boot
	# turns no faster than an ankle and a hip can turn it.
	var level := 1.0
	if not down:
		match doing[i]:
			FREE: level = 1.0-smoothstep(0.0,.15,t-LETS_GO)
			RETURN: level = lerpf(home_flat,1.0,smoothstep(.12,.95,home_u))
			GIVE_BACK: level = their_flat[i]
	flat[i] = move_toward(flat[i],level,dt*(30.0 if down else 8.0))
	var across := v.x+sway+rate[i].x+spin*at[i].z
	var along := -(v.z+rate[i].z)+spin*at[i].x
	# Hardly moving, a blade has no way it is going; but the one that pushes her off is turned out from the first.
	var aim := clampf(atan2(-across,along),-1.1,1.1) if along>(.03 if doing[i]==PUSH or doing[i]==FREE else .25) else 0.0
	if not down: aim = lerpf(-side*.06,aim,smoothstep(.75,1.0,home_u)) if doing[i]==RETURN else -side*.06
	yaw[i] = lerp_angle(yaw[i],aim,1.0-exp(-(150.0 if down else 22.0)*dt))
	# The skating foot goes from a breath of outside edge over to the inside as its own push comes; the pushing foot
	# rolls on in as the leg goes out. On a curve all of it is on top of her lean.
	var rolled := 0.0
	if doing[i]==PUSH: rolled = side*lerpf(.10,.50,smoothstep(0.0,.9,t/LETS_GO))
	elif doing[i]==FREE: rolled = side*.50
	elif doing[i]==RETURN: rolled = side*.50*(1.0-smoothstep(0.0,.8,home_u))
	elif doing[i]==CARRY and i!=foot and not going_home: rolled = side*lerpf(-.05,.10,smoothstep(.26,.0,due))
	elif doing[i]==GIVE_BACK: rolled = their_edge[i]-lean_was
	edge[i] = lerpf(edge[i],rolled+lean_was,1.0-exp(-22.0*dt))

# The arms and shoulders answer the legs: as a leg goes out and back, that arm comes forward, and a moment later.
func carry_arms(dt: float, quick: float) -> void:
	var side := -1.0 if foot==0 else 1.0
	var out := 0.0 if going_home else smoothstep(-.04,.15,t)*smoothstep(.02,.46,due)*lerpf(1.0,.55,smoothstep(.5,1.3,t))
	var s := damped(swing,swing_rate,side*out*(1.0+.12*odd(3)),24.0,dt)
	swing = s.x
	swing_rate = s.y
	var h := damped(hips_turn,turn_rate.x,-side*out*lerpf(.05,.11,quick),13.0,dt)
	hips_turn = h.x
	turn_rate.x = h.y
	var c := damped(chest_turn,turn_rate.y,side*out*lerpf(.06,.12,quick),11.0,dt)
	chest_turn = c.x
	turn_rate.y = c.y

## The blade that is off the ice, or -1.
func lifted() -> int:
	for i in 2:
		if legs[i]>.5 and at[i].y>ON_ICE: return i
	return -1

## For the bench: which part of the stride this is, and what it is working from.
func tell() -> Dictionary:
	var part := ""
	if live:
		if going_home: part = "EASY"
		elif doing[foot]==PUSH: part = "PUSH" if t>.05 else "LOAD"
		elif doing[foot]==FREE: part = "GLIDE"
		else: part = "LOAD" if due<.09 else "RECOVER"
	return {"part":part,"foot":foot,"t":snappedf(t,.001),"due":-1.0 if due==INF else snappedf(due,.001),"weight":snappedf(weight,.001),
		"legs":[snappedf(legs[0],.001),snappedf(legs[1],.001)],"at":[[at[0].x,at[0].y,at[0].z],[at[1].x,at[1].y,at[1].z]],"hips":[hips.x,hips.y,hips.z],"share":[share[0],share[1]]}
