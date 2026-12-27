extends RefCounted
# The drawn figure: one skater as a fashion plate, for every screen that shows a pose without the rink.
# All static. A screen calls draw() or thumb() from its own _draw() with itself as the first argument. The
# whole figure, with its shadow and reflection, goes to the renderer as one triangle array: one draw call.
#
#   const Figure = preload("res://fx/ui/figure_draw.gd")
#   func _draw() -> void:
#       Kit.fit(self)
#       Figure.draw(self,Vector2(960,860),620.0,Figure.pose_at(clip,clock),25.0,Color("35507c"),Kit.ICE)
#
# DRIVEN BY a pose and a yaw, nothing else: the same pose always draws the same figure.
# YAW in degrees: 0 faces the viewer, 90 faces the right of the screen, 180 shows their back.
# FRAME of a pose: x their right, y up, z behind them, metres. The ice is y = 0 and `at` lies on it, so a
# pose whose pelvis is raised leaves the ice while its shadow stays (pelvis_height() gives the number to raise).
# ONE FIELD MORE than the clip format is read when a pose has it: "turn", -1..1, how hard they are turning,
# positive to their left. It lifts the hem and trails it. Without it the skirt hangs.
#
# AUTHORED: the segment lengths are the simulation's own. Every width, the torso table, the skirt, the boot
# and the blade are drawn by eye for a slim skater 1.63 m tall, as are the light and the colour shares.

# ── lengths, metres, from the simulation ────────────────────────────────────

const HIP := .105
const TRUNK := .44
const NECK := .08
const HEAD := .22
const SHOULDER := .185
const SHOULDER_DROP := .04
const UPPER_ARM := .29
const FOREARM := .2074
const THIGH := .4105
const SHIN := .3755
const FOOT := .24
const ANKLE := .105
## Ice to crown on straight legs: what `height` measures.
const STANDING := 1.631

const SEGMENTS: Array[String] = ["trunk","head","upperArmL","forearmL","upperArmR","forearmR","thighL","shinL","footL","thighR","shinR","footR"]
## Where a segment points when a pose leaves it out.
const REST := {
	"trunk":Vector3(0,1,0),"head":Vector3(0,1,0),
	"upperArmL":Vector3(-.196,-.980,.020),"forearmL":Vector3(-.130,-.983,-.130),
	"upperArmR":Vector3(.196,-.980,.020),"forearmR":Vector3(.130,-.983,-.130),
	"thighL":Vector3(0,-1,0),"shinL":Vector3(0,-1,0),"footL":Vector3(-.150,0,-.989),
	"thighR":Vector3(0,-1,0),"shinR":Vector3(0,-1,0),"footR":Vector3(.150,0,-.989)
}

# ── widths, authored: radii in metres at seven even stations down each bone ─

const UPPER_WIDE: Array[float] = [.0370,.0405,.0390,.0355,.0320,.0295,.0285]
const FORE_WIDE: Array[float] = [.0285,.0300,.0305,.0275,.0235,.0190,.0165]
const HAND_WIDE: Array[float] = [.0165,.0200,.0222,.0205,.0160,.0110,.0055]
const HAND := .158
const THIGH_WIDE: Array[float] = [.0660,.0705,.0670,.0600,.0520,.0455,.0425]
const SHIN_WIDE: Array[float] = [.0425,.0455,.0480,.0440,.0365,.0305,.0280]
## A thigh bows forward and a calf bows back: the S of a leg seen from the side.
const THIGH_BOW: Array[float] = [.000,.004,.007,.007,.004,.001,.000]
const CALF_BOW: Array[float] = [.000,.006,.011,.010,.005,.001,.000]
## The torso, four numbers a row: share of the trunk, half width, half depth, how far its middle sits forward.
const TORSO: Array[float] = [
	-.23,.020,.020,-.004,
	-.17,.092,.074,-.005,
	-.06,.136,.094,-.008,
	.05,.147,.097,-.008,
	.16,.134,.088,-.004,
	.28,.111,.076,.002,
	.40,.097,.069,.004,
	.53,.104,.077,.007,
	.67,.119,.088,.010,
	.80,.131,.090,.008,
	.90,.138,.079,.001,
	.97,.104,.062,-.005,
	1.02,.054,.046,-.008,
	1.05,.012,.012,-.008]
const SKIRT_LONG := .168
const SKIRT_FLARE := .40

# ── light and colour, authored ──────────────────────────────────────────────

## Cosine and sine of the six degrees the eye sits above the ice.
const CE := .994522
const SE := .104528
## Canvas direction toward the light: up and to the left of the screen, whichever way they face.
const SUN := Vector2(-.6,-.8)
const RIM_WIDE := .0105
const FEATHER := 1.15
const NIGHT := Color(.010,.020,.042)
## Above this height in canvas units every ring, finger and pleat is drawn; under it, half of them.
const FINE := 240.0

const CLOTH := 0
const SKIN := 1
const HOSE := 2
const BOOT := 3
const HAIR := 4
const SOLE := 5
const STEEL := 6
const TRIM := 7

# How a part is inked: edge and middle together, the two apart (so joined parts share one outline), or
# vertices that were coloured when they were made.
const BOTH := 0
const EDGE := 1
const FILL := 2
const READY := 3

# ── where things are in a solved pose ───────────────────────────────────────

const JOINTS: Array[String] = ["pelvis","hipL","hipR","kneeL","kneeR","ankleL","ankleR","toeL","toeR","chest","neck","crown","shoulderL","shoulderR","elbowL","elbowR","wristL","wristR"]
const PELVIS := 0
const HIP_L := 1
const HIP_R := 2
const KNEE_L := 3
const KNEE_R := 4
const ANKLE_L := 5
const ANKLE_R := 6
const TOE_L := 7
const TOE_R := 8
const CHEST := 9
const NAPE := 10
const CROWN := 11
const SHOULDER_L := 12
const SHOULDER_R := 13
const ELBOW_L := 14
const ELBOW_R := 15
const WRIST_L := 16
const WRIST_R := 17
# Directions, after the joints.
const D_RIGHT := 18
const D_UP := 19
const D_ACROSS := 20
const D_TRUNK := 21
const D_HEAD := 22
const D_FACE := 23
const D_HINGE_L := 24
const D_HINGE_R := 25
const D_SOLE_L := 26
const D_SOLE_R := 27
const D_FOOT_L := 28
const D_FOOT_R := 29
const SOLVED := 30

# ── clips and poses ─────────────────────────────────────────────────────────

