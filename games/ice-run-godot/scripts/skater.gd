extends Node3D
const SimSpace = preload("res://scripts/sim_space.gd")
const LimbIK = preload("res://scripts/limb_ik.gd")
const ShoulderPose = preload("res://scripts/shoulder_pose.gd")
const TakeoffProfile = preload("res://scripts/takeoff_profile.gd")
const LandingProfile = preload("res://scripts/landing_profile.gd")
const Stride = preload("res://scripts/stride.gd")
const ATELIER_ATHLETE := "res://assets/generated/skater-athlete-atelier.glb"
var skeleton: Skeleton3D
var bone_ids: Dictionary = {}
var state: Dictionary = {}
# sim/support.ts, sent beside the state: who carries the skater, where the
# pressure is, how the load is moving. Empty for a clip recorded before it.
var support_signal: Dictionary = {}
# game/footprep.ts, per blade: where a free foot is carried before it takes the load. Empty: none sent.
var foot_prep: Array = []
# Forward stroking (scripts/stride.gd): the hips, the trunk, both legs and the arms from one push to the next.
var stride := Stride.new()
# frame.beat: ticks to the next push the engine will ask for by itself, or null for none.
var beat: Variant = null
# frame.kept: the one foot she is kept on, by the player or by a long deep edge. -1 for none.
var kept := Stride.UNSAID
# m, in the world: how far each blade is drawn from where the solver has it. The tracings go with it (arena.gd).
var trace_shift: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var hips_turn := 0.0
# 0..1: standing still, or as good as. And the m/s she is until then.
var waiting := 0.0
const STANDING := 1.2
# The preparation as posed, eased so a switch between preparations (a crossing into a turn's hold) never jumps.
var prep_feet: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var prep_amount: Array[float] = [0.0,0.0]
const PREP_RATE := 10.0 # 1/s, AUTHORED
# game/motion/track.ts: a clip baked into poses, played where there is no sim state (the podium).
var track: Dictionary = {}
var track_t := 0.0

func play_track(t: Dictionary) -> void:
	track = t
	track_t = 0.0
var pose_low := false
var model: Node3D
var initialized := false
var model_path := "res://assets/generated/skater.glb"
# The browser's costume presets (game/appearance.ts SKINS, via the bridge's
# catalog) recolour tools/build_skater.py's material slots by name. A model
# without these names — the Berserker — keeps its own authored materials.
const SKIN_SLOTS := {
	"Midnight plum satin": "bodice", "Flowing skirt satin": "skirt", "Chiffon overskirt": "skirt", "Illusion sleeve": "sleeve",
	"Champagne crystals": "trim", "Atelier embroidery": "trim", "Espresso hair": "hair", "Warm porcelain": "skin", "Skin-tone tights": "tights",
}
var skin: Dictionary = {}
# game/skates.ts lookOf(): the skates' colours. Empty leaves the model's own boots. Cosmetic only.
const SKATE_PARTS := {
	"Ivory leather boots": "boot", "Polished steel": "blade", "Boot laces": "laces",
	"Stacked leather heel": "heel", "Stacked leather heel L": "heel", "Stacked leather heel R": "heel",
}
var skates_look: Dictionary = {}
# game/atelier.ts FABRICS, in its order; fabric.gdshader's `fabric` indexes it.
const FABRICS := ["satin","velvet","lycra","mesh","sequin"]
var sprays: Array[CPUParticles3D] = []
## Where each blade met the ice last frame, or null before the first: a push's grains start along the way between.
var spray_was: Array = [null,null]
var sparkle_spray: CPUParticles3D
var breath_vapor: CPUParticles3D
var hero_rim: OmniLight3D
var landing_burst: CPUParticles3D
const LANDING_BURST_AMOUNT := 42
var last_landed_tick := -1
var was_fallen_burst := false
# Each model's own proportions, read from its skeleton (measure_rig); the
# defaults are tools/build_skater.py's. The solver's comHeight is .95.
const COM_HEIGHT := .95
var thigh := .4105
var shin := .3755
var leg_bend: Dictionary = {}
var ankle_height := .105
var hip_half_width := .105
var com_above_hip := .06
var hips_length := .17
var spine_length := .37
var shoulder_rest := Vector2(.185,.04)
var shoulder_carry: Dictionary = {}
var upper_arm := .29
var forearm := .2074
const BODY_WEIGHT := 540.0 # N, the support load the sim reports gliding on one foot
# Presentation-only easing, for what the sim does not state: authored poses
# (camel, sit, low, fallen), arms, and a foot leaving or rejoining the ice.
const POSE_RATE := 12.0
# A fall, from its first tick: the hip takes the ice at about FALL_HIT, and the
# trunk rolls over onto the forearm between FALL_ROLL_FROM and FALL_ROLL_TO. Presentation only.
const FALL_HIT := .26
const FALL_ROLL_FROM := .16
const FALL_ROLL_TO := .62
# sim/params.ts inertiaTucked and inertiaOpen: the range a body's inertia moves through.
const INERTIA_TUCKED := .95
const INERTIA_OPEN := 4.0
const ARM_RATE := 14.0
const FOOT_RATE := 16.0
# Draws the skater into the arena's reflection (arena.gd MIRROR_LAYER) too.
const REFLECTED_LAYERS := 1|4
var frame_age := 0.0
var upper_turn := 0.0
# scripts/takeoff_profile.gd: the jump this load is becoming, how far through it, its turning sense, and
# how much of its signature shows (eased in through the load, out through the first of the flight).
var takeoff_kind := -1
var takeoff_p := 0.0
var takeoff_sense := 1.0
# The way this skater's jumps turn, from the last one seen in the air: +1 counter-clockwise.
var takeoff_habit := 1.0
# Switches for before/after studies (tools/takeoff_atlas.gd); the game leaves both on.
var takeoff_profiles := true
var natural_free_foot := true
var landing_profiles := true
var takeoff_w := 0.0
# How a spin finishes. Presentation only: the sim knows nothing of it.
const SPIN_EXIT := 1.6
# The second arm follows the first by this much of the body's turn (a quarter), so
# a faster spin opens faster, and a spin the other way swaps which arm goes first.
const SPIN_ARM_TURN := PI/2
var was_spinning := false
var spin_foot := 0
var spin_rate := 0.0
var spin_sign := 1.0
var spin_exit_left := 0.0
var spin_exit_power := 0.0
var arm_open: Array[float] = [1.0,1.0]
# Named spin and flight shapes (2026-12-13), posed from what the sim's state already says:
# spin.position, spin.inertia, |yawRate|, knee, freeRaise/freeKnee (sim/moves.ts spinVariation),
# jump.inertia and armStyle. Presentation only: each is a 0..1 weight, eased, and nothing reads it back.
#   upright, arms open at speed      -> layback: hips forward, back arched, head dropped, leg hooked behind
#   layback + the sim's attitude     -> haircutter catch-foot: the free-side hand holds the hooked blade
#   pulled in out of a catch-foot,
#   or the free leg raised past 0.85 -> Biellmann: the blade overhead in both hands
#   sit, compact and deep            -> cannonball; compact and shallower -> pancake; arms open -> broken leg
#   flight                           -> ankles crossed; settled part-open carriage -> Tano (Shared) or Rippon (Expression)
# The shapes keep to the inertia the sim gives them: the open layback and broken leg where it is high,
# the compact cannonball and Biellmann where it is low, arms overhead (near the axis) only part-open.
const SPIN_INERTIA_SCALE: Array[float] = [1.0,1.25,2.2] # sim/moves.ts SPIN_INERTIA_SCALE
const SPIN_VARIATION_SCALE: Array[float] = [1.0,1.24,.85] # sim/moves.ts SPIN_VARIATION_SCALE
const SPIN_SIT_KNEE := .6 # sim/params.ts spinSitKnee
const SPLIT_RAISE := .85 # sim/moves.ts SPLIT_RAISE
const SHAPE_RATE := 6.0
# Seconds a catch-foot is remembered: pulling in within it lifts the held blade overhead.
const CATCH_MEMORY := 1.5
# jump.inertia moving slower than this (per second) is a carriage held, not a pull-in under way.
const AIR_SETTLED := 1.5
var layback_w := 0.0
var catch_w := 0.0
var biellmann_w := 0.0
var catch_held := 0.0
var cannonball_w := 0.0
var pancake_w := 0.0
var broken_w := 0.0
var cross_w := 0.0
var tano_w := 0.0
var rippon_w := 0.0
var air_inertia_last := -1.0
var air_tick_last := -1
var air_settled := 0.0
# How a clean jump landing finishes (the check-out / run-out). Presentation only.
const LANDING_EXIT := 1.45
# The check-out's own record of the last landing it answered. #142's snow burst keeps last_landed_tick;
# sharing one variable would let whichever runs first in a frame hide each landing from the other.
var checkout_landed_tick := -1
var landing_exit_left := 0.0
var landing_exit_power := 0.0
var landing_foot := 1
var landing_sign := 1.0
# Seconds over which another move cutting in fades a landing out (it used to snap off).
const LANDING_CUT := .12
# The last landing's outcome (scripts/landing_profile.gd), its age, how far short it was, and how much
# of it another move has left: 1 untouched, fading to 0 once a jump, spin, low position or fall cuts in.
var landing_kind := -1
var landing_age := 99.0
var landing_short := 0.0
var landing_hold := 1.0
# game/armfocus.ts: 0 arms held to work, 1 arms carrying the line.
var arm_style := 1.0
var head_turn := 0.0
var head_down := 0.0
var head_tilt := 0.0
var backing := 0.0
# Radians: how far the shoulders will hold against the hips, the sim's own twistMax.
const SHOULDER_HOLD := .8
const SHOULDERS_LEVEL := .62
# A blade can run far deeper than the body over it (the solver's angulation, up to 40 degrees), and drawn as it stands
# the ankle takes all of that. A laced boot gives about ANKLE_GIVES; past it a skater puts the hips inside the curve, so
# the legs lean with the edge and the trunk stays up over it. Radians. Presentation only.
const ANKLE_GIVES := .17
const HIPS_INSIDE_MAX := .50
const HIPS_INSIDE_QUICK := 13.0
# While she strokes: nothing for the edge a push itself rolls onto, only a curve she leans into, and no more than her
# reach has room for.
const STROKE_ROLLS := .38
const STROKE_INSIDE_MAX := .14
var hips_inside := 0.0                                             # + to her left, as the lean is
var hips_inside_rate := 0.0
# Radians out from straight ahead; about 75 degrees, near a skater's real turnout.
const FREE_TOE_TURNOUT := 1.3
# A free foot's point, radians past a square ankle: a stiff boot's comfortable range, drawn in to fully extended.
const FREE_POINT_SOFT := .38
const FREE_POINT_FULL := .68
# Cosine of the smallest angle the free toe keeps from the skating blade's line (about 55 degrees): parallel feet
# read stiff, so a free toe that would run alongside the skating one turns further out instead.
const FREE_AWAY_COS := .57
# Metres along the boot from under the ankle to the ends of its blade (the atelier skater's own), and how far
# off the ice a hanging boot keeps both.
const BLADE_PICK := .169
const BLADE_HEEL := -.060
const BLADE_CLEAR := .012
# Metres the crown tips forward, travelling backward: about 20 degrees down onto the tracing.
const GAZE_DOWN := .105
const ARM_LAG_STIFFNESS := 36.0
const ARM_LAG_DAMPING := 8.5
# What the career's arm focus looks like, Function to Expression. Function is crisp and
# athletic; Expression is buoyant with longer follow-through, open rounded port de bras,
# and soft wrists. Nothing here reaches the sim, and calm arms stay below shoulder level.
const ARM_RATE_FUNCTION := 12.5
const ARM_RATE_EXPRESSION := 7.2
const SWAY_RATE_FUNCTION := 1.15
const SWAY_RATE_EXPRESSION := .85
const SWAY_FUNCTION := .45
const WRIST_DRAG := .085 # how far a moving hand trails its forearm
const WRIST_DROOP_FUNCTION := .12
const WRIST_DROOP_EXPRESSION := .34
const WRIST_RATE := 10.0
const BREATH_LIFE := 1.15 # s a puff of breath hangs in still air
const BREATH_REACH := .8 # m behind her lips at most, however fast she skates
var arm_energy := 0.0
var breath_clock := 0.0
var edge_flow := 0.0
var arm_lag := 0.0
var arm_lag_rate := 0.0
var arm_last_yaw := 0.0
var arm_vel: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO,Vector3.ZERO,Vector3.ZERO]
var free_vel: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var hand_last: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var hand_aim: Array[Vector3] = [Vector3.DOWN,Vector3.DOWN]
var trunk_offsets: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO,Vector3.ZERO,Vector3.ZERO]
var foot_on_ice: Array[float] = [1.0,1.0]
var blade_was_on_ice: Array[bool] = [true,true]
# The skirt: panels hanging from the waist (tools/build_athlete.py), each a tip on
# a spring toward where it hangs at rest. Presentation only; nothing reads it back.
const SKIRT_STIFFNESS := 135.0
const SKIRT_DRAG := .915
# Its own fixed step: a spring stepped by the display's frame time hangs differently at every frame rate.
const SKIRT_STEP := 1.0/120.0
const THIGH_RADIUS := .085
# Panels are a hand's width apart at the hem and the cloth between them is a straight
# chord, so a panel must stand this much clear or the leg comes through between two.
const SKIRT_LEG_CLEAR := .03
const SHIN_RADIUS := .055
var skirt_bones: Array[String] = []
var skirt_pivots: Array[Vector3] = []
var skirt_rest_tips: Array[Vector3] = []
var skirt_tips: Array[Vector3] = []
var skirt_last: Array[Vector3] = []
var skirt_gap := 0.0
var skirt_dirty := true
var skirt_pushed := 0.0
var skirt_pierce_peak := 0.0
var skirt_clock := 0.0
var skirt_pivots_last: Array[Vector3] = []
var skirt_centre_last := Vector3.ZERO
var skirt_yaw_last := 0.0
# The share of the true outward pull a spin puts on the cloth at each radius.
const SKIRT_FLARE := .68
# How close to level with the waist a flared hem may ride, in metres below it.
const SKIRT_TOP := -.07
# Metres the hem trails per m/s of travel: air on the cloth, capped.
const SKIRT_TRAIL := .017
const SKIRT_TRAIL_MAX := .095
# Metres the hem swings per m/s^2 of the edge's pull.
const SKIRT_SWING := .030
const SKIRT_SWING_MAX := .115
var last_contacts: Array[Vector3] = []
var contact_slide: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
var free_feet: Array[Vector3] = [Vector3(-.14,.22,.40),Vector3(.14,.22,.40)]
var arm_targets: Array[Vector3] = [Vector3(-.26,-.11,-.02),Vector3(-.45,-.13,-.13),Vector3(.26,-.11,-.02),Vector3(.45,-.13,-.13)]
var effects_active := true
var ghost_mode := false
var _ghost_material: StandardMaterial3D
# The face. Eyes reach a new target first and the head catches up, so how far they lead
# comes from the head's own lag. Fixations and blink timing are presentation, not sim.
const EYE_DOME := .0156 # m, the eye's radius in build_athlete.py
const IRIS_UV_PER_M := .42/.0062 # the iris's scale on the dome, also from the builder
const EYE_TURN_MAX := .3 # rad, about 17 degrees before the iris crowds the eye's corner
const EYE_DROP_MAX := .2
const EYE_SPEED := 8.0 # rad/s, a saccade
const EYE_DROP_PER_HEAD := .33 # rad of gaze for head_down's whole range
const SACCADE_BLINK := .2 # rad; large gaze shifts tend to bring a blink with them
const BLINK_CLOSE := .07
const BLINK_HOLD := .03
const BLINK_OPEN := .16
const BLINK_REST := 1.5 # s; a run of gaze shifts must not make her flutter
var eye_material: ShaderMaterial
var lid_mesh: MeshInstance3D
var lid_shape := -1
var face_rng := RandomNumberGenerator.new()
var eye_gaze := Vector2.ZERO # rad: x toward positive head_turn, y up
var eye_fixation := Vector2.ZERO
var fixation_left := 0.0
var blink_wait := 2.0
var blink_age := -1.0
var since_blink := BLINK_REST
var blinks := 0
var eye_lead_peak := 0.0
var face_was_airborne := false
var cloth_materials: Array[ShaderMaterial] = []
var contact_shadow: MeshInstance3D
# Pairs: the partner's supported-lift height, presented above the solver's ground plane.
var lift_height := 0.0

# s since this fall began, -1 when up; and which side of the body (+x, -x) takes it.
# game/motion/player.ts: a clip from the motion library this frame (a fall, or a dance style's
# arms), eased in and out by motion_weight; the last pose is kept to ease out of.
var motion: Dictionary = {}
var motion_pose: Dictionary = {}
var motion_layer := ""
var motion_weight := 0.0
# The clip, still while she eases out of it, is a trick (game/motion/showtricks.ts).
var trick_stands := false
# Her hips' height (m) as she fell, and the lowest since: a fall clip may not lift her above it.
var fall_top := 9.0
const MOTION_RATE := 2.8
# Out of getting up, when a push may already be on its way.
const RISEN_RATE := 4.0
var motion_leaves := MOTION_RATE
# The clip is a getting-up one, or she is still easing out of it.
var getting_up := false
var fall_clock := -1.0
var fall_side := 1.0

# The landing hip is the side she was already going down on: where she leaned
# when the sim called the fall, or her skating foot if she was upright. Latched,
# so she does not change sides while sliding. game/fall.ts is this rule's browser twin.
func track_fall(dt: float, to_body: Basis) -> void:
	if not bool(state.fallen):
		fall_clock = -1.0
		return
	if fall_clock>=0.0:
		fall_clock += dt
		return
	fall_clock = 0.0
	var lean := float(state.lean)
	var toward_left := signf(lean) if absf(lean)>.02 else (1.0 if int(state.supportFoot)==0 else -1.0)
	var sim_left: Vector3 = to_body*SimSpace.direction(-float(state.heading.y),float(state.heading.x))
	fall_side = signf(sim_left.x)*toward_left

