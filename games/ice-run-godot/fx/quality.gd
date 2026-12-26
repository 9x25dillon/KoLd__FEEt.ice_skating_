extends Node
# How much picture this machine can afford: one tier of settings for each class of hardware, and a hand on
# the render scale that keeps the frame rate when one moment is heavier than the rest.
#
# DRIVEN BY the main script, which owns one of these as a child:
#   quality.load_from(config)
#   quality.apply(quality.tier_name if quality.saved else quality.detect(),get_viewport(),arena.arena_environment)
#   quality.count_view(arena.mirror_view)     a view with a render time of its own is part of the frame too
#   quality.start_run()                       when a programme begins
#   quality.watch(delta)                      every frame
# The video screen's answer goes to apply_settings(). Effects ask share("particles") when they are built and
# again on `changed`; the arena asks mirror_size() and mirror_due() for the ice's reflection.
#
# NOBODY CALLING IT CHANGES NOTHING. Until apply() runs every share is 1 and no setting is touched, and "pc"
# sets exactly what project.godot and the arena set today.
#
# AUTHORED: every number in quality_tiers.json but pc's, the dynamic resolution's timings below, and the
# list of graphics cards in tier_for().

signal changed(tier: String)

const FILE := "res://fx/quality_tiers.json"
const SECTION := "video"
## Today's look, and what an unknown name falls back to.
const STANDARD := "pc"

## The same table as quality_tiers.json, for a build that has lost the file. The file wins where they differ;
## what each entry means is written at the top of it.
const TIERS := {
	"handheld": {
		"title":"Handheld",
		"says":"Made for a small screen: 720 lines at 60 frames, paid for with a thin crowd, plain shadows and no light haze.",
		"lines":720,"scale":[.80,1.0],"upscaler":"fsr1","sharpness":.3,"msaa":2,"aa":"fxaa",
		"shadow_atlas":1024,"shadow_quadrants":[1,0,0,0],"shadow_limit":1,"shadow_directional":1024,"shadow_filter":"very_low",
		"ssao":"off","ssao_half":true,"ssil":"off","ssil_half":true,"ssr":"off","ssr_steps":0,"fog":[0,0],
		"glow":"bilinear","anisotropy":4,"lod":4.0,"particles":.45,"trail":.60,"crowd":.35,"mirror":[.30,2],"fps":60,"hold":true,
		"draw_calls":600,"primitives":800000,"dressing_draw_calls":80,"dressing_primitives":150000,
		"effects":{"spray_lights":false,"long_snow":false,"phone_lights":false,"breath_shadow":false,"skin_light":false},
	},
	"console": {
		"title":"Console",
		"says":"Holds 60 frames at up to 1080 lines: the picture softens for a moment when the rink is busy, so your timing never slips.",
		"lines":1080,"scale":[.75,1.0],"upscaler":"fsr1","sharpness":.4,"msaa":2,"aa":"fxaa",
		"shadow_atlas":2048,"shadow_quadrants":[1,4,0,0],"shadow_limit":4,"shadow_directional":2048,"shadow_filter":"low",
		"ssao":"low","ssao_half":true,"ssil":"off","ssil_half":true,"ssr":"half","ssr_steps":24,"fog":[64,48],
		"glow":"bilinear","anisotropy":8,"lod":2.0,"particles":.70,"trail":.80,"crowd":.60,"mirror":[.45,2],"fps":60,"hold":true,
		"draw_calls":900,"primitives":1400000,"dressing_draw_calls":120,"dressing_primitives":250000,
		"effects":{"spray_lights":false,"long_snow":false,"phone_lights":false,"breath_shadow":false,"skin_light":false},
	},
	"console_quality": {
		"title":"Console, best picture",
		"says":"Always the full 1080 lines, with softer shadows and a fuller crowd, at 30 frames: movement is less smooth and presses show a little later.",
		"lines":1080,"scale":[1.0,1.0],"upscaler":"bilinear","sharpness":.2,"msaa":4,"aa":"fxaa",
		"shadow_atlas":4096,"shadow_quadrants":[1,4,4,0],"shadow_limit":8,"shadow_directional":4096,"shadow_filter":"medium",
		"ssao":"medium","ssao_half":false,"ssil":"low","ssil_half":true,"ssr":"full","ssr_steps":48,"fog":[96,96],
		"glow":"bicubic","anisotropy":16,"lod":1.0,"particles":.90,"trail":1.0,"crowd":.85,"mirror":[.60,1],"fps":30,"hold":true,
		"draw_calls":1300,"primitives":2400000,"dressing_draw_calls":180,"dressing_primitives":450000,
		"effects":{"spray_lights":false,"long_snow":false,"phone_lights":false,"breath_shadow":false,"skin_light":false},
	},
	"pc": {
		"title":"PC",
		"says":"Your display's own resolution with the cleanest edges, softest shadows and full haze at 60 frames; it needs a strong graphics card.",
		"lines":0,"scale":[1.0,1.0],"upscaler":"bilinear","sharpness":.2,"msaa":4,"aa":"fxaa",
		"shadow_atlas":4096,"shadow_quadrants":[4,4,16,64],"shadow_limit":88,"shadow_directional":4096,"shadow_filter":"high",
		"ssao":"high","ssao_half":false,"ssil":"high","ssil_half":false,"ssr":"full","ssr_steps":0,"fog":[128,128],
		"glow":"bicubic","anisotropy":16,"lod":1.0,"particles":1.0,"trail":1.0,"crowd":1.0,"mirror":[.6667,1],"fps":60,"hold":false,
		"draw_calls":2500,"primitives":5000000,"dressing_draw_calls":320,"dressing_primitives":900000,
		"effects":{"spray_lights":false,"long_snow":false,"phone_lights":false,"breath_shadow":false,"skin_light":false},
	},
	"next": {
		"title":"Next generation",
		"says":"Draws 1440 to 2160 lines for a 4K screen with every extra switched on; anything but the newest hardware will drop frames.",
		"lines":2160,"scale":[.6667,1.0],"upscaler":"fsr2","sharpness":.2,"msaa":0,"aa":"off",
		"shadow_atlas":8192,"shadow_quadrants":[4,4,16,64],"shadow_limit":24,"shadow_directional":8192,"shadow_filter":"ultra",
		"ssao":"ultra","ssao_half":false,"ssil":"ultra","ssil_half":false,"ssr":"full","ssr_steps":128,"fog":[192,128],
		"glow":"bicubic","anisotropy":16,"lod":.5,"particles":1.0,"trail":1.0,"crowd":1.0,"mirror":[.75,1],"fps":60,"hold":false,
		"draw_calls":3000,"primitives":8000000,"dressing_draw_calls":400,"dressing_primitives":1500000,
		"effects":{"spray_lights":true,"long_snow":true,"phone_lights":true,"breath_shadow":true,"skin_light":true},
	},
}

