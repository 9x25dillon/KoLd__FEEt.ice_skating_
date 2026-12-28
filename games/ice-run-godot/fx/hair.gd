extends Node
# Hair that swings: a ponytail or a braid hung from its tie as a chain of weights, so it trails a glide,
# stands out in a spin and falls back on the neck. Short hair has nothing to swing and is left alone.
#
# Add it as a CHILD of the skater, after the layers that pose her. The models bind every hair to the Head
# bone, so the tail gets bones of its own here, once: the mesh's tail is bound to extra binds of its skin,
# which are the Head's again for any skater without this node, so theirs looks as it always did. Being real
# bones, they carry whatever is drawn over her too: shadow, reflection, wireframe, boost light.
#
# PRESENTATION ONLY: it reads her pose and moves nothing but hair. AIR, SWIRL, SPRING, RUB and BACK were
# set against the hair of the skater in fx/routines/triple-loop.json (docs/video-routine.md); the rest is AUTHORED.

const LINKS := 6
const STEP := 1.0/240.0
const MOST_STEPS := 14
const GRAVITY := Vector3(0,-9.81,0)
const AIR := .25              # 1/m: what the air takes, times speed squared
const SWIRL := 1.0            # how much of a turning head's speed the air round it has too
const SPRING := [2050.0,750.0,425.0,275.0,200.0,150.0]   # 1/s^2 each link is drawn into line with the one before
const RUB := 12.0             # 1/s: how fast the tail stops moving about on her head, whatever her head is doing
const BACK := .50             # how much the tie points the hair back from the head, not down
const FAN := 1.5              # how much wider the ends are when it flies
const BRAID := .15            # how much of BACK and FAN, and of the air's hold, a braid has: it is heavy and tied at both ends
const FAN_AT := 9.0           # m/s past the head at which they are
const JUMP := 1.2             # m in one frame: she was put somewhere else, not skated there
const FASTEST := 20.0         # m/s: unless the frame was a long one, and she could have
const SNAP := 14.0            # rad/s: a head that turns on its own body faster than this was put in another pose
const DROP := 7.0             # m/s: and so was one that moves this fast where the body stands
const LONG := .23             # m below the crown that hair must reach to swing
const TIE := .6               # how far the first link's turn is taken by the hair at the tie itself

# What it lies against, in the model's rest pose (m, z ahead of her), for a head bone at NECK: a bone, two ends, a radius.
const NECK := 1.416
const BODY := [["Head",Vector3(0,1.575,.035),Vector3(0,1.575,.035),.094],["Head",Vector3(0,1.43,.030),Vector3(0,1.52,.030),.052],
	["Spine",Vector3(0,1.10,.045),Vector3(0,1.33,.045),.092],["Spine",Vector3(-.13,1.335,.020),Vector3(.13,1.335,.020),.055]]
const THICK := .024           # m from the middle of the tail to its outside

var skater: Node3D
var held := false             # keep it as it is: a photo, a pause
var by_hand := false          # swing() is called for it, by whoever poses her
var model: Node               # the one it was made for
var skeleton: Skeleton3D
var tail := {}                # what measure() found in the mesh
var bones := PackedInt32Array()
var head := -1
var at := PackedVector3Array()
var going := PackedVector3Array()
var was := Transform3D.IDENTITY   # from the rest pose to the world, for the head, a frame ago
var held_so := Quaternion.IDENTITY   # how the head sat on the body then, and where
var held_at := Vector3.ZERO
var fan := 0.0
var ready_to_swing := false
var fresh := false                # just put back at rest: its speed is still to come, from hers

func _process(dt: float) -> void:
	if by_hand:
		return
	if skater!=null and not skater.is_visible_in_tree():
		ready_to_swing = false   # it hangs again when she is next seen
		return
	swing(dt)

func reset() -> void:
	ready_to_swing = false

# ── making it ───────────────────────────────────────────────────────────────