# One grain of snow or light for the ice particles: a soft round sprite that faces the camera.
# Low-poly spheres drew as hard-edged white cubes and hexagons, centimetres across.
# core: how much of the radius stays solid before the edge falls off (0 = all falloff).
static func soft_grain(color: Color, core: float, glow: float = 0.0) -> QuadMesh:
	var falloff := Gradient.new()
	falloff.offsets = PackedFloat32Array([0, core, 1])
	falloff.colors = PackedColorArray([Color(1,1,1,1), Color(1,1,1,.8), Color(1,1,1,0)])
	var dot := GradientTexture2D.new()
	dot.fill = GradientTexture2D.FILL_RADIAL
	dot.fill_from = Vector2(.5,.5)
	dot.fill_to = Vector2(1,.5)
	dot.width = 32
	dot.height = 32
	dot.gradient = falloff
	var grain_mat := StandardMaterial3D.new()
	grain_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	grain_mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	# Without this a billboard drops the particle's scale and every grain is a metre across.
	grain_mat.billboard_keep_scale = true
	grain_mat.vertex_color_use_as_albedo = true
	grain_mat.albedo_texture = dot
	grain_mat.albedo_color = color
	grain_mat.roughness = .8
	grain_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	# Snow powder scatters light through itself and stays bright; a lit flat sprite turned
	# grey wherever it faced away from the lights, so snow grains take no shading.
	if glow <= 0.0:
		grain_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	else:
		grain_mat.emission_enabled = true
		grain_mat.emission = Color(color.r,color.g,color.b)
		grain_mat.emission_energy_multiplier = glow
	var quad := QuadMesh.new()
	quad.size = Vector2(1,1)
	quad.material = grain_mat
	return quad

# Grains thin out over their life instead of vanishing at full strength.
static func fade_out() -> Gradient:
	var fade := Gradient.new()
	fade.offsets = PackedFloat32Array([0, .55, 1])
	fade.colors = PackedColorArray([Color(1,1,1,1), Color(1,1,1,.75), Color(1,1,1,0)])
	return fade

func _ready() -> void:
	load_model(model_path)
	contact_shadow = MeshInstance3D.new()
	var shadow_plane := PlaneMesh.new()
	shadow_plane.size = Vector2(.8,.8)
	contact_shadow.mesh = shadow_plane
	var shadow_material := ShaderMaterial.new()
	shadow_material.shader = load("res://shaders/contact.gdshader")
	contact_shadow.material_override = shadow_material
	contact_shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(contact_shadow)
	for i in 2:
		var spray := CPUParticles3D.new()
		# Fine dense crystalline powder mist hugging low behind the blade edge (never large bokeh dots).
		spray.amount = 340
		spray.lifetime = .44
		spray.emitting = false
		spray.local_coords = false
		spray.direction = Vector3(0,.28,1)
		spray.spread = 30
		spray.gravity = Vector3(0,-3.8,0)
		spray.initial_velocity_min = .60
		spray.initial_velocity_max = 2.15
		spray.scale_amount_min = .006
		spray.scale_amount_max = .016
		spray.color_ramp = fade_out()
		spray.mesh = soft_grain(Color(.94,.97,1.0,.72),.12)
		add_child(spray)
		sprays.append(spray)
	landing_burst = CPUParticles3D.new()
	landing_burst.amount = LANDING_BURST_AMOUNT
	landing_burst.lifetime = .52
	landing_burst.one_shot = true
	landing_burst.explosiveness = .92
	landing_burst.emitting = false
	landing_burst.local_coords = false
	landing_burst.direction = Vector3(0,.42,0)
	landing_burst.spread = 82.0
	landing_burst.gravity = Vector3(0,-5.5,0)
	landing_burst.initial_velocity_min = .65
	landing_burst.initial_velocity_max = 2.40
	landing_burst.scale_amount_min = .008
	landing_burst.scale_amount_max = .020
	landing_burst.color_ramp = fade_out()
	landing_burst.mesh = soft_grain(Color(.94,.97,1.0,.82),.14)
	add_child(landing_burst)
	sparkle_spray = CPUParticles3D.new()
	sparkle_spray.amount = 140
	sparkle_spray.lifetime = .40
	sparkle_spray.emitting = false
	sparkle_spray.local_coords = false
	sparkle_spray.direction = Vector3(0,.30,1)
	sparkle_spray.spread = 22.0
	sparkle_spray.gravity = Vector3(0,-4.4,0)
	sparkle_spray.initial_velocity_min = 1.25
	sparkle_spray.initial_velocity_max = 3.45
	sparkle_spray.scale_amount_min = .0035
	sparkle_spray.scale_amount_max = .0095
	# Fine crisp blue-white crystalline chips catching the arena lights behind the blade.
	sparkle_spray.color_ramp = fade_out()
	sparkle_spray.mesh = soft_grain(Color(.90,.96,1.0,1.0),.10,1.25)
	add_child(sparkle_spray)
	# Cold-air breath mist drifting gently from the skater's face when exerted in the chilled arena.
	breath_vapor = CPUParticles3D.new()
	breath_vapor.amount = 14
	breath_vapor.lifetime = BREATH_LIFE
	breath_vapor.emitting = false
	# The same puffs every run, so stills and replays match.
	breath_vapor.use_fixed_seed = true
	breath_vapor.seed = 1
	breath_vapor.local_coords = false
	breath_vapor.direction = Vector3(0,.22,-1)
	breath_vapor.spread = 28.0
	breath_vapor.gravity = Vector3(0,.35,0)
	breath_vapor.initial_velocity_min = .18
	breath_vapor.initial_velocity_max = .42
	# Each puff is a soft round sprite facing the camera, not a 6-sided sphere: those drew as
	# hard-edged pale polygons trailing behind her. A puff spreads as it drifts, fading in and out,
	# wide and faint enough that neighbours melt into one small plume instead of a string of discs.
	breath_vapor.scale_amount_min = .16
	breath_vapor.scale_amount_max = .30
	var spread_curve := Curve.new()
	spread_curve.add_point(Vector2(0,.35))
	spread_curve.add_point(Vector2(1,1))
	breath_vapor.scale_amount_curve = spread_curve
	var fade := Gradient.new()
	fade.offsets = PackedFloat32Array([0,.25,1])
	fade.colors = PackedColorArray([Color(1,1,1,0),Color(1,1,1,1),Color(1,1,1,0)])
	breath_vapor.color_ramp = fade
	var puff := GradientTexture2D.new()
	puff.fill = GradientTexture2D.FILL_RADIAL
	puff.fill_from = Vector2(.5,.5)
	puff.fill_to = Vector2(1,.5)
	puff.width = 64
	puff.height = 64
	var falloff := Gradient.new()
	# A bell, flat in the middle and at the edge: any kink in it shows as the rim of a disc.
	falloff.offsets = PackedFloat32Array([0,.2,.4,.6,.8,1])
	falloff.colors = PackedColorArray([Color(1,1,1,1),Color(1,1,1,.835),Color(1,1,1,.487),Color(1,1,1,.198),Color(1,1,1,.056),Color(1,1,1,0)])
	puff.gradient = falloff
	var mist_mesh := QuadMesh.new()
	mist_mesh.size = Vector2(1,1)
	var mist_mat := StandardMaterial3D.new()
	mist_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mist_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mist_mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	# Without this a billboard drops the particle's scale and every puff is a metre across.
	mist_mat.billboard_keep_scale = true
	mist_mat.vertex_color_use_as_albedo = true
	mist_mat.albedo_texture = puff
	mist_mat.albedo_color = Color(.88,.94,1.0,.07)
	# A puff that drifts up to the camera would fill the picture with a pale orb: gone by .6 m.
	mist_mat.distance_fade_mode = BaseMaterial3D.DISTANCE_FADE_PIXEL_ALPHA
	mist_mat.distance_fade_min_distance = .6
	mist_mat.distance_fade_max_distance = 2.0
	mist_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mist_mesh.material = mist_mat
	breath_vapor.mesh = mist_mesh
	add_child(breath_vapor)
	# Soft warm-champagne hero rim/kick light separating hair, shoulders & pleats from dark stands
	# without blowing out the crown or creating plastic arm highlights.
	hero_rim = OmniLight3D.new()
	hero_rim.position = Vector3(.35,2.35,1.95)
	hero_rim.omni_range = 4.8
	hero_rim.omni_attenuation = 1.6
	hero_rim.light_color = Color("fff0dc")
	hero_rim.light_energy = .55
	hero_rim.light_specular = .42
	hero_rim.shadow_enabled = false
	add_child(hero_rim)

func trigger_ice_burst(at: Vector3, impact: float, heavy: bool) -> void:
	if landing_burst == null or not effects_active or ghost_mode:
		return
	landing_burst.position = Vector3(at.x, .025, at.z)
	landing_burst.initial_velocity_min = .55 * impact
	landing_burst.initial_velocity_max = (2.2 if heavy else 1.75) * impact
	# CPUParticles3D has no amount_ratio (GPUParticles3D only), so scale the count itself: assigning
	# amount_ratio raised a script error on every landing and the burst never played (found by
	# tests/pad_acceptance.gd's demonstration landing, 2026-12-03). Setting amount restarts the system,
	# which this one-shot burst does next anyway.
	landing_burst.amount = maxi(1, roundi(LANDING_BURST_AMOUNT * (1.0 if heavy else clampf(.62 + .22 * impact, .55, 1.0))))
	landing_burst.initial_velocity_max = (2.4 if heavy else 1.85) * impact
	landing_burst.amount = 58 if heavy else clampi(int(38.0 * impact), 26, 52)
	landing_burst.restart()
	landing_burst.emitting = true

# Any rigged glTF answers to this the same way, provided it poses the eleven
# bones aim_bone() below drives by exact name (Hips, Spine, Head, Thigh/Shin/
# Foot L/R, Arm/Forearm L/R) — see games/ice-run-godot/tools/build_skater.py
# and build_berserker.py, which both build to that same skeleton on purpose.
# A bone this does not find is simply never posed (see aim_bone's early
# return), so a mismatched rig would stand in its rest pose rather than error.
func load_model(path: String) -> void:
	if model and path == model_path:
		return
	if model:
		model.queue_free()
		skeleton = null
		bone_ids.clear()
		eye_material = null
		lid_mesh = null
		lid_shape = -1
	model_path = path
	cloth_materials.clear()
	leg_bend.clear()
	shoulder_carry.clear()
	# Keep the logical model name for costume rules. The additive art export can
	# be absent in a source-only checkout; the original athlete still loads.
	var asset_path := ATELIER_ATHLETE if path.ends_with("skater-athlete.glb") and ResourceLoader.exists(ATELIER_ATHLETE) else path
	model = load(asset_path).instantiate()
	# Blender's -Y face direction becomes glTF +Z; the skating actor faces -Z.
	# Align before solving bones, so the blade rocker is not rotated upside down.
	model.rotation.y = PI
	add_child(model)
	if ghost_mode:
		_ensure_ghost_material()
		_apply_ghost_materials(model)
	else:
		recolour(model)
		reflect_in_ice(model)
	skeleton = find_skeleton(model)
	if skeleton:
		for i in skeleton.get_bone_count():
			bone_ids[skeleton.get_bone_name(i)] = i
		measure_rig()

func measure_rig() -> void:
	var at := func(bone: String) -> Vector3: return skeleton.get_bone_global_rest(bone_ids[bone]).origin if bone_ids.has(bone) else Vector3.ZERO
	if not bone_ids.has("ThighL") or not bone_ids.has("ArmL"):
		return
	thigh = at.call("ThighL").distance_to(at.call("ShinL"))
	shin = at.call("ShinL").distance_to(at.call("FootL"))
	ankle_height = at.call("FootL").y
	hip_half_width = absf(at.call("ThighL").x)
	com_above_hip = COM_HEIGHT-at.call("ThighL").y
	hips_length = at.call("Hips").distance_to(at.call("Spine"))
	spine_length = at.call("Spine").distance_to(at.call("Head"))
	shoulder_rest = Vector2(absf(at.call("ArmL").x),at.call("Head").y-at.call("ArmL").y)
	upper_arm = at.call("ArmL").distance_to(at.call("ForearmL"))
	if bone_ids.has("HandL"):
		forearm = at.call("ForearmL").distance_to(at.call("HandL"))
	stride.fit(thigh,shin,ankle_height,hip_half_width,com_above_hip)
	measure_skirt()

func measure_skirt() -> void:
	skirt_bones.clear()
	skirt_pivots.clear()
	skirt_rest_tips.clear()
	skirt_dirty = true
	var turned := skeleton.global_basis
	var hips := skeleton.get_bone_global_rest(bone_ids["Hips"]).origin
	for bone in bone_ids:
		if not str(bone).begins_with("Skirt"):
			continue
		var rest := skeleton.get_bone_global_rest(bone_ids[bone])
		skirt_bones.append(bone)
		skirt_pivots.append(model.transform.basis*(rest.origin-hips))
		skirt_rest_tips.append(model.transform.basis*(rest.origin+rest.basis.y.normalized()*skirt_length(rest)-hips))
	if not skirt_bones.is_empty():
		skirt_gap = skirt_rest_tips[0].distance_to(skirt_rest_tips[1])

# A bone's length is not in a glTF; the builder's panels all hang from the waist
# to the hem, whose height the rig states through the thigh.
func skirt_length(rest: Transform3D) -> float:
	var drop := rest.origin.y-(skeleton.get_bone_global_rest(bone_ids["ThighL"]).origin.y-.205)
	return drop/maxf(.2,-rest.basis.y.normalized().y)

func push_off(point: Vector3, a: Vector3, b: Vector3, radius: float) -> Vector3:
	var along := b-a
	var nearest := a+along*clampf((point-a).dot(along)/along.length_squared(),0,1)
	var away := point-nearest
	if away.length()>=radius or away.length()<.0001:
		return Vector3.ZERO
	return away.normalized()*(radius-away.length())

func swing_skirt(dt: float, hip: Vector3, spine: Vector3, legs: Array[Vector3]) -> void:
	if skirt_bones.is_empty():
		return
	var count := skirt_bones.size()
	var hang := Basis(Quaternion(Vector3.UP,(spine-hip).normalized()))
	var pivots: Array[Vector3] = []
	var rests: Array[Vector3] = []
	for i in count:
		pivots.append(to_global(hip+hang*skirt_pivots[i]))
		rests.append(to_global(hip+hang*skirt_rest_tips[i]))
	if skirt_dirty or skirt_tips.size()!=count or skirt_tips[0].distance_to(rests[0])>1.2:
		skirt_tips = rests.duplicate()
		skirt_last = rests.duplicate()
		skirt_centre_last = to_global(hip)
		skirt_yaw_last = rotation.y
		skirt_dirty = false
	var wind := -SimSpace.direction(state.vel.x,state.vel.y)*SKIRT_TRAIL
	wind = wind.limit_length(SKIRT_TRAIL_MAX)
	# On an edge the cloth swings out of the curve; an edge pulls the body the other way.
	var pulled := SimSpace.direction(-float(state.heading.y),float(state.heading.x))*float(state.get("latAccel",0))
	wind += (-pulled*SKIRT_SWING).limit_length(SKIRT_SWING_MAX)
	skirt_pushed = 0.0
	var step := SKIRT_STEP
	skirt_clock = minf(skirt_clock+dt,SKIRT_STEP*8)
	var waiting := floori(skirt_clock/SKIRT_STEP)
	var centre := to_global(hip)
	var carried := (centre-skirt_centre_last)/maxi(1,waiting)
	# The cloth turns with the body and flares outward by an explicit force. Left to
	# lag in the world, a panel falls a quarter-turn behind at 33 rad/s and tangles.
	var yaw_step := wrapf(rotation.y-skirt_yaw_last,-PI,PI)/maxi(1,waiting)
	var spin_rate := yaw_step/SKIRT_STEP
	var thigh_world: Array[Vector3] = []
	for point in legs: thigh_world.append(to_global(point))
	while skirt_clock>=SKIRT_STEP:
		skirt_clock -= SKIRT_STEP
		for i in count:
			# Drag acts on how the cloth moves against the skater, not against the ice:
			# damped against the ice, plain forward speed would blow the skirt out behind.
			skirt_tips[i] = centre+(skirt_tips[i]-centre).rotated(Vector3.UP,yaw_step)
			skirt_last[i] = centre+(skirt_last[i]-centre).rotated(Vector3.UP,yaw_step)
			var moving: Vector3 = carried+(skirt_tips[i]-skirt_last[i]-carried)*SKIRT_DRAG
			var radius: Vector3 = skirt_tips[i]-centre
			radius.y = 0
			skirt_last[i] = skirt_tips[i]
			skirt_tips[i] += moving+((rests[i]+wind-skirt_tips[i])*SKIRT_STIFFNESS+radius*spin_rate*spin_rate*SKIRT_FLARE)*step*step
		for _relax in 8:
			# Neighbours stay one cloth; no panel leaves the waist or passes through a leg.
			for i in count:
				var next := (i+1)%count
				var between: Vector3 = skirt_tips[next]-skirt_tips[i]
				var wanted := clampf(between.length(),skirt_gap*.55,skirt_gap*1.7)
				if between.length()>.0001:
					var fix: Vector3 = between.normalized()*(between.length()-wanted)*.5
					skirt_tips[i] += fix
					skirt_tips[next] -= fix
			for i in count:
				var from: Vector3 = pivots[i]
				for reach in [.5,.75,1.0]:
					var at: Vector3 = from.lerp(skirt_tips[i],reach)
					for leg in range(0,thigh_world.size(),3):
						var pushed := push_off(at,thigh_world[leg],thigh_world[leg+1],THIGH_RADIUS+SKIRT_LEG_CLEAR)+push_off(at,thigh_world[leg+1],thigh_world[leg+2],SHIN_RADIUS+SKIRT_LEG_CLEAR)
						skirt_pushed = maxf(skirt_pushed,pushed.length())
						# Cloth rides out and over a leg. Pushed straight off it, neighbouring
						# panels part either side and the thigh shows through the gap.
						var outward: Vector3 = at-to_global(hip)
						outward.y = 0
						skirt_tips[i] += (outward.normalized()*.8+Vector3.UP*.45)*pushed.length()/reach
				var hanging := (skirt_tips[i]-from).limit_length(rests[i].distance_to(from))
				# Cloth does not stand above its own waist, however fast the spin.
				hanging.y = minf(hanging.y,SKIRT_TOP)
				skirt_tips[i] = from+hanging
			# The lab checks the cloth between panels too; move both tips when that
			# midpoint still intersects a leg so the visible hem follows the clearance.
			for i in count:
				var midpoint_next := (i+1)%count
				for reach in [.5,.75,1.0]:
					var between: Vector3 = (pivots[i].lerp(skirt_tips[i],reach)+pivots[midpoint_next].lerp(skirt_tips[midpoint_next],reach))*.5
					for leg in range(0,thigh_world.size(),3):
						var midpoint_push := (
							push_off(between,thigh_world[leg],thigh_world[leg+1],THIGH_RADIUS+SKIRT_LEG_CLEAR)
							+ push_off(between,thigh_world[leg+1],thigh_world[leg+2],SHIN_RADIUS+SKIRT_LEG_CLEAR)
						)
						if midpoint_push.length()>0.0:
							skirt_pushed = maxf(skirt_pushed,midpoint_push.length())
							var midpoint_adjustment: Vector3 = midpoint_push/reach
							skirt_tips[i] += midpoint_adjustment
							skirt_tips[midpoint_next] += midpoint_adjustment
	if waiting>0:
		skirt_centre_last = centre
		skirt_yaw_last = rotation.y
	# How deep a leg stands through the cloth between two panels; the lab holds this down.
	for i in count:
		var other := (i+1)%count
		for reach in [.5,.75,1.0]:
			var between: Vector3 = (pivots[i].lerp(skirt_tips[i],reach)+pivots[other].lerp(skirt_tips[other],reach))*.5
			for leg in range(0,thigh_world.size(),3):
				skirt_pierce_peak = maxf(skirt_pierce_peak,push_off(between,thigh_world[leg],thigh_world[leg+1],THIGH_RADIUS).length())
				skirt_pierce_peak = maxf(skirt_pierce_peak,push_off(between,thigh_world[leg+1],thigh_world[leg+2],SHIN_RADIUS).length())
	for i in count:
		aim_bone(skirt_bones[i],to_local(pivots[i]),to_local(skirt_tips[i]))