## The pose at t, in the clip's own time units. A looping clip wraps, joining its last key to its first;
## any other holds its ends. The result is always a new Dictionary, safe to change.
static func pose_at(clip: Dictionary, t: float) -> Dictionary:
	var keys: Array = []
	var raw: Variant = clip.get("keys")
	if raw is Array: keys = raw
	if keys.is_empty(): return {"seg":{}}
	var last := keys.size()-1
	var end := _key_time(keys[last])
	var span := maxf(_num(clip,"duration",end),end)
	var looped: bool = bool(clip.get("loop",false)) and span>0.0
	var now := fposmod(t,span) if looped else clampf(t,0.0,span)
	var a := last
	while a>=0 and _key_time(keys[a])>now: a -= 1
	var b := a+1
	var from_t := 0.0
	var to_t := 0.0
	if a>=0 and a<last:
		from_t = _key_time(keys[a])
		to_t = _key_time(keys[b])
	elif not looped:
		var held := _key_pose(keys[maxi(a,0)])
		return mix(held,held,0.0)
	elif a<0:
		a = last
		b = 0
		from_t = end-span
		to_t = _key_time(keys[0])
	else:
		b = 0
		from_t = end
		to_t = span+_key_time(keys[0])
	var k := (now-from_t)/(to_t-from_t) if to_t-from_t>1e-6 else 1.0
	return mix(_key_pose(keys[a]),_key_pose(keys[b]),_eased(clampf(k,0.0,1.0),_key_ease(keys[b])))

## Two poses, k of the way from a to b. Directions turn on the sphere, so a limb keeps its length.
static func mix(a: Dictionary, b: Dictionary, k: float) -> Dictionary:
	var w := clampf(k,0.0,1.0)
	var sa := _segs(a)
	var sb := _segs(b)
	var seg := {}
	for part in SEGMENTS:
		if not (sa.has(part) or sb.has(part)): continue
		var rest: Vector3 = REST[part]
		seg[part] = _between(_unit(sa.get(part),rest),_unit(sb.get(part),rest),w,_way(part))
	var out := {"seg":seg,"twist":lerpf(_num(a,"twist",0.0),_num(b,"twist",0.0),w)}
	# With no height in either pose the lower blade stays on the ice all the way through.
	if _is_num(a.get("pelvis")) or _is_num(b.get("pelvis")):
		out["pelvis"] = lerpf(pelvis_height(a),pelvis_height(b),w)
	if a.get("pelvisRight")!=null or b.get("pelvisRight")!=null:
		out["pelvisRight"] = _between(_unit(a.get("pelvisRight"),Vector3.RIGHT),_unit(b.get("pelvisRight"),Vector3.RIGHT),w,Vector3.FORWARD)
	if a.get("pelvisUp")!=null or b.get("pelvisUp")!=null:
		out["pelvisUp"] = _between(_unit(a.get("pelvisUp"),Vector3.UP),_unit(b.get("pelvisUp"),Vector3.UP),w,Vector3.FORWARD)
	if a.has("turn") or b.has("turn"):
		out["turn"] = lerpf(_num(a,"turn",0.0),_num(b,"turn",0.0),w)
	return out

## Every joint in the skater's frame, metres. "chest" is the top of the trunk, "toe" the far end of the foot.
static func joints(pose: Dictionary) -> Dictionary:
	var solved := _solve(pose)
	var out := {}
	for i in JOINTS.size(): out[JOINTS[i]] = solved[i]
	return out

## The pelvis above the ice: the pose's own number, or the height that puts the lower ankle where a blade on
## the ice holds it. Add to it and write it back as "pelvis" to lift the figure.
static func pelvis_height(pose: Dictionary) -> float:
	var own: Variant = pose.get("pelvis")
	if _is_num(own): return float(own)
	var seg := _segs(pose)
	var right := _unit(pose.get("pelvisRight"),Vector3.RIGHT)
	var low_l := -right.y*HIP+_unit(seg.get("thighL"),Vector3.DOWN).y*THIGH+_unit(seg.get("shinL"),Vector3.DOWN).y*SHIN
	var low_r := right.y*HIP+_unit(seg.get("thighR"),Vector3.DOWN).y*THIGH+_unit(seg.get("shinR"),Vector3.DOWN).y*SHIN
	return ANKLE-minf(low_l,low_r)

# ── drawing ─────────────────────────────────────────────────────────────────

## `at` is the ice under them and `height` their standing height, both in canvas units.
static func draw(c: CanvasItem, at: Vector2, height: float, pose: Dictionary, yaw_deg: float, body: Color, light: Color) -> void:
	if height<4.0: return
	_begin(at,height/STANDING,body,light)
	_compose(_solve(pose),deg_to_rad(yaw_deg),clampf(_num(pose,"turn",0.0),-1.0,1.0),height>=FINE)
	_send(c)

## The figure fitted into a rect: never larger than a standing skater would be, smaller when an arm or a leg
## reaches past the edge, so a row of thumbs keeps one scale and only a wide pose shrinks.
static func thumb(c: CanvasItem, rect: Rect2, pose: Dictionary, yaw_deg: float, body: Color, light: Color) -> void:
	if rect.size.x<8.0 or rect.size.y<8.0: return
	var solved := _solve(pose)
	var view := _view(deg_to_rad(yaw_deg))
	var low := Vector2(-.16,-.04)
	var high := Vector2(.16,.30)
	for i in JOINTS.size():
		var pad := .06
		var p := solved[i]
		# A wrist is not the end of an arm, nor a crown the end of a bun.
		if i==WRIST_L: p += (solved[WRIST_L]-solved[ELBOW_L]).normalized()*.15
		elif i==WRIST_R: p += (solved[WRIST_R]-solved[ELBOW_R]).normalized()*.15
		elif i==ANKLE_L: p += solved[D_SOLE_L]*ANKLE
		elif i==ANKLE_R: p += solved[D_SOLE_R]*ANKLE
		elif i==PELVIS or i==HIP_L or i==HIP_R: pad = .12
		var q := view*p
		low.x = minf(low.x,q.x-pad)
		low.y = minf(low.y,q.y-.02)
		high.x = maxf(high.x,q.x+pad)
		high.y = maxf(high.y,q.y+pad*.5)
	var k := minf(rect.size.y/(STANDING*1.10),minf(rect.size.x/(high.x-low.x),rect.size.y/(high.y-low.y)))
	var at := Vector2(rect.get_center().x-(low.x+high.x)*.5*k,rect.end.y+low.y*k)
	draw(c,at,k*STANDING,pose,yaw_deg,body,light)

# ── reading a pose ──────────────────────────────────────────────────────────

static func _is_num(v: Variant) -> bool:
	return v is float or v is int

static func _num(d: Dictionary, key: String, spare: float) -> float:
	var v: Variant = d.get(key)
	return float(v) if _is_num(v) else spare

static func _segs(pose: Dictionary) -> Dictionary:
	var v: Variant = pose.get("seg")
	if v is Dictionary: return v
	return {}

static func _key_time(key: Variant) -> float:
	if key is Dictionary: return _num(key,"t",0.0)
	return 0.0

static func _key_pose(key: Variant) -> Dictionary:
	if key is Dictionary:
		var v: Variant = key.get("pose")
		if v is Dictionary: return v
	return {}

