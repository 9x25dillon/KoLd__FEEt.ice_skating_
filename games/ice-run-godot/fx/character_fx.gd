extends Node3D
# What a character looks like when they boost: their motif coming off the hands and the free foot, a
# ribbon following the higher hand, and a signature on the ice for a flourish.
#
# It lives in the world (add it to the scene, not under the skater) and is given one frame at a time by
# drive(). What to show comes from frame.pack.embellish (tools/ice-lab/game/pack-types.ts); where to show
# it comes from the skater's own hands and feet. Presentation only: nothing here reaches the solver.
#
# Three draw calls: the pieces (one MultiMesh), the ribbon (one strip), the rings (one MultiMesh).
# AUTHORED: every number in MOTION, THROWS and RINGS, and the constants beside them. Nothing is measured.
const SimSpace = preload("res://scripts/sim_space.gd")

# The order motif.gdshader and flourish_ring.gdshader know them by.
const MOTIFS: Array[String] = ["snow","petals","feathers","sparks","leaves","notes","ribbons","stars","ink","water","embers","glass"]
const FEATHERS := 2
const WATER := 9
const AT_EYE := 0       # faces the camera
const ALONG := 1        # lies along its own way
const FREE := 2         # turns over in the air

# How each motif moves.
#   fall   m/s it settles to, down; negative rises          holds   s it keeps what it was thrown with
#   sway   m/s to and fro, beat times a second              swirl   0 rocks on one line, 1 goes round
#   lull   0..1 how long it hangs at each end of the rock   tumble  rad/s it turns over
#   loose  rad, how differently each one starts turned      lasts   s in the air
#   rests  s on the ice while it goes out; 0: never lies down
#   bounce how much of a fall it gives back                 slides  s it goes on sliding once down
#   size   m across the short side, long times that along   reach   longer by this for each m/s
#   grows  times its size by the end
const MOTION := {
	"snow":     {"fall": .55,"holds":.30,"sway":.24,"beat": .55,"swirl":1.0,"lull":.00,"tumble":1.3,"loose":TAU,"lasts":1.9,"rests": .9,"bounce":.00,"slides":.08,"size":.078,"long":1.0,"reach":.00,"grows":1.00,"face":FREE},
	"petals":   {"fall": .80,"holds":.26,"sway":.55,"beat":1.10,"swirl": .25,"lull":.45,"tumble":4.2,"loose":TAU,"lasts":1.8,"rests":1.0,"bounce":.00,"slides":.16,"size":.054,"long":1.3,"reach":.00,"grows":1.00,"face":FREE},
	"feathers": {"fall": .46,"holds":.17,"sway":.78,"beat": .72,"swirl": .10,"lull":.70,"tumble": .8,"loose": .6,"lasts":2.1,"rests": .8,"bounce":.00,"slides":.10,"size":.047,"long":3.4,"reach":.00,"grows":1.00,"face":FREE},
	"sparks":   {"fall":3.20,"holds":.52,"sway":.00,"beat":1.00,"swirl": .00,"lull":.00,"tumble": .0,"loose": .0,"lasts": .62,"rests":.0,"bounce":.42,"slides":.10,"size":.024,"long":2.2,"reach":.45,"grows": .55,"face":ALONG},
	"leaves":   {"fall":1.05,"holds":.34,"sway":.62,"beat": .85,"swirl": .70,"lull":.30,"tumble":5.6,"loose":TAU,"lasts":1.9,"rests":1.1,"bounce":.00,"slides":.24,"size":.058,"long":1.6,"reach":.00,"grows":1.00,"face":FREE},
	"notes":    {"fall":-.30,"holds":.22,"sway":.17,"beat":1.00,"swirl": .00,"lull":.80,"tumble": .0,"loose": .3,"lasts":1.5,"rests": .0,"bounce":.00,"slides":.10,"size":.125,"long":1.0,"reach":.00,"grows":1.10,"face":AT_EYE},
	"ribbons":  {"fall": .50,"holds":.32,"sway":.40,"beat": .90,"swirl":1.0,"lull":.00,"tumble": .0,"loose": .0,"lasts":1.7,"rests": .8,"bounce":.00,"slides":.14,"size":.080,"long":3.0,"reach":.00,"grows":1.00,"face":ALONG},
	"stars":    {"fall": .08,"holds":.20,"sway":.05,"beat": .40,"swirl":1.0,"lull":.00,"tumble": .2,"loose": .5,"lasts":1.2,"rests": .0,"bounce":.00,"slides":.10,"size":.120,"long":1.0,"reach":.00,"grows": .45,"face":AT_EYE},
	"ink":      {"fall": .24,"holds":.14,"sway":.10,"beat": .45,"swirl":1.0,"lull":.00,"tumble": .4,"loose":TAU,"lasts":1.6,"rests":1.0,"bounce":.00,"slides":.05,"size":.095,"long":1.0,"reach":.00,"grows":2.30,"face":AT_EYE},
	"water":    {"fall":6.50,"holds":.85,"sway":.00,"beat":1.00,"swirl": .00,"lull":.00,"tumble": .0,"loose": .0,"lasts":1.1,"rests": .5,"bounce":.00,"slides":.06,"size":.036,"long":1.0,"reach":.17,"grows": .90,"face":ALONG},
	"embers":   {"fall":-.55,"holds":.36,"sway":.40,"beat":1.70,"swirl": .55,"lull":.35,"tumble": .9,"loose":TAU,"lasts":1.5,"rests": .0,"bounce":.00,"slides":.10,"size":.066,"long":1.0,"reach":.00,"grows": .60,"face":AT_EYE},
	"glass":    {"fall":7.50,"holds":.95,"sway":.00,"beat":1.00,"swirl": .00,"lull":.00,"tumble":8.5,"loose":TAU,"lasts":1.2,"rests": .9,"bounce":.30,"slides":.45,"size":.076,"long":1.0,"reach":.00,"grows":1.00,"face":FREE},
}

# How many pieces an occasion throws; how it throws them is throw_pieces().
const THROWS := {"takeoff":44,"landing":58,"spinIn":36,"spin":54,"spinOut":46,"finish":60,"turn":26,"edge":36,"glide":30,"stop":50,"air":24,"combo":40}