func reflect_in_ice(node: Node) -> void:
	if node is MeshInstance3D:
		node.layers = 1 if ghost_mode else REFLECTED_LAYERS
	for child in node.get_children():
		reflect_in_ice(child)

func _ensure_ghost_material() -> void:
	if _ghost_material != null:
		return
	_ghost_material = StandardMaterial3D.new()
	_ghost_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ghost_material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_ALWAYS
	_ghost_material.albedo_color = Color(0.76, 0.93, 1.0, 0.52)
	_ghost_material.emission_enabled = true
	_ghost_material.emission = Color(0.45, 0.80, 1.0)
	_ghost_material.emission_energy_multiplier = 0.55
	_ghost_material.rim_enabled = true
	_ghost_material.rim = 0.75
	_ghost_material.rim_tint = 0.85
	_ghost_material.roughness = 0.35
	_ghost_material.metallic = 0.0

func _apply_ghost_materials(node: Node) -> void:
	if node == null:
		return
	if node is MeshInstance3D:
		var mesh_inst := node as MeshInstance3D
		mesh_inst.layers = 1
		mesh_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if mesh_inst.mesh:
			for i in mesh_inst.mesh.get_surface_count():
				mesh_inst.set_surface_override_material(i, null)
		mesh_inst.material_override = _ghost_material if ghost_mode else null
	for child in node.get_children():
		_apply_ghost_materials(child)

func set_ghost_mode(enabled: bool, alpha: float = 1.0) -> void:
	ghost_mode = enabled
	if enabled:
		effects_active = false
		_ensure_ghost_material()
		update_ghost_alpha(alpha)
		if contact_shadow:
			contact_shadow.visible = false
	else:
		if contact_shadow:
			contact_shadow.visible = true
	if model:
		_apply_ghost_materials(model)
		if not enabled:
			recolour(model)
			reflect_in_ice(model)

func update_ghost_alpha(alpha: float) -> void:
	if not ghost_mode:
		return
	_ensure_ghost_material()
	var a := clampf(alpha, 0.0, 1.0)
	_ghost_material.albedo_color = Color(0.76, 0.93, 1.0, clampf(a * 0.52, 0.0, 0.55))
	_ghost_material.emission_energy_multiplier = 0.55 * a

func apply_skin(next: Dictionary) -> int:
	skin = next
	cloth_materials.clear()
	return recolour(model) if model else 0

func apply_skates(look: Dictionary) -> void:
	skates_look = look
	if model: recolour(model)

var _hidden_cover_material: StandardMaterial3D
# The tights over the boot are on: this model has them (not the tailored looks) and the skates
# menu hasn't put a coloured boot on, which takes them off.
func _wears_cover(node: MeshInstance3D) -> bool:
	if skates_look.has("boot") and not bool(skates_look.boot.native):
		return false
	for i in node.mesh.get_surface_count():
		var m := node.mesh.surface_get_material(i)
		if m and m.resource_name == "Tights over boot":
			return true
	return false

# Every fragment fails the scissor: the surface draws nothing and casts no shadow.
func _hidden_cover() -> StandardMaterial3D:
	if _hidden_cover_material == null:
		_hidden_cover_material = StandardMaterial3D.new()
		_hidden_cover_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
		_hidden_cover_material.alpha_scissor_threshold = .5
		_hidden_cover_material.albedo_color = Color(1,1,1,0)
	return _hidden_cover_material

static var _boot_grain_normal: ImageTexture
static var _heel_grain_normal: ImageTexture
static var _heel_stack_albedo: ImageTexture

static func _hash2i(x: int, y: int) -> float:
	var n := (x * 374761393 + y * 668265263) & 0x7fffffff
	n = (n ^ (n >> 13)) * 1274126177
	n = n ^ (n >> 16)
	return float(n & 0xffff) / 65535.0

static func _get_boot_grain_normal() -> ImageTexture:
	if _boot_grain_normal != null:
		return _boot_grain_normal
	var size := 64
	var heights := PackedFloat32Array()
	heights.resize(size * size)
	for y in size:
		for x in size:
			# Fine pebbled figure-skate leather texture, deterministic and seamlessly tiling.
			var fine := _hash2i(x, y) * .60 + _hash2i((x + 1) % size, y) * .20 + _hash2i(x, (y + 1) % size) * .20
			var grain := _hash2i(x >> 1, y >> 1) * .35 + fine * .65
			heights[y * size + x] = grain
	var bytes := PackedByteArray()
	bytes.resize(size * size * 3)
	for y in size:
		for x in size:
			var dx := heights[y * size + ((x + 1) % size)] - heights[y * size + ((x + size - 1) % size)]
			var dy := heights[((y + 1) % size) * size + x] - heights[((y + size - 1) % size) * size + x]
			var idx := (y * size + x) * 3
			bytes[idx] = clampi(int(round(128.0 - dx * 52.0)), 0, 255)
			bytes[idx + 1] = clampi(int(round(128.0 - dy * 52.0)), 0, 255)
			bytes[idx + 2] = 248
	var img := Image.create_from_data(size, size, false, Image.FORMAT_RGB8, bytes)
	_boot_grain_normal = ImageTexture.create_from_image(img)
	return _boot_grain_normal

static func _get_heel_textures() -> Array:
	if _heel_grain_normal != null and _heel_stack_albedo != null:
		return [_heel_stack_albedo, _heel_grain_normal]
	var w := 16
	var h := 64
	var a_bytes := PackedByteArray()
	var n_bytes := PackedByteArray()
	a_bytes.resize(w * h * 3)
	n_bytes.resize(w * h * 3)
	for y in h:
		# Distinct stacked leather sole/heel laminations visible in close-up skate photos.
		var layer := .5 + .5 * sin(float(y) * 1.15)
		var dark := .82 + .26 * layer
		var slope := cos(float(y) * 1.15)
		for x in w:
			var jitter := (_hash2i(x, y) - .5) * .06
			var idx := (y * w + x) * 3
			a_bytes[idx] = clampi(int(round(112.0 * (dark + jitter))), 0, 255)
			a_bytes[idx + 1] = clampi(int(round(81.0 * (dark + jitter))), 0, 255)
			a_bytes[idx + 2] = clampi(int(round(59.0 * (dark + jitter))), 0, 255)
			n_bytes[idx] = 128
			n_bytes[idx + 1] = clampi(int(round(128.0 - slope * 48.0)), 0, 255)
			n_bytes[idx + 2] = 246
	_heel_stack_albedo = ImageTexture.create_from_image(Image.create_from_data(w, h, false, Image.FORMAT_RGB8, a_bytes))
	_heel_grain_normal = ImageTexture.create_from_image(Image.create_from_data(w, h, false, Image.FORMAT_RGB8, n_bytes))
	return [_heel_stack_albedo, _heel_grain_normal]

func _apply_boot_leather(node: MeshInstance3D, surface: int, base: BaseMaterial3D) -> void:
	var boot := base.duplicate() as BaseMaterial3D
	boot.albedo_color = Color("ede8df")
	boot.roughness = .48
	boot.metallic = 0.0
	boot.metallic_specular = .32
	boot.clearcoat_enabled = true
	boot.clearcoat = .14
	boot.clearcoat_roughness = .40
	boot.normal_enabled = true
	boot.normal_texture = _get_boot_grain_normal()
	boot.normal_scale = .42
	boot.uv1_scale = Vector3(6.0, 6.0, 6.0)
	node.set_surface_override_material(surface, boot)

func _apply_boot_heel(node: MeshInstance3D, surface: int, base: BaseMaterial3D) -> void:
	var heel_tex := _get_heel_textures()
	var heel := base.duplicate() as BaseMaterial3D
	heel.albedo_color = Color.WHITE
	heel.albedo_texture = heel_tex[0]
	heel.roughness = .58
	heel.metallic = 0.0
	heel.metallic_specular = .24
	heel.normal_enabled = true
	heel.normal_texture = heel_tex[1]
	heel.normal_scale = .55
	node.set_surface_override_material(surface, heel)

func _apply_boot_laces(node: MeshInstance3D, surface: int, base: BaseMaterial3D) -> void:
	var laces := base.duplicate() as BaseMaterial3D
	laces.albedo_color = Color("f2efe9")
	laces.roughness = .88
	laces.metallic = 0.0
	laces.metallic_specular = .12
	node.set_surface_override_material(surface, laces)

func _apply_blade_steel(node: MeshInstance3D, surface: int, base: BaseMaterial3D) -> void:
	var steel := base.duplicate() as BaseMaterial3D
	steel.albedo_color = Color("cfd6de")
	steel.metallic = .96
	steel.roughness = .08
	steel.clearcoat_enabled = true
	steel.clearcoat = .95
	steel.clearcoat_roughness = .03
	node.set_surface_override_material(surface, steel)

# Returns how many surfaces now wear the costume, for the smoke test.
func recolour(node: Node) -> int:
	var count := 0
	if node is MeshInstance3D and node.mesh:
		if node.find_blend_shape_by_name("Blink") >= 0:
			lid_mesh = node
			lid_shape = node.find_blend_shape_by_name("Blink")
		for i in node.mesh.get_surface_count():
			var base := node.mesh.surface_get_material(i) as BaseMaterial3D
			var slot: String = SKIN_SLOTS.get(base.resource_name, "") if base else ""
			var part: String = SKATE_PARTS.get(base.resource_name, "") if base else ""
			# Under the tights over the boot the laces don't show, as in the reference photos: the
			# cover's raised panel carries their bump, and their tips poked through its hem.
			if part == "laces" and _wears_cover(node) and not (skates_look.has("laces") and not bool(skates_look.laces.native)):
				node.set_surface_override_material(i, _hidden_cover())
				continue
			if part != "" and skates_look.has(part):
				var want: Dictionary = skates_look[part]
				if bool(want.native):
					if part == "blade" and base:
						_apply_blade_steel(node, i, base)
					elif part == "boot" and base:
						_apply_boot_leather(node, i, base)
					elif part == "heel" and base:
						_apply_boot_heel(node, i, base)
					elif part == "laces" and base:
						_apply_boot_laces(node, i, base)
					else:
						node.set_surface_override_material(i, null)
				else:
					var shod := base.duplicate() as BaseMaterial3D
					shod.albedo_color = Color.html(str(want.hex))
					shod.roughness = float(want.roughness)
					shod.metallic = float(want.metallic)
					if part == "boot":
						shod.normal_enabled = true
						shod.normal_texture = _get_boot_grain_normal()
						shod.normal_scale = .36
						shod.uv1_scale = Vector3(6.0, 6.0, 6.0)
					if float(want.clearcoat) > 0.0:
						shod.clearcoat_enabled = true
						shod.clearcoat = float(want.clearcoat)
						shod.clearcoat_roughness = .05
					node.set_surface_override_material(i, shod)
				continue
			if part == "blade" and base:
				_apply_blade_steel(node, i, base)
				continue
			if part == "boot" and base:
				_apply_boot_leather(node, i, base)
				continue
			if part == "heel" and base:
				_apply_boot_heel(node, i, base)
				continue
			if part == "laces" and base:
				_apply_boot_laces(node, i, base)
				continue
			# Tights over the boot (build_athlete.py), worn on the model's own white boot. A boot
			# colour from the skates menu takes them off so the colour shows; an atelier design
			# tints them as it tints the legs' tights. Over the collar they are the legs' own tone.
			if base and base.resource_name in ["Tights over boot", "Tights over collar"]:
				var boot_coloured: bool = skates_look.has("boot") and not bool(skates_look.boot.native)
				if boot_coloured:
					node.set_surface_override_material(i, _hidden_cover())
					continue
				var over := base.duplicate() as BaseMaterial3D
				if bool(skin.get("custom",false)):
					var wanted := Color.html(str(skin.get("tights","d4a68b")))
					var own := Color("d9b39b")
					over.albedo_color = Color(base.albedo_color.r*minf(wanted.r/own.r,1.4),base.albedo_color.g*minf(wanted.g/own.g,1.4),base.albedo_color.b*minf(wanted.b/own.b,1.4))
				node.set_surface_override_material(i, over)
				continue
			# Painted skin and hair keep their paint; the cards among them cut out by alpha.
			if base and base.albedo_texture:
				if base.resource_name == "Eyes":
					eye_material = ShaderMaterial.new()
					eye_material.shader = load("res://shaders/eye.gdshader")
					eye_material.set_shader_parameter("iris",base.albedo_texture)
					node.set_surface_override_material(i,eye_material)
					continue
				if base.resource_name == "Espresso hair":
					# Kajiya-Kay dual-lobe anisotropic hair shader; costume swatch settles orange tip paint.
					var hair_mat := ShaderMaterial.new()
					hair_mat.shader = load("res://shaders/hair.gdshader")
					hair_mat.set_shader_parameter("hair_tex",base.albedo_texture)
					hair_mat.set_shader_parameter("tint",Color.html(str(skin.get("hair","4a3528"))).lerp(Color.WHITE,.42))
					node.set_surface_override_material(i,hair_mat)
					if slot != "": count += 1
					continue
				var painted := base.duplicate() as BaseMaterial3D
				if base.resource_name in ["Brow","Lashes"]:
					# No depth of their own: it would cut the skin's scattering at the card's edge.
					painted.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
					painted.cull_mode = BaseMaterial3D.CULL_DISABLED
					# Fine dark hairs, facing the ice's light: any sheen turns them pale grey.
					painted.metallic_specular = 0.0
					painted.roughness = 1.0
				elif base.resource_name in ["Warm porcelain","Skin-tone tights"]:
					# An atelier design (game/atelier.ts) tints the paint by its swatch against the
					# paint's own tone, so the texture's detail stays. Presets keep their paint untouched.
					if bool(skin.get("custom",false)):
						var wanted := Color.html(str(skin.get("skin" if base.resource_name == "Warm porcelain" else "tights","d4a68b")))
						var own := Color("e7bfa6") if base.resource_name == "Warm porcelain" else Color("d9b39b")
						painted.albedo_color = Color(minf(wanted.r/own.r,1.4),minf(wanted.g/own.g,1.4),minf(wanted.b/own.b,1.4))
					var is_skin := base.resource_name == "Warm porcelain"
					painted.subsurf_scatter_enabled = is_skin
					painted.subsurf_scatter_skin_mode = is_skin
					painted.subsurf_scatter_strength = .24 if is_skin else 0.0
					painted.roughness = .54 if is_skin else .72
					painted.metallic_specular = .28 if is_skin else .18
				node.set_surface_override_material(i,painted)
				if slot != "": count += 1
				continue
			if slot == "" or not skin.has(slot):
				node.set_surface_override_material(i, null)
				continue
			var worn := base.duplicate() as BaseMaterial3D
			worn.albedo_color = Color.html(str(skin[slot]))
			if slot in ["bodice","skirt","sleeve"]:
				var cloth := ShaderMaterial.new()
				if slot == "sleeve" and model_path.ends_with("skater-athlete.glb"):
					cloth.shader = load("res://shaders/sheer.gdshader")
					cloth.set_shader_parameter("tint",worn.albedo_color)
					node.set_surface_override_material(i,cloth)
					count += 1
					continue
				# The sheer overskirt over the lining stays chiffon whatever the lining's fabric.
				if base.resource_name == "Chiffon overskirt":
					cloth.shader = load("res://shaders/chiffon.gdshader")
					cloth.set_shader_parameter("tint",worn.albedo_color)
					node.set_surface_override_material(i,cloth)
					cloth_materials.append(cloth)
					count += 1
					continue
				cloth.shader = load("res://shaders/fabric.gdshader")
				cloth.set_shader_parameter("tint",worn.albedo_color)
				cloth.set_shader_parameter("is_skirt",slot=="skirt")
				cloth.set_shader_parameter("is_sleeve",slot=="sleeve")
				# game/atelier.ts designs; presets carry neither field and stay satin, bare.
				cloth.set_shader_parameter("fabric",maxi(0,FABRICS.find(str(skin.get("fabric","satin")))))
				var density := clampf(float(skin.get("crystals",0.0)),0.0,1.0)
				# Stones gather on the bodice; the skirt gets them only at the heavier settings. Authored.
				cloth.set_shader_parameter("crystals",density if slot=="bodice" else density*.6 if slot=="sleeve" else density*density)
				cloth.set_shader_parameter("crystal_tint",Color.html(str(skin.get("trim","e8cca0"))))
				node.set_surface_override_material(i,cloth)
				cloth_materials.append(cloth)
			else:
				if slot == "trim":
					worn.metallic = .55
					worn.roughness = .22
					worn.clearcoat_enabled = true
					worn.clearcoat = .85
					worn.clearcoat_roughness = .08
					if base.resource_name == "Atelier embroidery":
						worn.metallic = .65
						worn.roughness = .32
						worn.clearcoat_enabled = false
				node.set_surface_override_material(i, worn)
			count += 1
	for child in node.get_children():
		count += recolour(child)
	return count