static func _key_ease(key: Variant) -> String:
	if key is Dictionary: return str(key.get("ease","inOut"))
	return "inOut"

static func _eased(k: float, kind: String) -> float:
	match kind:
		"linear": return k
		"in": return k*k
		"out": return 1.0-(1.0-k)*(1.0-k)
		"hold": return 1.0 if k>=1.0 else 0.0
	return k*k*(3.0-2.0*k)

## A unit direction out of [x,y,z] or a Vector3; the spare when there is none.
static func _unit(v: Variant, spare: Vector3) -> Vector3:
	var out := spare
	if v is Vector3: out = v
	elif v is Array or v is PackedFloat32Array or v is PackedFloat64Array:
		if v.size()>=3: out = Vector3(float(v[0]),float(v[1]),float(v[2]))
	var n := out.length()
	return out/n if n>1e-5 else spare.normalized()

## The way round between opposite directions: arms go out by the side, the rest by the front.
static func _way(part: String) -> Vector3:
	match part:
		"upperArmL","forearmL": return Vector3.LEFT
		"upperArmR","forearmR": return Vector3.RIGHT
	return Vector3.FORWARD

static func _between(u: Vector3, v: Vector3, k: float, way: Vector3) -> Vector3:
	var axis := u.cross(v)
	var n := axis.length()
	var angle := atan2(n,u.dot(v))
	if n<1e-4:
		if angle<1.0: return v if k>.5 else u
		axis = u.cross(way)
		n = axis.length()
		if n<1e-4:
			axis = u.cross(Vector3.UP) if absf(u.y)<.9 else Vector3.RIGHT
			n = axis.length()
	return u.rotated(axis/n,angle*k)

## v without its share along the axis, made unit; the spare when nothing is left.
static func _square(v: Vector3, axis: Vector3, spare: Vector3) -> Vector3:
	var out := v-axis*v.dot(axis)
	var n := out.length()
	if n>.05: return out/n
	out = spare-axis*spare.dot(axis)
	n = out.length()
	return out/n if n>1e-4 else Vector3.RIGHT

## v carried along by the shortest turn that takes one direction onto another.
static func _carried(from: Vector3, to: Vector3, v: Vector3) -> Vector3:
	var axis := from.cross(to)
	var n := axis.length()
	if n<1e-4: return v
	return v.rotated(axis/n,atan2(n,from.dot(to)))

static func _solve(pose: Dictionary) -> PackedVector3Array:
	var seg := _segs(pose)
	var out := PackedVector3Array()
	out.resize(SOLVED)
	var right := _unit(pose.get("pelvisRight"),Vector3.RIGHT)
	var up := _unit(pose.get("pelvisUp"),Vector3.UP)
	# A tilted hip line is the thing a pose says on purpose, so it is the one kept when the two disagree.
	if pose.get("pelvisRight")!=null: up = _square(up,right,Vector3.UP)
	else: right = _square(right,up,Vector3.RIGHT)
	var trunk := _unit(seg.get("trunk"),Vector3.UP)
	var head := _unit(seg.get("head"),Vector3.UP)
	var across := _square(right,trunk,up*-signf(trunk.dot(right)))
	across = across.rotated(trunk,-deg_to_rad(_num(pose,"twist",0.0)))
	var pelvis := Vector3(0.0,pelvis_height(pose),0.0)
	var chest := pelvis+trunk*TRUNK
	var nape := chest+(trunk+head).normalized()*NECK
	var line := pelvis+trunk*(TRUNK-SHOULDER_DROP)
	out[PELVIS] = pelvis
	out[CHEST] = chest
	out[NAPE] = nape
	out[CROWN] = nape+head*HEAD
	out[D_RIGHT] = right
	out[D_UP] = up
	out[D_ACROSS] = across
	out[D_TRUNK] = trunk
	out[D_HEAD] = head
	# Half the twist reaches the face: they look between their shoulders and their hips.
	var looking := (trunk.cross(across)+_carried(up,trunk,up.cross(right))).normalized()
	out[D_FACE] = _square(_carried(trunk,head,looking),head,Vector3.FORWARD)
	for side in 2:
		var tag := "L" if side==0 else "R"
		var way := -1.0 if side==0 else 1.0
		var hip := pelvis+right*(HIP*way)
		var thigh := _unit(seg.get("thigh"+tag),Vector3.DOWN)
		var shin := _unit(seg.get("shin"+tag),Vector3.DOWN)
		var foot := _foot(seg.get("foot"+tag),shin,way)
		var knee := hip+thigh*THIGH
		var ankle := knee+shin*SHIN
		# The knee is a hinge: when it bends it says which way the leg is turned out.
		var hinge := (_carried(-up,thigh,right)*.25+shin.cross(thigh)).normalized()
		var sole := shin-foot*shin.dot(foot)+foot.cross(hinge)*.35
		sole = sole.normalized() if sole.length()>1e-3 else _square(Vector3.DOWN,foot,Vector3.BACK)
		out[HIP_L+side] = hip
		out[KNEE_L+side] = knee
		out[ANKLE_L+side] = ankle
		out[TOE_L+side] = ankle+foot*FOOT
		out[D_HINGE_L+side] = hinge
		out[D_SOLE_L+side] = sole
		out[D_FOOT_L+side] = foot
		var shoulder := line+across*(SHOULDER*way)
		var upper_rest: Vector3 = REST["upperArm"+tag]
		var fore_rest: Vector3 = REST["forearm"+tag]
		var elbow := shoulder+_unit(seg.get("upperArm"+tag),upper_rest)*UPPER_ARM
		out[SHOULDER_L+side] = shoulder
		out[ELBOW_L+side] = elbow
		out[WRIST_L+side] = elbow+_unit(seg.get("forearm"+tag),fore_rest)*FOREARM
	return out

## A foot the pose leaves out is flat under a standing leg and pointed on a lifted one.
static func _foot(v: Variant, shin: Vector3, way: float) -> Vector3:
	if v!=null: return _unit(v,Vector3.FORWARD)
	var flat := _carried(Vector3.DOWN,shin,Vector3(.150*way,0.0,-.989))
	return flat.lerp(shin,.78*smoothstep(.35,1.20,shin.angle_to(Vector3.DOWN))).normalized()

# ── the plate being drawn ───────────────────────────────────────────────────
# Scratch, reused by every figure: drawing happens on one thread and one figure at a time.