# The table's words, as the engine names them.
const UPSCALERS := {
	"bilinear":Viewport.SCALING_3D_MODE_BILINEAR,"nearest":Viewport.SCALING_3D_MODE_NEAREST,
	"fsr1":Viewport.SCALING_3D_MODE_FSR,"fsr2":Viewport.SCALING_3D_MODE_FSR2,
	"metalfx_spatial":Viewport.SCALING_3D_MODE_METALFX_SPATIAL,"metalfx_temporal":Viewport.SCALING_3D_MODE_METALFX_TEMPORAL,
}
const MSAA_LEVELS := {0:Viewport.MSAA_DISABLED,2:Viewport.MSAA_2X,4:Viewport.MSAA_4X,8:Viewport.MSAA_8X}
const SCREEN_AA := {"off":Viewport.SCREEN_SPACE_AA_DISABLED,"fxaa":Viewport.SCREEN_SPACE_AA_FXAA,"smaa":Viewport.SCREEN_SPACE_AA_SMAA}
const ANISOTROPY_LEVELS := {0:Viewport.ANISOTROPY_DISABLED,2:Viewport.ANISOTROPY_2X,4:Viewport.ANISOTROPY_4X,8:Viewport.ANISOTROPY_8X,16:Viewport.ANISOTROPY_16X}
const QUADRANTS := {
	0:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_DISABLED,1:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_1,4:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_4,
	16:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_16,64:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_64,
	256:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_256,1024:Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_1024,
}
const SHADOW_FILTERS := {
	"hard":RenderingServer.SHADOW_QUALITY_HARD,"very_low":RenderingServer.SHADOW_QUALITY_SOFT_VERY_LOW,
	"low":RenderingServer.SHADOW_QUALITY_SOFT_LOW,"medium":RenderingServer.SHADOW_QUALITY_SOFT_MEDIUM,
	"high":RenderingServer.SHADOW_QUALITY_SOFT_HIGH,"ultra":RenderingServer.SHADOW_QUALITY_SOFT_ULTRA,
}
const SSAO_LEVELS := {
	"very_low":RenderingServer.ENV_SSAO_QUALITY_VERY_LOW,"low":RenderingServer.ENV_SSAO_QUALITY_LOW,
	"medium":RenderingServer.ENV_SSAO_QUALITY_MEDIUM,"high":RenderingServer.ENV_SSAO_QUALITY_HIGH,"ultra":RenderingServer.ENV_SSAO_QUALITY_ULTRA,
}
const SSIL_LEVELS := {
	"very_low":RenderingServer.ENV_SSIL_QUALITY_VERY_LOW,"low":RenderingServer.ENV_SSIL_QUALITY_LOW,
	"medium":RenderingServer.ENV_SSIL_QUALITY_MEDIUM,"high":RenderingServer.ENV_SSIL_QUALITY_HIGH,"ultra":RenderingServer.ENV_SSIL_QUALITY_ULTRA,
}