# The ring an occasion leaves on the ice.
#   wide    m, how far it opens        lasts  s         count  motifs round the whole circle
#   arc     0..1 of the circle drawn   rows   1 or 2    slides m/s along the way they were going
#   toward  which way an open arc looks: 0 ahead, 1 the outside of the turn, 2 behind
const RINGS := {
	"takeoff": {"wide":1.00,"lasts":1.10,"count": 9,"arc": .55,"rows":1,"slides":-.7,"toward":2},
	"landing": {"wide":2.00,"lasts":1.55,"count":18,"arc":1.00,"rows":2,"slides":1.0,"toward":0},
	"spinIn":  {"wide":1.10,"lasts":1.20,"count": 8,"arc":1.00,"rows":1,"slides": .0,"toward":0},
	"spin":    {"wide":1.40,"lasts":1.65,"count":12,"arc":1.00,"rows":2,"slides": .0,"toward":0},
	"spinOut": {"wide":1.70,"lasts":1.35,"count":18,"arc": .66,"rows":1,"slides": .5,"toward":0},
	"finish":  {"wide":2.40,"lasts":1.95,"count":24,"arc":1.00,"rows":2,"slides": .0,"toward":0},
	"turn":    {"wide": .85,"lasts": .95,"count":12,"arc": .36,"rows":1,"slides": .3,"toward":1},
	"edge":    {"wide":1.10,"lasts":1.25,"count":14,"arc": .48,"rows":1,"slides": .8,"toward":1},
	"glide":   {"wide": .90,"lasts":1.40,"count": 8,"arc":1.00,"rows":1,"slides":1.3,"toward":0},
	"stop":    {"wide":1.55,"lasts":1.15,"count":16,"arc": .40,"rows":2,"slides":1.4,"toward":0},
	"air":     {"wide": .75,"lasts":1.05,"count": 6,"arc":1.00,"rows":1,"slides": .6,"toward":0},
	"combo":   {"wide":1.25,"lasts":1.05,"count":10,"arc": .80,"rows":2,"slides": .9,"toward":0},
}

const PIECES := 320
const FLOATS := 20            # one piece in the MultiMesh buffer: 12 transform, 4 colour, 4 custom
const ICE := .016             # m above the ice for what lies on it, clear of the boost's own line
const PER_SWING := 5.2        # pieces for each metre a hand moves past the body
const PER_GLIDE := 1.5        # and for each metre the whole skater covers
const FOOT_SHARE := .55
const MOST_A_SECOND := 26.0   # from any one hand, so a fast spin does not become a cloud
const THROWN := .40           # of the swing's velocity that a piece keeps
const CARRIED := .30          # of the skater's own
const CUT := 2.5              # m in one frame: they were put somewhere else, not skated there
const POUR_RATE := 62.0       # pieces a second dropped from the hands in the air

const WHIRL_WIDE := 1.9       # m, how far a spin stirs the air
const WHIRL_HOLD := .72       # m from the axis where carried pieces settle
const WHIRL_LIFT := 1.15      # m/s up
const WHIRL_GRIP := 7.0       # 1/s, how quickly the air takes hold of a piece

const TRAIL_MOST := 90
const TRAIL_SHOWS := .05      # of showing
const TRAIL_LONG_STEP := .09  # m between points before one is put in the middle
const TRAIL_TIP := .24        # m the ribbon takes to open out from the hand
const HAND_LEAD := .13        # m the other hand must be higher by to take the ribbon over
const HAND_FADE := .22        # s for one hand to give it to the other
const HAND_KEEPS := .35       # s at least that a hand keeps it

const RING_MOST := 6

const HANDS := [["HandL","Hand.L"],["HandR","Hand.R"]]
const FEET := [["FootL","Foot.L"],["FootR","Foot.R"]]
const SHOULDERS := [["ArmL","UpperArm.L"],["ArmR","UpperArm.R"]]

const U_MAIN := &"main_tint"
const U_ACCENT := &"accent"
const U_SPARK := &"spark"
const U_CLOCK := &"clock"
const U_FLASH := &"flash"
const U_BODY := &"body"
const U_LEVEL := &"level"
const U_WAVE := &"wave"

## Photosensitivity: arena.gd's flash_policy, 0 takes flicker, sparkle and quick changes of light away.
var flash_policy := 1.0

var dice := RandomNumberGenerator.new()
var clock := 0.0
var showing := 0.0

# The character, read again only when it changes.
var look_key := ""
var kind := 0
var shade: Array[Color] = [Color.WHITE,Color.WHITE,Color.WHITE]   # main, accent, spark, linear
var trail_wide := .10
var trail_seconds := 1.6
var trail_wave := .5

# The motion table laid out flat, one entry a motif.
var m_fall := PackedFloat32Array()
var m_holds := PackedFloat32Array()
var m_sway := PackedFloat32Array()
var m_beat := PackedFloat32Array()
var m_swirl := PackedFloat32Array()
var m_lull := PackedFloat32Array()
var m_tumble := PackedFloat32Array()
var m_loose := PackedFloat32Array()
var m_lasts := PackedFloat32Array()
var m_rests := PackedFloat32Array()
var m_bounce := PackedFloat32Array()
var m_slides := PackedFloat32Array()
var m_size := PackedFloat32Array()
var m_long := PackedFloat32Array()
var m_reach := PackedFloat32Array()
var m_grows := PackedFloat32Array()
var m_fling := PackedFloat32Array()    # light things need a harder throw to go as far
var m_face := PackedInt32Array()
var gives := PackedFloat32Array()      # this frame's share of the way to falling freely
var slows := PackedFloat32Array()      # and of the slide that is left on the ice

# The pieces.
var pieces: MultiMesh
var piece_node: MultiMeshInstance3D
var piece_material: ShaderMaterial
var cells := PackedFloat32Array()
var piece_on := PackedByteArray()
var piece_kind := PackedInt32Array()
var piece_at := PackedVector3Array()
var piece_vel := PackedVector3Array()
var piece_side := PackedVector3Array()   # the line it rocks along
var piece_axis := PackedVector3Array()   # what it turns over about
var piece_age := PackedFloat32Array()    # s; below 0 it is still waiting to be let go
var piece_lasts := PackedFloat32Array()
var piece_rest := PackedFloat32Array()   # s since it lay down, or -1
var piece_size := PackedFloat32Array()
var piece_luck := PackedFloat32Array()
var piece_carry := PackedFloat32Array()  # 0..1 how far a spin's air takes it along
var next_piece := 0
var pieces_shown := false