func find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node
	for child in node.get_children():
		var result := find_skeleton(child)
		if result:
			return result
	return null

func apply_frame(frame: Dictionary, snap: bool = false) -> void:
	state = frame.state
	SimSpace.point(state.pos.x,state.pos.y)
	var sent = frame.get("support")
	support_signal = sent if sent is Dictionary else {}
	var prep = frame.get("footPrep")
	foot_prep = prep if prep is Array and prep.size()==2 else []
	beat = frame.get("beat")
	var kept_on = frame.get("kept",Stride.UNSAID)
	kept = -1 if kept_on==null else int(kept_on)
	pose_low = frame.low
	var next_motion = frame.get("motion")
	motion = next_motion if next_motion is Dictionary else {}
	if not motion.is_empty():
		motion_pose = motion.get("pose",{})
		motion_layer = str(motion.get("layer",""))
	arm_style = float(frame.get("armStyle",1.0))
	frame_age = 0.0
	if snap:
		stride.reset()
		waiting = 1.0 if Vector2(state.vel.x,state.vel.y).length()<STANDING else 0.0
		leg_bend.clear()
		shoulder_carry.clear()
		position = SimSpace.point(state.pos.x,state.pos.y,float(state.jump.z))
		rotation.y = SimSpace.yaw(state.heading.x,state.heading.y)
		initialized = true
		skirt_dirty = true
		var landed_snap = state.get("landed")
		last_landed_tick = int(landed_snap.get("tick",-1)) if landed_snap is Dictionary else -1
		checkout_landed_tick = last_landed_tick
		was_fallen_burst = bool(state.get("fallen",false))
		if landing_burst != null:
			landing_burst.emitting = false
		landing_exit_left = 0.0
		landing_age = 99.0
		landing_hold = 1.0
		edge_flow = 0.0
		head_tilt = 0.0
		for i in arm_vel.size(): arm_vel[i] = Vector3.ZERO
		for i in free_vel.size(): free_vel[i] = Vector3.ZERO

func aim_bone(name: String, head: Vector3, tail: Vector3) -> void:
	if not bone_ids.has(name):
		return
	var index: int = bone_ids[name]
	var rest := skeleton.get_bone_global_rest(index)
	var a := skeleton.to_local(to_global(head))
	var b := skeleton.to_local(to_global(tail))
	if a.distance_squared_to(b) < .00000001:
		return
	var direction := (b-a).normalized()
	var correction := Quaternion(rest.basis.y.normalized(),direction)
	var aimed := Basis(correction)*rest.basis
	if name == "Spine":
		aimed = Basis(direction,upper_turn)*aimed
	elif name == "Head":
		aimed = Basis(direction,head_turn)*aimed
	elif name == "Hips":
		aimed = Basis(direction,hips_turn)*aimed
	# Only a shin past its reach stretches; every other bone arrives at its own length.
	if name.begins_with("Shin"):
		aimed.y *= clampf(a.distance_to(b)/shin,1.0,1.1)
	skeleton.set_bone_global_pose_override(index,Transform3D(aimed,a),1.0,true)

func bone_frame(toe: Vector3, up: Vector3) -> Basis:
	var along := toe.normalized()
	var across := along.cross(up).normalized()
	return Basis(across,along,across.cross(along))

# A free foot that hangs from its own shin: the boot's shaft follows the shin, the toes face the way the
# turnout turns them round it, and the ankle points them a little down the leg's line. If the skating blade
# runs nearly the same way, the free toe turns further out from it. Returns [toe, up]. Presentation only.
func natural_point(turned: Vector3, shin_down: Vector3, skating_toe: Vector3, point: float, away: float, side: float) -> Array:
	var face := turned-shin_down*turned.dot(shin_down)
	if face.length_squared()<.0001:
		return [turned.normalized(),Vector3.UP]
	face = face.normalized()
	var flat_face := Vector3(face.x,0,face.z)
	var flat_skate := Vector3(skating_toe.x,0,skating_toe.z)
	if away>0.0 and flat_face.length_squared()>.0001 and flat_skate.length_squared()>.0001:
		flat_face = flat_face.normalized()
		flat_skate = flat_skate.normalized()
		var along := clampf(flat_face.dot(flat_skate),-1.0,1.0)
		if along>FREE_AWAY_COS:
			var turn_sign := signf(flat_skate.cross(flat_face).y)
			if turn_sign==0.0: turn_sign = -side
			face = face.rotated(Vector3.UP,turn_sign*(acos(FREE_AWAY_COS)-acos(along))*away)
			face = (face-shin_down*face.dot(shin_down)).normalized()
	var toe := face*cos(point)+shin_down*sin(point)
	var up := -shin_down*cos(point)+face*sin(point)
	return [toe.normalized(),up.normalized()]

# A boot with its ankle `height` up, its toe raised as far as it takes to keep both ends of its blade `clear` of the
# ice, and no further: a free foot never catches its pick. How it is rolled over is left alone.
func clear_of_ice(toe: Vector3, up: Vector3, height: float, clear: float) -> Array:
	var level := Vector3(toe.x,0,toe.z)
	if level.length_squared()<.0001:
		return [toe,up]
	level = level.normalized()
	var raised := func(w: float) -> Array:
		var along := toe.lerp(level,w).normalized()
		return [along,(up-along*up.dot(along)).normalized()]
	var clears := func(w: float) -> bool:
		var boot: Array = raised.call(w)
		return height-ankle_height*boot[1].y+minf(BLADE_PICK*boot[0].y,BLADE_HEEL*boot[0].y)>=clear
	if clears.call(0.0):
		return [toe,up]
	var short := 0.0
	var enough := 1.0
	for n in 7:
		var mid := (short+enough)*.5
		if clears.call(mid): enough = mid
		else: short = mid
	return raised.call(enough)

# A foot is placed by both its toe and its top: the top is what a tilted blade
# rolls, and an aim alone leaves that roll to whatever the rest pose implied.
func aim_foot(name: String, ankle: Vector3, toe: Vector3, up: Vector3) -> void:
	if not bone_ids.has(name):
		return
	var index: int = bone_ids[name]
	var rest := skeleton.get_bone_global_rest(index)
	var to_skeleton := skeleton.global_basis.inverse()*global_basis
	var rest_toe := Vector3(rest.basis.y.x,0,rest.basis.y.z)
	var aimed := bone_frame(to_skeleton*toe,to_skeleton*up)*bone_frame(rest_toe,Vector3.UP).inverse()*rest.basis
	skeleton.set_bone_global_pose_override(index,Transform3D(aimed,skeleton.to_local(to_global(ankle))),1.0,true)

# How far inside the curve the hips belong: what the skating blades ask past her lean and the ankle. Stroking, the
# blades are drawn close to her lean, so there the foot on the ice rolls in with her (below) and she carves it whole.
func follow_edge(dt: float, stroke_w: float, edging: bool, waiting_w: float) -> void:
	# Standing still a blade has no edge to follow: its boot is drawn upright the same way.
	var rolls := lerpf(1.0,smoothstep(.02,.35,Vector2(state.vel.x,state.vel.y).length()),waiting_w)
	var edge := 0.0
	var load := 0.0
	for i in 2:
		var blade: Dictionary = state.blade[i]
		if not bool(blade.inContact): continue
		var share := maxf(float(blade.normalLoad),0.0)
		edge += share*float(blade.tilt)*rolls
		load += share
	var past := edge/load-float(state.lean) if load>0.0 else 0.0
	var wants := signf(past)*clampf(absf(past)-lerpf(ANKLE_GIVES,STROKE_ROLLS,stroke_w),0.0,lerpf(HIPS_INSIDE_MAX,STROKE_INSIDE_MAX,stroke_w)) if edging else 0.0
	wants *= lerpf(1.0,smoothstep(.04,.12,float(state.lean)*signf(past)),stroke_w)
	var quick := lerpf(HIPS_INSIDE_QUICK,HIPS_INSIDE_QUICK*.5,stroke_w)
	# Critically damped: her weight crosses over from edge to edge, it does not jump.
	hips_inside_rate += (quick*quick*(wants-hips_inside)-2.0*quick*hips_inside_rate)*minf(dt,.03)
	hips_inside += hips_inside_rate*minf(dt,.03)

func plant_leg(suffix: String, hip: Vector3, ankle: Vector3, pole: Vector3) -> Vector3:
	var solved := LimbIK.solve(hip,ankle,pole,thigh,shin,leg_bend.get(suffix,Vector3.FORWARD))
	var knee: Vector3 = solved.knee
	leg_bend[suffix] = solved.bend
	aim_bone("Thigh"+suffix,hip,knee)
	aim_bone("Shin"+suffix,knee,ankle)
	return knee

# 0..1: how far through the finish's rise and hold the skater is.
func exit_progress() -> float:
	return 1.0-spin_exit_left/SPIN_EXIT

func exit_amount() -> float:
	if spin_exit_left <= 0.0: return 0.0
	var at := exit_progress()
	return smoothstep(0.0,.22,at)*(1.0-smoothstep(.7,1.0,at))

# The blade a finish or a stroke lifts off the ice, or -1. Two feet down, the sim still has it
# on the ice; its tracing stops with it, so the marks agree with what you see.
func lifted_blade() -> int:
	return 1-spin_foot if exit_amount()>.01 else stride.lifted()

# And the one a stroke sets down, crossing her feet, while the sim has her on the other alone.
func borne_blade() -> int:
	return -1 if exit_amount()>.01 else stride.borne()

func follow_spin(dt: float, upright: bool, air: bool) -> void:
	if upright:
		spin_rate = absf(float(state.yawRate))
		if float(state.yawRate) != 0.0: spin_sign = signf(float(state.yawRate))
		spin_foot = int(state.supportFoot)
		was_spinning = true
	elif was_spinning:
		was_spinning = false
		if not air and not bool(state.fallen):
			spin_exit_left = SPIN_EXIT
			# The harder she was spinning, the bigger the finish.
			spin_exit_power = clampf(spin_rate/28.0,.45,1.0)
	if air or bool(state.fallen):
		spin_exit_left = 0.0
	spin_exit_left = maxf(0.0,spin_exit_left-dt)
	var opened := 1.0
	if upright:
		opened = clampf((float(state.spin.inertia)-INERTIA_TUCKED)/(INERTIA_OPEN-INERTIA_TUCKED),0,1)
	# The shoulder travelling forward with the spin leads: the right one anticlockwise.
	var leading := 1 if spin_sign>0 else 0
	arm_open[leading] = lerpf(arm_open[leading],opened,1.0-exp(-16.0*dt))
	var behind := clampf(SPIN_ARM_TURN/maxf(spin_rate,.1),.04,.35)
	arm_open[1-leading] = lerpf(arm_open[1-leading],arm_open[leading],1.0-exp(-dt/behind))

# The named shapes' weights for this frame (see SPIN_INERTIA_SCALE above). IceSkater.cpp FollowShapes mirrors it.
func follow_shapes(dt: float, upright: bool, sit: bool, air: bool, coming_down: bool) -> void:
	var spin: Dictionary = state.spin
	var rate := absf(float(state.yawRate))
	var pos := clampi(int(spin.get("position",0)),0,2)
	var variation := clampi(int(spin.get("variation",0) if spin.get("variation") != null else 0),0,2)
	# How open the arms are, with the position's and the variation's own share of the inertia taken out.
	var scale := SPIN_INERTIA_SCALE[pos]*SPIN_VARIATION_SCALE[variation]
	var open := clampf((float(spin.get("inertia",0))/scale-INERTIA_TUCKED)/(INERTIA_OPEN-INERTIA_TUCKED),0,1)
	var raise_v = state.get("freeRaise")
	var raised := 1.0 if raise_v != null and float(raise_v)>=SPLIT_RAISE else 0.0
	var expression := clampf(arm_style,0,1)
	var lay := 0.0
	var catching := 0.0
	var biel := 0.0
	if upright:
		var fast := smoothstep(3.0,7.0,rate)
		var attitude := 1.0 if variation==1 else 0.0
		lay = maxf(smoothstep(.45,.85,open)*expression,attitude)*fast
		# Only a leg the sim has raised and bent (its attitude) is held: an open spin pulled in
		# without one stays the scratch spin.
		catching = lay*attitude
		var pulled := 1.0-smoothstep(.2,.45,open)
		if catching>.5 or (biellmann_w>.5 and pulled>.5):
			catch_held = 1.0
		else:
			catch_held = maxf(0.0,catch_held-dt/CATCH_MEMORY)
		biel = maxf(pulled*catch_held,raised)
		lay *= 1.0-biel
		catching *= 1.0-biel
	else:
		catch_held = 0.0
	var cannon := 0.0
	var pancake := 0.0
	var broken := 0.0
	if sit:
		var depth := clampf((float(state.knee)-SPIN_SIT_KNEE)/(1.0-SPIN_SIT_KNEE),0,1)
		var compact := 1.0-smoothstep(.15,.5,open)
		cannon = compact*smoothstep(.35,.75,depth)
		pancake = compact-cannon
		broken = smoothstep(.55,.9,open)
	var cross := 0.0
	var tano := 0.0
	var rippon := 0.0
	if air:
		# The jump's inertia settles where the carriage holds it; a pull-in under way is not a pose.
		var inertia := float(state.jump.inertia)
		var tick := int(state.get("tick",0))
		# Frames can repeat a tick; the reading only moves on with the sim's clock.
		if air_tick_last<0:
			air_settled = 0.0
		elif tick>air_tick_last:
			var moving := absf(inertia-air_inertia_last)/(float(tick-air_tick_last)/120.0)
			air_settled = 1.0 if moving<AIR_SETTLED else 0.0
		if tick!=air_tick_last:
			air_inertia_last = inertia
			air_tick_last = tick
		var open_j := clampf((inertia-INERTIA_TUCKED)/(INERTIA_OPEN-INERTIA_TUCKED),0,1)
		var overhead := air_settled*smoothstep(.06,.2,open_j)*(0.0 if coming_down else 1.0)
		# game/armfocus.ts styles: Function 0 tucks, Shared 0.5 a Tano, Expression 1 a Rippon.
		tano = overhead*smoothstep(.25,.45,expression)
		rippon = tano*smoothstep(.85,1.0,expression)
		tano -= rippon
		cross = 0.0 if coming_down else 1.0
	else:
		air_tick_last = -1
	var blend := 1.0-exp(-SHAPE_RATE*dt)
	layback_w = lerpf(layback_w,lay,blend)
	catch_w = lerpf(catch_w,catching,blend)
	biellmann_w = lerpf(biellmann_w,biel,blend)
	cannonball_w = lerpf(cannonball_w,cannon,blend)
	pancake_w = lerpf(pancake_w,pancake,blend)
	broken_w = lerpf(broken_w,broken,blend)
	var blend_air := 1.0-exp(-SHAPE_RATE*2.0*dt)
	cross_w = lerpf(cross_w,cross,blend_air)
	tano_w = lerpf(tano_w,tano,blend_air)
	rippon_w = lerpf(rippon_w,rippon,blend_air)

# Analytical critically-damped 2nd-order spring: smooth C1 flow with zero overshoot.
func spring_step(pos: Vector3, vel: Vector3, target: Vector3, omega: float, dt: float) -> Array:
	var w := maxf(omega,0.1)
	var e := exp(-w*dt)
	var d := pos-target
	var temp := (vel+d*w)*dt
	var next_vel := (vel-temp*w)*e
	var next_pos := target+(d+temp)*e
	return [next_pos,next_vel]

func checkout_progress() -> float:
	return 1.0-landing_exit_left/LANDING_EXIT

func checkout_amount() -> float:
	if landing_exit_left <= 0.0: return 0.0
	var at := checkout_progress()
	return smoothstep(0.0,.14,at)*(1.0-smoothstep(.68,1.0,at))*(landing_hold if landing_profiles else 1.0)

## How much of the landing's own response (scripts/landing_profile.gd) is showing, 0..1.
func landing_amount() -> float:
	if not landing_profiles: return 0.0
	return LandingProfile.envelope(landing_kind,landing_age)*landing_hold

func follow_landing(dt: float, air: bool, spinning: bool) -> void:
	var landed_v = state.get("landed")
	if landed_v is Dictionary and not air:
		var tick := int(landed_v.get("tick",-1))
		if tick >= 0 and tick != checkout_landed_tick:
			checkout_landed_tick = tick
			landing_kind = LandingProfile.classify(landed_v,bool(state.fallen))
			landing_short = float(landed_v.get("shortBy",0.0))
			landing_sign = 1.0 if float(landed_v.get("direction",1.0)) >= 0.0 else -1.0
			landing_foot = int(state.supportFoot)
			landing_age = 0.0
			landing_hold = 1.0
			if not bool(state.fallen) and not bool(landed_v.get("fall",false)) and not bool(landed_v.get("stepOut",false)):
				var revs := int(landed_v.get("revolutions",0))
				var qual := clampf(float(landed_v.get("landingQuality",0.7)),.35,1.0)
				var two_foot := bool(landed_v.get("twoFoot",false))
				landing_foot = int(state.supportFoot)
				var jdir := float(landed_v.get("direction",1.0))
				landing_sign = 1.0 if jdir >= 0.0 else -1.0
				landing_exit_power = clampf((.55+.15*float(mini(revs,3)))*qual*(.55 if two_foot else 1.0),.40,1.0)
				landing_exit_left = LANDING_EXIT
	# Another move cutting in (a jump, a spin, a low position, a fall) fades the landing out over
	# LANDING_CUT rather than snapping it off.
	if air or spinning or bool(state.fallen) or pose_low:
		if landing_profiles:
			landing_hold = maxf(0.0,landing_hold-dt/LANDING_CUT)
			if landing_hold <= 0.0:
				landing_exit_left = 0.0
				landing_age = 99.0
		else:
			landing_exit_left = 0.0
	landing_exit_left = maxf(0.0,landing_exit_left-dt)
	landing_age += dt