# Dynamic resolution. Down fast, because a late frame is felt in the hands; up slowly, because a picture
# that keeps changing is worse than one that is a little soft.
const STEP := .05           # share of the tier's lines moved at a time
const SAMPLE := .25         # s between judgements
const BAD_SAMPLES := 3      # in a row before the scale drops
const CLIMB := 4.0          # s of headroom before it rises
const HEADROOM := .15       # share of the frame that has to be free for all of that time
const OVER := .97           # a frame this full of its time is late once the display has taken its part
const SETTLE := 2.0         # s at the start of a run with no moves: shaders and textures are still arriving
const GAP := .5             # s between any two moves: each one makes the engine rebuild its buffers
const SMOOTHING := 9.0      # 1/s, for the times the judgement reads
const LEAST_SCALE := .25    # nothing below this can be upscaled into a picture

## What the environment holds that a tier may switch, always from what the scene itself asked for.
const SCENE_KEYS: Array[StringName] = [&"ssao_enabled",&"ssil_enabled",&"ssr_enabled",&"ssr_max_steps",&"volumetric_fog_enabled",&"adjustment_enabled",&"adjustment_brightness"]

static var _table: Dictionary = {}
static var _order: Array[String] = []

## The tier in force, or the one load_from() read.
var tier_name := STANDARD
## True once load_from() has found a tier the player chose.
var saved := false

# What the player set over the tier.
var fixed := 0.0            # 0 is automatic, else a share of the tier's lines that never moves
var fps_cap := 0            # 0 is the tier's own, -1 is no limit
var density := 1.0          # on top of the tier's particle and trail shares
var brightness := 1.0       # multiplies the scene's own
var reflections := "full"   # "full", "simple" (the mirror alone, smaller), "off"

# Smoothed times in ms, for the graph and for budget().
var frame_ms := 0.0
var gpu_ms := 0.0
var cpu_ms := 0.0

var view: Viewport
var dressing := {"draw_calls":0,"primitives":0}

var _tier: Dictionary = {}
var _env: Environment
var _scene: Dictionary = {}
var _mine: Dictionary = {}
var _views := PackedInt64Array()
var _share := 1.0
var _frozen := false
var _bad := 0
var _good := 0.0
var _run_time := 0.0
var _since_move := GAP
var _sample_left := SAMPLE

# ── the table ───────────────────────────────────────────────────────────────

## Every tier by name, read once.
static func table() -> Dictionary:
	if not _table.is_empty(): return _table
	var built: Dictionary = TIERS.duplicate(true)
	var wanted: Array = TIERS.keys()
	if FileAccess.file_exists(FILE):
		var read: Variant = JSON.parse_string(FileAccess.get_file_as_string(FILE))
		if read is Dictionary and (read as Dictionary).get("tiers") is Dictionary:
			var from_file: Dictionary = (read as Dictionary)["tiers"]
			for key: Variant in from_file:
				if not from_file[key] is Dictionary: continue
				# A tier the file adds starts from the console's numbers, so a short entry is still whole.
				if not built.has(key): built[key] = (TIERS["console"] as Dictionary).duplicate(true)
				(built[key] as Dictionary).merge(from_file[key] as Dictionary,true)
			if (read as Dictionary).get("order") is Array: wanted = (read as Dictionary)["order"]
		else:
			push_warning("quality: quality_tiers.json could not be read; using the built-in tiers")
	_order.clear()
	for key: Variant in wanted:
		if built.has(key) and not _order.has(str(key)): _order.append(str(key))
	for key: Variant in built:
		if not _order.has(str(key)): _order.append(str(key))
	_table = built
	return _table

## Tier names from the lightest to the heaviest, as a menu lists them.
static func order() -> Array[String]:
	table()
	return _order

## One tier's numbers; an unknown name gives today's.
static func of(id: String) -> Dictionary:
	var all := table()
	var d: Dictionary = all.get(id,all[STANDARD])
	return d

## Milliseconds a tier has for one frame.
static func frame_budget(id: String) -> float:
	return 1000.0/maxf(1.0,float(of(id).get("fps",60.0)))

## scaling_3d_scale for a share of a tier's lines, on a picture `output` lines high. Never over 1: a small
## display is not made to draw more than it can show.
static func scale_for(d: Dictionary, part: float, output: float) -> float:
	var base := float(d.get("lines",0.0))
	if base<=0.0 or base>output: base = output
	return clampf(base*part/maxf(output,1.0),LEAST_SCALE,1.0)

# ── applying ────────────────────────────────────────────────────────────────

## Put a tier in force. Without an environment the last one given is used, so a menu can switch tiers
## without knowing the arena.
func apply(tier: String, viewport: Viewport, environment: Environment = null) -> void:
	if viewport==null:
		push_warning("quality: no viewport to apply \"%s\" to" % tier)
		return
	var id := tier
	if not table().has(id):
		push_warning("quality: there is no tier called \"%s\"; keeping today's look" % tier)
		id = STANDARD
	var fresh := id!=tier_name or _tier.is_empty()
	tier_name = id
	_tier = of(id)
	if view!=viewport:
		view = viewport
		_views.clear()
	var ends := _ends()
	_share = ends.y if fresh else clampf(_share,ends.x,ends.y)
	_forget()
	_put_viewport()
	_put_server()
	if environment!=null: _read_scene(environment)
	_put_environment()
	_put_frame_rate()
	_put_scale()
	changed.emit(id)

