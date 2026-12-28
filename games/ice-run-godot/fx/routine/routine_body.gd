extends Node3D
# One skater put through a routine measured from video: a scripts/skater.gd of its own, with no sim state,
# posed frame by frame by skater.gd's own apply_motion(). In wireframe it is the same skater and the same
# pose: only what is drawn over the bones differs, so what the wire shows is what the render will do.

const Skater = preload("res://scripts/skater.gd")
const Hair = preload("res://fx/hair.gd")
## The bones drawn as lines, and which colour: body, her left arm, her right arm.
const LINES := [["Hips","Spine",0],["Spine","Head",0],["ArmL","ArmR",0],["ThighL","ThighR",0],
	["ThighL","ShinL",0],["ShinL","FootL",0],["ThighR","ShinR",0],["ShinR","FootR",0],
	["ArmL","ForearmL",1],["ForearmL","HandL",1],["ArmR","ForearmR",2],["ForearmR","HandR",2]]
const TINTS: Array[Color] = [Color(.30,.66,1.0),Color(.10,1.0,.42),Color(1.0,.50,.06)]
const BODY_TINT := Color(.30,.74,1.0)
const LEG_GIVES := .30       # m the free leg goes to bring a held skate to the hand
const FINGERS := .06          # m past the palm the fingers still have hold of it
const BRISK := 60.0          # 1/s: how fast the blade finds the ice as she takes off and lands, when knees go quickest
const PALM := .075           # m from the wrist to what the hand holds

var her
var hair
var stepped := 0.0           # s this pose is on from the last when no time is running: one frame on, while paused
var wire := false
var shown := 1.0
var core: ShaderMaterial
var mesh_lines: ShaderMaterial
var bars: Array[MeshInstance3D] = []
var knots: Array[MeshInstance3D] = []
var settled := 0.0           # how far the whole body is raised or lowered so that a blade is on the ice
var height := 0.0            # and how far off it she has jumped
var hands: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var ankles: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var blades: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]

func build(model_path: String, skin: Dictionary, as_wire: bool) -> void:
	wire = as_wire
	her = Skater.new()
	her.model_path = model_path
	add_child(her)
	her.set_process(false)       # posed here, once a frame, and by nothing else
	her.effects_active = false
	her.apply_skin(skin)
	if her.breath_vapor != null:
		her.breath_vapor.visible = false
	hair = Hair.new()
	hair.by_hand = true
	her.add_child(hair)
	if not wire:
		return
	core = ShaderMaterial.new()
	core.shader = load("res://fx/routine/wire_core.gdshader")
	mesh_lines = ShaderMaterial.new()
	mesh_lines.shader = load("res://fx/routine/wire.gdshader")
	core.next_pass = mesh_lines
	for look in [core,mesh_lines]:
		look.set_shader_parameter("tint",BODY_TINT)
	draw_over(her.model,core)
	for line in LINES:
		bars.append(piece(CylinderMesh.new(),TINTS[line[2]],.55 if line[2]==0 else 1.5))
	for tint in [1,1,1,2,2,2]:
		knots.append(piece(SphereMesh.new(),TINTS[tint],1.7))

# The wire comes off before anything is freed: a mesh must not outlive the material it wears.
func _exit_tree() -> void:
	if wire and her != null and her.model != null:
		draw_over(her.model,null)

func draw_over(node: Node, material: Material) -> void:
	if node is MeshInstance3D:
		node.material_override = material
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for child in node.get_children():
		draw_over(child,material)

func piece(shape: PrimitiveMesh, tint: Color, power: float) -> MeshInstance3D:
	if shape is CylinderMesh:
		shape.top_radius = 1.0
		shape.bottom_radius = 1.0
		shape.height = 1.0
		shape.radial_segments = 8
		shape.rings = 0
		shape.cap_top = false
		shape.cap_bottom = false
	else:
		shape.radius = 1.0
		shape.height = 2.0
		shape.radial_segments = 12
		shape.rings = 6
	var look := ShaderMaterial.new()
	look.shader = load("res://fx/routine/bone_line.gdshader")
	look.set_shader_parameter("tint",tint)
	look.set_shader_parameter("power",power)
	look.render_priority = 3
	var node := MeshInstance3D.new()
	node.mesh = shape
	node.material_override = look
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.layers = 1
	add_child(node)
	return node