func start_blink() -> void:
	if blink_age < 0.0 and since_blink >= BLINK_REST:
		blink_age = 0.0
		since_blink = 0.0
		blinks += 1
		blink_wait = face_rng.randf_range(2.2,6.0)

# 0 open, 1 shut: quick to close, slower to open.
func blink_amount() -> float:
	if blink_age < 0.0: return 0.0
	if blink_age < BLINK_CLOSE: return smoothstep(0.0,BLINK_CLOSE,blink_age)
	if blink_age < BLINK_CLOSE+BLINK_HOLD: return 1.0
	return 1.0-smoothstep(BLINK_CLOSE+BLINK_HOLD,BLINK_CLOSE+BLINK_HOLD+BLINK_OPEN,blink_age)

func update_face(dt: float, looking: float, eyes_down: float, air: bool) -> void:
	if eye_material == null and lid_shape < 0: return
	fixation_left -= dt
	if fixation_left <= 0.0:
		eye_fixation = Vector2(face_rng.randf_range(-.07,.07),face_rng.randf_range(-.035,.035))
		fixation_left = face_rng.randf_range(.7,2.6)
	var lead := Vector2(looking-head_turn,(head_down-eyes_down)*EYE_DROP_PER_HEAD)
	eye_lead_peak = maxf(eye_lead_peak,absf(lead.x))
	var target := lead+eye_fixation
	target = Vector2(clampf(target.x,-EYE_TURN_MAX,EYE_TURN_MAX),clampf(target.y,-EYE_DROP_MAX,EYE_DROP_MAX))
	if eye_gaze.distance_to(target) > SACCADE_BLINK: start_blink()
	eye_gaze = eye_gaze.move_toward(target,EYE_SPEED*dt)
	# Touching down after a jump brings a reflex blink; otherwise they come every few seconds.
	if face_was_airborne and not air: start_blink()
	face_was_airborne = air
	since_blink += dt
	blink_wait -= dt
	if blink_wait <= 0.0: start_blink()
	if blink_age >= 0.0:
		blink_age += dt
		if blink_age > BLINK_CLOSE+BLINK_HOLD+BLINK_OPEN: blink_age = -1.0
	# The upper lid follows the eye down, resting lower the further down she looks.
	var lid_rest := clampf(.05-eye_gaze.y*.9+head_down*.15,0.0,.4)
	pose_face(eye_gaze,maxf(lid_rest,blink_amount()))

func pose_face(gaze: Vector2, lid: float) -> void:
	if eye_material:
		var slide := Vector2(-sin(gaze.x),sin(gaze.y))*EYE_DOME*IRIS_UV_PER_M
		eye_material.set_shader_parameter("gaze",slide)
	if lid_shape >= 0:
		lid_mesh.set_blend_shape_value(lid_shape,lid)