## The video screen's answer: the parts of it this file carries out. Keys it does not know are left alone.
## "tier" String, "resolution" 0 or a share, "fps" 0, -1 or a number, "brightness" 1 is neutral,
## "effects" 0..1, "reflections" "full", "simple" or "off".
func apply_settings(settings: Dictionary, viewport: Viewport, environment: Environment = null) -> void:
	fixed = clampf(float(settings.get("resolution",fixed)),0.0,1.0)
	fps_cap = maxi(-1,int(settings.get("fps",fps_cap)))
	brightness = clampf(float(settings.get("brightness",brightness)),.5,2.0)
	var id := str(settings.get("tier",tier_name))
	var thick := clampf(float(settings.get("effects",density)),0.0,1.0)
	var mirror := str(settings.get("reflections",reflections))
	var heavy := _tier.is_empty() or id!=tier_name or viewport!=view or environment!=null and environment!=_env
	var told := heavy or not is_equal_approx(thick,density) or mirror!=reflections
	density = thick
	reflections = mirror
	if heavy:
		apply(id,viewport,environment)
		return
	# A slider being dragged comes here many times a second: only what a slider can change is set again,
	# and the effects are not asked to rebuild for a change of brightness.
	var ends := _ends()
	_share = ends.y if fixed>0.0 else clampf(_share,ends.x,ends.y)
	_put_environment()
	_put_frame_rate()
	_put_scale()
	if told: changed.emit(tier_name)

func _put_viewport() -> void:
	var upscaler := str(_tier.get("upscaler","bilinear"))
	# The upscalers need the Forward+ renderer; anything else stretches the picture plainly.
	if RenderingServer.get_current_rendering_method()!="forward_plus": upscaler = "bilinear"
	view.scaling_3d_mode = int(UPSCALERS.get(upscaler,Viewport.SCALING_3D_MODE_BILINEAR)) as Viewport.Scaling3DMode
	view.fsr_sharpness = float(_tier.get("sharpness",.2))
	view.msaa_3d = int(MSAA_LEVELS.get(int(_tier.get("msaa",0)),Viewport.MSAA_DISABLED)) as Viewport.MSAA
	var edges := str(_tier.get("aa","off"))
	view.use_taa = edges=="taa"
	view.screen_space_aa = int(SCREEN_AA.get(edges,Viewport.SCREEN_SPACE_AA_DISABLED)) as Viewport.ScreenSpaceAA
	view.anisotropic_filtering_level = int(ANISOTROPY_LEVELS.get(int(_tier.get("anisotropy",16)),Viewport.ANISOTROPY_16X)) as Viewport.AnisotropicFiltering
	view.mesh_lod_threshold = float(_tier.get("lod",1.0))
	view.positional_shadow_atlas_size = int(_tier.get("shadow_atlas",4096))
	var quarters: Array = _tier.get("shadow_quadrants",[4,4,16,64])
	for i in mini(4,quarters.size()):
		view.set_positional_shadow_atlas_quadrant_subdiv(i,int(QUADRANTS.get(int(quarters[i]),Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_4)) as Viewport.PositionalShadowAtlasQuadrantSubdiv)