## `pose`: tools/ice-lab/game/motion/types.ts. `ride`: {vel, heading, side} on the ice, for the skirt, and springing:
## near a jump. `grip`: how much each hand has hold of each skate, 0 to 1: left on left, left on right, right on left,
## right on right.
## `up`: m the lower blade is off the ice. `cut`: put down here, not come here from the last frame.
func strike(pose: Dictionary, at: Vector3, yaw: float, ride: Dictionary, grip: Array, up: float, dt: float, cut: bool) -> void:
	her.state = {"vel":{"x":ride.vel.x,"y":-ride.vel.z},"heading":{"x":ride.heading.x,"y":-ride.heading.z},"latAccel":ride.side}
	her.motion = {"layer":"full"}
	her.motion_layer = "full"
	her.motion_pose = pose
	her.motion_weight = 1.0
	if cut:
		her.skirt_dirty = true
		her.skirt_clock = 0.0
	position = at
	her.rotation.y = yaw          # hers, not this node's: swing_skirt() reads her own turn
	her.position = Vector3(0,settled+height,0)
	var moved: Array = her.apply_motion(dt)
	her.pose_shoulders(dt)
	if moved.is_empty():
		return
	for i in 2:
		var s: String = ["L","R"][i]
		hands[i] = place("Hand"+s)
		ankles[i] = place("Foot"+s)
		# The blade is under the boot, a little ahead of the ankle.
		var foot: Vector3 = her.seg_dir("foot"+s,Vector3(0,-.34,-.94))
		var shin: Vector3 = her.seg_dir("shin"+s,Vector3.DOWN)
		var sole := (shin-foot*shin.dot(foot)).normalized()
		blades[i] = her.bone_head("Foot"+s)+foot*.07+sole*her.ankle_height
	for foot in 2:
		bring_skate(foot,grip[foot],grip[2+foot])
	for hand in 2:
		for foot in 2:
			if grip[hand*2+foot]>.001:
				take_hold(["L","R"][hand],foot,grip[hand*2+foot])
	for i in 2:
		hands[i] = place("Hand"+["L","R"][i])
	var low := minf(blades[0].y,blades[1].y)
	settled = -low if cut else lerpf(settled,-low,1.0-exp(-dt*(BRISK if ride.springing else 14.0)))
	height = up
	her.position.y = settled+height
	# A seek resets all the panels at once, sometimes inside a bent knee.
	# Give the existing solver its full step budget on that one paused frame.
	var seeking := cut and dt<=0.0
	var cloth_dt := .05 if seeking else clampf(dt,0.0,.05)
	var joints := legs()
	var waist := fit_waist(moved[0],moved[1],joints)
	her.swing_skirt(cloth_dt,moved[0],waist,joints)
	if seeking:
		# Settling the skirt must not give it a kick on resume.
		her.skirt_last = her.skirt_tips.duplicate()
		her.skirt_clock = 0.0
	her.swing_skirt(clampf(dt,0.0,.05),moved[0],moved[1],legs())
	if cut and dt>0.0:
		hair.reset()             # but a still is the same moment, held
	hair.swing(maxf(dt,stepped))
	stepped = 0.0
	if wire:
		draw_lines()

# The recording gives the chest tilt and the line between the hips separately.
# Folding the pelvis as far as the chest can put the waistband inside a thigh.
# Let the hips take part of that bend only where the waist needs clearance.
func fit_waist(hip: Vector3, spine: Vector3, joints: Array[Vector3]) -> Vector3:
	var trunk := (spine-hip).normalized()
	var hang := Basis(Quaternion(Vector3.UP,trunk))
	var overlap := 0.0
	for pivot in her.skirt_pivots:
		var rim: Vector3 = hip+hang*pivot
		for i in [0,3]:
			var push: Vector3 = her.push_off(rim,joints[i],joints[i+1],Skater.THIGH_RADIUS+Skater.SKIRT_LEG_CLEAR)
			overlap = maxf(overlap,push.length())
	if overlap<=0.0:
		return spine
	var across := (joints[3]-joints[0]).normalized()
	var upright := (trunk+Vector3.UP).slide(across).normalized()
	if upright.is_zero_approx():
		return spine
	var bend := smoothstep(0.0,Skater.SKIRT_LEG_CLEAR,overlap)
	var waist := hip+trunk.slerp(upright,bend)*hip.distance_to(spine)
	# The belt follows Hips. Swing the panels from that same ring. The spine and
	# limbs keep the recorded global targets already set by apply_motion().
	her.aim_bone("Hips",hip,waist)
	return waist

# Her back is one straight piece where a skater's bends, and her limbs are her own length, so a hand that held the skate
# in the video can stop short of it here. The arms were what was measured best, so they stay where they were: the free
# leg brings the skate to the hand, and the arm closes only what the leg could not.
func bring_skate(foot: int, left: float, right: float) -> void:
	var much := maxf(left,right)
	if much<.001:
		return
	var s: String = ["L","R"][foot]
	var hip: Vector3 = her.bone_head("Thigh"+s)
	var knee: Vector3 = her.bone_head("Shin"+s)
	var ankle: Vector3 = her.bone_head("Foot"+s)
	var steel := steel_of(foot)
	var gap := (palm_of("L",steel)*left+palm_of("R",steel)*right)/(left+right)-steel
	gap = gap.limit_length(LEG_GIVES)*much
	var bent := two_bones(hip,knee,ankle,ankle+gap)
	# The boot keeps its angle to the shin.
	var turn := Quaternion((ankle-knee).normalized(),(bent[1]-bent[0]).normalized())
	var toe: Vector3 = turn*her.seg_dir("foot"+s,Vector3(0,-.34,-.94))
	blades[foot] = bent[1]+turn*(blades[foot]-ankle)
	her.aim_bone("Thigh"+s,hip,bent[0])
	her.aim_bone("Shin"+s,bent[0],bent[1])
	her.aim_bone("Foot"+s,bent[1],bent[1]+toe*.2)
	ankles[foot] = place("Foot"+s)