func _process(dt: float) -> void:
	# game/motion/track.ts: a baked clip and no sim state under it (the podium): the clip is the whole body.
	if state.is_empty() and skeleton != null and not track.is_empty():
		track_t += dt
		var poses: Array = track.poses
		var i := int(track_t*float(track.fps))
		motion_pose = poses[i % poses.size()] if bool(track.loop) else poses[mini(i,poses.size()-1)]
		motion = {"layer":"full"}
		motion_layer = "full"
		apply_motion(dt)
		pose_shoulders(dt)
		return
	if state.is_empty() or skeleton == null:
		return
	var motion := clampf(Vector2(state.vel.x,state.vel.y).length()*.12+absf(float(state.yawRate))*.08,0,1)
	for cloth in cloth_materials:
		cloth.set_shader_parameter("motion",motion if effects_active else .08)
	var air := int(state.jump.phase) == 2
	# Which takeoff the load is becoming (presentation only): its signature eases in through the
	# load and lets go through the first of the flight. The last call is kept while it fades.
	if air:
		takeoff_habit = TakeoffProfile.sense_of(state,takeoff_habit)
	var takeoff_now := TakeoffProfile.candidate(state,takeoff_habit) if takeoff_profiles else TakeoffProfile.NONE
	if takeoff_now != TakeoffProfile.NONE and not TakeoffProfile.may_become(takeoff_kind,takeoff_now):
		takeoff_now = takeoff_kind
	if takeoff_now != TakeoffProfile.NONE:
		takeoff_kind = takeoff_now
		takeoff_p = TakeoffProfile.progress(state)
		takeoff_sense = takeoff_habit
	takeoff_w = lerpf(takeoff_w,1.0 if takeoff_now != TakeoffProfile.NONE else 0.0,1.0-exp(-(16.0 if takeoff_now != TakeoffProfile.NONE else 9.0)*dt))
	if takeoff_w<.001:
		takeoff_w = 0.0
		takeoff_kind = TakeoffProfile.NONE
	# The last moment of a flight opens up for the ice: arms, free leg, landing foot.
	var coming_down := air and float(state.jump.vz)<0 and float(state.jump.z)<-float(state.jump.vz)*.14
	# Frames arrive unevenly from the bridge. Carry the body on the sim's own
	# velocity between them and only ease out what that leaves, so it does not
	# trail its blades by speed/rate the way a bare low-pass does.
	var velocity := SimSpace.direction(state.vel.x,state.vel.y)
	var rise := float(state.jump.vz) if air else 0.0
	var truth := SimSpace.point(state.pos.x,state.pos.y,maxf(0,float(state.jump.z)+rise*frame_age)+lift_height)+velocity*frame_age
	var position_was := position
	var facing_was := rotation.y
	var fresh := not initialized
	position = (position+(velocity+Vector3.UP*rise)*dt).lerp(truth,1.0-exp(-18*dt)) if initialized else truth
	initialized = true
	contact_shadow.visible = not ghost_mode
	contact_shadow.position.y = .022-position.y
	contact_shadow.scale = Vector3.ONE*(1+position.y*.3)
	contact_shadow.transparency = clampf(position.y*.25,0,.8)
	var heading := SimSpace.yaw(state.heading.x,state.heading.y)
	if air:
		heading += float(state.jump.rotation)
	var yaw_rate := float(state.yawRate)
	rotation.y = lerp_angle(rotation.y+yaw_rate*dt,heading+yaw_rate*frame_age,1.0-exp(-24*dt))
	# No frame for that long: the ice is held (a pause, photo mode).
	var ice_held := frame_age>=.05
	frame_age = minf(frame_age+dt,.05)
	# The blades in the body's own frame, measured from the centre of mass
	# (s.pos): wherever the eased body has got to, they stay on their tracings.
	var to_body := Basis(Vector3.UP,-rotation.y)
	# What this frame really moves and turns her, which the easing above makes a little more or less than the sim's own.
	# A stroke's blade is steered by this, or it would slip by the difference.
	var drawn_velocity := velocity
	var drawn_turn := yaw_rate
	if dt>0.0 and not fresh:
		var moved := Vector3(position.x-position_was.x,0,position.z-position_was.z)/dt
		if moved.distance_to(velocity)<2.0: drawn_velocity = moved
		drawn_turn = clampf(wrapf(rotation.y-facing_was,-PI,PI)/dt,yaw_rate-1.0,yaw_rate+1.0)
	var contacts: Array[Vector3] = []
	var base := Vector3.ZERO
	var support := 0.0
	for blade in state.blade:
		var offset: Vector3 = to_body*SimSpace.direction(float(blade.contact.x)-float(state.pos.x),float(blade.contact.y)-float(state.pos.y))
		contacts.append(offset)
		if support_signal.is_empty() and bool(blade.inContact):
			base += offset*float(blade.weight)
			support += float(blade.weight)
	# The support signal's pressure and shares, the one reading Unreal poses from too.
	if not support_signal.is_empty():
		support = float(support_signal.share[0])+float(support_signal.share[1])
		base = to_body*SimSpace.direction(float(support_signal.cop.x)-float(state.pos.x),float(support_signal.cop.y)-float(state.pos.y))*support
	var grounded := support>0 and not air and not bool(state.fallen)
	track_fall(dt,to_body)
	var fall_roll := smoothstep(FALL_ROLL_FROM,FALL_ROLL_TO,fall_clock)
	var spinning := int(state.move) == 3
	var camel := (spinning and int(state.spin.position)==2) or int(state.move)==5
	var sit := spinning and int(state.spin.position)==1
	var upright_spin := spinning and int(state.spin.position)==0
	follow_spin(dt,upright_spin,air)
	var finish := exit_amount()
	follow_landing(dt,air,spinning)
	var checkout := checkout_amount()
	var landing_w := landing_amount()
	follow_shapes(dt,upright_spin,sit,air,coming_down)
	# The body hangs along the solver's own pendulum, contact to centre of mass,
	# which already holds its lean and its fore-aft pitch.
	var com := Vector3(0,float(state.comZ),0)
	var body_axis := (com-base/support).normalized() if grounded else Vector3.UP
	# Forward stroking (scripts/stride.gd): only on her feet and going forward, with no jump, spin, shape, finish or
	# clip about. Its body stands on the solver's lean itself; the pressure above steps from foot to foot in a push.
	var her_velocity: Vector3 = to_body*velocity
	var raised = state.get("freeRaise")
	# Getting up from a fall, the strokes run on under the clip, so her legs are already in step when it lets go.
	var busy := int(state.move)!=0 or int(state.jump.phase)!=0 or pose_low or takeoff_w>.02 or landing_w>.02 or finish>0.0 or checkout>.02 or (raised!=null and float(raised)>.02) or (motion_weight>.01 and motion_layer in ["full","body"] and not getting_up)
	# Going forward is going the way she faces: thrown sideways, as off the boards, she does not stroke.
	var forward := her_velocity.z<.2 and absf(her_velocity.x)<.4-her_velocity.z*.8
	# Held, the stroke is held too: its clock is the solver's, and a leg that went on pushing without it never stopped.
	if not ice_held: stride.follow(dt,state,maxf(0.0,frame_age-dt),beat,kept,grounded and not busy and forward,contacts,her_velocity,to_body*drawn_velocity,drawn_turn)
	var stroke_w := smoothstep(0.0,1.0,stride.weight)
	hips_turn = stride.hips_turn*stroke_w
	if stroke_w>0.0: body_axis = body_axis.lerp(stride.axis,stroke_w).normalized()
	# Standing, before the first stroke or after the last, her arms hang as easily as they do in one.
	waiting = move_toward(waiting,1.0 if grounded and not busy and her_velocity.length()<STANDING else 0.0,dt/.35)
	var waiting_w := smoothstep(0.0,1.0,waiting)
	var easy_arms := maxf(stroke_w,waiting_w)
	var knee := float(state.knee)
	var settled_hip := com-body_axis*com_above_hip+Vector3(0,0,knee*.035)
	# Figure-skating carriage: bend from the knees and hip crease while lifting the sternum,
	# keeping lateral lean (X/Y) identical to the solver's pendulum.
	var chest_lift := .065+checkout*.055*landing_exit_power+finish*.045*spin_exit_power-knee*.04+landing_w*LandingProfile.chest(landing_kind,landing_age)
	var settled_spine := settled_hip+(body_axis+Vector3(0,0,-knee*.24)).normalized()*hips_length
	var settled_neck := settled_spine+(body_axis+Vector3(0,0,chest_lift)).normalized()*spine_length
	var settled_head := settled_neck+Vector3(0,.12,0)
	var hip := settled_hip
	var spine := settled_spine
	var neck := settled_neck
	var head := settled_head
	if camel:
		spine = hip+Vector3(body_axis.x*.08,.08,-.15)
		neck = spine+Vector3(body_axis.x*.05,.10,-.31)
		head = neck+Vector3(0,.1,-.07)
	elif sit:
		hip.y = .50
		spine = hip+Vector3(0,.13,-.12)
		neck = spine+Vector3(0,.29,-.13)
		head = neck+Vector3(0,.12,0)
	# The named shapes (follow_shapes) over the basic positions.
	if layback_w>.001:
		# Layback: hips forward over the blade, the back arched, the head dropped back.
		# Holding the blade (haircutter), the arch goes deeper toward it.
		var held := clampf(catch_w/maxf(layback_w,.001),0,1)
		# The pelvis stays near upright (the skirt hangs from it); the arch is in the back above it.
		var l_hip := settled_hip+Vector3(0,-.02,-.04)
		var l_spine := l_hip+Vector3(0,1,.10).normalized()*hips_length
		var l_neck := l_spine+Vector3(0,.50-.12*held,.86+.08*held).normalized()*spine_length
		var l_head := l_neck+Vector3(0,-.12,.20)
		hip = hip.lerp(l_hip,layback_w)
		spine = spine.lerp(l_spine,layback_w)
		neck = neck.lerp(l_neck,layback_w)
		head = head.lerp(l_head,layback_w)
	if biellmann_w>.001:
		# Biellmann: tall over the blade, the chest open and the back a little arched under the raised leg.
		var b_hip := settled_hip+Vector3(0,0,-.03)
		var b_spine := b_hip+Vector3(0,1,-.06).normalized()*hips_length
		var b_neck := b_spine+Vector3(0,1,.18).normalized()*spine_length
		hip = hip.lerp(b_hip,biellmann_w)
		spine = spine.lerp(b_spine,biellmann_w)
		neck = neck.lerp(b_neck,biellmann_w)
		head = head.lerp(b_neck+Vector3(0,.10,-.04),biellmann_w)
	if sit and cannonball_w+pancake_w+broken_w>.001:
		# Cannonball: folded down onto the thighs. Pancake: taller, the free ankle across the skating knee.
		# Broken leg: as tall as a sit, the free leg folded out to the side.
		for shape in [[cannonball_w,.45,Vector3(0,.10,-.15),Vector3(0,.12,-.29),Vector3(0,.08,-.08)],
				[pancake_w,.52,Vector3(0,.15,-.07),Vector3(0,.31,-.06),Vector3(0,.12,0)],
				[broken_w,.50,Vector3(0,.14,-.09),Vector3(0,.30,-.09),Vector3(0,.12,0)]]:
			var w: float = shape[0]
			if w<=.001: continue
			var s_hip := Vector3(hip.x,shape[1],hip.z)
			var s_spine: Vector3 = s_hip+shape[2]
			var s_neck: Vector3 = s_spine+shape[3]
			hip = hip.lerp(s_hip,w)
			spine = spine.lerp(s_spine,w)
			neck = neck.lerp(s_neck,w)
			head = head.lerp(s_neck+shape[4],w)
	if pose_low:
		# The closing pose (2026-11-12, the owner: the old sunk, tipped-back crouch was "off putting"):
		# a finish, not a sit. Up out of the sim's deep cantilever knee to a soft one, the trunk tall
		# with the chest lifted a little, the chin up. Presentation only: the sim's state is untouched.
		hip.y += .07
		spine = hip+Vector3(0,1,.10).normalized()*hips_length
		neck = spine+Vector3(0,1,.06).normalized()*spine_length
		head = neck+Vector3(0,.12,-.015)
	if bool(state.fallen):
		# Down and out onto the hip with the trunk still up, then over onto the forearm.
		hip = Vector3(fall_side*.16,.13-.02*sin(PI*clampf((fall_clock-FALL_HIT)/.2,0,1)),.02)
		spine = hip+Vector3(-fall_side*.03,.20,-.04).lerp(Vector3(fall_side*.16,.14,.03),fall_roll)
		neck = spine+Vector3(-fall_side*.02,.36,-.02).lerp(Vector3(fall_side*.30,.22,.05),fall_roll)
		head = neck+Vector3(-fall_side*.02,.10,-.03)
	# Authored poses ease in as offsets, so a settled skater is the sim exactly.
	var ease_pose := 1.0-exp(-POSE_RATE*dt)
	trunk_offsets[0] = trunk_offsets[0].lerp(hip-settled_hip,ease_pose)
	trunk_offsets[1] = trunk_offsets[1].lerp(spine-settled_spine,ease_pose)
	trunk_offsets[2] = trunk_offsets[2].lerp(neck-settled_neck,ease_pose)
	trunk_offsets[3] = trunk_offsets[3].lerp(head-settled_head,ease_pose)
	hip = settled_hip+trunk_offsets[0]
	spine = settled_spine+trunk_offsets[1]
	neck = settled_neck+trunk_offsets[2]
	head = settled_head+trunk_offsets[3]
	# The trunk's bones keep their lengths through every authored shape.
	spine = hip+(spine-hip).normalized()*hips_length
	neck = spine+(neck-spine).normalized()*spine_length
	# Stroking: over the foot she glides on, down into her knees, forward from the hips with the chest open.
	var trunk_tilt := Basis(Quaternion(Vector3.UP,body_axis))
	if stroke_w>0.0:
		var low_back := (spine-hip).normalized().rotated(Vector3.RIGHT,-stride.fold*stroke_w)
		var high_back := (neck-spine).normalized().rotated(Vector3.RIGHT,-stride.hollow*stroke_w)
		var aside := Vector3(stride.chest_x*stroke_w/(hips_length+spine_length),0,0)
		var head_from_neck := head-neck
		hip += stride.hips*stroke_w
		spine = hip+(low_back+aside).normalized()*hips_length
		neck = spine+(high_back+aside).normalized()*spine_length
		head = neck+head_from_neck
	# The hips go inside the curve, carrying the trunk, as far as the edge asks past the ankle.
	follow_edge(dt,stroke_w,grounded and not spinning and not camel and int(state.move)==0 and not bool(state.fallen),waiting_w)
	var inside := Vector3(-sin(hips_inside)*hip.y,-(1.0-cos(hips_inside))*hip.y*.5,0)
	hip += inside
	spine += inside
	neck += inside
	head += inside
	aim_bone("Hips",hip,spine)
	var ease_arm := 1.0-exp(-ARM_RATE*dt)
	var ease_foot := 1.0-exp(-FOOT_RATE*dt)
	var ease_prep := 1.0-exp(-PREP_RATE*dt)
	# A skater's shoulders lead into a curve, and the eyes go where the ice is
	# going: over the shoulder when travelling backward. Neither is in the sim;
	# both are presentation only, on top of the sim's own twist.
	# How hard the arms are working, from what the sim is asking of the body: the turn,
	# the push, the balance, the momentum they are carrying into a jump.
	var yaw_rate_now := float(state.yawRate)
	var travel := Vector2(state.vel.x,state.vel.y)
	var speed_now := travel.length()
	var stroking := sin(clampf(float(state.strokeTime)*2.8,0,1)*PI)
	var carrying := float(state.get("armsL",0))
	var asked := maxf(maxf(absf(yaw_rate_now)/3.5,stroking*.8),maxf(absf(float(state.intAccel))*.25,absf(carrying)*.12))
	arm_energy = lerpf(arm_energy,clampf(asked+arm_style*.12,0,1),1.0-exp(-4.0*dt))
	breath_clock += dt*(1.35+speed_now*.09)*lerpf(SWAY_RATE_FUNCTION,SWAY_RATE_EXPRESSION,arm_style)
	var carve_signal := clampf(yaw_rate_now*.55+float(state.lean)*1.4,-1.0,1.0) if grounded and not spinning else 0.0
	edge_flow = lerpf(edge_flow,carve_signal,1.0-exp(-3.2*dt))
	# The hands have weight: a body that turns leaves them behind, and they swing back.
	var yaw_pull := clampf((yaw_rate_now-arm_last_yaw)/maxf(dt,.001),-60,60)
	arm_last_yaw = yaw_rate_now
	arm_lag_rate += (-ARM_LAG_STIFFNESS*(arm_lag-clampf(carrying*.04,-.5,.5))-ARM_LAG_DAMPING*arm_lag_rate-yaw_pull*.9)*dt
	arm_lag = clampf(arm_lag+arm_lag_rate*dt,-.6,.6)
	var curve := clampf(yaw_rate_now*.14,-.4,.4) if grounded else 0.0
	# Stroke counter-twist: crisp opposing drive going forward, checked quiet shoulders going backward.
	var push_twist := (1.0 if int(state.strokeFoot)==0 else -1.0)*stroking*lerpf(.11,.04,backing)
	# Stroking, her shoulders answer the legs instead (scripts/stride.gd).
	push_twist = lerpf(push_twist,stride.chest_turn,stroke_w)
	var trunk_swing := (push_twist+sin(breath_clock)*.025*arm_style) if grounded and not spinning else 0.0
	# The shoulders hold square across the line she is travelling on, whichever way the
	# hips have turned under them, forward or backward. Fades out by 90 degrees off the
	# line, where "square" could be either way round. The sim's own twist comes on top.
	var over_the_hips := 0.0
	if grounded and not spinning and speed_now>1.0:
		var facing_now := Vector2(state.heading.x,state.heading.y)
		var off_line := wrapf(atan2(facing_now.cross(travel),facing_now.dot(travel)),-PI/2,PI/2)
		over_the_hips = off_line*smoothstep(0.0,.5,PI/2-absf(off_line))
	var takeoff_turn := takeoff_w*TakeoffProfile.counter(takeoff_kind,takeoff_p,takeoff_sense)
	takeoff_turn += landing_w*LandingProfile.turn(landing_kind,landing_age,landing_short,landing_sign)
	upper_turn = lerpf(upper_turn,float(state.get("twist",0))+curve+trunk_swing+clampf(over_the_hips,-SHOULDER_HOLD,SHOULDER_HOLD)+takeoff_turn,ease_arm)
	# Forward, the eyes go where the ice is going. Travelling backward they follow the
	# blade's own line, down and along the tracing she has just cut.
	var facing := Vector2(state.heading.x,state.heading.y)
	var looking := 0.0
	var eyes_down := 0.0
	var skating_blade: Dictionary = state.blade[int(state.supportFoot)]
	if grounded and not spinning and float(skating_blade.longSpeed)<-.8:
		var along := Vector2(skating_blade.tangent.x,skating_blade.tangent.y)
		looking = clampf(atan2(facing.cross(along),facing.dot(along)),-1.25,1.25)-upper_turn
		eyes_down = 1.0
	elif speed_now>.8 and not air:
		looking = clampf(atan2(facing.cross(travel),facing.dot(travel)),-1.25,1.25)-upper_turn
	head_turn = lerpf(head_turn,looking,1.0-exp(-5.0*dt))
	head_down = lerpf(head_down,eyes_down,1.0-exp(-4.0*dt))
	var tilt_target := edge_flow*.024*arm_style*(1.0-head_down) if grounded and not spinning else 0.0
	head_tilt = lerpf(head_tilt,tilt_target,1.0-exp(-4.0*dt))
	var chin_lift := (.012*arm_style+.016*checkout*landing_exit_power)*(1.0-head_down) if grounded and not spinning else 0.0
	update_face(dt,looking,eyes_down,air)
	aim_bone("Spine",spine,neck)
	aim_bone("Head",neck,head+Vector3(0,.17,0)+Vector3(head_tilt,0,-GAZE_DOWN*head_down+chin_lift).rotated(Vector3.UP,head_turn+upper_turn))
	# The trunk leans with the edge; the shoulders stay nearer level than it does.
	var shoulder_tilt := Basis(Quaternion(Vector3.UP,body_axis.lerp(Vector3.UP,SHOULDERS_LEVEL).normalized()))
	backing = lerpf(backing,1.0 if grounded and not spinning and float(skating_blade.longSpeed)<-.8 else 0.0,1.0-exp(-5.0*dt))
	var speed_flow := smoothstep(1.0,5.2,speed_now)
	var edge_depth := clampf(absf(float(state.lean))*2.2,0.0,1.0)
	var glide_line := clampf(speed_flow*.65+edge_depth*.45,0.0,1.0)
	var extension := clampf(float(state.strokeTime)*2.5,0,1)
	var ext_reach := maxf(extension,glide_line*.85)
	var legs: Array[Vector3] = []
	# Where each blade is drawn, x and z, and how much of her it bears.
	var treads: Array[Vector3] = [Vector3.ZERO,Vector3.ZERO]
	for i in range(2):
		var suffix := "L" if i == 0 else "R"
		var side := -1.0 if i == 0 else 1.0
		var blade: Dictionary = state.blade[i]
		var share := float(support_signal.share[i]) if not support_signal.is_empty() else float(blade.weight)
		var carries := share>0.0 if not support_signal.is_empty() else bool(blade.inContact)
		var on_ice := carries and not air and not bool(state.fallen) and not (finish>.01 and i!=spin_foot)
		# The loaded hip rides higher than the unloaded one.
		var rides := lerpf((share-.5)*.05 if grounded else 0.0,(stride.share[i]-.5)*.024,stroke_w)
		var h := hip+trunk_tilt*Vector3(side*hip_half_width,rides,0).rotated(Vector3.UP,hips_turn)
		var under := bool(state.fallen) and side==fall_side
		if bool(state.fallen):
			h.y += -.035 if under else .05
		var free := Vector3(side*.04,.25,.04 if i == 0 else -.03)
		if not air or coming_down:
			# Trailing behind the skating foot and clear of it, lengthening smoothly with speed and edge depth:
			# a held edge, a back glide, a landing, the end of a spin. In a forward stroke the stride carries both legs
			# (stride.gd).
			free = Vector3(side*(.11+extension*.16+glide_line*.05),.21+ext_reach*.10,.38+ext_reach*.17)
			if grounded: free.x += base.x/support
			if camel: free = Vector3(side*.08,.94,.68)
			elif sit: free = Vector3(side*.1,.20,-.60)
			# Preparation (game/footprep.ts): drawn in beside the skating foot before it takes the
			# load, crossed in front on a crossover, held in through a turn. Presentation only;
			# the sim's own free-leg swing still turns it about the hip below.
			else:
				var prep_weight := 0.0
				if grounded and foot_prep.size()==2 and foot_prep[i] is Dictionary:
					var prep: Dictionary = foot_prep[i]
					prep_weight = clampf(float(prep.get("weight",0)),0,1)
					if prep_weight>0.0:
						var at: Vector3 = to_body*SimSpace.direction(float(prep.at.x),float(prep.at.y))
						var target := at+Vector3(0,float(prep.lift)+ankle_height,0)
						prep_feet[i] = target if prep_amount[i]<.001 else prep_feet[i].lerp(target,ease_prep)
				prep_amount[i] = lerpf(prep_amount[i],prep_weight,ease_prep)
				if prep_amount[i]>.001: free = free.lerp(prep_feet[i],prep_amount[i])
			free = h+(free-h).rotated(Vector3.UP,float(state.get("freeSwing",0)))
		# A jump's load carries its own free leg: the pick reaching back, the Salchow's swing, the Axel's knee.
		if takeoff_w>0.0 and not air and i != int(state.supportFoot):
			free = free.lerp(TakeoffProfile.free_foot(takeoff_kind,takeoff_p,side),takeoff_w)
		# A landing's own free foot: an under-rotation's swing round, a step-out's dab on the ice.
		if landing_w>0.0 and not air and i != landing_foot:
			var landing_free = LandingProfile.free_foot(landing_kind,landing_age,side,landing_sign,ankle_height)
			if landing_free != null:
				var landing_at: Vector3 = landing_free
				if grounded: landing_at.x += base.x/support
				free = free.lerp(landing_at,landing_w)
		if under:
			# The outer thigh on the ice, the knee out to that side and the foot trailing.
			free = Vector3(fall_side*.42,.08,.30)
		elif bool(state.fallen):
			# The other knee up and that foot flat ahead of her, ready to get up from.
			free = Vector3(-fall_side*.10,ankle_height,-.50)
		# Spinning, the free foot draws in to cross the skating knee as the arms do.
		if upright_spin:
			free = free.lerp(Vector3(-side*.02,.36,-.09),1.0-(arm_open[0]+arm_open[1])*.5)
		var shaping := (spinning or finish>0.0) and i!=spin_foot
		if shaping:
			var kept := 1.0-finish
			# Layback: hooked behind at hip height. Catch-foot: the blade lifted toward the head.
			# Biellmann: overhead behind it. Cannonball: straight ahead. Pancake: across the skating
			# knee. Broken leg: folded out to the side, the shin back.
			free = free.lerp(Vector3(side*.36,.76,.30),layback_w*kept)
			free = free.lerp(Vector3(side*.10,1.25,.36),catch_w*kept)
			free = free.lerp(Vector3(side*.03,1.60,.30),biellmann_w*kept)
			free = free.lerp(Vector3(side*.05,.24,-.66),cannonball_w)
			free = free.lerp(Vector3(-side*.06,.64,-.36),pancake_w)
			free = free.lerp(Vector3(side*.34,.30,.16),broken_w)
		if air and not coming_down and cross_w>.001:
			# Flight: the ankles cross, the free foot over in front of the landing one.
			var landing_leg := i==int(state.supportFoot)
			free = free.lerp(Vector3(side*.015,.22,.02) if landing_leg else Vector3(-side*.05,.26,-.05),cross_w)
		# Clean jump landing check-out: sweep the free leg long and proud behind the landing hip.
		if checkout>0.0 and i!=landing_foot and not on_ice:
			var check_line := Vector3(side*.14+(base.x/support if grounded else 0.0),.34+.11*landing_exit_power,.62)
			var check_sweep := -landing_sign*.22*(1.0-smoothstep(0.0,.45,checkout_progress()))
			free = free.lerp(h+(check_line-h).rotated(Vector3.UP,check_sweep),checkout)
		# The finish: the free leg sweeps round behind her and extends, trailing the spin.
		if finish>0.0 and i!=spin_foot:
			var long_line := Vector3(side*.12+(base.x/support if grounded else 0.0),.32+.16*spin_exit_power,.68)
			var sweep := -spin_sign*.9*(1.0-smoothstep(0.0,.35,exit_progress()))
			free = free.lerp(h+(long_line-h).rotated(Vector3.UP,sweep),finish)
		var foot_omega := 17.0 if (air or bool(state.fallen) or spinning) else 10.5
		# A caught landing's free foot moves as fast as the arms: the step-out's dab is a reflex.
		if landing_w>0.0 and landing_kind != LandingProfile.CLEAN: foot_omega = lerpf(foot_omega,19.0,landing_w)
		var foot_step: Array = spring_step(free_feet[i],free_vel[i],free,foot_omega,dt)
		free_feet[i] = foot_step[0]
		free_vel[i] = foot_step[1]
		# Coming down, the landing foot reaches for the ice ahead of the touchdown.
		var reaching := coming_down and i==int(state.supportFoot)
		var was_on_ice := blade_was_on_ice[i]
		blade_was_on_ice[i] = on_ice
		foot_on_ice[i] = lerpf(foot_on_ice[i],1.0 if on_ice or reaching else 0.0,ease_foot)
		if foot_on_ice[i]>.995: foot_on_ice[i] = 1.0
		# The blade's top leans toward perpLeft(tangent) by its tilt, and the
		# ankle stands on that line, so a deep edge rolls the whole boot over.
		var toe: Vector3 = to_body*SimSpace.direction(blade.tangent.x,blade.tangent.y)
		var blade_left := Vector3.UP.cross(toe).normalized()
		# Standing still a blade has no edge: what the solver says it has then is only noise.
		var tilt := float(blade.tilt)*lerpf(1.0,smoothstep(.02,.35,speed_now),waiting_w)
		var blade_up := Vector3.UP*cos(tilt)+blade_left*sin(tilt)
		# The solver moves a contact in one step when the support changes, two
		# feet to one. The boot carries that step away instead of teleporting.
		# Only for a blade already on the ice: a blade touching down from the air
		# lands at its new contact rather than sliding from its old unloaded one.
		if was_on_ice and last_contacts.size()==2 and contacts[i].distance_to(last_contacts[i])>.02:
			contact_slide[i] += last_contacts[i]-contacts[i]
		contact_slide[i] = contact_slide[i].lerp(Vector3.ZERO,ease_foot)
		var planted: Vector3 = contacts[i]+contact_slide[i]+blade_up*ankle_height
		var planting := smoothstep(0.0,1.0,foot_on_ice[i])
		var ankle: Vector3 = free_feet[i].lerp(planted,planting)
		# A free foot turns out from the hip and points down the line on both forward and backward glides.
		var turnout_fwd := lerpf(.82,1.15,maxf(checkout,maxf(finish,ext_reach*.7)))
		var pointed_fwd := Vector3(side*sin(turnout_fwd),-.44,-cos(turnout_fwd)).normalized()
		var pointed_back := Vector3(side*sin(FREE_TOE_TURNOUT),-.42,-cos(FREE_TOE_TURNOUT)).normalized()
		var loose_toe := pointed_fwd.lerp(pointed_back,backing).lerp(toe,planting).normalized()
		var loose_up := Vector3.UP.lerp(blade_up,planting)
		var skating_pole := Vector3(0,0,-1).lerp(toe,.5)
		var free_pole := Vector3(side*.42,.06,-.90).normalized()
		if camel: free_pole = Vector3(side*.35,-.35,-.85).normalized()
		elif sit: free_pole = Vector3(side*.18,.45,-.88).normalized()
		elif upright_spin: free_pole = Vector3(side*.22,0,-.97).normalized()
		if shaping:
			# Where each shape's free knee points.
			var kept := 1.0-finish
			free_pole = free_pole.lerp(Vector3(side*.8,-.3,.5).normalized(),layback_w*kept)
			free_pole = free_pole.lerp(Vector3(side*.5,-.7,.5).normalized(),catch_w*kept)
			free_pole = free_pole.lerp(Vector3(side*.2,0,1).normalized(),biellmann_w*kept)
			free_pole = free_pole.lerp(Vector3(side*.1,.95,-.3).normalized(),cannonball_w)
			free_pole = free_pole.lerp(Vector3(side*.95,.2,-.2).normalized(),pancake_w)
			free_pole = free_pole.lerp(Vector3(side*.45,.1,-.88).normalized(),broken_w).normalized()
		var pole := free_pole.lerp(skating_pole,planting)
		if under: pole = Vector3(fall_side,.1,-.6)
		elif bool(state.fallen): pole = Vector3(-fall_side*.1,1,-.4)
		# Stroking, both feet are the stride's: on its blade along the way it is going, or hanging from its own leg.
		var leg_w := smoothstep(0.0,1.0,stride.legs[i])
		stride.theirs[i] = ankle-Vector3.UP.lerp(blade_up,planting).normalized()*ankle_height-stride.stand
		stride.their_yaw[i] = atan2(-toe.x,-toe.z)
		stride.their_edge[i] = tilt
		stride.their_flat[i] = planting
		var down := 1.0
		var stroke_toe := Vector3.FORWARD.rotated(Vector3.UP,stride.yaw[i])
		var stroke_up := Vector3.UP
		trace_shift[i] = Vector3.ZERO
		if leg_w>0.0:
			down = stride.flat[i]
			var stroke_edge: float = stride.edge[i]+hips_inside*down
			stroke_up = Vector3.UP*cos(stroke_edge)+Vector3.UP.cross(stroke_toe)*sin(stroke_edge)
			var stroke_at: Vector3 = stride.stand+stride.at[i]
			ankle = ankle.lerp(stroke_at+Vector3.UP.lerp(stroke_up,down).normalized()*ankle_height,leg_w)
			# The knee over the toes of a foot with weight on it, or a little out from there while the legs are crossed;
			# turned out from the hip on the leg behind her.
			var stroke_pole := Vector3(side*lerpf(.20,.90,stride.turnout[i]),.10,-lerpf(.95,.42,stride.turnout[i])).lerp(Vector3.FORWARD.lerp(stroke_toe,.7)+Vector3(side*.20*stride.crossed(),0,0),down)
			pole = pole.lerp(stroke_pole,leg_w)
			trace_shift[i] = Basis(Vector3.UP,rotation.y)*(Vector3(stroke_at.x,0,stroke_at.z)-contacts[i])*leg_w
		var knee_at := plant_leg(suffix,h,ankle,pole)
		legs.append_array([h,knee_at,ankle])
		if planting<1.0 and natural_free_foot:
			# The free foot points from its own shin, turned off the skating blade when the two would
			# run parallel, and eases back onto its blade as it plants. Held spin shapes keep their own.
			var turned := pointed_fwd.lerp(pointed_back,backing).normalized()
			var other: Dictionary = state.blade[1-i]
			var other_skating := bool(other.inContact) and not air and not bool(state.fallen)
			var skating_toe: Vector3 = to_body*SimSpace.direction(float(other.tangent.x),float(other.tangent.y))
			var held := 1.0
			# A step-out's dab puts the blade down flat, as a plant does.
			var flat := maxf(planting,LandingProfile.touch(landing_kind,landing_age)*landing_w)
			if shaping:
				held = 1.0-clampf(maxf(maxf(layback_w,catch_w),maxf(biellmann_w,maxf(pancake_w,cannonball_w))),0.0,1.0)
			var natural := natural_point(turned,(ankle-knee_at).normalized(),skating_toe,lerpf(FREE_POINT_SOFT,FREE_POINT_FULL,ext_reach),1.0 if other_skating else 0.0,side)
			var free_toe: Vector3 = turned.lerp(natural[0],held).normalized()
			var free_up: Vector3 = Vector3.UP.lerp(natural[1],held).normalized()
			loose_toe = free_toe.lerp(toe,flat).normalized()
			loose_up = free_up.lerp(blade_up,flat).normalized()
		if leg_w>0.0:
			var turned_out := Vector3(side*lerpf(.15,.93,stride.turnout[i]),.04,-lerpf(.98,.36,stride.turnout[i])).normalized()
			# (Not turned out, it is pointed less, or its toe would be back past straight down.)
			var pointed := lerpf(FREE_POINT_SOFT,FREE_POINT_FULL,stride.reach_back)*lerpf(.5,1.0,stride.turnout[i])
			var hung := natural_point(turned_out,(ankle-knee_at).normalized(),Vector3.FORWARD,pointed,stride.turnout[i],side)
			# From one to the other by the shortest turn, at an even pace.
			var boot := Basis.looking_at(hung[0],hung[1]).get_rotation_quaternion().slerp(Basis.looking_at(stroke_toe,stroke_up).get_rotation_quaternion(),down)
			stroke_toe = boot*Vector3.FORWARD
			stroke_up = boot*Vector3.UP
			if stride.at[i].y>stride.ON_ICE:
				hung = clear_of_ice(stroke_toe,stroke_up,ankle.y,minf(BLADE_CLEAR,stride.at[i].y*.9))
				stroke_toe = hung[0]
				stroke_up = hung[1]
			# A blade on the ice takes the stride's line at once: it must go the way it points from the first frame.
			var turn_w := minf(1.0,leg_w*6.0) if stride.at[i].y<=stride.ON_ICE else leg_w
			loose_toe = loose_toe.lerp(stroke_toe,turn_w).normalized()
			loose_up = loose_up.lerp(stroke_up,leg_w).normalized()
			if leg_w<1.0 and not air:
				hung = clear_of_ice(loose_toe,loose_up,ankle.y,-.001)
				loose_toe = hung[0]
				loose_up = hung[1]
		if under:
			# The boot lies on its side, its top along the shin.
			loose_toe = Vector3(fall_side*.8,0,-.5).normalized()
			loose_up = (knee_at-ankle).normalized()
		elif bool(state.fallen):
			loose_toe = Vector3(-fall_side*.25,0,-1).normalized()
			loose_up = Vector3.UP
		aim_foot("Foot"+suffix,ankle,loose_toe,loose_up)
		var tread := ankle-loose_up.normalized()*ankle_height
		var bears := lerpf(clampf(share,0.0,1.0) if on_ice else 0.0,stride.share[i] if stride.at[i].y<=stride.ON_ICE else 0.0,leg_w)
		treads[i] = Vector3(tread.x,tread.z,bears)
		var slip_spray := float(blade.latSlipAccel)>.24 and absf(float(blade.longSpeed))>.9
		var carve_spray := not bool(state.fallen) and absf(float(state.get("lean",0.0)))>.26 and absf(float(blade.longSpeed))>2.4 and float(blade.normalLoad)>BODY_WEIGHT*.35
		# Pass 2 (#3435/#3437): blade-driven inside-edge shavings during active PUSH. Missing code defaults to 0xff (no edge).
		var push_inside := ((int(blade.get("code",255))>>3)&3)==1
		var push_w := bears*clampf(float(blade.normalLoad)/BODY_WEIGHT,0.0,1.0)*clampf(float(blade.latSlipAccel)/.24,0.0,1.0)
		var push_spray := stride.live and not stride.going_home and i==stride.foot and stride.doing[i]==stride.PUSH and stride.t>.05 and not air and not bool(state.fallen) and bool(blade.inContact) and push_inside and bears>0.0 and float(blade.normalLoad)>0.0 and push_w>0.0
		sprays[i].position = ankle-Vector3(0,.08,0)
		sprays[i].direction = Vector3(0,.28,1)
		sprays[i].spread = 30.0
		sprays[i].initial_velocity_min = .60
		sprays[i].initial_velocity_max = 2.15
		sprays[i].emitting = effects_active and on_ice and i!=stride.lifted() and (slip_spray or carve_spray or push_spray)
		# Harder the blade is loaded, harder it throws the frost plume; deep carves shave a crisp low fan.
		if slip_spray:
			sprays[i].spread = 34.0
			sprays[i].initial_velocity_max = 1.25+1.85*clampf(float(blade.normalLoad)/BODY_WEIGHT,0,1.5)
		elif carve_spray:
			sprays[i].spread = 20.0
			sprays[i].initial_velocity_max = .9+.9*clampf(absf(float(blade.longSpeed))/8.0,0,1.2)
		elif push_spray:
			sprays[i].position = Vector3(tread.x,.016,tread.z)
			sprays[i].direction = Vector3(side*.55,.14,.82).normalized()
			sprays[i].spread = 18.0
			sprays[i].initial_velocity_min = .60*push_w
			sprays[i].initial_velocity_max = 2.15*push_w
		spread_births(i,Vector3(tread.x,.016,tread.z),push_spray and not slip_spray and not carve_spray)
		var shoulder := neck+shoulder_tilt*Vector3(side*shoulder_rest.x,-shoulder_rest.y,0).rotated(Vector3.UP,upper_turn)
		var spread := .45 if not air else clampf(float(state.jump.inertia)/6,.12,.45)
		if spinning:
			spread = .15+clampf(float(state.spin.inertia)/6.0,0.0,1.0)*.34
		# Figure-skating port de bras: lifted off the ribs with rounded elbows and open
		# hands, staying gracefully below shoulder height rather than dropping to the hips.
		var elbow := Vector3(side*.22,-.17,-.04).lerp(Vector3(side*.26,-.11,-.02),arm_style)
		var hand := Vector3(side*.37,-.24,-.18).lerp(Vector3(side*.45,-.13,-.13),arm_style)
		# Asymmetric circle-checking carriage: curving into an edge floats the inside arm
		# forward along the tracing while the outside arm opens wide and back to check.
		var lead := clampf(float(state.yawRate)*.6,-1,1)
		var wide_elbow := Vector3(side*spread*.66,-.06,-.02+side*lead*.06)
		var wide_hand := Vector3(side*spread*1.14,-.02,-.10+side*lead*.18)
		var catching := clampf(absf(float(state.intAccel))*.05+absf(float(state.get("balanceError",0)))/.25,0,1)
		var out := 1.0 if upright_spin else maxf(finish,catching*.75)
		var carve_style := lerpf(.45,1.0,arm_style)*(1.0-out)*(1.0-checkout)
		var inside_edge := -side*edge_flow
		if inside_edge >= 0.0:
			elbow += Vector3(-side*.04,.03,-.09)*inside_edge*carve_style
			hand += Vector3(-side*.11,.055,-.20)*inside_edge*carve_style
		else:
			var outside_edge := -inside_edge
			elbow += Vector3(side*.03,-.015,.08)*outside_edge*carve_style
			hand += Vector3(side*.06,-.025,.17)*outside_edge*carve_style
		elbow = elbow.lerp(wide_elbow,out)
		hand = hand.lerp(wide_hand,out)
		# Clean jump landing check-out: skating-side arm checks wide and back, free-side
		# arm floats forward along the landing curve.
		if checkout>0.0:
			var check_side := side*landing_sign
			var check_elbow := Vector3(side*.29,-.05,.06) if check_side>0.0 else Vector3(side*.22,-.04,-.14)
			var check_hand := Vector3(side*.51,-.03,.14) if check_side>0.0 else Vector3(side*.33,-.01,-.34)
			var check_blend := checkout*lerpf(.65,1.0,landing_exit_power)
			elbow = elbow.lerp(check_elbow,check_blend)
			hand = hand.lerp(check_hand,check_blend)
		# An upright spin's arms follow the sim's own inertia: drawn in, they are
		# what is speeding her up, and they meet at the chest as it does.
		elbow = Vector3(side*.17,-.15,-.09).lerp(elbow,arm_open[i])
		hand = Vector3(side*.015,-.15,-.17).lerp(hand,arm_open[i])
		# Finishing, the arms rise and the leading one reaches forward along the spin.
		if finish>0.0:
			var leads := side*spin_sign
			hand += Vector3(side*.04,.10*spin_exit_power,-leads*.16)*finish
			elbow += Vector3(0,.05*spin_exit_power,-leads*.07)*finish
		if air and not coming_down:
			elbow = Vector3(side*.13,-.18,-.10)
			hand = Vector3(-side*.11,-.12,-.19)
		elif camel:
			elbow = Vector3(side*.23,.03,.08)
			hand = Vector3(side*.45,.01,.16)
		elif sit:
			elbow = Vector3(side*.10,-.05,-.24)
			hand = Vector3(side*.08,-.09,-.46)
		if spinning or finish>0.0:
			# A finish lets go of the shape at once: its own arm order (follow_spin) governs the exit.
			var kept := 1.0-finish
			# Layback: open and lifted with the arch.
			elbow = elbow.lerp(Vector3(side*.22,.10,.08),layback_w*kept)
			hand = hand.lerp(Vector3(side*.34,.30,.16),layback_w*kept)
			# Catch-foot: the free side's hand back to the hooked blade, the other arm curved overhead.
			if i!=spin_foot:
				elbow = elbow.lerp(Vector3(side*.16,.02,.20),catch_w*kept)
				hand = hand.lerp(Vector3(side*.08,0,.46),catch_w*kept)
			else:
				elbow = elbow.lerp(Vector3(side*.12,.26,.04),catch_w*kept)
				hand = hand.lerp(Vector3(side*.02,.48,.10),catch_w*kept)
			# Biellmann: both hands overhead at the blade behind the head.
			elbow = elbow.lerp(Vector3(side*.12,.26,.10),biellmann_w*kept)
			hand = hand.lerp(Vector3(side*.02,.50,.22),biellmann_w*kept)
			# Cannonball: hands down to the free shin. Pancake: open over the crossed leg. Broken leg: wide.
			elbow = elbow.lerp(Vector3(side*.08,-.14,-.22),cannonball_w)
			hand = hand.lerp(Vector3(side*.03,-.32,-.42),cannonball_w)
			elbow = elbow.lerp(Vector3(side*.22,-.02,-.16),pancake_w)
			hand = hand.lerp(Vector3(side*.40,.02,-.26),pancake_w)
			elbow = elbow.lerp(Vector3(side*.28,0,-.04),broken_w)
			hand = hand.lerp(Vector3(side*.52,.04,-.08),broken_w)
		if air and not coming_down and tano_w+rippon_w>.001:
			# Tano: the arm across from the landing leg goes overhead. Rippon: both.
			var up_arm := rippon_w+(tano_w if i!=int(state.supportFoot) else 0.0)
			elbow = elbow.lerp(Vector3(side*.10,.26,.02),up_arm)
			hand = hand.lerp(Vector3(side*.01,.50,0),up_arm)
		if pose_low:
			# Fourth en haut: one arm curved overhead, the other open to the side and a little forward.
			if side > 0:
				elbow = Vector3(side*.16,.24,-.05)
				hand = Vector3(side*.05,.50,-.09)
			else:
				elbow = Vector3(side*.26,-.04,-.06)
				hand = Vector3(side*.50,.02,-.14)
		if under:
			# Out and ready, then taking what is left of the fall on the forearm, after the hip.
			elbow = Vector3(fall_side*.22,-.10,.02).lerp(Vector3(fall_side*.20,-shoulder.y*.5,.12),fall_roll)
			hand = Vector3(fall_side*.40,-.20,.02).lerp(Vector3(fall_side*.16,.03-shoulder.y,.04),fall_roll)
		elif bool(state.fallen):
			# The other hand comes to the raised knee.
			elbow = Vector3(-fall_side*.12,-.16,-.12)
			hand = Vector3(-fall_side*.02,-.28,-.26)
		# Fluid port-de-bras phrasing: slow breathing float with elbow-to-hand ripple,
		# gentle push-and-bloom on strokes, and turn-inertia follow-through instead of jogger pumping.
		var free_to_swing := not (spinning or (air and not coming_down) or camel or sit or pose_low or bool(state.fallen))
		if free_to_swing:
			var settle := (1.0-finish)*(1.0-checkout*.7)
			var flow_size := lerpf(SWAY_FUNCTION,1.0,arm_style)*settle
			var breath_e := sin(breath_clock)
			var breath_h := sin(breath_clock-.75)
			var push_side := 1.0 if i == int(state.strokeFoot) else -1.0
			var stroke_bloom := stroking*settle*lerpf(.65,1.0,arm_style)
			var arm_lag_amount := arm_lag*lerpf(.45,.95,arm_style)*settle
			# Forward: grounded front-to-back opposing arm pump (no wide baby-bird side splay).
			# Reverse (backward): quiet forward-checked arms for C-cut balance.
			var fwd_e := Vector3(side*(.010*breath_e+.012*stroke_bloom),.018*breath_e+.018*stroke_bloom,push_side*.11*stroke_bloom)
			var rev_e := Vector3(side*(.014*breath_e+.018*stroke_bloom),.016*breath_e+.012*stroke_bloom,-.055+push_side*.025*stroke_bloom)
			elbow += fwd_e.lerp(rev_e,backing)*flow_size
			elbow = elbow.rotated(Vector3.UP,arm_lag_amount*.35)
			var hanging_forearm := hand-elbow
			var fwd_h := Vector3(side*(.014*breath_h+.014*stroke_bloom),.026*breath_h+.030*stroke_bloom,push_side*.17*stroke_bloom)
			var rev_h := Vector3(side*(.018*breath_h+.022*stroke_bloom),.022*breath_h+.018*stroke_bloom,-.085+push_side*.035*stroke_bloom)
			hanging_forearm += fwd_h.lerp(rev_h,backing)*flow_size
			hand = elbow+hanging_forearm.rotated(Vector3.UP,arm_lag_amount)
			# Stroking, they hang easy from the shoulders with soft elbows, low and a little ahead of her, and
			# sway against the legs. A save, a deep curve's check or a turn's follow-through still shows through.
			if easy_arms>0.0:
				var sway := side*stride.swing
				var easy_elbow := Vector3(side*(.126+.010*absf(sway)+.006*breath_e),-.196+.012*breath_e,.012-.092*sway)
				var easy_hand := Vector3(side*(.206-.040*sway+.010*breath_h),-.366+.056*maxf(sway,0.0)+.014*breath_h,-.112-.160*sway)
				if inside_edge>=0.0: easy_hand += Vector3(-side*.05,.02,-.08)*inside_edge
				else: easy_hand += Vector3(side*.07,.05,.05)*-inside_edge
				easy_elbow = easy_elbow.rotated(Vector3.UP,arm_lag_amount*.35)
				easy_hand = easy_elbow+(easy_hand-easy_elbow).rotated(Vector3.UP,arm_lag_amount)
				var easily := easy_arms*(1.0-out)
				elbow = elbow.lerp(easy_elbow,easily)
				hand = hand.lerp(easy_hand,easily)
		# Critically-damped springs with hierarchical wave lag (hands soften slightly behind elbows),
		# staying crisp on saves, air tucks, falls, and spin finishes so arm-open ordering stays exact.
		# A jump's load carries its own arms (scripts/takeoff_profile.gd); they ease into the air tuck after.
		if takeoff_w>0.0 and not bool(state.fallen):
			var takeoff_arm: Array = TakeoffProfile.arms(takeoff_kind,takeoff_p,side,takeoff_sense)
			elbow = elbow.lerp(takeoff_arm[0],takeoff_w)
			hand = hand.lerp(takeoff_arm[1],takeoff_w)
		if landing_w>0.0 and not bool(state.fallen):
			var landing_arm: Array = LandingProfile.arms(landing_kind,landing_age,side,landing_sign)
			if not landing_arm.is_empty():
				elbow = elbow.lerp(landing_arm[0],landing_w)
				hand = hand.lerp(landing_arm[1],landing_w)
		var elbow_omega := 18.0
		var hand_omega := 18.0
		if free_to_swing and finish<=0.0:
			if checkout>0.0:
				elbow_omega = 12.0
				hand_omega = 9.5
			else:
				elbow_omega = lerpf(ARM_RATE_FUNCTION,ARM_RATE_EXPRESSION,arm_style*(1.0-catching))
				hand_omega = elbow_omega*lerpf(.88,.76,arm_style*(1.0-catching))
				# In a stroke they come a tenth of a second after the shoulders, the hand after the elbow: any slower
				# and they would be swinging to the stroke before.
				elbow_omega = lerpf(elbow_omega,maxf(elbow_omega,16.0),stroke_w)
				hand_omega = lerpf(hand_omega,maxf(hand_omega,13.0),stroke_w)
		elif finish>0.0:
			elbow_omega = 16.0
			hand_omega = 16.0
		# A landing caught off balance (short, two-foot, step-out) throws the arms out at once;
		# the check-out's slow, shown arms come back as the catch fades.
		if landing_w>0.0 and landing_kind != LandingProfile.CLEAN:
			elbow_omega = lerpf(elbow_omega,21.0,landing_w)
			hand_omega = lerpf(hand_omega,19.0,landing_w)
		var e_step: Array = spring_step(arm_targets[i*2],arm_vel[i*2],elbow,elbow_omega,dt)
		arm_targets[i*2] = e_step[0]
		arm_vel[i*2] = e_step[1]
		var h_step: Array = spring_step(arm_targets[i*2+1],arm_vel[i*2+1],hand,hand_omega,dt)
		arm_targets[i*2+1] = h_step[0]
		arm_vel[i*2+1] = h_step[1]
		# The arms ride the shoulders round and over with the trunk.
		var carried := shoulder_tilt*Basis(Vector3.UP,upper_turn)
		var elbow_at := shoulder+(carried*arm_targets[i*2]).normalized()*upper_arm
		var hand_at := elbow_at+(shoulder+carried*arm_targets[i*2+1]-elbow_at).normalized()*forearm
		aim_bone("Arm"+suffix,shoulder,elbow_at)
		aim_bone("Forearm"+suffix,elbow_at,hand_at)
		# The wrist: the hand trails its forearm when moving and droops when not.
		var along := (hand_at-elbow_at).normalized()
		var hand_moved := (hand_at-hand_last[i])/maxf(dt,.001)
		hand_last[i] = hand_at
		var droop := lerpf(WRIST_DROOP_FUNCTION,WRIST_DROOP_EXPRESSION,arm_style)
		var bend := (Vector3.DOWN*droop-hand_moved*WRIST_DRAG*arm_style).limit_length(.7)
		hand_aim[i] = hand_aim[i].lerp((along+bend).normalized(),1.0-exp(-WRIST_RATE*dt)).normalized()
		aim_bone("Hand"+suffix,hand_at,hand_at+hand_aim[i]*.1)
	# Stroking, the shade on the ice goes with her weight, from foot to foot and out to the side of a curve. A
	# contact.gdshader that draws a shadow for each blade is told where they are, from the middle of it.
	var borne := treads[0].z+treads[1].z
	var shade := (treads[0]*treads[0].z+treads[1]*treads[1].z)/borne*stroke_w if borne>.01 else Vector3.ZERO
	contact_shadow.position.x = shade.x
	contact_shadow.position.z = shade.y
	for i in 2:
		(contact_shadow.material_override as ShaderMaterial).set_shader_parameter(["left_blade","right_blade"][i],treads[i]-Vector3(shade.x,shade.y,0))
	if sparkle_spray != null:
		var lifted_i := stride.lifted()
		var best_i := 0 if float(state.blade[0].normalLoad) >= float(state.blade[1].normalLoad) else 1
		if best_i == lifted_i:
			best_i = 1 - best_i
		var b_main: Dictionary = state.blade[best_i]
		var spd := absf(float(b_main.longSpeed))
		var hard_slip := float(b_main.latSlipAccel) > .45 and spd > 1.4
		var hard_carve := not bool(state.fallen) and absf(float(state.get("lean",0.0))) > .38 and spd > 4.2 and float(b_main.normalLoad) > BODY_WEIGHT * .55
		sparkle_spray.position = sprays[best_i].position + Vector3(0,.02,0)
		sparkle_spray.emitting = effects_active and not air and best_i != lifted_i and treads[best_i].z > 0.0 and bool(b_main.inContact) and (hard_slip or hard_carve)
		sparkle_spray.initial_velocity_max = clampf(1.5 + spd * .38 + float(b_main.latSlipAccel) * .65, 1.6, 4.4)
		sparkle_spray.spread = 34.0 if hard_slip else 16.0
	if breath_vapor != null:
		var wind_now := clampf(float(state.get("wind",1.0)),0.0,1.0)
		# She breathes on the sim's clock (120 ticks a second), not the computer's, so a replay
		# or a still at a given tick breathes the same way every run. One breath about every 4.3 s.
		var exhale := sin(float(state.get("tick",0)) / 120.0 * 1.45) > .35
		breath_vapor.position = neck + Vector3(0,.14,-.14)
		# The puffs stay where she breathed them. The faster she skates, the sooner they are gone, or
		# they would trail metres behind her and hang in front of the chase camera. They follow each
		# other closer then, so each is fainter.
		breath_vapor.lifetime = clampf(BREATH_REACH/maxf(velocity.length(),.01),.08,BREATH_LIFE)
		breath_vapor.color.a = sqrt(breath_vapor.lifetime/BREATH_LIFE)
		breath_vapor.emitting = effects_active and not ghost_mode and not air and not bool(state.fallen) and (wind_now < .92 or exhale)
	if hero_rim != null:
		hero_rim.visible = not ghost_mode
	last_contacts = contacts
	# Radial snow burst on jump touchdown or fall impact (cosmetic parity with browser game/effects.ts).
	var landed_now = state.get("landed")
	var burst_fired_this_tick := false
	if landed_now is Dictionary:
		var ltick := int(landed_now.get("tick",-1))
		if ltick >= 0 and ltick > last_landed_tick:
			last_landed_tick = ltick
			burst_fired_this_tick = true
			var landed_fall := bool(landed_now.get("fall",false))
			var support_idx := clampi(int(state.get("supportFoot",0)),0,1)
			var burst_at := Vector3(hip.x,.025,hip.z) if landed_fall else contacts[support_idx]
			var impact := .7+minf(1.3,sqrt(maxf(0.0,float(landed_now.get("height",0.0)))))
			trigger_ice_burst(burst_at,impact,landed_fall)
	var is_fallen_now := bool(state.get("fallen",false))
	if is_fallen_now and not was_fallen_burst and not burst_fired_this_tick:
		trigger_ice_burst(Vector3(hip.x,.025,hip.z),1.05,true)
	was_fallen_burst = is_fallen_now
	# A full-body clip moves the pelvis: the skirt hangs from where the clip puts it.
	var moved: Array = apply_motion(dt)
	pose_shoulders(dt)
	if not moved.is_empty():
		hip = moved[0]
		spine = moved[1]
	if not is_fallen_now: fall_top = hip.y
	swing_skirt(dt,hip,spine,legs)