func fit() -> bool:
	if skater==null:
		skater = get_parent() as Node3D
	if skater==null or skater.get("model")==null or skater.get("skeleton")==null:
		return false
	if model==skater.model and is_instance_valid(skeleton):
		return not tail.is_empty()
	model = skater.model
	skeleton = skater.skeleton
	tail = {}
	bones.clear()
	ready_to_swing = false
	head = skeleton.find_bone("Head")
	if head<0:
		return false
	for node in model.find_children("*","MeshInstance3D",true,false):
		var surface := hair_of(node)
		if surface<0 or node.skin==null:
			continue
		var found := measure(node.mesh,surface)
		if found.is_empty():
			continue
		bind_tail(node,surface,found)
		tail = found
		return true
	return false

static func hair_of(node: MeshInstance3D) -> int:
	if node.mesh==null:
		return -1
	for i in node.mesh.get_surface_count():
		var paint := node.mesh.surface_get_material(i)
		if paint!=null and paint.resource_name=="Espresso hair":
			return i
	return -1

## The part of the hair that hangs: {joints: where the links meet, long: each link, verts: which, along: how far down
## each is, in links}. Empty when none of it hangs.
static func measure(mesh: Mesh, surface: int) -> Dictionary:
	if mesh.has_meta("tail"):
		return mesh.get_meta("tail")
	var arrays := mesh.surface_get_arrays(surface)
	var points: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var corners: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	var top := -INF
	var tip := INF
	for p in points:
		top = maxf(top,p.y)
		tip = minf(tip,p.y)
	var found := {}
	if top-tip>LONG+.03:
		# Locks that touch are one piece; the pieces that hang below the nape are the tail.
		var piece := PackedInt32Array()
		piece.resize(points.size())
		var seen := {}
		for i in points.size():
			var key := Vector3i((points[i]*20000.0).round())
			piece[i] = seen.get_or_add(key,i)
		for c in range(0,corners.size(),3):
			var a := root_of(piece,corners[c])
			piece[root_of(piece,corners[c+1])] = a
			piece[root_of(piece,corners[c+2])] = a
		var low := {}
		for i in points.size():
			var r := root_of(piece,i)
			low[r] = minf(low.get(r,INF),points[i].y)
		# A ponytail is tied high and swings from there; a braid starts at the nape.
		var tie := top-(.056 if top-tip<.45 else .235)
		var link := (tie-tip)/float(LINKS)
		var sum := PackedVector3Array()
		var many := PackedInt32Array()
		sum.resize(LINKS+1)
		many.resize(LINKS+1)
		var verts := PackedInt32Array()
		var along := PackedFloat32Array()
		for i in points.size():
			if low[root_of(piece,i)]>top-LONG or points[i].y>tie+.004:
				continue
			var u := clampf((tie-points[i].y)/link,0.0,float(LINKS))
			verts.append(i)
			along.append(u)
			var near := roundi(u)
			sum[near] += points[i]
			many[near] += 1
		var joints := PackedVector3Array()
		var long := PackedFloat32Array()
		for k in LINKS+1:
			var middle: Vector3 = sum[k]/float(maxi(1,many[k])) if many[k]>0 else joints[k-1]
			joints.append(Vector3(middle.x*.5,tie-link*float(k),middle.z))
			if k>0:
				long.append(joints[k].distance_to(joints[k-1]))
		found = {"joints":joints,"long":long,"verts":verts,"along":along,"loose":1.0 if top-tip<.45 else BRAID}
	mesh.set_meta("tail",found)
	return found

static func root_of(piece: PackedInt32Array, i: int) -> int:
	while piece[i]!=i:
		i = piece[i]
	return i

func bind_tail(node: MeshInstance3D, surface: int, found: Dictionary) -> void:
	var shared: Skin = node.skin
	if not shared.has_meta("tail_from"):
		var of_head := -1
		for i in shared.get_bind_count():
			if shared.get_bind_name(i)==&"Head" or (shared.get_bind_name(i)==&"" and shared.get_bind_bone(i)==head):
				of_head = i
		var first := shared.get_bind_count()
		for k in LINKS+1:
			shared.add_named_bind("Head",shared.get_bind_pose(of_head))
		shared.set_meta("tail_from",first)
		rebind(node.mesh,surface,found,first)
	var from: int = shared.get_meta("tail_from")
	var own: Skin = shared.duplicate()
	var stands := skeleton.get_bone_global_rest(head)
	for k in LINKS+1:
		var joint := Transform3D(Basis.IDENTITY,found.joints[k])
		var bone := skeleton.find_bone("Tail%d" % k)
		if bone<0:
			bone = skeleton.add_bone("Tail%d" % k)
			skeleton.set_bone_parent(bone,head)
			skeleton.set_bone_rest(bone,stands.affine_inverse()*joint)
			skeleton.reset_bone_pose(bone)
		bones.append(bone)
		own.set_bind_name(from+k,"Tail%d" % k)
		own.set_bind_pose(from+k,joint.affine_inverse())
	node.skin = own