# The skater: 0 left hand, 1 right hand, 2 the free foot.
var placed := false
var body_at := Vector3.ZERO
var body_vel := Vector3.ZERO
var facing := Vector3.FORWARD
var beside := Vector3.RIGHT              # their right
var heading := 0.0
var turning := 0.0                       # rad/s, anticlockwise seen from above
var part_at := PackedVector3Array()
var part_vel := PackedVector3Array()
var part_known := PackedByteArray()
var part_owed := PackedFloat32Array()
var free_foot := -1
var whirl := 0.0                         # rad/s the air round them is turning
var whirl_at := Vector3.ZERO
var pour_left := 0
var pour_owed := 0.0

# The ribbon: a ring buffer, oldest at trail_head-trail_count.
var trail_mesh: ImmediateMesh
var trail_node: MeshInstance3D
var trail_material: ShaderMaterial
var trail_at := PackedVector3Array()
var trail_vel := PackedVector3Array()
var trail_age := PackedFloat32Array()
var trail_heat := PackedFloat32Array()
var trail_far := PackedFloat32Array()
var trail_strand := PackedInt32Array()
var trail_hand := PackedByteArray()
var trail_head := 0
var trail_count := 0
var trail_level := 0.0
var trail_chosen := 1
var trail_kept := 0.0
var strands := 0
var lay := PackedFloat32Array()          # 0..1 how much each hand is giving it
var lay_strand := PackedInt32Array()
var lay_far := PackedFloat32Array()
var lay_ago := PackedFloat32Array()
var lay_last := PackedVector3Array()
# One strand laid out newest first while it is drawn.
var row_at := PackedVector3Array()
var row_part := PackedFloat32Array()
var row_heat := PackedFloat32Array()
var row_far := PackedFloat32Array()

# The rings.
var rings: MultiMesh
var ring_node: MultiMeshInstance3D
var ring_material: ShaderMaterial
var ring_age := PackedFloat32Array()     # 0..1, 1 gone
var ring_lasts := PackedFloat32Array()
var ring_wide := PackedFloat32Array()
var ring_turn := PackedFloat32Array()
var ring_arc := PackedFloat32Array()
var ring_kind := PackedInt32Array()
var ring_at := PackedVector3Array()
var ring_way := PackedVector3Array()
var ring_slide := PackedVector3Array()
var next_ring := 0
var primed := false
var last_flourish := -1

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	dice.seed = 20260214
	lay_out_motion()
	build_rings()
	build_trail()
	build_pieces()
	part_at.resize(3)
	part_vel.resize(3)
	part_known.resize(3)
	part_owed.resize(3)
	clear()

func lay_out_motion() -> void:
	for motif in MOTIFS:
		var row: Dictionary = MOTION[motif]
		m_fall.append(float(row.fall))
		m_holds.append(float(row.holds))
		m_sway.append(float(row.sway))
		m_beat.append(float(row.beat))
		m_swirl.append(float(row.swirl))
		m_lull.append(float(row.lull))
		m_tumble.append(float(row.tumble))
		m_loose.append(float(row.loose))
		m_lasts.append(float(row.lasts))
		m_rests.append(float(row.rests))
		m_bounce.append(float(row.bounce))
		m_slides.append(float(row.slides))
		m_size.append(float(row.size))
		m_long.append(float(row.long))
		m_reach.append(float(row.reach))
		m_grows.append(float(row.grows))
		m_fling.append(clampf(.42/float(row.holds),.66,1.9))
		m_face.append(int(row.face))
	gives.resize(MOTIFS.size())
	slows.resize(MOTIFS.size())

func build_pieces() -> void:
	piece_material = ShaderMaterial.new()
	piece_material.shader = load("res://fx/motif.gdshader")
	piece_material.render_priority = 3
	var quad := QuadMesh.new()
	quad.size = Vector2.ONE
	quad.material = piece_material
	pieces = MultiMesh.new()
	pieces.transform_format = MultiMesh.TRANSFORM_3D
	pieces.use_colors = true
	pieces.use_custom_data = true
	pieces.mesh = quad
	pieces.instance_count = PIECES
	piece_node = MultiMeshInstance3D.new()
	piece_node.multimesh = pieces
	piece_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	piece_node.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
	piece_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,12,120))
	add_child(piece_node)
	cells.resize(PIECES*FLOATS)
	piece_on.resize(PIECES)
	piece_kind.resize(PIECES)
	piece_at.resize(PIECES)
	piece_vel.resize(PIECES)
	piece_side.resize(PIECES)
	piece_axis.resize(PIECES)
	piece_age.resize(PIECES)
	piece_lasts.resize(PIECES)
	piece_rest.resize(PIECES)
	piece_size.resize(PIECES)
	piece_luck.resize(PIECES)
	piece_carry.resize(PIECES)

func build_trail() -> void:
	trail_mesh = ImmediateMesh.new()
	trail_material = ShaderMaterial.new()
	trail_material.shader = load("res://fx/signature_trail.gdshader")
	trail_material.render_priority = 2
	trail_node = MeshInstance3D.new()
	trail_node.mesh = trail_mesh
	trail_node.material_override = trail_material
	trail_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	trail_node.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
	trail_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,12,120))
	add_child(trail_node)
	trail_at.resize(TRAIL_MOST)
	trail_vel.resize(TRAIL_MOST)
	trail_age.resize(TRAIL_MOST)
	trail_heat.resize(TRAIL_MOST)
	trail_far.resize(TRAIL_MOST)
	trail_strand.resize(TRAIL_MOST)
	trail_hand.resize(TRAIL_MOST)
	row_at.resize(TRAIL_MOST+2)
	row_part.resize(TRAIL_MOST+2)
	row_heat.resize(TRAIL_MOST+2)
	row_far.resize(TRAIL_MOST+2)
	lay.resize(2)
	lay_strand.resize(2)
	lay_far.resize(2)
	lay_ago.resize(2)
	lay_last.resize(2)

func build_rings() -> void:
	ring_material = ShaderMaterial.new()
	ring_material.shader = load("res://fx/flourish_ring.gdshader")
	ring_material.render_priority = 1
	var plane := PlaneMesh.new()
	plane.size = Vector2(2,2)
	plane.material = ring_material
	rings = MultiMesh.new()
	rings.transform_format = MultiMesh.TRANSFORM_3D
	rings.use_colors = true
	rings.use_custom_data = true
	rings.mesh = plane
	rings.instance_count = RING_MOST
	ring_node = MultiMeshInstance3D.new()
	ring_node.multimesh = rings
	ring_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ring_node.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
	ring_node.custom_aabb = AABB(Vector3(-60,-1,-60),Vector3(120,4,120))
	add_child(ring_node)
	ring_age.resize(RING_MOST)
	ring_lasts.resize(RING_MOST)
	ring_wide.resize(RING_MOST)
	ring_turn.resize(RING_MOST)
	ring_arc.resize(RING_MOST)
	ring_kind.resize(RING_MOST)
	ring_at.resize(RING_MOST)
	ring_way.resize(RING_MOST)
	ring_slide.resize(RING_MOST)