func seg_dir(name: String, fallback: Vector3) -> Vector3:
	var segs: Dictionary = motion_pose.get("seg",{})
	if not segs.has(name):
		return fallback
	var v: Array = segs[name]
	return Vector3(float(v[0]),float(v[1]),float(v[2])).normalized()

# Where a bone's head is now, in this node's frame (after the sim-driven pose above).
func bone_head(name: String) -> Vector3:
	if not bone_ids.has(name):
		return Vector3.ZERO
	return to_local(skeleton.to_global(skeleton.get_bone_global_pose(bone_ids[name]).origin))

# A final, optional rig layer: follows whichever arm pose won (sim, body/full
# motion, or podium track). Older rigs have no clavicles and stay unchanged.
func pose_shoulders(dt: float) -> void:
	if not bone_ids.has("ClavicleL") or not bone_ids.has("ClavicleR"):
		return
	var up := (bone_head("Head")-bone_head("Spine")).normalized()
	var across := bone_head("ArmR")-bone_head("ArmL")
	across = (across-up*across.dot(up)).normalized()
	if up.length_squared() < .5 or across.length_squared() < .5:
		return
	var forward := up.cross(across).normalized()
	var spine_rest := skeleton.get_bone_global_rest(bone_ids["Spine"])
	var spine_pose := skeleton.get_bone_global_pose(bone_ids["Spine"])
	for suffix in ["L","R"]:
		var clavicle: String = "Clavicle"+suffix
		var shoulder := bone_head("Arm"+suffix)
		var elbow := bone_head("Forearm"+suffix)
		var hand := bone_head("Hand"+suffix)
		var upper := (elbow-shoulder).normalized()
		var reach := (hand-shoulder).normalized()
		var upper_chest := Vector3(upper.dot(across),upper.dot(up),upper.dot(forward))
		var reach_chest := Vector3(reach.dot(across),reach.dot(up),reach.dot(forward))
		var target := ShoulderPose.offset(upper_chest,reach_chest,1.0 if suffix == "R" else -1.0)
		var eased := ShoulderPose.settle(shoulder_carry.get(suffix,Vector2.ZERO),target,dt)
		shoulder_carry[suffix] = eased
		var rest := skeleton.get_bone_global_rest(bone_ids[clavicle])
		var arm_rest := skeleton.get_bone_global_rest(bone_ids["Arm"+suffix])
		var root_at := to_local(skeleton.to_global(spine_pose*(spine_rest.affine_inverse()*rest.origin)))
		var length := rest.origin.distance_to(arm_rest.origin)
		var wanted := shoulder+up*eased.x+forward*eased.y
		var new_shoulder := root_at+(wanted-root_at).normalized()*length
		var shift := new_shoulder-shoulder
		var hand_pose := skeleton.get_bone_global_pose(bone_ids["Hand"+suffix])
		var hand_dir := (global_basis.inverse()*skeleton.global_basis*hand_pose.basis.y).normalized()
		# Carry the existing arm as a chain: its lengths and wrist angle survive.
		aim_bone(clavicle,root_at,new_shoulder)
		aim_bone("Arm"+suffix,new_shoulder,elbow+shift)
		aim_bone("Forearm"+suffix,elbow+shift,hand+shift)
		aim_bone("Hand"+suffix,hand+shift,hand+shift+hand_dir*.1)

