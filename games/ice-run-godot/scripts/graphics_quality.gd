extends RefCounted
## Graphics levels for machines other than the one the game was tuned on. Presentation only: the solver
## runs in the bridge at 120 Hz whatever is chosen here.
##
## "ultra" is the project's own settings (project.godot, arena.gd), unchanged. "auto" picks by the kind of
## GPU, then watches real play and steps down one level when it runs slow. AUTHORED thresholds, not tuned
## on a range of cards yet: playtest reports carry the level and the frame times to tune them from.

const CHOICES := ["auto","ultra","high","medium","low"]
const NAMES := {"auto":"Auto","ultra":"Ultra","high":"High","medium":"Medium","low":"Low"}
const LEVELS := {
	"ultra": {"scale":1.0,"msaa":Viewport.MSAA_4X,"ssao":true,"ssil":true,"ssr":true,"fog":true,"shadow":4096,"filter":4,"mirror":1280,"mirror_msaa":Viewport.MSAA_2X},
	"high": {"scale":1.0,"msaa":Viewport.MSAA_2X,"ssao":true,"ssil":false,"ssr":true,"fog":true,"shadow":4096,"filter":3,"mirror":1280,"mirror_msaa":Viewport.MSAA_2X},
	"medium": {"scale":.8,"msaa":Viewport.MSAA_2X,"ssao":true,"ssil":false,"ssr":false,"fog":false,"shadow":2048,"filter":2,"mirror":800,"mirror_msaa":Viewport.MSAA_DISABLED},
	"low": {"scale":.6,"msaa":Viewport.MSAA_DISABLED,"ssao":false,"ssil":false,"ssr":false,"fog":false,"shadow":1024,"filter":1,"mirror":480,"mirror_msaa":Viewport.MSAA_DISABLED},
}
## Auto steps down when a window of play averages under SLOW_FPS. SETTLE lets shaders compile first.
const SLOW_FPS := 45.0
const WINDOW := 5.0
const SETTLE := 4.0

var choice := "auto"
var level := "high"
var settle := SETTLE
var seconds := 0.0
var frames := 0

static func detect() -> String:
	return "high" if RenderingServer.get_video_adapter_type() == RenderingDevice.DEVICE_TYPE_DISCRETE_GPU else "low"

## `remembered` is the level Auto had settled on last time, "" the first time.
func choose(next: String, remembered: String = "") -> void:
	choice = next if next in CHOICES else "auto"
	level = choice
	if choice == "auto":
		level = remembered if LEVELS.has(remembered) else detect()
	restart_window()

func restart_window() -> void:
	settle = SETTLE
	seconds = 0.0
	frames = 0

## One frame of play. True when Auto has just stepped down and the new level must be applied.
func watch(dt: float) -> bool:
	if choice != "auto" or level == "low":
		return false
	if settle > 0.0:
		settle -= dt
		return false
	seconds += dt
	frames += 1
	if seconds < WINDOW:
		return false
	var slow := frames/seconds < SLOW_FPS
	seconds = 0.0
	frames = 0
	if not slow:
		return false
	level = {"ultra":"high","high":"medium","medium":"low"}[level]
	settle = SETTLE
	return true

func apply(viewport: Viewport, arena: Node) -> void:
	var q: Dictionary = LEVELS[level]
	var scale: float = q.scale
	viewport.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if scale < 1.0 else Viewport.SCALING_3D_MODE_BILINEAR
	viewport.scaling_3d_scale = scale
	viewport.msaa_3d = q.msaa
	viewport.positional_shadow_atlas_size = q.shadow
	RenderingServer.directional_shadow_atlas_set_size(q.shadow,true)
	RenderingServer.directional_soft_shadow_filter_set_quality(q.filter)
	RenderingServer.positional_soft_shadow_filter_set_quality(q.filter)
	var env: Environment = arena.arena_environment
	env.ssao_enabled = q.ssao
	env.ssil_enabled = q.ssil
	env.ssr_enabled = q.ssr
	env.volumetric_fog_enabled = q.fog
	arena.set_mirror_quality(q.mirror,q.mirror_msaa)

func title() -> String:
	return "Auto (%s)" % NAMES[level] if choice == "auto" else str(NAMES[choice])