# The mesh's own weights, written over in place: four bones then four shares a vertex, 16 bits each.
static func rebind(mesh: Mesh, surface: int, found: Dictionary, first: int) -> void:
	var arrays := mesh.surface_get_arrays(surface)
	var which: PackedInt32Array = arrays[Mesh.ARRAY_BONES]
	var share: PackedFloat32Array = arrays[Mesh.ARRAY_WEIGHTS]
	var count: int = arrays[Mesh.ARRAY_VERTEX].size()
	var each := which.size()/count
	for n in found.verts.size():
		var i: int = found.verts[n]*each
		var u: float = found.along[n]
		var k := mini(int(u),LINKS-1)
		for j in each:
			which[i+j] = 0
			share[i+j] = 0.0
		which[i] = first+k
		which[i+1] = first+k+1
		share[i] = 1.0-(u-float(k))
		share[i+1] = u-float(k)
	var bytes := PackedByteArray()
	bytes.resize(count*each*4)
	for v in count:
		for j in each:
			bytes.encode_u16((v*2*each+j)*2,which[v*each+j])
			bytes.encode_u16((v*2*each+each+j)*2,roundi(share[v*each+j]*65535.0))
	RenderingServer.mesh_surface_update_skin_region(mesh.get_rid(),surface,0,bytes)

# ── swinging it ─────────────────────────────────────────────────────────────

# From the model's rest pose to where a bone has taken it.
func carried(bone: int) -> Transform3D:
	return skeleton.global_transform*skeleton.get_bone_global_pose(bone)*skeleton.get_bone_global_rest(bone).affine_inverse()

func swing(dt: float) -> void:
	if not fit():
		return
	var now := carried(head)
	var joints: PackedVector3Array = tail.joints
	# Against her own body, so that a spin does not count.
	var sits := (skater.global_basis.inverse()*now.basis).get_rotation_quaternion()
	var place := skater.to_local(now*joints[0])
	var put := sits.angle_to(held_so)>maxf(.2,SNAP*dt) or place.distance_to(held_at)>maxf(.12,DROP*dt)
	held_so = sits
	held_at = place
	if not ready_to_swing or (now*joints[0]).distance_to(was*joints[0])>maxf(JUMP,FASTEST*dt):
		at.resize(LINKS+1)
		going.resize(LINKS+1)
		for k in LINKS+1:
			at[k] = now*joints[k]
			going[k] = Vector3.ZERO
		fan = 0.0
		ready_to_swing = true
		fresh = true
	elif dt<=0.0 or held or put:
		# No time has passed between the two, so she was put into this pose: it goes with her head as it hung.
		var turned := now*was.affine_inverse()
		for k in LINKS+1:
			at[k] = turned*at[k]
			going[k] = turned.basis*going[k]
	else:
		fly(now,dt)
	was = now
	lay(now)