## The settings the renderer holds once for every view. All of these take effect while the game runs.
##
## NOT HERE, because only a project setting changes them and only after a restart:
##   rendering/renderer/rendering_method                          Forward+ or the simpler renderers
##   rendering/reflections/reflection_atlas/*                     size and number of the reflection probes
##   rendering/reflections/sky_reflections/*                      layers and samples of the sky's reflection
##   rendering/limits/cluster_builder/max_clustered_elements      lights and decals one view may hold
##   rendering/shading/overrides/*                                per-vertex light, plain Lambert
##   rendering/driver/threads/thread_model                        drawing on a thread of its own
## A console build should set them in project.godot with a feature tag, as rendering_method.mobile does.
func _put_server() -> void:
	var filter := int(SHADOW_FILTERS.get(str(_tier.get("shadow_filter","high")),RenderingServer.SHADOW_QUALITY_SOFT_HIGH)) as RenderingServer.ShadowQuality
	RenderingServer.directional_soft_shadow_filter_set_quality(filter)
	RenderingServer.positional_soft_shadow_filter_set_quality(filter)
	RenderingServer.directional_shadow_atlas_set_size(int(_tier.get("shadow_directional",4096)),bool(_project("rendering/lights_and_shadows/directional_shadow/16_bits",true)))
	var ssao := str(_tier.get("ssao","off"))
	if SSAO_LEVELS.has(ssao):
		RenderingServer.environment_set_ssao_quality(int(SSAO_LEVELS[ssao]) as RenderingServer.EnvironmentSSAOQuality,bool(_tier.get("ssao_half",false)),
			float(_project("rendering/environment/ssao/adaptive_target",.5)),int(_project("rendering/environment/ssao/blur_passes",2)),
			float(_project("rendering/environment/ssao/fadeout_from",50.0)),float(_project("rendering/environment/ssao/fadeout_to",300.0)))
	var ssil := str(_tier.get("ssil","off"))
	if SSIL_LEVELS.has(ssil):
		RenderingServer.environment_set_ssil_quality(int(SSIL_LEVELS[ssil]) as RenderingServer.EnvironmentSSILQuality,bool(_tier.get("ssil_half",false)),
			float(_project("rendering/environment/ssil/adaptive_target",.5)),int(_project("rendering/environment/ssil/blur_passes",4)),
			float(_project("rendering/environment/ssil/fadeout_from",50.0)),float(_project("rendering/environment/ssil/fadeout_to",300.0)))
	RenderingServer.environment_set_ssr_half_size(str(_tier.get("ssr","full"))=="half")
	RenderingServer.environment_glow_set_use_bicubic_upscale(str(_tier.get("glow","bicubic"))=="bicubic")
	var fog := _fog()
	if fog.x>0: RenderingServer.environment_set_volumetric_fog_volume_size(fog.x,fog.y)
	# The one extra this file carries out itself; the others are for the effects to ask about.
	var skin := int(_project("rendering/environment/subsurface_scattering/subsurface_scattering_quality",RenderingServer.SUB_SURFACE_SCATTERING_QUALITY_LOW))
	if allows("skin_light"): skin = RenderingServer.SUB_SURFACE_SCATTERING_QUALITY_HIGH
	RenderingServer.sub_surface_scattering_set_quality(skin as RenderingServer.SubSurfaceScatteringQuality)

## What the scene itself asked for. A value that is not the one this file set last was changed by the scene
## since (a rink with its own sky, say), so it is the scene's word again.
func _read_scene(environment: Environment) -> void:
	if environment!=_env:
		_env = environment
		_scene.clear()
		_mine.clear()
	for key in SCENE_KEYS:
		var now: Variant = _env.get(key)
		if not _scene.has(key) or not _mine.has(key) or now!=_mine[key]: _scene[key] = now

## A tier can take an effect away from a rink; it never adds one the rink did not ask for.
func _put_environment() -> void:
	if _env==null: return
	_set_scene(&"ssao_enabled",bool(_scene[&"ssao_enabled"]) and str(_tier.get("ssao","off"))!="off")
	_set_scene(&"ssil_enabled",bool(_scene[&"ssil_enabled"]) and str(_tier.get("ssil","off"))!="off")
	_set_scene(&"ssr_enabled",bool(_scene[&"ssr_enabled"]) and str(_tier.get("ssr","off"))!="off" and reflections=="full")
	var steps := int(_tier.get("ssr_steps",0))
	_set_scene(&"ssr_max_steps",steps if steps>0 else int(_scene[&"ssr_max_steps"]))
	_set_scene(&"volumetric_fog_enabled",bool(_scene[&"volumetric_fog_enabled"]) and _fog().x>0)
	_set_scene(&"adjustment_enabled",bool(_scene[&"adjustment_enabled"]) or not is_equal_approx(brightness,1.0))
	_set_scene(&"adjustment_brightness",float(_scene[&"adjustment_brightness"])*brightness)

func _set_scene(key: StringName, value: Variant) -> void:
	if _env.get(key)!=value: _env.set(key,value)
	# Read back, because the engine keeps some numbers at a lower precision than they were given.
	_mine[key] = _env.get(key)

func _put_frame_rate() -> void:
	var held := float(fps_cap)
	if fps_cap==0: held = float(_tier.get("fps",60.0)) if bool(_tier.get("hold",false)) else float(_project("application/run/max_fps",0))
	if held<=0.0:
		Engine.max_fps = 0
		return
	# The display's sync already holds its own rate; a cap at the same number would beat against it.
	var refresh := DisplayServer.screen_get_refresh_rate()
	var synced := DisplayServer.window_get_vsync_mode()!=DisplayServer.VSYNC_DISABLED
	Engine.max_fps = 0 if synced and refresh>0.0 and held>=refresh-1.5 else int(held)

func _put_scale() -> void:
	if not is_instance_valid(view): return
	var want := 1.0 if _frozen else scale_for(_tier,_share,_output_lines())
	if absf(view.scaling_3d_scale-want)>.0005: view.scaling_3d_scale = want

## Lines the display gets, black bars left out. The visible rectangle would give the interface's 1080.
func _output_lines() -> float:
	var tall := view.get_texture().get_size().y
	return tall if tall>0.0 else 1080.0

