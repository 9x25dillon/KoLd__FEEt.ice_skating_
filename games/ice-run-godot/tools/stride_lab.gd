extends SceneTree
# Forward stroking on the bench: replays a tools/stride_clip.mjs recording through the real skater script and
# the fx pack's pose layers, stacked as the game stacks them, and measures or films what is DRAWN. It asks
# nothing of the skater script, so an older one is measured the same way (--skater=<script>).
#   node games/ice-run-godot/tools/stride_clip.mjs cruise /tmp/cruise.json
#   godot4 --headless --path games/ice-run-godot --script res://tools/stride_lab.gd -- --clip=/tmp/cruise.json
# --out=<json>    every drawn frame: joints, feet over the ice, knees, hands, speed
# --from= --to=   clip seconds to measure or film
# --slow=4        four drawn frames for each one of the game's: slow motion, posed and not interpolated
# --hz=144        a display at another rate; --uneven delivers frames as raggedly as the bridge does
# --hold=<s>      go on drawing that long after the last frame, as a pause and photo mode do
# --bare          without the fx pack's layers (the game's --no-fx)
# --marks         on the arena's ice without a display too: which blades leave a line on it
# With a display: --view=side|front|rear|quarter|game with Godot's own --write-movie <out> --fixed-fps 60, or
# --view=all for side, front and rear next to each other in one go (no reflections in the ice: they follow one eye).
const TICKS := 120.0
const ARRIVALS := [2,0,4,2,1,3,2,2]
const Arena = preload("res://scripts/arena.gd")
const Shot = preload("res://scripts/shot.gd")
const SimSpace = preload("res://scripts/sim_space.gd")
# m: a blade lower than this is on the ice; the skater script floats none of them.
const ON_ICE := .006
# m: a blade this low is touching it, and can skid.
const TOUCHING := .001
# m along a boot from under the ankle, as the models are built: the blade's heel, and its toe pick.
const HEEL_AT := -.06
const PICK_AT := .169

var args := {}
var clip: Dictionary
var skater: Node3D
var skeleton: Skeleton3D
var layers: Array = []
var arena: Node3D
var camera: Camera3D
var eyes := {}
var follow := Vector3.ZERO
var shot: Dictionary = Shot.NONE
var clock := 0.0
var step_s := 1.0/60.0
var frame_no := 0
var delivered := -1
var last_trace := -1
var rows: Array = []
var soles_were: Array = []
var low_were := [1.0,1.0]

func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		var parts := arg.trim_prefix("--").split("=",true,1)
		args[parts[0]] = parts[1] if parts.size()>1 else true
	clip = JSON.parse_string(FileAccess.get_file_as_string(args.clip))
	step_s = 1.0/float(args.get("hz",60))/float(args.get("slow",1))
	skater = Node3D.new()
	skater.set_script(load(args.get("skater","res://scripts/skater.gd")))
	skater.model_path = args.get("model","res://assets/generated/skater-athlete.glb")
	root.add_child(skater)
	if not args.has("bare"):
		# fx/fx_pack.gd's order: the pack's pose first, the body's weight on top, the hair last.
		for path in ["res://fx/pose_layer.gd","res://fx/body_physics.gd","res://fx/hair.gd"]:
			var layer = load(path).new()
			skater.add_child(layer)
			layers.append(layer)
	if args.has("view") or args.has("marks"):
		arena = Arena.new()
		root.add_child(arena)
		if args.has("view") and str(args.view)!="all":
			camera = Camera3D.new()
			camera.far = 260
			root.add_child(camera)
			camera.make_current()

# One view's own third of the window, on the same ice.
func split(view: String) -> void:
	var wide := root.size.x/3
	var pane := SubViewport.new()
	pane.size = Vector2i(wide,root.size.y)
	pane.world_3d = root.world_3d
	pane.msaa_3d = Viewport.MSAA_4X
	pane.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(pane)
	var eye := Camera3D.new()
	eye.far = 260
	pane.add_child(eye)
	eye.make_current()
	var glass := TextureRect.new()
	glass.texture = pane.get_texture()
	glass.position = Vector2(wide*eyes.size(),0)
	glass.size = Vector2(wide,root.size.y)
	root.add_child(glass)
	eyes[view] = eye