## Everything gone at once: a new run, a cut, a replay starting.
func clear() -> void:
	if pieces==null:
		return
	cells.fill(0.0)
	piece_on.fill(0)
	pieces.buffer = cells
	piece_node.visible = false
	pieces_shown = false
	next_piece = 0
	trail_count = 0
	trail_head = 0
	trail_level = 0.0
	trail_mesh.clear_surfaces()
	for side in 2:
		lay[side] = 0.0
		lay_strand[side] = -1
	for i in RING_MOST:
		ring_age[i] = 1.0
		hide_ring(i)
	ring_node.visible = false
	placed = false
	free_foot = -1
	turning = 0.0
	whirl = 0.0
	pour_left = 0
	pour_owed = 0.0
	primed = false
	last_flourish = -1

func drive(frame: Dictionary, skater: Node3D, dt: float) -> void:
	if pieces==null or skater==null:
		return
	var tick := clampf(dt,.0001,.05)
	clock += tick
	var embellish := dict_of(dict_of(frame,"pack"),"embellish")
	showing = clampf(float(embellish.get("showing",0.0)),0.0,1.0)
	read_character(dict_of(embellish,"character"))
	read_body(skater,tick)
	answer_flourish(dict_of(embellish,"flourish"))
	shed(tick)
	pour(tick)
	move_pieces(tick)
	lay_trail(tick)
	draw_trail()
	move_rings(tick)

static func dict_of(from: Dictionary, key: String) -> Dictionary:
	var found: Variant = from.get(key)
	if found is Dictionary:
		return found
	return {}

# ── who it is ───────────────────────────────────────────────────────────────

func read_character(who: Dictionary) -> void:
	if who.is_empty():
		return
	var palette := dict_of(who,"palette")
	var main_hex := str(palette.get("main","bfe4ff"))
	var accent_hex := str(palette.get("accent","7fb0ff"))
	var spark_hex := str(palette.get("spark","ffffff"))
	var motif := str(who.get("motif","snow"))
	var key := main_hex+accent_hex+spark_hex+motif
	if key==look_key:
		return
	look_key = key
	kind = maxi(0,MOTIFS.find(motif))
	var main_tint := Color.from_string(main_hex,Color("bfe4ff"))
	var accent := Color.from_string(accent_hex,Color("7fb0ff"))
	var spark := Color.from_string(spark_hex,Color.WHITE)
	# The MultiMesh hands its colours to the shader as they are; uniforms are converted on the way.
	shade[0] = main_tint.srgb_to_linear()
	shade[1] = accent.srgb_to_linear()
	shade[2] = spark.srgb_to_linear()
	for material: ShaderMaterial in [piece_material,trail_material,ring_material]:
		material.set_shader_parameter(U_MAIN,main_tint)
		material.set_shader_parameter(U_ACCENT,accent)
		material.set_shader_parameter(U_SPARK,spark)
	var trail := dict_of(who,"trail")
	trail_wide = clampf(float(trail.get("width",.10)),.02,.32)
	trail_seconds = clampf(float(trail.get("seconds",1.6)),.3,2.6)
	trail_wave = clampf(float(trail.get("wave",.5)),0.0,1.0)
	trail_material.set_shader_parameter(U_WAVE,trail_wave)

# ── where they are ──────────────────────────────────────────────────────────

func bone_point(skater: Node3D, bones: Array) -> Vector3:
	if not skater.has_method("bone_head"):
		return Vector3.INF
	for bone in bones:
		var local: Vector3 = skater.bone_head(str(bone))
		# A bone the model does not have comes back as nothing at all.
		if local.length_squared()>.0001:
			return skater.to_global(local)
	return Vector3.INF

func hand_point(skater: Node3D, side: int) -> Vector3:
	var found := bone_point(skater,HANDS[side])
	if found.is_finite():
		return found
	return skater.to_global(Vector3(.45 if side==1 else -.45,1.15,0))

func read_body(skater: Node3D, tick: float) -> void:
	var here := skater.global_position
	var moved := here-body_at
	var fresh := not placed or moved.length()>CUT
	facing = -skater.global_transform.basis.z.normalized()
	beside = skater.global_transform.basis.x.normalized()
	var quick := 1.0-exp(-tick*20.0)
	if fresh:
		placed = true
		body_vel = Vector3.ZERO
		turning = 0.0
		free_foot = -1
		part_known.fill(0)
		part_owed.fill(0.0)
		for side in 2:
			lay_strand[side] = -1
	else:
		body_vel = body_vel.lerp(moved/tick,quick)
	body_at = here
	# How fast they turn, from the shoulders: it holds however the model is being spun.
	var left := bone_point(skater,SHOULDERS[0])
	var right := bone_point(skater,SHOULDERS[1])
	var across := right-left if left.is_finite() and right.is_finite() else beside
	if Vector2(across.x,across.z).length()>.08:
		var angle := atan2(-across.z,across.x)
		if not fresh:
			turning = lerpf(turning,wrapf(angle-heading,-PI,PI)/tick,1.0-exp(-tick*12.0))
		heading = angle
	for side in 2:
		read_part(side,hand_point(skater,side),tick,quick)
	# The free foot is the one that is clearly off the ice below the other's height.
	var foot_l := bone_point(skater,FEET[0])
	var foot_r := bone_point(skater,FEET[1])
	var free := -1
	if foot_l.is_finite() and foot_r.is_finite() and absf(foot_l.y-foot_r.y)>.10:
		free = 0 if foot_l.y>foot_r.y else 1
	if free!=free_foot:
		free_foot = free
		part_known[2] = 0
		part_owed[2] = 0.0
	if free>=0:
		read_part(2,foot_l if free==0 else foot_r,tick,quick)

func read_part(which: int, at: Vector3, tick: float, quick: float) -> void:
	if part_known[which]==0:
		part_vel[which] = body_vel
		part_known[which] = 1
	else:
		part_vel[which] = part_vel[which].lerp((at-part_at[which])/tick,quick)
	part_at[which] = at

# ── the motif ───────────────────────────────────────────────────────────────