static var _o := Vector2.ZERO
static var _k := 1.0
static var _light := Color.WHITE
static var _dark := Color.BLACK
static var _near := PackedColorArray()
static var _far := PackedColorArray()
# Rings: the two edges of each cross-section, the way out at each, how near it is, and its share of rim light.
static var _left := PackedVector2Array()
static var _left_out := PackedVector2Array()
static var _right := PackedVector2Array()
static var _right_out := PackedVector2Array()
static var _deep := PackedFloat32Array()
static var _rim := PackedVector2Array()
# Vertices coloured as they are made: the skirt.
static var _sewn := PackedVector2Array()
static var _sewn_tone := PackedColorArray()
# Parts, kept sorted from far to near, each with the list of what to ink.
static var _keys := PackedFloat32Array()
static var _parts: Array[PackedInt32Array] = []
# What goes to the renderer: vertices, colours, and the rows and columns of every patch.
static var _pts := PackedVector2Array()
static var _col := PackedColorArray()
static var _patches := PackedInt32Array()
static var _woven := {}
# The last oval drawn, so a part laid over it can tell what is inside.
static var _oval_at := Vector2.ZERO
static var _oval := Vector3.ONE

static func _begin(at: Vector2, k: float, body: Color, light: Color) -> void:
	_o = at
	_k = k
	_light = light
	_dark = Color(body.lerp(NIGHT,.74),body.a)
	_left.clear()
	_left_out.clear()
	_right.clear()
	_right_out.clear()
	_deep.clear()
	_rim.clear()
	_sewn.clear()
	_sewn_tone.clear()
	_keys.clear()
	_parts.clear()
	_pts.clear()
	_col.clear()
	_patches.clear()
	_near.clear()
	_far.clear()
	# In the order of the tone constants. Hands, face and boots are the lightest, since they say the pose.
	_near.append(body)
	_near.append(Color(body.lerp(light,.42),body.a))
	_near.append(Color(body.lerp(light,.17),body.a))
	_near.append(Color(body.lerp(light,.58),body.a))
	_near.append(Color(body.lerp(_dark,.62),body.a))
	_near.append(Color(body.lerp(_dark,.74),body.a))
	_near.append(Color(light.lerp(Color.WHITE,.62),body.a))
	_near.append(Color(body.lerp(light,.80),body.a))
	for i in _near.size():
		_far.append(_near[i].lerp(_dark,.22 if i==STEEL else .52))

## Rows are the screen's right, the screen's up and the way toward the viewer.
static func _view(yaw: float) -> Basis:
	var cy := cos(yaw)
	var sy := sin(yaw)
	return Basis(Vector3(-cy,0.0,-sy),Vector3(-SE*sy,CE,SE*cy),Vector3(CE*sy,SE,-CE*cy)).transposed()

static func _flat(p: Vector3) -> Vector2:
	return Vector2(_o.x+p.x*_k,_o.y-p.y*_k)

## How near a point is along the ice, so a high part is not taken for a near one.
static func _nearness(p: Vector3) -> float:
	return p.z*CE-p.y*SE

static func _compose(j: PackedVector3Array, yaw: float, turn: float, fine: bool) -> void:
	var v: PackedVector3Array = Transform3D(_view(yaw),Vector3.ZERO)*j
	_ground(j,v,fine)
	_leg(v,0,fine)
	_leg(v,1,fine)
	var trunk_key := _torso(v,fine)
	var thigh_key := maxf(_nearness(v[HIP_L]+v[KNEE_L]),_nearness(v[HIP_R]+v[KNEE_R]))*.5
	_skirt(v,turn,fine,maxf(trunk_key,thigh_key)+.002)
	_head(v,fine,trunk_key)
	_arm(v,0,fine)
	_arm(v,1,fine)
	for i in _parts.size():
		var part := _parts[i]
		for n in range(0,part.size(),4):
			_ink(part[n],part[n+1],part[n+2],part[n+3])

static func _send(c: CanvasItem) -> void:
	if _pts.size()<3: return
	RenderingServer.canvas_item_add_triangle_array(c.get_canvas_item(),_weave(),_pts,_col)

## The triangles of all the patches. They depend only on the patches' sizes and order, which change a few
## times in a turn, so they are kept and most frames only place vertices.
static func _weave() -> PackedInt32Array:
	var kept: Variant = _woven.get(_patches)
	if kept is PackedInt32Array: return kept
	var out := PackedInt32Array()
	var base := 0
	for n in range(0,_patches.size(),2):
		var rows := _patches[n]
		var cols := _patches[n+1]
		for r in rows-1:
			for q in cols-1:
				var a := base+r*cols+q
				var b := a+cols
				out.append(a)
				out.append(a+1)
				out.append(b)
				out.append(b)
				out.append(a+1)
				out.append(b+1)
		base += rows*cols
	if _woven.size()>=96: _woven.clear()
	_woven[_patches.duplicate()] = out
	return out

## Put a part among the others by how near it is; equal ones keep the order they were added in.
static func _add(key: float, part: PackedInt32Array) -> void:
	var at := _keys.size()
	while at>0 and _keys[at-1]>key: at -= 1
	_keys.insert(at,key)
	_parts.insert(at,part)

static func _mark(part: PackedInt32Array, rings: Vector2i, tone: int, mode: int) -> void:
	part.append(rings.x)
	part.append(rings.y)
	part.append(tone)
	part.append(mode)

## Several shapes with one outline: all their edges first, then all their middles over them.
static func _join(part: PackedInt32Array, shapes: Array[Vector2i], tone: int) -> void:
	for s in shapes: _mark(part,s,tone,EDGE)
	for s in shapes: _mark(part,s,tone,FILL)

# ── the figure, part by part ────────────────────────────────────────────────
# All of it in view space: x to the screen's right, y up the screen, z toward the viewer.

## Seven stations a bone when the figure is large, four when it is a thumb.
static func _stations(tables: Array, each: int) -> PackedFloat32Array:
	var out := PackedFloat32Array()
	var skip := 6/each
	for n in tables.size():
		var table: Array = tables[n]
		# Bones share the station they meet at.
		for i in range(0 if n==0 else 1,each+1): out.append(float(table[i*skip]))
	return out

static func _leg(v: PackedVector3Array, side: int, fine: bool) -> void:
	var each := 6 if fine else 3
	var skip := 6/each
	var hip := v[HIP_L+side]
	var knee := v[KNEE_L+side]
	var ankle := v[ANKLE_L+side]
	var hinge := v[D_HINGE_L+side]
	var thigh_way := (knee-hip).normalized()
	var shin_way := (ankle-knee).normalized()
	var line := _limb(hip,knee,ankle,.07,each)
	var front := hinge.cross(thigh_way)
	var back := -hinge.cross(shin_way)
	for i in each+1:
		line[i] += front*THIGH_BOW[i*skip]
		line[each+i] += back*CALF_BOW[i*skip]
	var wide := _stations([THIGH_WIDE,SHIN_WIDE],each)
	var upper := PackedInt32Array()
	_mark(upper,_tube(line,wide,0,each,.6,0.0,0.0,1.0),HOSE,BOTH)
	_add(_nearness((hip+knee)*.5),upper)
	var lower := PackedInt32Array()
	_mark(lower,_tube(line,wide,each,each*2,0.0,0.0),HOSE,BOTH)
	_skate(lower,ankle,shin_way,v[D_FOOT_L+side],v[D_SOLE_L+side],fine)
	_add(_nearness((knee+ankle)*.5),lower)