func begin() -> void:
	# Ready has just switched processing on; the lab alone steps the skater and what rides on them.
	skater.set_process(false)
	for layer in layers: layer.set_process(false)
	skater.face_rng.seed = 1
	skeleton = skater.skeleton
	if str(args.get("view",""))=="all":
		for view in ["side","front","rear"]: split(view)
	if clip.has("skin"): skater.apply_skin(clip.skin)
	skater.apply_frame(clip.frames[0],true)
	delivered = 0
	# Up to --from at the game's own rate, unseen.
	while clock<float(args.get("from",0)): advance(1.0/60.0)

func _process(_delta: float) -> bool:
	if skeleton == null: begin()
	var last := minf(float(args.get("to",1e9)),(clip.frames.size()-1)/TICKS+float(args.get("hold",0)))
	if clock>last:
		report()
		return true
	advance(step_s)
	measure(step_s)
	if camera or not eyes.is_empty(): film(step_s)
	return false

func advance(dt: float) -> void:
	clock += dt
	var due := mini(int(clock*TICKS+.001),clip.frames.size()-1)
	if args.has("uneven"):
		due = mini(delivered+ARRIVALS[frame_no%ARRIVALS.size()],clip.frames.size()-1)
	frame_no += 1
	if due != delivered:
		delivered = due
		var shown: Dictionary = clip.frames[delivered]
		skater.apply_frame(shown)
		feed_layers(shown)
	skater._process(dt)
	for layer in layers: layer._process(dt)
	if arena: trace()

func feed_layers(shown: Dictionary) -> void:
	if layers.is_empty(): return
	var pack: Dictionary = shown.pack if shown.get("pack") is Dictionary else {}
	layers[0].wanted = pack.pose if pack.get("pose") is Dictionary else {}
	var boost: Dictionary = shown.boost if shown.get("boost") is Dictionary else {}
	layers[1].boost = float(boost.get("level",0))
	layers[1].style = str(shown.get("style","classical"))

func joint(bone: String) -> Vector3:
	return skeleton.global_transform*skeleton.get_bone_global_pose(skeleton.find_bone(bone)).origin

# Where a bone has been turned to from its rest, in the world: UP is its top, BACK the way she faced.
func turned(bone: String) -> Basis:
	var id := skeleton.find_bone(bone)
	var rest := skeleton.get_bone_global_rest(id)
	return skeleton.global_basis*(skeleton.get_bone_global_pose(id).basis.orthonormalized()*rest.basis.orthonormalized().inverse())

# The way a boot's toe pointed at rest, as skater.gd aim_foot has it: these boots stand a little turned out.
func rest_toe(bone: String) -> Vector3:
	var along := skeleton.get_bone_global_rest(skeleton.find_bone(bone)).basis.y
	return Vector3(along.x,0,along.z).normalized()

func triple(v: Vector3) -> Array:
	return [snappedf(v.x,.0001),snappedf(v.y,.0001),snappedf(v.z,.0001)]

func bend(a: Vector3, b: Vector3, c: Vector3) -> float:
	return snappedf(rad_to_deg((b-a).angle_to(c-b)),.01)

# Her centre of mass as drawn, from the joints: a woman's segment masses and where along each they lie (de Leva 1996).
func weight_at() -> Vector3:
	var hips := (joint("ThighL")+joint("ThighR"))*.5
	var neck := joint("Head")
	var sum := neck.lerp(hips,.5)*.4257+(neck+(neck-hips).normalized()*.11)*.0668
	for side in ["L","R"]:
		var elbow := joint("Forearm"+side)
		var hand := joint("Hand"+side)
		var knee := joint("Shin"+side)
		var ankle := joint("Foot"+side)
		sum += joint("Arm"+side).lerp(elbow,.5754)*.0255+elbow.lerp(hand,.4559)*.0138+hand*.0056
		sum += joint("Thigh"+side).lerp(knee,.3612)*.1478+knee.lerp(ankle,.4416)*.0481+ankle*.0129
	return sum