## Least and most of the tier's lines the scale may use; the same number twice when the player fixed it.
func _ends() -> Vector2:
	if fixed>0.0: return Vector2(fixed,fixed)
	var ends: Array = _tier.get("scale",[1.0,1.0])
	return Vector2(float(ends[0]),float(ends[1]))

func _fog() -> Vector2i:
	var fog: Array = _tier.get("fog",[0,0])
	return Vector2i(int(fog[0]),int(fog[1]))

static func _project(path: String, otherwise: Variant) -> Variant:
	return ProjectSettings.get_setting(path,otherwise)

# ── what kind of machine this is ────────────────────────────────────────────

## A sensible first tier for this machine. Never "next": that one is always the player's own choice.
func detect() -> String:
	if DisplayServer.get_name()=="headless": return STANDARD
	return tier_for(RenderingServer.get_video_adapter_type(),RenderingServer.get_video_adapter_name(),_video_memory())

## The rule by itself. `memory` is in GB, 0 when it is not known.
static func tier_for(kind: int, adapter: String, memory: float) -> String:
	var card := adapter.to_lower()
	if kind==RenderingDevice.DEVICE_TYPE_CPU or card.contains("llvmpipe") or card.contains("swiftshader"): return "handheld"
	for word: String in ["vangogh","sephiroth","custom gpu 04","custom gpu 09","ryzen z","geforce mx","gt 1030","uhd graphics","hd graphics"]:
		if card.contains(word): return "handheld"
	if card.contains("apple"): return "console"
	if kind==RenderingDevice.DEVICE_TYPE_INTEGRATED_GPU:
		# The two large integrated chips draw like a small card of their own.
		return "console" if card.contains("8060s") or card.contains("8050s") else "handheld"
	if memory>0.0 and memory<2.5: return "handheld"
	if memory>0.0 and memory<5.5: return "console"
	# The pc tier was made on an RTX 2080 SUPER, so only a card about as fast gets it without asking.
	var found := RegEx.create_from_string("(rtx|rx|arc)\\s*([ab]?)(\\d{3,4})").search(card)
	if found==null: return "console"
	var number := found.get_string(3).to_int()
	match found.get_string(1):
		"rtx":
			var least: int = {20:80,30:70,40:60,50:60}.get(number/100,100)
			return "pc" if number%100>=least else "console"
		"rx":
			var least: int = {6:700,7:700,9:60}.get(number/1000,1000)
			return "pc" if number%1000>=least else "console"
	return "pc" if found.get_string(2)=="b" and number>=580 else "console"

## GB of video memory, or 0. The engine has no call for a card's total, so this reads what the driver
## publishes on Linux and otherwise the size some cards carry in their name.
static func _video_memory() -> float:
	for i in 4:
		var path := "/sys/class/drm/card%d/device/mem_info_vram_total" % i
		if FileAccess.file_exists(path):
			var file := FileAccess.open(path,FileAccess.READ)
			if file!=null:
				var bytes := file.get_line().to_float()
				if bytes>0.0: return bytes/1073741824.0
	var found := RegEx.create_from_string("(\\d+)\\s*gb").search(RenderingServer.get_video_adapter_name().to_lower())
	return found.get_string(1).to_float() if found!=null else 0.0

# ── dynamic resolution ──────────────────────────────────────────────────────

## A programme begins: nothing moves for the first SETTLE seconds.
func start_run() -> void:
	_run_time = 0.0
	_forget()
	# Without a graphics timer the headroom to climb again cannot be seen, so each run starts at the top.
	if gpu_ms<=0.0 and not _tier.is_empty():
		_share = _ends().y
		_put_scale()

## Call every frame. Reads the frame's cost and moves the 3D scale inside the tier's range.
func watch(dt: float) -> void:
	if _tier.is_empty() or not is_instance_valid(view): return
	if not _views.has(view.get_instance_id()): count_view(view)
	_run_time += dt
	_since_move += dt
	_read_times(dt)
	_sample_left -= dt
	if _sample_left>0.0: return
	_sample_left = SAMPLE
	_judge()

## Another view that is drawn as part of the frame, like the ice's mirror: its time counts too.
func count_view(other: Viewport) -> void:
	if other==null or _views.has(other.get_instance_id()): return
	_views.append(other.get_instance_id())
	RenderingServer.viewport_set_measure_render_time(other.get_viewport_rid(),true)

func _read_times(dt: float) -> void:
	var gpu := 0.0
	var cpu := RenderingServer.get_frame_setup_time_cpu()
	for i in range(_views.size()-1,-1,-1):
		var seen := instance_from_id(_views[i]) as Viewport
		if seen==null:
			_views.remove_at(i)
			continue
		if seen is SubViewport and (seen as SubViewport).render_target_update_mode==SubViewport.UPDATE_DISABLED: continue
		gpu += RenderingServer.viewport_get_measured_render_time_gpu(seen.get_viewport_rid())
		cpu += RenderingServer.viewport_get_measured_render_time_cpu(seen.get_viewport_rid())
	# A loading hitch is one frame, not a heavy rink: it may not weigh more than four.
	var whole := minf(dt,4.0/target_fps())*1000.0
	var k := 1.0-exp(-SMOOTHING*dt)
	frame_ms = lerpf(frame_ms,whole,k) if frame_ms>0.0 else whole
	gpu_ms = lerpf(gpu_ms,gpu,k) if gpu_ms>0.0 else gpu
	cpu_ms = lerpf(cpu_ms,cpu,k) if cpu_ms>0.0 else cpu