## A boot laced to a hand above the ankle, its sole and heel, and the blade on two posts, the pick at its toe.
static func _skate(part: PackedInt32Array, ankle: Vector3, shin: Vector3, foot: Vector3, sole: Vector3, fine: bool) -> void:
	var steel := PackedVector3Array()
	for along in [-.078,-.050,.060,.150,.176]:
		var t: float = along
		steel.append(ankle+foot*t+sole*(ANKLE-.004-(.012 if t>.17 or t<-.07 else 0.0)))
	_mark(part,_tube(steel,PackedFloat32Array([.0030,.0042,.0042,.0046,.0036]),0,4,.5,.5),STEEL,BOTH)
	for along in [-.022,.112]:
		var t: float = along
		var post := PackedVector3Array([ankle+foot*t+sole*.052,ankle+foot*t+sole*(ANKLE-.006)])
		_mark(part,_tube(post,PackedFloat32Array([.0115,.0065]),0,1,0.0,0.0),STEEL,BOTH)
	var tread := PackedVector3Array()
	for along in [-.050,.010,.070,.130,.176]:
		var t: float = along
		tread.append(ankle+foot*t+sole*.056)
	_mark(part,_tube(tread,PackedFloat32Array([.0085,.0070,.0050,.0055,.0040]),0,4,.5,.6),SOLE,BOTH)
	# The foot's middle line sits its own width above the sole, so the sole is flat and the toe comes down to it.
	var last := PackedVector3Array()
	var round_foot := PackedFloat32Array([.0290,.0345,.0335,.0300,.0255,.0190])
	var at := [-.036,.004,.052,.098,.138,.166]
	for i in 6:
		var t: float = at[i]
		last.append(ankle+foot*t+sole*(.055-round_foot[i]))
	var shaft := PackedVector3Array([ankle-shin*.128,ankle-shin*.085,ankle-shin*.040,ankle,ankle+sole*.018])
	var leather: Array[Vector2i] = []
	leather.append(_tube(last,round_foot,0,5,.75,.9))
	leather.append(_tube(shaft,PackedFloat32Array([.0400,.0375,.0345,.0345,.0330]),0,4,.12,.5,1.0,.35))
	_join(part,leather,BOOT)
	if fine:
		var cuff := PackedVector3Array([ankle-shin*.132,ankle-shin*.122])
		_mark(part,_tube(cuff,PackedFloat32Array([.0408,.0405]),0,1,0.0,0.0),TRIM,BOTH)

## How wide the trunk is at a share of its height, seen across the screen direction `out`; the ring's middle too.
static func _girth(v: PackedVector3Array, share: float, out: Vector2) -> Array:
	var row := 0
	while row<12 and TORSO[(row+1)*4]<share: row += 1
	var k := clampf((share-TORSO[row*4])/(TORSO[row*4+4]-TORSO[row*4]),0.0,1.0)
	var half := lerpf(TORSO[row*4+1],TORSO[row*4+5],k)
	var deep := lerpf(TORSO[row*4+2],TORSO[row*4+6],k)
	var ahead := lerpf(TORSO[row*4+3],TORSO[row*4+7],k)
	var trunk := v[D_TRUNK]
	# The hips face one way and the shoulders another: the twist is taken up between them.
	var side := _square(v[D_RIGHT].lerp(v[D_ACROSS],smoothstep(.05,.90,share)),trunk,v[D_ACROSS])
	var front := trunk.cross(side)
	var x := (side.x*out.x+side.y*out.y)*half
	var y := (front.x*out.x+front.y*out.y)*deep
	return [v[PELVIS]+trunk*(TRUNK*share)+front*ahead,sqrt(x*x+y*y)]

static func _trunk_tube(v: PackedVector3Array, out: Vector2, shares: PackedFloat32Array, more: float, cap_a: float, cap_b: float) -> Vector2i:
	var line := PackedVector3Array()
	var wide := PackedFloat32Array()
	for share in shares:
		var ring := _girth(v,share,out)
		line.append(ring[0])
		wide.append(float(ring[1])+more)
	return _tube(line,wide,0,line.size()-1,cap_a,cap_b)

## The trunk in its bodice, bare above it, and the neck. Gives back how near it is.
static func _torso(v: PackedVector3Array, fine: bool) -> float:
	var part := PackedInt32Array()
	var trunk := v[D_TRUNK]
	var seen := Vector2(trunk.x,trunk.y)
	var long := seen.length()
	var side2 := Vector2(v[D_ACROSS].x,v[D_ACROSS].y)
	var out := Vector2(seen.y,-seen.x)/long if long>.12 else (side2.normalized() if side2.length()>.05 else Vector2.RIGHT)
	var front := trunk.cross(v[D_ACROSS])
	var hips := v[D_UP].cross(v[D_RIGHT])
	# The shoulders, from one arm to the other: without them the arms hang beside the trunk like a doll's.
	var skin: Array[Vector2i] = []
	var yoke := PackedVector3Array()
	for share in [0.0,.22,.5,.78,1.0]:
		var u: float = share
		yoke.append(v[SHOULDER_L].lerp(v[SHOULDER_R],u)+trunk*(.016*sin(u*PI)))
	skin.append(_tube(yoke,PackedFloat32Array([.0365,.0400,.0480,.0400,.0365]),0,4,1.0,1.0))
	var bare := PackedFloat32Array([.70,.80,.86,.90,.94,.97,1.0,1.03] if fine else [.70,.84,.92,.98,1.03])
	skin.append(_trunk_tube(v,out,bare,0.0,0.0,.3))
	if long<.80: skin.append(_ball(v[PELVIS]+trunk*(TRUNK*.86),v[D_ACROSS]*.134,trunk*.060,front*.080,13 if fine else 9,1.0))
	_join(part,skin,SKIN)
	var cloth: Array[Vector2i] = []
	# Seen end on, the rings of a trunk fall on one another; the bust and the hips then give its shape.
	if long<.80:
		var rows := 15 if fine else 9
		cloth.append(_ball(v[PELVIS]+trunk*.022,v[D_RIGHT]*.146,v[D_UP]*.105,hips*.097,rows,1.0))
		cloth.append(_ball(v[PELVIS]+trunk*(TRUNK*.68)+front*.008,v[D_ACROSS]*.121,trunk*.062,front*.089,rows,1.0))
	var dressed := PackedFloat32Array([-.22,-.17,-.06,.05,.16,.28,.40,.53,.67,.76,.82] if fine else [-.20,-.06,.05,.28,.40,.67,.82])
	cloth.append(_trunk_tube(v,out,dressed,.0012,.4,0.0))
	_join(part,cloth,CLOTH)
	if fine and long>.45:
		_mark(part,_trunk_tube(v,out,PackedFloat32Array([.805,.832]),.0022,0.0,0.0),TRIM,BOTH)
		_mark(part,_trunk_tube(v,out,PackedFloat32Array([.325,.350]),.0018,0.0,0.0),TRIM,BOTH)
	var key := _nearness(v[PELVIS]+trunk*(TRUNK*.5))
	_add(key,part)
	return key

