extends RefCounted
# Puts up a rink from fx/venues. scripts/arena.gd calls dress() at the end of apply_venue() for a venue whose
# table entry (tools/ice-lab/game/venues-national.ts) names one in `pack`; every other venue is
# untouched. A rink that will not load leaves the arena as the table alone describes it.

const BUILDERS := {
	"winter-palace": "res://fx/venues/winter_palace.gd",
	"harbor-light": "res://fx/venues/harbor_light.gd",
	"glasshouse": "res://fx/venues/glasshouse.gd",
	"rooftop-dusk": "res://fx/venues/rooftop_dusk.gd",
	"ice-cathedral": "res://fx/venues/ice_cathedral.gd",
	"observatory": "res://fx/venues/observatory.gd",
	"heritage-rink": "res://fx/venues/heritage_rink.gd",
	"nationals-hall": "res://fx/venues/nationals_hall.gd",
	"black-ice": "res://fx/venues/black_ice.gd",
}

# Runs the rink's animate() while it stands. A child of the arena's dressing, so it goes with it.
class Ticker extends Node:
	var rink
	func _process(dt: float) -> void:
		if rink!=null:
			rink.flash_policy = rink.a.flash_policy   # the player may change it while the rink stands
			rink.clock += dt
			rink.animate(dt)

static func has(id: String) -> bool:
	return BUILDERS.has(id)

static func dress(arena, v: Dictionary) -> bool:
	var id := str(v.get("pack",""))
	if not BUILDERS.has(id) or not ResourceLoader.exists(BUILDERS[id]):
		return false
	var script = load(BUILDERS[id])
	if script==null or not script.can_instantiate():
		return false
	var rink = script.new(arena,arena.dressing)
	rink.flash_policy = arena.flash_policy
	var away: Array = rink.hides()
	arena.boards.visible = not away.has("boards")
	arena.floor_slab.visible = not away.has("floor")
	if arena.rink_glass!=null: arena.rink_glass.visible = arena.rink_glass.visible and not away.has("glass")
	if away.has("hall"):
		arena.hall.visible = false
		arena.set_crowd(0.0)   # the seats go with the stands, and nobody sits on the air
	if away.has("roof"): arena.roof.visible = false
	(arena.ice_sheet.mesh as PlaneMesh).size = rink.ice_size()
	(arena.key_lights[0][0] as DirectionalLight3D).rotation_degrees = rink.key_light()
	hang_sky(arena.arena_environment,rink.sky())
	rink.build(v.get("stones",[]))
	if arena.ice_material!=null:
		var look: Dictionary = rink.ice()
		for key in look: arena.ice_material.set_shader_parameter(key,look[key])
	var ticker := Ticker.new()
	ticker.rink = rink
	arena.dressing.add_child(ticker)
	return true

static func hang_sky(env: Environment, look: Dictionary) -> void:
	if look.is_empty():
		return
	var way := ProceduralSkyMaterial.new()
	way.sky_top_color = Color(str(look.get("top","101828")))
	way.sky_horizon_color = Color(str(look.get("horizon","7089a8")))
	way.ground_horizon_color = Color(str(look.get("ground_horizon",look.get("horizon","7089a8"))))
	way.ground_bottom_color = Color(str(look.get("ground","141c26")))
	way.sky_curve = float(look.get("curve",.2))
	way.sun_angle_max = float(look.get("sun",12.0))
	var dome := Sky.new()
	dome.sky_material = way
	env.sky = dome
	env.background_mode = Environment.BG_SKY
	env.fog_sky_affect = float(look.get("haze",.28))