## Let one piece go. `carry` is how far a spin's air takes it along, `wait` seconds until it is seen.
func release(at: Vector3, going: Vector3, big := 1.0, carry := .3, wait := 0.0) -> void:
	var i := next_piece
	next_piece = (next_piece+1)%PIECES
	var luck := dice.randf()
	var yaw := dice.randf()*TAU
	var tip := dice.randf_range(-.7,.7)
	piece_on[i] = 1
	piece_kind[i] = kind
	piece_at[i] = at
	piece_vel[i] = going
	piece_side[i] = Vector3(cos(yaw),0,sin(yaw))
	piece_axis[i] = Vector3(cos(yaw)*cos(tip),sin(tip),sin(yaw)*cos(tip))
	piece_age[i] = -wait
	piece_lasts[i] = m_lasts[kind]*dice.randf_range(.80,1.15)
	piece_rest[i] = -1.0
	piece_size[i] = m_size[kind]*big*dice.randf_range(.74,1.28)
	piece_luck[i] = luck
	piece_carry[i] = carry
	var pick := dice.randf()
	var colour := shade[0] if pick<.62 else (shade[1] if pick<.90 else shade[2])
	var cell := i*FLOATS
	# No size until it is let go.
	for k in 12:
		cells[cell+k] = 0.0
	cells[cell+12] = colour.r
	cells[cell+13] = colour.g
	cells[cell+14] = colour.b
	cells[cell+15] = 1.0
	cells[cell+16] = float(kind)
	cells[cell+17] = luck
	cells[cell+18] = 0.0
	cells[cell+19] = 0.0

func drop_piece(i: int) -> void:
	piece_on[i] = 0
	var cell := i*FLOATS
	for k in 12:
		cells[cell+k] = 0.0

# What the hands and the free foot let go as they move: the swing throws it.
func shed(tick: float) -> void:
	if showing<=.02:
		part_owed.fill(0.0)
		return
	var glide := body_vel.length()
	for p in 3:
		if part_known[p]==0 or (p==2 and free_foot<0):
			continue
		var swing := part_vel[p]-body_vel
		var rate := minf(MOST_A_SECOND,swing.length()*PER_SWING+glide*PER_GLIDE)*showing
		if p==2:
			rate *= FOOT_SHARE
		var owed := part_owed[p]+rate*tick
		var most := 3
		while owed>=1.0 and most>0:
			owed -= 1.0
			most -= 1
			# Spread along the way the hand came, or a fast one leaves them in clumps.
			var at := part_at[p]-part_vel[p]*tick*dice.randf()+loose_bit(.025)
			release(at,swing*THROWN+body_vel*CARRIED+loose_bit(.22),lerpf(.8,1.1,showing))
		part_owed[p] = minf(owed,1.0)

func loose_bit(far: float) -> Vector3:
	return Vector3(dice.randf_range(-far,far),dice.randf_range(-far,far),dice.randf_range(-far,far))

# In the air a flourish runs out of both hands and is left hanging behind them.
func pour(tick: float) -> void:
	if pour_left<=0:
		return
	pour_owed += tick*POUR_RATE
	while pour_owed>=1.0 and pour_left>0:
		pour_owed -= 1.0
		pour_left -= 1
		var side := pour_left%2
		var at := part_at[side]-part_vel[side]*tick*dice.randf()+loose_bit(.03)
		release(at,part_vel[side]*.10+Vector3(0,-.55,0)+loose_bit(.10),1.0,.1)

func move_pieces(tick: float) -> void:
	for k in MOTIFS.size():
		gives[k] = 1.0-exp(-tick/m_holds[k])
		slows[k] = exp(-tick/m_slides[k])
	# The air goes on turning for a moment after they have stopped.
	var stirs := clampf(turning*.20,-4.6,4.6) if absf(turning)>4.0 else 0.0
	whirl = lerpf(whirl,stirs,1.0-exp(-tick*(6.0 if absf(stirs)>absf(whirl) else 1.6)))
	if absf(whirl)>.2:
		whirl_at = Vector3(body_at.x,0,body_at.z)
	var stirred := absf(whirl)>.3
	var comes_up := lerpf(.26,.05,flash_policy)
	var seen := false
	for i in PIECES:
		if piece_on[i]==0:
			continue
		seen = true
		var age := piece_age[i]+tick
		piece_age[i] = age
		if age<0.0:
			continue
		var what := piece_kind[i]
		var cell := i*FLOATS
		var at := piece_at[i]
		var going := piece_vel[i]
		if piece_rest[i]>=0.0:
			# Down: it slides a little way, then goes out where it lies.
			var rest := piece_rest[i]+tick
			if rest>=m_rests[what]:
				drop_piece(i)
				continue
			piece_rest[i] = rest
			going *= slows[what]
			at += going*tick
			piece_vel[i] = going
			piece_at[i] = at
			cells[cell+3] = at.x
			cells[cell+11] = at.z
			cells[cell+18] = rest/m_rests[what]
			cells[cell+19] = 1.0-smoothstep(.15,1.0,rest/m_rests[what])
			continue
		var part := age/piece_lasts[i]
		if part>=1.0:
			drop_piece(i)
			continue
		var luck := piece_luck[i]
		var angle := TAU*(m_beat[what]*age+luck)
		var swing := cos(angle)
		var swung := sin(angle)
		var give := gives[what]
		var down := m_fall[what]*(1.0+m_lull[what]*(2.0*swing*swing-1.0))
		going.x -= going.x*give
		going.y -= (going.y+down)*give
		going.z -= going.z*give
		if stirred and piece_carry[i]>0.0:
			going = stir(at,going,piece_carry[i],tick)
		var side := piece_side[i]
		var sway := m_sway[what]*minf(1.0,age*3.0)
		var about := m_swirl[what]*swung
		at.x += (going.x+(side.x*swing-side.z*about)*sway)*tick
		at.y += going.y*tick
		at.z += (going.z+(side.z*swing+side.x*about)*sway)*tick
		var tall := piece_size[i]*lerpf(1.0,m_grows[what],part)*minf(1.0,.35+age*9.0)
		var wide := tall*m_long[what]
		if at.y<ICE and going.y<0.0:
			at.y = ICE
			if m_bounce[what]>0.0 and going.y<-.9:
				going = Vector3(going.x*.72,-going.y*m_bounce[what],going.z*.72)
			elif m_rests[what]>0.0:
				lie_down(i,at,going,wide,tall)
				continue
			else:
				going.y = 0.0
		piece_at[i] = at
		piece_vel[i] = going
		var x: Vector3
		var y: Vector3
		var z: Vector3
		if m_face[what]==FREE:
			if what==FEATHERS:
				# A cradle: the tip lifts at each end of the rock.
				var tilt := swung*.62+(luck-.5)*.5
				x = side*cos(tilt)+Vector3(0,sin(tilt),0)
				y = Vector3(-side.z,0,side.x)
				z = x.cross(y)
			else:
				var turned := Basis(piece_axis[i],luck*m_loose[what]+m_tumble[what]*age*(1.0 if luck>.5 else -1.0))
				x = turned.x
				y = turned.y
				z = turned.z
		elif m_face[what]==ALONG:
			var speed := going.length()
			x = going/speed if speed>.04 else side
			y = Vector3(-x.z,x.x*.3,x.x)
			y = (y-x*y.dot(x)).normalized() if absf(x.y)<.98 else side
			z = x.cross(y)
			wide *= 1.0+m_reach[what]*minf(speed,8.0)
		else:
			# Only the roll is kept; the shader turns it to the camera.
			var roll := (luck-.5)*m_loose[what]+m_tumble[what]*age+(.26*swung if m_loose[what]<.4 else 0.0)
			x = Vector3(cos(roll),sin(roll),0)
			y = Vector3(-x.y,x.x,0)
			z = Vector3(0,0,1)
		cells[cell] = x.x*wide
		cells[cell+1] = y.x*tall
		cells[cell+2] = z.x
		cells[cell+3] = at.x
		cells[cell+4] = x.y*wide
		cells[cell+5] = y.y*tall
		cells[cell+6] = z.y
		cells[cell+7] = at.y
		cells[cell+8] = x.z*wide
		cells[cell+9] = y.z*tall
		cells[cell+10] = z.z
		cells[cell+11] = at.z
		cells[cell+18] = part
		cells[cell+19] = minf(1.0,age/comes_up)*(1.0-smoothstep(.60,1.0,part))
	if seen or pieces_shown:
		pieces.buffer = cells
	if seen!=pieces_shown:
		pieces_shown = seen
		piece_node.visible = seen
	if seen:
		piece_material.set_shader_parameter(U_CLOCK,clock)
		piece_material.set_shader_parameter(U_FLASH,flash_policy)
		piece_material.set_shader_parameter(U_BODY,body_at+Vector3(0,1.05,0))