## A short skirt of cut panels, in two halves: the one behind the legs and the one before them. It hangs from the
## hips, a raised thigh carries it, and a turn throws it out and leaves it a little behind.
static func _skirt(v: PackedVector3Array, turn: float, fine: bool, key: float) -> void:
	var right := v[D_RIGHT]
	var up := v[D_UP]
	var front := up.cross(right)
	var fall := (-up*.55+Vector3(0.0,-CE,-SE)*.45)
	fall = fall.normalized() if fall.length()>.2 else -up
	# Where the ring turns its edge to the viewer.
	var facing := atan2(front.z,right.z)
	var flare := .34+SKIRT_FLARE*absf(turn)
	var behind := minf(minf(_nearness(v[HIP_L]+v[KNEE_L]),_nearness(v[HIP_R]+v[KNEE_R]))*.5,_nearness(v[PELVIS]))-.004
	var count := 26 if fine else 12
	var down := PackedFloat32Array([0.0,.30,.62,.86,1.0] if fine else [0.0,.5,1.0])
	var ways := [(v[KNEE_L]-v[HIP_L]).normalized(),(v[KNEE_R]-v[HIP_R]).normalized()]
	for half in 2:
		var from := _sewn.size()
		var start := facing+(PI*.5 if half==0 else -PI*.5)
		# Column by column first, then laid out in rows.
		var tops := PackedVector3Array()
		var hems := PackedVector3Array()
		var outs := PackedVector3Array()
		var folds := PackedFloat32Array()
		for i in count+1:
			var angle := start+PI*float(i)/float(count)
			var out := right*cos(angle)+front*sin(angle)
			var hang := angle+turn*.42
			var out_low := right*cos(hang)+front*sin(hang)
			var fold := cos(angle*11.0+turn*.8)
			var way := (fall*cos(flare)+out_low*sin(flare)).normalized()
			for side in 2:
				var thigh: Vector3 = ways[side]
				var carried := thigh-fall*thigh.dot(fall)
				var lift := maxf(0.0,out_low.dot(carried))
				var own := smoothstep(-.75,.35,out_low.dot(right)*(-1.0 if side==0 else 1.0))
				var share := smoothstep(.10,.62,lift)*own
				if share>0.0: way = way.lerp((thigh+out_low*.42-fall*.10*lift).normalized(),share).normalized()
			tops.append(v[PELVIS]+up*(TRUNK*.13)+right*(cos(angle)*.1395)+front*(sin(angle)*.0940-.004))
			hems.append(tops[i]+way*(SKIRT_LONG*(1.0+.05*cos(angle*5.0)))+out_low*(fold*.009))
			outs.append(out_low)
			folds.append(fold)
		for r in down.size()+1:
			var hem := r==down.size()
			var u: float = 1.0 if hem else down[r]
			for i in range(-1,count+2):
				var q := clampi(i,0,count)
				var p := tops[q].lerp(hems[q],u)+outs[q]*(sin(u*PI)*.013+folds[q]*.006*u*(1.0-u)*4.0)
				var flat := _flat(p)
				var n := Vector2(outs[q].x,-outs[q].y)
				# The first and last columns are the outline: one more beside each fades it out, and a row under the hem.
				if i<0 or i>count: flat += (n.normalized() if n.length()>.01 else Vector2.RIGHT)*FEATHER
				if hem: flat += (_flat(hems[q])-_flat(tops[q])).normalized()*FEATHER
				_sewn.append(flat)
				var f := clampf(.26-_nearness(p)*2.3,0.0,1.0)
				var tone := _near[CLOTH].lerp(_far[CLOTH],f)
				var sun := n.dot(SUN)*(1.0 if half==1 else -.6)
				if half==0: tone = tone.lerp(_dark,.34)
				tone = tone.lerp(_light,maxf(0.0,sun)*(.16+.26*u)*(1.0-.6*f)) if sun>0.0 else tone.lerp(_dark,sun*-.34)
				tone = tone.lerp(_light if folds[q]>0.0 else _dark,absf(folds[q])*(.03+.15*u)*(1.0 if half==1 else .4))
				# Chiffon: it thins toward the hem, and the hem itself is a lit line.
				if u>=.99: tone = tone.lerp(_light,.42 if half==1 else .16)
				tone.a = _near[CLOTH].a*lerpf(1.0,.86,u*u)
				if i<0 or i>count or hem: tone.a = 0.0
				_sewn_tone.append(tone)
		var part := PackedInt32Array()
		_mark(part,Vector2i(from,down.size()+1),count+3,READY)
		_add(behind if half==0 else key,part)

## The neck and the head: hair, a face set into it, and the knot at the back, in the order the viewer sees them.
static func _head(v: PackedVector3Array, fine: bool, trunk_key: float) -> void:
	var part := PackedInt32Array()
	var trunk := v[D_TRUNK]
	var stem := PackedVector3Array([v[CHEST]-trunk*.034,v[CHEST]-trunk*.006,v[CHEST]+trunk*.022,v[NAPE]+v[D_HEAD]*.008,v[NAPE]+v[D_HEAD]*.060])
	var neck := _tube(stem,PackedFloat32Array([.0640,.0440,.0345,.0315,.0330]),0,4,0.0,.5,0.0,1.0)
	var nape := v[NAPE]
	var up := v[D_HEAD]
	var face := v[D_FACE]
	var side := up.cross(face)
	var rows := 19 if fine else 11
	var knot := _ball(nape+up*.158-face*.098,side*.037,up*.037,face*.033,11 if fine else 7,1.0)
	var hair := _ball(nape+up*.124-face*.012,side*.0730,up*.0960,face*.0880,rows,1.0)
	var hair_at := _oval_at
	var hair_oval := _oval
	var features: Array[Vector2i] = []
	features.append(_ball(nape+up*.085+face*.021,side*.0560,up*.0880,face*.0660,rows,1.0))
	if face.z>-.35: _bury_oval(features[0],hair_at,hair_oval)
	# A nose is only drawn where it breaks the outline of the face.
	if fine and absf(face.z)<.62:
		var nose := PackedVector3Array([nape+up*.104+face*.076,nape+up*.090+face*.086,nape+up*.079+face*.092,nape+up*.073+face*.080])
		features.append(_tube(nose,PackedFloat32Array([.0070,.0072,.0074,.0070]),0,3,.6,.6))
	if face.z>-.35:
		_mark(part,knot,HAIR,BOTH)
		_mark(part,neck,SKIN,BOTH)
		_mark(part,hair,HAIR,BOTH)
		_join(part,features,SKIN)
	else:
		_join(part,features,SKIN)
		_mark(part,neck,SKIN,BOTH)
		_mark(part,hair,HAIR,BOTH)
		_mark(part,knot,HAIR,BOTH)
	# It goes over the shoulders it stands on, unless it hangs well behind them.
	var key := _nearness(nape+up*.110)+.004
	_add(maxf(key,trunk_key+.003) if key>trunk_key-.17 else key,part)