# A trick's pose is written for a skater in her socks: a boot and blade under the ankle would go through the ice.
# So a leg she stands on, its shin pointing down, folds at the knee until the ankle is a boot's height up.
# A shin lying along the ice (a knee slide's back leg, a Superman's two) is left where it lies.
func stand_on_ice(hip_at: Vector3, d1: Vector3, d2: Vector3) -> Array:
	var knee := hip_at+d1*thigh
	var ankle := knee+d2*shin
	if d2.y>-.3 or ankle.y>=ankle_height:
		return [d1,d2]
	ankle.y = ankle_height
	var reach := ankle-hip_at
	var far := clampf(reach.length(),absf(thigh-shin)+.01,thigh+shin-.001)
	var along := reach.normalized()
	var out := (knee-hip_at)-along*(knee-hip_at).dot(along)
	if out.length()<.001: # a straight leg: its knee gives the way she faces
		out = Vector3.FORWARD-along*Vector3.FORWARD.dot(along)
	var up_share := clampf((thigh*thigh+far*far-shin*shin)/(2*thigh*far),-1,1)
	var bent := hip_at+(along*up_share+out.normalized()*sqrt(1-up_share*up_share))*thigh
	return [(bent-hip_at).normalized(),(hip_at+along*far-bent).normalized()]

# game/motion: a pose is the pelvis and a direction per segment in this frame (x her right, y up,
# z behind her); joints are placed with this model's own lengths (measure_rig), each eased from
# where the sim's pose put it by motion_weight, and the bones aimed between them.
func apply_motion(dt: float) -> Array:
	# A trick's own key poses are quick (game/motion/showtricks.ts), so it says how fast to ease into it.
	if not motion.is_empty():
		trick_stands = motion.has("rate")
		# Up from a fall she hands over to the skating sooner: a push may already be on its way.
		getting_up = str(motion.get("clip","")).begins_with("recover.")
		motion_leaves = RISEN_RATE if getting_up else MOTION_RATE
	motion_weight = move_toward(motion_weight,0.0 if motion.is_empty() else 1.0,dt*float(motion.get("rate",motion_leaves)))
	if motion_weight <= 0.0 or motion_pose.is_empty():
		return []
	var w := smoothstep(0.0,1.0,motion_weight)
	# Her feet are on the ice as it lets go: this curve flattens out, so its last frame does not slide a blade.
	if getting_up: w = motion_weight*motion_weight*motion_weight*(motion_weight*(motion_weight*6.0-15.0)+10.0)
	var mix := func(bone: String, target: Vector3) -> Vector3: return bone_head(bone).lerp(target,w)
	# The joints ease by where they are. Feet, hands and head also have a way they point, eased from the sim's here.
	var pointed := {}
	for bone in ["FootL","FootR","HandL","HandR","Head"]:
		if bone_ids.has(bone): pointed[bone] = skeleton.get_bone_global_pose(bone_ids[bone]).basis
	var turn_end := func(bone: String) -> void:
		if w>=1.0 or not pointed.has(bone): return
		var pose := skeleton.get_bone_global_pose(bone_ids[bone])
		var eased := (pointed[bone] as Basis).get_rotation_quaternion().slerp(pose.basis.get_rotation_quaternion(),w)
		skeleton.set_bone_global_pose_override(bone_ids[bone],Transform3D(Basis(eased)*Basis.from_scale(pose.basis.get_scale()),pose.origin),1.0,true)
	var limb := func(upper: String, lower: String, end: String, from: Vector3, d1: Vector3, l1: float, d2: Vector3, l2: float) -> Array:
		var mid: Vector3 = mix.call(lower,from+d1*l1)
		var tip: Vector3 = mix.call(end,mid+d2*l2) if bone_ids.has(end) else from+d1*l1+d2*l2
		aim_bone(upper,from,mid)
		aim_bone(lower,mid,tip)
		return [mid,tip]
	if (motion_layer == "full" or motion_layer == "body") and motion_pose.has("pelvis"):
		# "body" (a spin's position, a spiral, an Ina Bauer): all but the arms, which are physics there
		# (their reach is the spin's inertia). They keep the sim's shape, carried round with the trunk.
		var body_only := motion_layer == "body"
		var sim_trunk := (bone_head("Head")-bone_head("Spine")).normalized()
		var sim_arms := {}
		if body_only:
			for s in ["L","R"]:
				sim_arms[s] = [(bone_head("Forearm"+s)-bone_head("Arm"+s)).normalized(),(bone_head("Hand"+s)-bone_head("Forearm"+s)).normalized()]
		var right_v: Array = motion_pose.get("pelvisRight",[1,0,0])
		var right := Vector3(float(right_v[0]),float(right_v[1]),float(right_v[2])).normalized()
		var pelvis: Vector3 = mix.call("Hips",Vector3(0,float(motion_pose.pelvis),0))
		# Every fall clip is written from standing. Out of a deep knee it starts where she is: a fall only goes down.
		if str(motion.get("clip","")).begins_with("fall."):
			fall_top = minf(fall_top,pelvis.y)
			pelvis.y = fall_top
		var trunk := seg_dir("trunk",Vector3.UP)
		var carry := Quaternion(sim_trunk,trunk) if body_only and sim_trunk.dot(trunk) > -.999 else Quaternion.IDENTITY
		var spine_at := pelvis+trunk*hips_length
		var neck := spine_at+trunk*spine_length
		# aim_bone lays a bone by the shortest turn from upright, which leaves her hips and chest facing wherever
		# that turn does. The pose says which way they face: square to the trunk, and rolled about it to match.
		var laid := Quaternion(Vector3.UP,trunk)*Vector3.RIGHT if trunk.y > -.999 else Vector3.RIGHT
		right -= trunk*right.dot(trunk)
		right = right.normalized() if motion_pose.has("pelvisRight") and right.length() > .3 else laid
		var roll := laid.signed_angle_to(right,trunk)*w
		var hips_was := hips_turn
		hips_turn = roll
		aim_bone("Hips",pelvis,spine_at)
		hips_turn = hips_was
		# game/motion twist: the shoulder line turned against the hips (positive: her right shoulder back).
		var twist := deg_to_rad(clampf(float(motion_pose.get("twist",0.0)),-60.0,60.0))*w
		var turned_was := upper_turn
		upper_turn = roll-twist
		aim_bone("Spine",spine_at,neck)
		upper_turn = turned_was
		var head_was := head_turn
		head_turn += roll
		aim_bone("Head",neck,neck+seg_dir("head",trunk)*.22)
		head_turn = head_was
		turn_end.call("Head")
		for side in [["L",-1.0],["R",1.0]]:
			var s: String = side[0]
			var hip_at: Vector3 = pelvis+right*hip_half_width*float(side[1])
			var bend := [seg_dir("thigh"+s,Vector3.DOWN),seg_dir("shin"+s,Vector3.DOWN)]
			if trick_stands: bend = stand_on_ice(hip_at,bend[0],bend[1])
			var leg: Array = limb.call("Thigh"+s,"Shin"+s,"Foot"+s,hip_at,bend[0],thigh,bend[1],shin)
			aim_bone("Foot"+s,leg[1],leg[1]+seg_dir("foot"+s,Vector3(0,-.34,-.94))*.2)
			turn_end.call("Foot"+s)
			var across := (right-trunk*right.dot(trunk)).normalized().rotated(trunk,-twist)
			var shoulder: Vector3 = neck-trunk*shoulder_rest.y+across*shoulder_rest.x*float(side[1])
			var upper_d: Vector3 = carry*sim_arms[s][0] if body_only else seg_dir("upperArm"+s,Vector3.DOWN)
			var fore_d: Vector3 = carry*sim_arms[s][1] if body_only else seg_dir("forearm"+s,Vector3.DOWN)
			var arm: Array = limb.call("Arm"+s,"Forearm"+s,"Hand"+s,shoulder,upper_d,upper_arm,fore_d,forearm)
			aim_bone("Hand"+s,arm[1],arm[1]+(arm[1]-arm[0]).normalized()*.1)
			turn_end.call("Hand"+s)
		return [pelvis,spine_at]
	else:
		# A layer over the skating: the shoulders stay where the sim's pose put them.
		var neck := bone_head("Head")
		if bone_ids.has("Head"):
			aim_bone("Head",neck,(neck+Vector3.UP*.22).lerp(neck+seg_dir("head",Vector3.UP)*.22,w))
		for s in ["L","R"]:
			var shoulder := bone_head("Arm"+s)
			var arm: Array = limb.call("Arm"+s,"Forearm"+s,"Hand"+s,shoulder,seg_dir("upperArm"+s,Vector3.DOWN),upper_arm,seg_dir("forearm"+s,Vector3.DOWN),forearm)
			aim_bone("Hand"+s,arm[1],arm[1]+(arm[1]-arm[0]).normalized()*.1)
			turn_end.call("Hand"+s)
	return []

## All the grains born in a frame start at one point, so a moving blade leaves a bead a frame. A push's start
## anywhere along what the blade crossed since the last one, and its shavings lie as a line of fine ice.
func spread_births(i: int, blade_at: Vector3, pushing: bool) -> void:
	var spray := sprays[i]
	var here := to_global(blade_at)
	var was = spray_was[i]
	spray_was[i] = here
	if not pushing:
		spray.emission_shape = CPUParticles3D.EMISSION_SHAPE_POINT
		return
	# Over half a metre in a frame is a reset or a stall, not skating.
	var back := to_local(was)-blade_at if was!=null and here.distance_to(was)<.5 else Vector3.ZERO
	var births := PackedVector3Array()
	for n in 24: births.append(back*(n/24.0))
	spray.emission_shape = CPUParticles3D.EMISSION_SHAPE_POINTS
	spray.emission_points = births