# The air a spin drags round: what is near the axis is carried round it, held in, and lifted.
func stir(at: Vector3, going: Vector3, carry: float, tick: float) -> Vector3:
	var out := Vector3(at.x-whirl_at.x,0,at.z-whirl_at.z)
	var far := out.length()
	if far<.04 or far>WHIRL_WIDE:
		return going
	var near := 1.0-far/WHIRL_WIDE
	var about := Vector3(out.z,0,-out.x)*whirl*(.55+.45*near)
	var held := out*(-(far-WHIRL_HOLD)*1.9/far)
	var want := about+held+Vector3(0,WHIRL_LIFT*minf(1.0,absf(whirl)/3.0),0)
	return going.lerp(want,1.0-exp(-tick*WHIRL_GRIP*carry))

func lie_down(i: int, at: Vector3, going: Vector3, wide: float, tall: float) -> void:
	var cell := i*FLOATS
	var what := piece_kind[i]
	var along := Vector3(cells[cell],0,cells[cell+8])
	along = along.normalized() if along.length()>.0005 else piece_side[i]
	if what==WATER:
		# A drop opens into a small round wet mark.
		wide = tall*2.3
		tall = wide
	piece_rest[i] = 0.0
	piece_at[i] = at
	piece_vel[i] = Vector3(going.x,0,going.z)*.45
	cells[cell] = along.x*wide
	cells[cell+1] = along.z*tall
	cells[cell+2] = 0.0
	cells[cell+3] = at.x
	cells[cell+4] = 0.0
	cells[cell+5] = 0.0
	cells[cell+6] = 1.0
	cells[cell+7] = at.y
	cells[cell+8] = along.z*wide
	cells[cell+9] = -along.x*tall
	cells[cell+10] = 0.0
	cells[cell+11] = at.z
	# The half says it is lying on the ice.
	cells[cell+16] = float(what)+.5
	cells[cell+18] = 0.0
	cells[cell+19] = 1.0

# ── the ribbon ──────────────────────────────────────────────────────────────

func lay_trail(tick: float) -> void:
	var on := showing>TRAIL_SHOWS
	trail_level = move_toward(trail_level,1.0 if on else 0.0,tick/(.30 if on else .45))
	if trail_level<=0.0:
		trail_count = 0
		for side in 2:
			lay[side] = 0.0
			lay_strand[side] = -1
		return
	# The higher hand has it, and keeps it until the other is clearly higher.
	trail_kept += tick
	var other := 1-trail_chosen
	if trail_kept>HAND_KEEPS and part_at[other].y>part_at[trail_chosen].y+HAND_LEAD:
		trail_chosen = other
		trail_kept = 0.0
	# Paint in the air: it goes on a little with the hand that laid it, then hangs.
	var slow := exp(-tick*2.6)
	for n in trail_count:
		var i := posmod(trail_head-1-n,TRAIL_MOST)
		trail_age[i] += tick
		trail_at[i] += trail_vel[i]*tick
		trail_vel[i] *= slow
	while trail_count>0 and trail_age[posmod(trail_head-trail_count,TRAIL_MOST)]>=trail_seconds:
		trail_count -= 1
	var every := maxf(trail_seconds/float(TRAIL_MOST-8),1.0/75.0)
	for side in 2:
		lay[side] = move_toward(lay[side],1.0 if on and side==trail_chosen else 0.0,tick/HAND_FADE)
		if lay[side]<=0.0:
			lay_strand[side] = -1
			continue
		var at := part_at[side]
		if lay_strand[side]<0:
			strands += 1
			lay_strand[side] = strands
			lay_far[side] = 0.0
			lay_ago[side] = 0.0
			lay_last[side] = at
			lay_point(side,at)
			continue
		lay_ago[side] += tick
		if lay_ago[side]<every:
			continue
		var gone := at.distance_to(lay_last[side])
		# A still hand lays nothing on top of itself.
		if gone<.012:
			continue
		lay_far[side] += gone
		lay_ago[side] = 0.0
		lay_last[side] = at
		lay_point(side,at)

func lay_point(side: int, at: Vector3) -> void:
	var i := trail_head
	trail_head = (trail_head+1)%TRAIL_MOST
	trail_count = mini(trail_count+1,TRAIL_MOST)
	trail_at[i] = at
	trail_vel[i] = (part_vel[side]-body_vel)*.10+body_vel*.07
	trail_age[i] = 0.0
	trail_heat[i] = lay[side]*lerpf(.45,1.0,showing)
	trail_far[i] = lay_far[side]
	trail_strand[i] = lay_strand[side]
	trail_hand[i] = side