func measure(dt: float) -> void:
	var s: Dictionary = clip.frames[delivered].state
	var weight := weight_at()
	var facing := SimSpace.direction(s.heading.x,s.heading.y)
	var velocity := SimSpace.direction(s.vel.x,s.vel.y)
	var row := {"t":snappedf(clock,.0001),"tick":delivered,"speed":snappedf(velocity.length(),.0001),"stroke":snappedf(float(s.strokeTime),.0001),"foot":int(s.strokeFoot),
		"lean":snappedf(rad_to_deg(float(s.lean)),.01),"yaw_rate":snappedf(float(s.yawRate),.0001),"fallen":bool(s.fallen),"rising":skater.getting_up and skater.motion_weight>0.0,"move":int(s.move),"jump":int(s.jump.phase),"feet":[]}
	var soles := []
	for i in 2:
		var side := "L" if i==0 else "R"
		var ankle := joint("Foot"+side)
		var hip := joint("Thigh"+side)
		var knee := joint("Shin"+side)
		var boot := turned("Foot"+side)
		var up := boot*Vector3.UP
		var toe := boot*rest_toe("Foot"+side)
		var sole := ankle-up*float(skater.ankle_height)
		soles.append(sole)
		var heel_y := (sole+toe*HEEL_AT).y
		var pick_y := (sole+toe*PICK_AT).y
		var flat := Vector3(toe.x,0,toe.z).normalized()
		# Positive is turned out: the left toe to the left, the right to the right.
		var out := rad_to_deg(facing.signed_angle_to(flat,Vector3.UP))*(1.0 if i==0 else -1.0)
		var blade_left := Vector3.UP.cross(flat)
		var foot := {"ankle":triple(skater.to_local(ankle)),"sole":triple(skater.to_local(sole)),"world":triple(sole),"hip":triple(skater.to_local(hip)),"knee_at":triple(skater.to_local(knee)),
			"knee":bend(hip,knee,ankle),"reach":snappedf(hip.distance_to(ankle),.0001),"low":snappedf(minf(heel_y,pick_y),.0001),"pick":snappedf(pick_y,.0001),"heel":snappedf(heel_y,.0001),
			"out":snappedf(out,.01),"point":snappedf(rad_to_deg(asin(clampf(-toe.y,-1,1))),.01),
			# Positive is the inside edge, whichever foot.
			"edge":snappedf(rad_to_deg(atan2(up.dot(blade_left),up.y))*(-1.0 if i==0 else 1.0),.01),
			# How far her weight is from standing over this blade, along the line she leans on: + to her left.
			"over":snappedf((weight-sole).dot(blade_left)-(weight.y-sole.y)*tan(float(s.lean)),.0001),
			"stretch":snappedf(skeleton.get_bone_global_pose(skeleton.find_bone("Shin"+side)).basis.y.length(),.0001)}
		if soles_were.size()==2:
			var moved: Vector3 = (sole-soles_were[i])/dt
			moved.y = 0
			foot["side_speed"] = snappedf(moved.dot(blade_left),.0001)
			# Touching the ice in this frame and the one before: what goes across its own line is a skid.
			foot["skid"] = snappedf(absf(moved.dot(blade_left)),.0001) if minf(heel_y,pick_y)<TOUCHING and low_were[i]<TOUCHING else 0.0
			foot["along"] = snappedf(moved.dot(flat),.0001)
		row.feet.append(foot)
	soles_were = soles
	low_were = [row.feet[0].low,row.feet[1].low]
	var hips := (joint("ThighL")+joint("ThighR"))*.5
	var neck := joint("Head")
	row["hips"] = triple(skater.to_local(hips))
	row["neck"] = triple(skater.to_local(neck))
	row["weight"] = triple(skater.to_local(weight))
	row["root"] = triple(skater.position)
	var chest := turned("Spine")
	var head := turned("Head")
	var gaze := head*Vector3.BACK
	row["gaze_down"] = snappedf(rad_to_deg(asin(clampf(-gaze.y,-1,1))),.01)
	row["shoulders"] = snappedf(rad_to_deg(facing.signed_angle_to(Vector3((chest*Vector3.BACK).x,0,(chest*Vector3.BACK).z).normalized(),Vector3.UP)),.01)
	var trunk := skater.global_basis.inverse()*(neck-hips).normalized()
	row["trunk_fwd"] = snappedf(rad_to_deg(atan2(-trunk.z,trunk.y)),.01)
	# Toward her left, as the sim's lean is.
	row["trunk_left"] = snappedf(rad_to_deg(atan2(-trunk.x,trunk.y)),.01)
	row["arms"] = []
	for side in ["L","R"]:
		var shoulder := skater.to_local(joint("Arm"+side))
		var elbow := skater.to_local(joint("Forearm"+side))
		var hand := skater.to_local(joint("Hand"+side))
		var reach := hand-shoulder
		row.arms.append({"hand":triple(reach),"elbow":bend(shoulder,elbow,hand),"level":snappedf(rad_to_deg(atan2(-(elbow-shoulder).y,Vector2((elbow-shoulder).x,(elbow-shoulder).z).length())),.01)})
	if "skirt_pierce_peak" in skater:
		# m a leg stands through the skirt in this frame.
		row["pierce"] = snappedf(skater.skirt_pierce_peak,.0001)
		skater.skirt_pierce_peak = 0.0
	if "stride" in skater and skater.stride != null and skater.stride.has_method("tell"): row["stride"] = skater.stride.tell()
	# Which blades are leaving a line on the ice.
	if arena: row["marks"] = [arena.previous[0]!=null,arena.previous[1]!=null]
	rows.append(row)