func fly(now: Transform3D, dt: float) -> void:
	var steps := clampi(ceili(dt/STEP),1,MOST_STEPS)
	var h := dt/float(steps)
	var long: PackedFloat32Array = tail.long
	var joints: PackedVector3Array = tail.joints
	var from := was.basis.get_rotation_quaternion()
	var to := now.basis.get_rotation_quaternion()
	var root_was: Vector3 = was*joints[0]
	var root_now: Vector3 = now*joints[0]
	var first := (joints[1]-joints[0]).normalized().slerp(Vector3(0,0,-1),BACK*float(tail.loose))
	var air := AIR*lerpf(.5,1.0,tail.loose)
	var spun := to*from.inverse()
	if spun.w<0.0:
		spun = -spun
	var turning := spun.get_axis()*spun.get_angle()/dt if spun.get_angle()>1e-5 else Vector3.ZERO
	if fresh:   # she may be skating already, and then so is her hair
		fresh = false
		for k in LINKS+1:
			going[k] = (root_now-root_was)/dt+turning.cross(at[k]-at[0])
	var solid := solids()
	for s in steps:
		var f := float(s+1)/float(steps)
		var before := at.duplicate()
		at[0] = root_was.lerp(root_now,f)
		going[0] = (root_now-root_was)/dt
		var line := from.slerp(to,f)*first
		for k in range(1,LINKS+1):
			var wanted := at[k-1]+line*long[k-1]
			var v := going[k]
			var round := turning.cross(at[k]-at[0])
			var wind := v-round*SWIRL
			v += (GRAVITY-wind*wind.length()*air+(wanted-at[k])*float(SPRING[k-1]))*h
			v += (going[0]+round-v)*minf(1.0,RUB*h)
			line = (at[k]-at[k-1]).normalized()
			going[k] = v
		for k in range(1,LINKS+1):
			at[k] += going[k]*h
		# As long as it is, and outside her; twice, so the tip hears of the root.
		for turn in 2:
			for k in range(1,LINKS+1):
				var gap := at[k]-at[k-1]
				var off := gap.normalized()*(gap.length()-long[k-1])
				if k==1:
					at[k] -= off
				else:
					at[k] -= off*.55
					at[k-1] += off*.45
		# Her own turning within the frame is small beside the tail's, so she is taken as she ends it.
		var short := root_was.lerp(root_now,f)-root_now
		for k in range(1,LINKS+1):
			at[k] = push_out(at[k]-short,solid)+short
			going[k] = (at[k]-before[k])/h
	var past := (going[LINKS]-going[0]).length()
	fan = lerpf(fan,clampf(past/FAN_AT,0.0,1.0),1.0-exp(-dt*9.0))

# Her head, neck, back and shoulders, in the world.
func solids() -> Array:
	var out := []
	var size := skeleton.get_bone_global_rest(head).origin.y/NECK
	for part in BODY:
		var bone := head if part[0]=="Head" else skeleton.find_bone(part[0])
		if bone<0:
			continue
		var to := carried(bone)
		out.append([to*(part[1]*size),to*(part[2]*size),(part[3]+THICK)*size])
	return out

static func push_out(p: Vector3, solid: Array) -> Vector3:
	for part in solid:
		var a: Vector3 = part[0]
		var b: Vector3 = part[1]
		var way := b-a
		var near := a+way*clampf((p-a).dot(way)/maxf(way.length_squared(),1e-9),0.0,1.0)
		var out := p-near
		var far := out.length()
		if far<float(part[2]) and far>1e-5:
			p = near+out*(float(part[2])/far)
	return p

# The bones along the chain, each turned the shortest way from the one before, so the hair never twists.
func lay(now: Transform3D) -> void:
	var joints: PackedVector3Array = tail.joints
	var long: PackedFloat32Array = tail.long
	var into := (skeleton.global_transform*skeleton.get_bone_global_pose(head)).affine_inverse()
	var turned := now.basis.orthonormalized()
	var place: Vector3 = now*joints[0]
	for k in LINKS+1:
		var basis := turned
		if k<LINKS:
			var rest := turned*(joints[k+1]-joints[k]).normalized()
			var bend := shortest(rest,(at[k+1]-at[k]).normalized())
			basis = Basis(Quaternion.IDENTITY.slerp(bend,TIE) if k==0 else bend)*turned
			turned = (Basis(bend)*turned).orthonormalized()
		var wide := 1.0+FAN*float(tail.loose)*fan*pow(float(k)/float(LINKS),1.6)
		skeleton.set_bone_pose(bones[k],into*Transform3D(basis*Basis.from_scale(Vector3(wide,1.0,wide)),place))
		if k<LINKS:
			place += (at[k+1]-at[k]).normalized()*long[k]

static func shortest(from: Vector3, to: Vector3) -> Quaternion:
	if from.dot(to)<-.9995:
		return Quaternion(from.cross(Vector3.RIGHT if absf(from.x)<.9 else Vector3.UP).normalized(),PI)
	return Quaternion(from,to)

## Where the tail is tied and where it ends, in the world: for checking it against a video.
func ends() -> Array[Vector3]:
	return [at[0],at[LINKS]] if ready_to_swing else []