func draw_trail() -> void:
	trail_mesh.clear_surfaces()
	if trail_count<3:
		return
	var begun := false
	# Two hands' points are mixed together in time: each hand's are picked out in turn, newest first.
	for side in 2:
		var rows := 0
		var strand := -1
		for n in trail_count+1:
			var i := posmod(trail_head-1-n,TRAIL_MOST)
			var ends := n==trail_count
			if not ends and int(trail_hand[i])!=side:
				continue
			if ends or trail_strand[i]!=strand:
				if rows>=3:
					if not begun:
						trail_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
						begun = true
					draw_strand(rows)
				rows = 0
				if ends:
					break
				strand = trail_strand[i]
				if strand==lay_strand[side]:
					# Still in the hand: the ribbon starts where the hand is now.
					row_at[0] = part_at[side]
					row_part[0] = 0.0
					row_heat[0] = lay[side]*lerpf(.45,1.0,showing)
					row_far[0] = lay_far[side]+part_at[side].distance_to(lay_last[side])
					rows = 1
			row_at[rows] = trail_at[i]
			row_part[rows] = trail_age[i]/trail_seconds
			row_heat[rows] = trail_heat[i]
			row_far[rows] = trail_far[i]
			rows += 1
	if not begun:
		return
	trail_mesh.surface_end()
	trail_material.set_shader_parameter(U_CLOCK,clock)
	trail_material.set_shader_parameter(U_FLASH,flash_policy)
	trail_material.set_shader_parameter(U_LEVEL,smoothstep(0.0,1.0,trail_level))
	trail_material.set_shader_parameter(U_BODY,body_at+Vector3(0,1.05,0))

# Both ends come to nothing, which is also what joins one strand to the next in a single strip.
func draw_strand(rows: int) -> void:
	var start := row_far[0]
	for k in rows:
		var ahead := row_at[maxi(k-1,0)]
		var behind := row_at[mini(k+1,rows-1)]
		var tip := smoothstep(0.0,TRAIL_TIP,start-row_far[k])
		var tail := smoothstep(0.0,4.0,float(rows-1-k))*pow(maxf(0.0,1.0-row_part[k]),.55)
		var wide := 0.0 if k==0 or k==rows-1 else trail_wide*.5*tip*tail
		trail_row(row_at[k],ahead-behind,row_far[k],row_part[k],row_heat[k],wide)
		if k==rows-1:
			break
		var after := row_at[k+1]
		if row_at[k].distance_squared_to(after)>TRAIL_LONG_STEP*TRAIL_LONG_STEP:
			# A fast hand leaves long steps: one more point on the curve between them.
			var before := row_at[maxi(k-1,0)]
			var beyond := row_at[mini(k+2,rows-1)]
			var middle := (row_at[k]+after)*.5625-(before+beyond)*.0625
			var far := (row_far[k]+row_far[k+1])*.5
			var part := (row_part[k]+row_part[k+1])*.5
			var between := trail_wide*.5*smoothstep(0.0,TRAIL_TIP,start-far)*smoothstep(0.0,4.0,float(rows-1-k)-.5)*pow(maxf(0.0,1.0-part),.55)
			trail_row(middle,row_at[k]-after,far,part,(row_heat[k]+row_heat[k+1])*.5,between)

func trail_row(at: Vector3, along: Vector3, far: float, part: float, heat: float, wide: float) -> void:
	trail_mesh.surface_set_normal(along.normalized() if along.length_squared()>1e-8 else Vector3.UP)
	trail_mesh.surface_set_color(Color(heat,0,0,1))
	trail_mesh.surface_set_uv2(Vector2(clampf(part,0.0,1.0),wide))
	trail_mesh.surface_set_uv(Vector2(far,0))
	trail_mesh.surface_add_vertex(at)
	trail_mesh.surface_set_uv(Vector2(far,1))
	trail_mesh.surface_add_vertex(at)

# ── the signature ───────────────────────────────────────────────────────────

func answer_flourish(flourish: Dictionary) -> void:
	if flourish.is_empty():
		primed = true
		return
	var id := int(flourish.get("id",-1))
	if not primed:
		# The first frame after a cut may still be showing an old one.
		primed = true
		last_flourish = id
		return
	if id==last_flourish:
		return
	last_flourish = id
	var on := str(flourish.get("on","glide"))
	var power := clampf(float(flourish.get("power",.6)),0.0,1.0)
	var turn := float(flourish.get("turn",0.0))
	var at := SimSpace.point(float(flourish.get("x",0.0)),float(flourish.get("y",0.0)),maxf(0.0,float(flourish.get("z",0.0))))
	var ahead := SimSpace.direction(float(flourish.get("dx",0.0)),float(flourish.get("dy",0.0)))
	if ahead.length()<.05:
		ahead = Vector3(facing.x,0,facing.z)
	ahead = ahead.normalized() if ahead.length()>.01 else Vector3.FORWARD
	open_ring(on,at,ahead,turn,power)
	throw_pieces(on,at,ahead,turn,power)