func _judge() -> void:
	# The window may have changed size under the tier.
	_put_scale()
	var whole := 1000.0/target_fps()
	# Resolution only buys graphics time, so a frame that is late for any other reason is not a bad sample.
	# With no graphics timer the frame's own length is all there is, and the display's sync rounds that up.
	var timed := gpu_ms>.01
	var cost := gpu_ms if timed else frame_ms
	_bad = _bad+1 if cost>whole*(OVER if timed else 1.10) else 0
	_good = _good+SAMPLE if cost<whole*(1.0-HEADROOM) else 0.0
	if _frozen or fixed>0.0 or _run_time<SETTLE or _since_move<GAP: return
	var ends := _ends()
	if _bad>=BAD_SAMPLES and _share>ends.x+.001:
		_move(maxf(ends.x,snappedf(_share-STEP,STEP)))
	elif _good>=CLIMB and _share<ends.y-.001:
		var up := minf(ends.y,snappedf(_share+STEP,STEP))
		# The step has to fit even if every bit of the cost is pixels, or it would only be taken back.
		if cost*pow(up/_share,2.0)<whole*OVER: _move(up)

## The bad count is kept: while the last three samples are all late the next step comes after GAP, not
## after three more.
func _move(to: float) -> void:
	_share = to
	_since_move = 0.0
	_good = 0.0
	_put_scale()

func _forget() -> void:
	_bad = 0
	_good = 0.0
	_sample_left = SAMPLE

## Photo mode: the whole picture at the display's own resolution, and no moves until it is let go.
func freeze(on: bool) -> void:
	if on==_frozen: return
	_frozen = on
	_forget()
	_since_move = 0.0
	_put_scale()

# ── what the rest of the game asks ──────────────────────────────────────────

## "particles", "trail" or "crowd": what an effect multiplies its counts by. 1 until a tier is applied.
func share(kind: String) -> float:
	var part := float(_tier.get(kind,1.0))
	if kind=="particles" or kind=="trail": part *= density
	return clampf(part,0.0,1.0)

## Whether one of the next tier's extras may be drawn: "spray_lights", "long_snow", "phone_lights",
## "breath_shadow", "skin_light".
func allows(effect: String) -> bool:
	var extras: Dictionary = _tier.get("effects",{})
	return bool(extras.get(effect,false))

## How many spot and omni lights may cast a shadow at once: the tier's limit, or the room in its atlas if
## that is smaller. Past it, lights take shadows from each other and the shadows flicker.
func shadow_limit() -> int:
	var room := 0
	for part: Variant in _tier.get("shadow_quadrants",[4,4,16,64]) as Array: room += int(part)
	return mini(room,int(_tier.get("shadow_limit",room)))

## Pixels for the ice's mirror when the picture is `picture` across, or zero for no mirror at all.
func mirror_size(picture: Vector2) -> Vector2i:
	if reflections=="off" or picture.x<=0.0: return Vector2i.ZERO
	var mirror: Array = _tier.get("mirror",[.6667,1])
	var part := float(mirror[0])*(1.0 if reflections=="full" else .6)
	if part<=0.0: return Vector2i.ZERO
	var wide := maxi(160,roundi(picture.x*part))
	return Vector2i(wide,maxi(90,int(float(wide)*picture.y/picture.x)))

## Whether the mirror is drawn again on this frame.
func mirror_due(frame: int) -> bool:
	if reflections=="off": return false
	var mirror: Array = _tier.get("mirror",[.6667,1])
	return frame%maxi(1,int(mirror[1])+(1 if reflections=="simple" else 0))==0

func target_fps() -> float:
	return float(fps_cap) if fps_cap>0 else maxf(1.0,float(_tier.get("fps",60.0)))

## What the frame cost: the slower of the two sides, or the whole interval when a frame was missed. With
## the display's sync on, the interval alone would always read 16.7.
func last_ms() -> float:
	var work := maxf(gpu_ms,cpu_ms)
	return frame_ms if work<=.01 or frame_ms>1250.0/target_fps() else work

## Share of the tier's lines being drawn now.
func scale_now() -> float:
	return 1.0 if _frozen else _share

func lines_now() -> int:
	return roundi(view.scaling_3d_scale*_output_lines()) if is_instance_valid(view) else 0