func film(dt: float) -> void:
	var s: Dictionary = clip.frames[delivered].state
	var velocity := SimSpace.direction(s.vel.x,s.vel.y)
	var travel := velocity.normalized() if velocity.length()>.4 else SimSpace.direction(s.heading.x,s.heading.y)
	follow = travel if follow==Vector3.ZERO else follow.lerp(travel,1-exp(-dt*3)).normalized()
	var right := follow.cross(Vector3.UP)
	# Square on, moving with where the solver has them: what the body does over its blades shows as it is.
	var at := Vector3(skater.position.x,0,skater.position.z)
	arena.update_crowd(skater.position,dt)
	for view in eyes: seat(eyes[view],view,at,right)
	if camera==null: return
	seat(camera,str(args.view),at,right)
	if str(args.view)=="game":
		shot = Shot.blend(shot,Shot.framing(s),1-exp(-dt*3.4))
		var focus := at+Vector3(0,float(shot.aim),0)
		camera.fov = 40
		camera.position = focus-follow*float(shot.away)+Vector3(0,float(shot.height),0)+right*float(shot.away)*.245
		camera.look_at(focus+follow*float(shot.lead)*(1.0+velocity.length()*.14))
	arena.update_mirror(camera)

func seat(eye: Camera3D, view: String, at: Vector3, right: Vector3) -> void:
	var from := right
	match view:
		"front": from = follow
		"rear": from = -follow
		"quarter": from = follow*.8+right*.6
	eye.fov = float(args.get("fov",30))
	eye.position = at+from*float(args.get("away",4.3))+Vector3(0,float(args.get("height",.95)),0)
	eye.look_at(at+Vector3(0,float(args.get("aim",.84)),0))

func trace() -> void:
	if skater.has_method("lifted_blade"): arena.trace_lifted = skater.lifted_blade()
	if skater.has_method("borne_blade"): arena.trace_borne = skater.borne_blade()
	if "trace_shift" in arena and "trace_shift" in skater: arena.trace_shift = skater.trace_shift
	var pieces := []
	while last_trace+4<=delivered:
		last_trace += 4
		var pair := []
		for b in clip.frames[last_trace].state.blade:
			pair.append({"x":b.contact.x,"y":b.contact.y,"contact":b.inContact and int(clip.frames[last_trace].state.jump.phase)!=2})
		pieces.append(pair)
	arena.add_traces(pieces)

func report() -> void:
	if args.has("out"):
		var file := FileAccess.open(args.out,FileAccess.WRITE)
		file.store_string(JSON.stringify({"scene":clip.get("scene",""),"about":clip.get("about",""),"pushes":clip.get("pushes",[]),"ankle_height":skater.ankle_height,"thigh":skater.thigh,"shin":skater.shin,"hip_half_width":skater.hip_half_width,"rows":rows}))
	print("STRIDE_LAB ",JSON.stringify({"scene":clip.get("scene",""),"frames":rows.size(),"seconds":snappedf(clock,.01)}))
	quit()