# Every occasion has a shape of its own, and the shape says which way they were going.
func throw_pieces(on: String, at: Vector3, ahead: Vector3, turn: float, power: float) -> void:
	var many := clampi(roundi(float(THROWS.get(on,30))*lerpf(.74,1.0,power)),24,60)
	if on=="air":
		pour_left = many
		pour_owed = 1.0
		return
	var up := Vector3.UP
	var right := ahead.cross(up)
	var way := 1.0 if turn>=0.0 else -1.0       # 1 is anticlockwise seen from above
	var outside := right*way
	var hard := m_fling[kind]*lerpf(.82,1.14,power)
	var feet := Vector3(at.x,ICE+.02,at.z)
	var trunk := Vector3(at.x,at.y,at.z)
	var bend := clampf(turn/maxf(1.2,body_vel.length()),-.8,.8)
	var outer := 1 if beside.dot(outside)>0.0 else 0
	if on=="spin" or on=="spinIn":
		# The air has to be turning for them to climb on it.
		whirl = way*maxf(absf(whirl),3.4)
		whirl_at = Vector3(body_at.x,0,body_at.z)
	for n in many:
		var u := (float(n)+.5)/float(many)
		var a := dice.randf()
		var b := dice.randf()-.5
		var c := dice.randf()-.5
		match on:
			"takeoff":
				# A crest behind the blade: low and fast at the bottom, steep at the top.
				var rise := lerpf(.14,1.12,u)+b*.10
				var dir := -ahead*cos(rise)+up*sin(rise)+right*c*.24
				release(feet-ahead*a*.14+right*c*.12,dir*lerpf(4.4,2.7,u)*hard,lerpf(1.15,.85,u),0.0)
			"landing":
				# Low and wide, furthest straight ahead.
				var swing := (u*2.0-1.0)*1.38
				var dir := ahead*cos(swing)+right*sin(swing)
				var reach := lerpf(1.7,3.7,cos(swing)*cos(swing))
				release(feet+dir*.30+up*a*.06,(dir*reach+up*lerpf(.10,.72,a))*hard+body_vel*.28,lerpf(.85,1.25,a),0.0)
			"spinIn":
				# Gathered from wide, low down, and drawn in.
				var angle := (u*1.5+b*.05)*TAU*way
				var out := Vector3(cos(angle),0,-sin(angle))
				var about := Vector3(out.z,0,-out.x)*way
				release(feet+out*lerpf(1.60,1.20,a)+up*.42*u,(about*1.5-out*1.7+up*.35),1.0,1.0,u*.30)
			"spin":
				# Two strands climbing round the axis, one opposite the other.
				var angle := (u*1.25*way+.5*float(n%2))*TAU
				var out := Vector3(cos(angle),0,-sin(angle))
				var about := Vector3(out.z,0,-out.x)*way
				release(feet+out*lerpf(.56,.80,u)+up*1.55*u,about*2.3+up*1.2,lerpf(1.15,.85,u),1.0,u*.50)
			"spinOut":
				# A flat fan at the height of the arms, opened the way they were turning.
				var dir := ahead.rotated(up,lerpf(-.30,2.45,u)*way)
				release(trunk+up*(1.04+b*.08)+dir*.42,(dir*lerpf(2.8,3.3,a)+up*.35)*hard,1.0,0.0,u*.16)
			"finish":
				# A tall fan behind them, square to the way they face, in two rows.
				var lean := (u*2.0-1.0)*1.46
				var dir := up*cos(lean)+beside*sin(lean)
				var front := n%2==0
				release(trunk+up*1.02-facing*.20+dir*.34,dir*(3.6 if front else 2.35)*hard,1.2 if front else .9,0.0,absf(lean)*.11)
			"turn":
				# One flick off the outside hand.
				var dir := (outside+ahead*(.28+b*.18)+up*(.10+.38*u)).normalized()
				release(part_at[outer]+loose_bit(.03),dir*lerpf(1.6,4.7,u)*hard,lerpf(1.15,.75,u),0.0,u*.05)
			"edge":
				# Along the curve they have just cut, peeling off to the outside.
				var back := u*2.7
				var spot := feet-ahead*back-right*(.5*bend*back*back)
				release(spot+outside*.03,outside*lerpf(.25,.80,a)+up*lerpf(.20,.75,a)+ahead*.3,lerpf(1.1,.75,u),0.0,u*.32)
			"stop":
				# A sheet off both blades, straight on.
				var rise := lerpf(.14,.94,a)
				var swing := b*.72
				var dir := (ahead*cos(swing)+right*sin(swing))*cos(rise)+up*sin(rise)
				release(feet+right*c*.92,dir*lerpf(5.0,2.9,a)*hard,lerpf(.8,1.2,a),0.0)
			"combo":
				# A V, one arm to each side: up and on into the next one.
				var limb := -1.0 if n%2==0 else 1.0
				var rise := lerpf(.52,1.16,u)
				var dir := (ahead*.80+right*limb*.60)*cos(rise)+up*sin(rise)
				release(feet+right*limb*.14,dir*lerpf(3.7,2.4,u)*hard,1.0,0.0,u*.05)
			_:
				# A glide: two quiet lines laid along the ice, one beside each blade.
				var lane := -1.0 if n%2==0 else 1.0
				release(feet+ahead*lerpf(.8,-3.0,u)+right*lane*.16,ahead*.8+up*lerpf(.06,.24,a),.85,0.0,u*.48)

func open_ring(on: String, at: Vector3, ahead: Vector3, turn: float, power: float) -> void:
	var form: Dictionary = RINGS.get(on,RINGS.glide)
	var way := 1.0 if turn>=0.0 else -1.0
	var toward := ahead
	if int(form.toward)==1:
		toward = ahead.cross(Vector3.UP)*way
	elif int(form.toward)==2:
		toward = -ahead
	var i := next_ring
	next_ring = (next_ring+1)%RING_MOST
	ring_age[i] = 0.0
	# Without quick changes of light it takes longer to come and go.
	ring_lasts[i] = float(form.lasts)*lerpf(1.4,1.0,flash_policy)
	ring_wide[i] = float(form.wide)*lerpf(.82,1.10,power)
	ring_turn[i] = way*clampf(absf(turn)*.20,.28,2.8)
	ring_arc[i] = float(form.arc)
	ring_kind[i] = kind
	ring_at[i] = Vector3(at.x,ICE+.001*float(i+1),at.z)
	ring_way[i] = toward
	ring_slide[i] = ahead*float(form.slides)
	rings.set_instance_color(i,Color(lerpf(.55,1.0,power),float(form.count),float(form.rows),dice.randf()))
	set_ring(i)
	ring_node.visible = true
	ring_material.set_shader_parameter(U_FLASH,flash_policy)

func move_rings(tick: float) -> void:
	if not ring_node.visible:
		return
	var seen := false
	for i in RING_MOST:
		if ring_age[i]>=1.0:
			continue
		ring_age[i] = minf(1.0,ring_age[i]+tick/ring_lasts[i])
		if ring_age[i]>=1.0:
			hide_ring(i)
			continue
		seen = true
		ring_at[i] += ring_slide[i]*tick
		ring_slide[i] *= exp(-tick*2.4)
		set_ring(i)
	ring_node.visible = seen
	if seen:
		ring_material.set_shader_parameter(U_CLOCK,clock)

func set_ring(i: int) -> void:
	var toward := ring_way[i]
	var wide := ring_wide[i]
	var flat := Basis(toward.cross(Vector3.UP)*wide,Vector3.UP,-toward*wide)
	rings.set_instance_transform(i,Transform3D(flat,ring_at[i]))
	rings.set_instance_custom_data(i,Color(ring_age[i],float(ring_kind[i]),ring_turn[i],ring_arc[i]))

func hide_ring(i: int) -> void:
	rings.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ZERO),Vector3.ZERO))
	rings.set_instance_custom_data(i,Color(1,0,0,0))