func steel_of(foot: int) -> Vector3:
	return her.bone_head("Foot"+["L","R"][foot]).lerp(blades[foot],.80)

# Where a hand would close: a palm's length on from the wrist, toward the steel.
func palm_of(side: String, steel: Vector3) -> Vector3:
	var wrist: Vector3 = her.bone_head("Hand"+side)
	return wrist+(steel-her.bone_head("Forearm"+side)).normalized()*PALM

func take_hold(side: String, foot: int, much: float) -> void:
	var shoulder: Vector3 = her.bone_head("Arm"+side)
	var elbow: Vector3 = her.bone_head("Forearm"+side)
	var wrist: Vector3 = her.bone_head("Hand"+side)
	var steel := steel_of(foot)
	# The last of it is the fingers' to reach: an arm that was straight in the video does not fold for it.
	var short := steel-(steel-elbow).normalized()*PALM-wrist
	short = short.normalized()*maxf(0.0,short.length()-FINGERS)*much
	var bent := two_bones(shoulder,elbow,wrist,wrist+short)
	her.aim_bone("Arm"+side,shoulder,bent[0])
	her.aim_bone("Forearm"+side,bent[0],bent[1])
	var into := (bent[1]-bent[0]).normalized().lerp((steel-bent[1]).normalized(),much*.8).normalized()
	her.aim_bone("Hand"+side,bent[1],bent[1]+into*.1)

# A limb of two bones taken to `want`, or as near as it reaches, bending the way it already did: [middle, end].
func two_bones(from: Vector3, middle: Vector3, end: Vector3, want: Vector3) -> Array[Vector3]:
	var upper := from.distance_to(middle)
	var lower := middle.distance_to(end)
	var reach := want-from
	var far := clampf(reach.length(),absf(upper-lower)+.01,(upper+lower)*.998)
	reach = reach.normalized()
	var pole := (middle-from)-reach*(middle-from).dot(reach)
	if pole.length()<.004:
		pole = her.seg_dir("trunk",Vector3.UP).cross(reach)
	var along := (upper*upper+far*far-lower*lower)/(2.0*far)
	return [from+reach*along+pole.normalized()*sqrt(maxf(0.0,upper*upper-along*along)),from+reach*far]

func legs() -> Array[Vector3]:
	return [her.bone_head("ThighL"),her.bone_head("ShinL"),her.bone_head("FootL"),her.bone_head("ThighR"),her.bone_head("ShinR"),her.bone_head("FootR")]

# A bone's head in the world.
func place(bone: String) -> Vector3:
	return her.to_global(her.bone_head(bone))

func blade_world(i: int) -> Vector3:
	return her.to_global(blades[i])

func draw_lines() -> void:
	core.set_shader_parameter("shown",shown)
	mesh_lines.set_shader_parameter("shown",shown)
	for i in LINES.size():
		var a: Vector3 = to_local(place(LINES[i][0]))
		var b: Vector3 = to_local(place(LINES[i][1]))
		var thick := .0075 if LINES[i][2]==0 else .0115
		var along := b-a
		bars[i].visible = along.length()>.01 and maxf(a.y,b.y)<shown*2.3
		if not bars[i].visible:
			continue
		var turn := Quaternion(Vector3.UP,along.normalized()) if along.normalized().y>-.9999 else Quaternion(Vector3.RIGHT,PI)
		bars[i].transform = Transform3D(Basis(turn)*Basis.from_scale(Vector3(thick,along.length(),thick)),(a+b)*.5)
	for i in 6:
		var bone: String = ["ArmL","ForearmL","HandL","ArmR","ForearmR","HandR"][i]
		var at := to_local(place(bone))
		knots[i].visible = at.y<shown*2.3
		knots[i].transform = Transform3D(Basis.from_scale(Vector3.ONE*(.021 if i%3!=2 else .027)),at)

## 0 not there, 1 there.
func appear(amount: float) -> void:
	shown = amount
	visible = amount>.001
	if not wire:
		veil(her.model,1.0-amount)

func veil(node: Node, much: float) -> void:
	if node is GeometryInstance3D:
		node.transparency = much
	for child in node.get_children():
		veil(child,much)