static func _arm(v: PackedVector3Array, side: int, fine: bool) -> void:
	var each := 6 if fine else 3
	var shoulder := v[SHOULDER_L+side]
	var elbow := v[ELBOW_L+side]
	var wrist := v[WRIST_L+side]
	var line := _limb(shoulder,elbow,wrist,.05,each)
	var fore := (wrist-elbow).normalized()
	# The hand carries on the arm's own bend, a little more with every joint of the finger.
	var bend := fore-(elbow-shoulder).normalized()
	var at := wrist
	for i in each:
		at += (fore+bend*(.10+.22*float(i+1)/float(each))).normalized()*(HAND/float(each))
		line.append(at)
	var wide := _stations([UPPER_WIDE,FORE_WIDE,HAND_WIDE],each)
	var upper := PackedInt32Array()
	_mark(upper,_tube(line,wide,0,each,1.0,0.0,0.0,1.0),SKIN,BOTH)
	var lower := PackedInt32Array()
	_mark(lower,_tube(line,wide,each,each*3,0.0,1.0),SKIN,BOTH)
	var key := _nearness((shoulder+elbow)*.5)+.012
	_add(key,upper)
	_add(maxf(_nearness((elbow+wrist)*.5)+.012,key) if absf(_nearness(wrist)-_nearness(elbow))<.03 else _nearness((elbow+wrist)*.5)+.012,lower)

# ── shapes ──────────────────────────────────────────────────────────────────

static func _ring(a: Vector2, a_out: Vector2, b: Vector2, b_out: Vector2, near: float, lit: float) -> void:
	_left.append(a)
	_left_out.append(a_out)
	_right.append(b)
	_right_out.append(b_out)
	_deep.append(near)
	_rim.append(Vector2(lit,lit))

## A tapered limb along the stations a..b of a line. The whole line gives the tangents, so two limbs cut from
## one line meet edge to edge. Caps are 0 for a cut end, 1 for a round one, between for a blunt one.
static func _tube(line: PackedVector3Array, wide: PackedFloat32Array, a: int, b: int, cap_a: float, cap_b: float, lit_a: float = 1.0, lit_b: float = 1.0) -> Vector2i:
	var from := _left.size()
	var last := line.size()-1
	var along := _flat(line[b])-_flat(line[a])
	# Seen from its end it is a disc, whatever small way its middle line wanders: one direction does for all of it.
	var end_on := b-a>2 and along.length()<wide[a]*_k*3.0
	along = along.normalized() if along.length_squared()>.01 else Vector2.DOWN
	for i in range(a,b+1):
		var d := _flat(line[mini(i+1,last)])-_flat(line[maxi(i-1,0)])
		var r := maxf(wide[i]*_k,.62)
		# A limb coming at the viewer hardly moves on the screen, and its own direction there is noise: the
		# shorter the step against its width, the more it keeps the direction it had.
		var step := d.length()
		var turned := along.lerp(d/maxf(step,.001),smoothstep(.25,1.1,step/r))
		if turned.length_squared()>.01 and not end_on: along = turned.normalized()
		var at := _flat(line[i])
		var out := Vector2(along.y,-along.x)
		var near := _nearness(line[i])
		var lit := lerpf(lit_a,lit_b,minf(1.0,3.0*float(i-a)/float(maxi(b-a,1))))
		if i==a and cap_a>0.0:
			for q in 3: _cap(at,along*-cap_a,out,r,q,near,lit)
		_ring(at+out*r,out,at-out*r,-out,near,lit)
		if i==b and cap_b>0.0:
			for q in 3: _cap(at,along*cap_b,out,r,2-q,near,lit)
	return Vector2i(from,_left.size()-from)

const CAP_LONG: Array[float] = [1.0,.866,.5]
const CAP_WIDE: Array[float] = [.02,.5,.866]

static func _cap(at: Vector2, away: Vector2, out: Vector2, r: float, q: int, near: float, lit: float) -> void:
	var reach: float = CAP_LONG[q]
	var half: float = CAP_WIDE[q]
	var blunt := away.length()
	var p := at+away*(r*reach)
	var tip := away*(reach/blunt)
	var side := out*(half*blunt)
	_ring(p+out*(r*half),(tip+side).normalized(),p-out*(r*half),(tip-side).normalized(),near,lit)

## An ellipsoid from its three half axes. Its outline from any side is an ellipse, found from the axes as seen.
static func _ball(at: Vector3, a: Vector3, b: Vector3, d: Vector3, rows: int, lit: float) -> Vector2i:
	var from := _left.size()
	var middle := _flat(at)
	var near := _nearness(at)
	var xx := (a.x*a.x+b.x*b.x+d.x*d.x)*_k*_k
	var xy := -(a.x*a.y+b.x*b.y+d.x*d.y)*_k*_k
	var yy := (a.y*a.y+b.y*b.y+d.y*d.y)*_k*_k
	var p := sqrt(maxf(xx,.04))
	var s := xy/p
	var q := sqrt(maxf(yy-s*s,.04))
	for i in rows:
		var angle := PI*float(i)/float(rows-1)
		var cs := cos(angle)
		var sn := sin(angle)
		var over := Vector2(p*cs,s*cs+q*sn)
		var under := Vector2(p*cs,s*cs-q*sn)
		var skew := s*sn/(p*q)
		_ring(middle+over,Vector2(cs/p-skew,sn/q).normalized(),middle+under,Vector2(cs/p+skew,-sn/q).normalized(),near,lit)
	_oval_at = middle
	_oval = Vector3(p,s,q)
	return Vector2i(from,rows)

## No rim light on an edge that lies inside a neighbour: here a limb of radius r from a to b.
static func _bury_limb(rings: Vector2i, a: Vector2, b: Vector2, r: float) -> void:
	var d := b-a
	var dd := maxf(d.length_squared(),1e-3)
	for i in range(rings.x,rings.x+rings.y):
		var w := _rim[i]
		var p := _left[i]+_left_out[i]*1.5
		w.x *= smoothstep(r*.82,r*1.08,p.distance_to(a+d*clampf((p-a).dot(d)/dd,0.0,1.0)))
		p = _right[i]+_right_out[i]*1.5
		w.y *= smoothstep(r*.82,r*1.08,p.distance_to(a+d*clampf((p-a).dot(d)/dd,0.0,1.0)))
		_rim[i] = w

## The same for a neighbour that is an oval.
static func _bury_oval(rings: Vector2i, middle: Vector2, oval: Vector3) -> void:
	for i in range(rings.x,rings.x+rings.y):
		var w := _rim[i]
		w.x *= smoothstep(.88,1.06,_oval_share(_left[i]+_left_out[i]*1.5-middle,oval))
		w.y *= smoothstep(.88,1.06,_oval_share(_right[i]+_right_out[i]*1.5-middle,oval))
		_rim[i] = w