## The frame against the tier's budget. "over" names what is past it, so a test or a corner readout can say
## so in words.
func budget() -> Dictionary:
	var d := _tier if not _tier.is_empty() else of(STANDARD)
	var calls := int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	var triangles := int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME))
	var whole := 1000.0/target_fps()
	var over: Array[String] = []
	if calls>int(d.get("draw_calls",900)): over.append("draw calls")
	if triangles>int(d.get("primitives",1400000)): over.append("primitives")
	if last_ms()>whole: over.append("frame time")
	if int(dressing["draw_calls"])>int(d.get("dressing_draw_calls",120)): over.append("rink draw calls")
	if int(dressing["primitives"])>int(d.get("dressing_primitives",250000)): over.append("rink primitives")
	var ends := _ends()
	return {
		"tier":tier_name,"ok":over.is_empty(),"over":over,
		"draw_calls":calls,"draw_calls_most":int(d.get("draw_calls",900)),
		"primitives":triangles,"primitives_most":int(d.get("primitives",1400000)),
		"dressing_draw_calls":int(dressing["draw_calls"]),"dressing_draw_calls_most":int(d.get("dressing_draw_calls",120)),
		"dressing_primitives":int(dressing["primitives"]),"dressing_primitives_most":int(d.get("dressing_primitives",250000)),
		"ms":last_ms(),"ms_most":whole,"frame_ms":frame_ms,"gpu_ms":gpu_ms,"cpu_ms":cpu_ms,"fps":target_fps(),
		"scale":scale_now(),"scale_least":ends.x,"scale_most":ends.y,"lines":lines_now(),
	}

## Count what a rink puts around the ice, once, after it is built; budget() then reports it. It reads the
## meshes back from the graphics card, so never call it during a run. The draw calls are the most it can be:
## the renderer joins neighbours that share a mesh and a material.
func measure_dressing(root: Node) -> Dictionary:
	dressing = {"draw_calls":0,"primitives":0}
	if root!=null: _count(root,{})
	return dressing

func _count(node: Node, known: Dictionary) -> void:
	if node is Node3D and not (node as Node3D).visible: return
	var mesh: Mesh = null
	var copies := 1
	if node is MeshInstance3D: mesh = (node as MeshInstance3D).mesh
	elif node is MultiMeshInstance3D and (node as MultiMeshInstance3D).multimesh!=null:
		var many := (node as MultiMeshInstance3D).multimesh
		mesh = many.mesh
		copies = many.visible_instance_count if many.visible_instance_count>=0 else many.instance_count
	elif node is GPUParticles3D:
		mesh = (node as GPUParticles3D).draw_pass_1
		copies = (node as GPUParticles3D).amount
	elif node is GeometryInstance3D: dressing["draw_calls"] = int(dressing["draw_calls"])+1
	if mesh!=null and copies>0:
		var id := mesh.get_instance_id()
		if not known.has(id): known[id] = _triangles(mesh)
		dressing["draw_calls"] = int(dressing["draw_calls"])+mesh.get_surface_count()
		dressing["primitives"] = int(dressing["primitives"])+int(known[id])*copies
	for child in node.get_children(): _count(child,known)

static func _triangles(mesh: Mesh) -> int:
	var total := 0
	for i in mesh.get_surface_count():
		var parts := mesh.surface_get_arrays(i)
		if parts.size()<=Mesh.ARRAY_INDEX: continue
		var index: Variant = parts[Mesh.ARRAY_INDEX]
		var points: Variant = parts[Mesh.ARRAY_VERTEX]
		if index is PackedInt32Array and not (index as PackedInt32Array).is_empty(): total += (index as PackedInt32Array).size()/3
		elif points is PackedVector3Array: total += (points as PackedVector3Array).size()/3
	return total

# ── keeping it ──────────────────────────────────────────────────────────────

func save_to(config: ConfigFile) -> void:
	config.set_value(SECTION,"tier",tier_name)
	config.set_value(SECTION,"resolution",fixed)
	config.set_value(SECTION,"fps",fps_cap)
	config.set_value(SECTION,"brightness",brightness)
	config.set_value(SECTION,"effects",density)
	config.set_value(SECTION,"reflections",reflections)

## Reads the choice and nothing more: call apply() after it. `saved` says whether there was one.
func load_from(config: ConfigFile) -> void:
	var id := str(config.get_value(SECTION,"tier",""))
	saved = table().has(id)
	if saved: tier_name = id
	fixed = clampf(_number(config,"resolution",0.0),0.0,1.0)
	fps_cap = maxi(-1,int(_number(config,"fps",0.0)))
	brightness = clampf(_number(config,"brightness",1.0),.5,2.0)
	density = clampf(_number(config,"effects",1.0),0.0,1.0)
	reflections = str(config.get_value(SECTION,"reflections","full"))
	if not reflections in ["full","simple","off"]: reflections = "full"

## A settings file can be edited by hand: anything that is not a number is the default.
static func _number(config: ConfigFile, key: String, otherwise: float) -> float:
	var kept: Variant = config.get_value(SECTION,key,otherwise)
	return float(kept) if kept is float or kept is int else otherwise