static func _oval_share(p: Vector2, oval: Vector3) -> float:
	var x := p.x/oval.x
	return Vector2(x,(p.y-oval.y*x)/oval.z).length()

## The middle line of a limb through a soft joint: `each` stations to the middle of the bend and as many after.
static func _limb(a: Vector3, b: Vector3, c: Vector3, soft: float, each: int) -> PackedVector3Array:
	var out := PackedVector3Array()
	var ab := b-a
	var bc := c-b
	var sa := soft/maxf(ab.length(),1e-4)
	var sb := soft/maxf(bc.length(),1e-4)
	var p := b-ab*sa
	var q := b+bc*sb
	for i in each:
		var u := float(i)/float(each)
		out.append(a+ab*u if u<=1.0-sa else _arch(p,b,q,(u-1.0+sa)/sa*.5))
	out.append(_arch(p,b,q,.5))
	for i in range(1,each+1):
		var u := float(i)/float(each)
		out.append(b+bc*u if u>=sb else _arch(p,b,q,.5+.5*u/sb))
	return out

static func _arch(p: Vector3, b: Vector3, q: Vector3, u: float) -> Vector3:
	return p.lerp(b,u).lerp(b.lerp(q,u),u)

# ── ink ─────────────────────────────────────────────────────────────────────

static func _ink(from: int, count: int, tone: int, mode: int) -> void:
	if count<2: return
	if mode==READY:
		# Here `tone` is the columns of a patch that already has its colours.
		_pts.append_array(_sewn.slice(from,from+count*tone))
		_col.append_array(_sewn_tone.slice(from,from+count*tone))
		_patches.append(count)
		_patches.append(tone)
		return
	var near_tone := _near[tone]
	var far_tone := _far[tone]
	var light := _light
	var dark := _dark
	var plain := tone==STEEL
	var band := clampf(_k*RIM_WIDE,1.2,7.0)
	var left := _left
	var left_out := _left_out
	var right := _right
	var right_out := _right_out
	var deep := _deep
	var rims := _rim
	var pts := _pts
	var col := _col
	for i in range(from,from+count):
		# The far side falls into shadow along its length, not limb by limb, so nothing changes at a joint.
		var f := clampf(.26-deep[i]*2.3,0.0,1.0)
		var base := near_tone.lerp(far_tone,f)
		var pl := left[i]
		var pr := right[i]
		var nl := left_out[i]
		var nr := right_out[i]
		var el := base
		var er := base
		var il := base
		var ir := base
		if not plain:
			var glow := 1.0-.82*f
			var w := rims[i]
			var sl := nl.dot(SUN)
			var sr := nr.dot(SUN)
			if sl>0.0:
				el = base.lerp(light,smoothstep(.06,.70,sl)*glow*w.x*.95)
				il = base.lerp(light,sl*.10*glow)
			else:
				el = base.lerp(dark,sl*-.46)
				il = base.lerp(dark,sl*-.26)
			if sr>0.0:
				er = base.lerp(light,smoothstep(.06,.70,sr)*glow*w.y*.95)
				ir = base.lerp(light,sr*.10*glow)
			else:
				er = base.lerp(dark,sr*-.46)
				ir = base.lerp(dark,sr*-.26)
		var inset := minf(band,pl.distance_to(pr)*.42)
		if mode!=FILL:
			pts.append(pl+nl*FEATHER)
			col.append(Color(el,0.0))
			pts.append(pl)
			col.append(el)
		else:
			pts.append(pl-nl*(inset*.10))
			col.append(Color(il,0.0))
		if mode!=EDGE:
			pts.append(pl-nl*inset)
			col.append(il)
			pts.append(pr-nr*inset)
			col.append(ir)
		if mode!=FILL:
			pts.append(pr)
			col.append(er)
			pts.append(pr+nr*FEATHER)
			col.append(Color(er,0.0))
		else:
			pts.append(pr-nr*(inset*.10))
			col.append(Color(ir,0.0))
	_patches.append(count)
	_patches.append(6 if mode==BOTH else 4)

# ── the ice under them ──────────────────────────────────────────────────────

static func _ground(j: PackedVector3Array, v: PackedVector3Array, fine: bool) -> void:
	# A broad soft patch under the body, and a darker one under each blade that fades as the blade leaves the ice.
	var under := Vector3((j[PELVIS].x+j[CHEST].x)*.5,0.0,(j[PELVIS].z+j[CHEST].z)*.5)
	var foot_l := j[ANKLE_L]+j[D_SOLE_L]*ANKLE+j[D_FOOT_L]*.06
	var foot_r := j[ANKLE_R]+j[D_SOLE_R]*ANKLE+j[D_FOOT_R]*.06
	var air := clampf(minf(foot_l.y,foot_r.y),0.0,1.0)
	# The ice is flat, so its points can be found from the two joints already in view.
	var flat_x := v[D_RIGHT]
	var flat_z := v[D_UP].cross(flat_x)
	var straight := absf(j[D_UP].y)>.999
	if not straight:
		# A tilted pelvis is no measure of the ice; rebuild its two directions from the view's own up.
		flat_x = _ice_x(j,v)
		flat_z = Vector3(0.0,CE,SE).cross(flat_x)
	_pool(flat_x*under.x-flat_z*under.z,.40+.25*air,(.34-.20*air)*_near[CLOTH].a,fine)
	for foot in [foot_l,foot_r]:
		var p: Vector3 = foot
		var high := clampf(p.y,0.0,1.0)
		var dark := .50*(1.0-smoothstep(.0,.42,high))
		if dark>.02: _pool(flat_x*p.x-flat_z*p.z,.17+.30*high,dark*_near[CLOTH].a,fine)

## The skater's own x axis as seen: put together again from the three pelvis directions, each of which is known
## both in the skater's frame and in view.
static func _ice_x(j: PackedVector3Array, v: PackedVector3Array) -> Vector3:
	var jr := j[D_RIGHT]
	var ju := j[D_UP]
	return v[D_RIGHT]*jr.x+v[D_UP]*ju.x+v[D_RIGHT].cross(v[D_UP])*jr.cross(ju).x

static func _pool(p: Vector3, r: float, dark: float, fine: bool) -> void:
	var middle := _flat(p)
	var rows := 25 if fine else 13
	for i in rows:
		var angle := TAU*float(i)/float(rows-1)
		var d := Vector2(cos(angle),sin(angle)*SE)*(r*_k)
		_pts.append(middle)
		_col.append(Color(NIGHT,dark))
		_pts.append(middle+d*.5)
		_col.append(Color(NIGHT,dark*.5))
		_pts.append(middle+d)
		_col.append(Color(NIGHT,0.0))
	_patches.append(rows)
	_patches.append(3)
