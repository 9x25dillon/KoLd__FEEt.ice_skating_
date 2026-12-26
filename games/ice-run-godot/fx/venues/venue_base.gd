extends RefCounted
# What every rink in fx/venues is built with. A rink extends this, says what its sky, key light and ice
# look like, and builds itself out of the helpers below; fx/venues/venue_pack.gd puts it up.
#
#   extends "res://fx/venues/venue_base.gd"
#   func sky() -> Dictionary: return {"top":"0b1020","horizon":"e09160"}
#   func build(stones: Array) -> void: ...
#   func animate(dt: float) -> void: ...
#
# PRESENTATION ONLY, like every venue: the solver has the same sheet and the same boards in all of
# them (tools/ice-lab/game/rink.ts), plus the round stones the venue table lists.
#
# FRAMES. Sim metres are x -28..28 and y -10..46 with corners of 9 m; w(x,y,h) turns them into the world,
# where the sheet is centred on (0,0,0), +x is the sim's +x and +z is the sim's -y. Ice is at height 0.
#
# BUDGET, for a previous-generation console at 60 frames a second, for the whole rink:
#   draw calls   under 120: repeat things with scatter(), which is one call however many there are
#   triangles    under 250,000
#   lights       at most 6 of light()'s, none with shadows: the arena already has its key light
#   particles    under 600 alive, GPU only
#   transparency nothing see-through bigger than a doorway in front of the skater
# Everything small and far off gets a `far` so it is not drawn from across the lake.

const MIRROR_LAYER := 4
const MIN_X := -28.0
const MAX_X := 28.0
const MIN_Y := -10.0
const MAX_Y := 46.0
const CORNER := 9.0
const MOST_LIGHTS := 6

var a                 # the arena (scripts/arena.gd), untyped: its mat(), box(), beam(), sign_text() are borrowed by name
var root: Node3D      # the arena's `dressing`: emptied when the venue changes, so nothing here needs freeing
var rng := RandomNumberGenerator.new()
var clock := 0.0
var lights_used := 0
## 0 holds everything still that blinks or sweeps, for a player who turned flashing lights off.
var flash_policy := 1.0

func _init(arena, parent: Node3D) -> void:
	a = arena
	root = parent
	rng.seed = 20261225

# ── what a rink says about itself ───────────────────────────────────────────

## Colours as "rrggbb": top, horizon, ground_horizon, ground; curve; sun (degrees across). Empty: a flat background.
func sky() -> Dictionary: return {}
## The key light's rotation, degrees: x down from level, y round.
func key_light() -> Vector3: return Vector3(-68,-32,0)
## Parameters for shaders/ice.gdshader, over what the venue table asked for.
func ice() -> Dictionary: return {}
## Which of the arena's own things to put away: "boards", "floor", "glass", "hall", "roof".
func hides() -> Array: return []
## How wide the ice is drawn, metres: the rink's own 56, or more for a lake.
func ice_size() -> Vector2: return Vector2(56,56)
func build(_stones: Array) -> void: pass
func animate(_dt: float) -> void: pass

# ── places ──────────────────────────────────────────────────────────────────

func w(x: float, y: float, h: float = 0.0) -> Vector3:
	return Vector3(x,h,18.0-y)

## The rink's rounded outline as world points, `offset` metres outside the ice edge, anticlockwise from the +x,+y corner.
func outline(offset: float, steps: int = 9, height: float = 0.0) -> Array[Vector3]:
	var pts: Array[Vector3] = []
	var r := CORNER+offset
	var centres := [Vector2(MAX_X-CORNER,MAX_Y-CORNER),Vector2(MIN_X+CORNER,MAX_Y-CORNER),Vector2(MIN_X+CORNER,MIN_Y+CORNER),Vector2(MAX_X-CORNER,MIN_Y+CORNER)]
	for k in 4:
		for i in steps+1:
			var ang := (float(k)+float(i)/float(steps))*PI*.5
			var c: Vector2 = centres[k]
			pts.append(w(c.x+cos(ang)*r,c.y+sin(ang)*r,height))
	return pts

## Evenly spaced places round the outline, each facing the ice (its -z looks in). `gap` metres apart.
func round_rink(offset: float, gap: float, height: float = 0.0) -> Array[Transform3D]:
	var ring := outline(offset,12,height)
	var out: Array[Transform3D] = []
	var carry := 0.0
	for i in ring.size():
		var p := ring[i]
		var q := ring[(i+1)%ring.size()]
		var length := p.distance_to(q)
		if length<.001: continue
		var along := (q-p)/length
		var at := carry
		while at<length:
			var here := p+along*at
			# The way in is square to the edge; the ring runs anticlockwise seen from above.
			var inward := Vector3(along.z,0,-along.x)
			if inward.dot(-Vector3(here.x,0,here.z))<0.0: inward = -inward
			out.append(Transform3D(Basis.looking_at(inward,Vector3.UP),here))
			at += gap
		carry = at-length
	return out

# ── materials ───────────────────────────────────────────────────────────────

func paint(hex: String, rough: float = .6, metal: float = 0.0, glow: float = 0.0) -> StandardMaterial3D:
	return a.mat(Color(hex),metal,rough,glow)

## Colour comes from each instance or vertex instead of the material.
func tinted(rough: float = .8, metal: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.roughness = rough
	m.metallic = metal
	return m

func shaded(path: String, params: Dictionary = {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load(path)
	for key in params: m.set_shader_parameter(key,params[key])
	return m

# ── putting things up ───────────────────────────────────────────────────────

## One mesh, once. `reflect`: seen in the ice. `far`: metres past which it is not drawn, or 0.
func put(mesh: Mesh, at: Transform3D, material: Material, reflect: bool = true, far: float = 0.0) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.transform = at
	node.layers = 1|MIRROR_LAYER if reflect else 1
	dim_far(node,far)
	root.add_child(node)
	return node

## One mesh, many times, in one draw. `colors` tints each when the material is tinted().
func scatter(mesh: Mesh, places: Array[Transform3D], material: Material, colors: Array[Color] = [], reflect: bool = false, far: float = 0.0, shadows: bool = false) -> MultiMeshInstance3D:
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_colors = not colors.is_empty()
	batch.mesh = mesh
	batch.instance_count = places.size()
	for i in places.size():
		batch.set_instance_transform(i,places[i])
		if batch.use_colors: batch.set_instance_color(i,colors[i%colors.size()])
	var node := MultiMeshInstance3D.new()
	node.multimesh = batch
	node.material_override = material
	node.layers = 1|MIRROR_LAYER if reflect else 1
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dim_far(node,far)
	root.add_child(node)
	return node

func dim_far(node: GeometryInstance3D, far: float) -> void:
	if far>0.0:
		node.visibility_range_end = far
		node.visibility_range_end_margin = far*.08

## A point light, while there are any left of the budget; null after that, so a caller must cope without.
func light(at: Vector3, color: Color, energy: float, reach: float) -> OmniLight3D:
	if lights_used>=MOST_LIGHTS:
		return null
	lights_used += 1
	var l := OmniLight3D.new()
	l.position = at
	l.light_color = color
	l.light_energy = energy
	l.omni_range = reach
	l.shadow_enabled = false
	l.light_specular = .35
	root.add_child(l)
	return l

## A light shaft or a glow drawn as geometry, for all the lamps the budget has no real light for.
func halo(at: Vector3, size: float, color: Color) -> MeshInstance3D:
	var quad := QuadMesh.new()
	quad.size = Vector2(size,size)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	m.albedo_color = color
	m.albedo_texture = soft_disc()
	var node := put(quad,Transform3D(Basis.IDENTITY,at),m,false)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return node

static var _disc: GradientTexture2D
static func soft_disc() -> GradientTexture2D:
	if _disc==null:
		var g := Gradient.new()
		g.offsets = PackedFloat32Array([0.0,.22,.55,1.0])
		g.colors = PackedColorArray([Color(1,1,1,1),Color(1,1,1,.42),Color(1,1,1,.09),Color(1,1,1,0)])
		_disc = GradientTexture2D.new()
		_disc.gradient = g
		_disc.fill = GradientTexture2D.FILL_RADIAL
		_disc.fill_from = Vector2(.5,.5)
		_disc.fill_to = Vector2(1.0,.5)
		_disc.width = 128
		_disc.height = 128
	return _disc

# ── shapes the engine has no primitive for ──────────────────────────────────

# Every triangle goes through here with the way it should face, so a helper cannot turn inside out.
static func tri(st: SurfaceTool, p: Vector3, q: Vector3, r: Vector3, outward: Vector3, up: Vector2 = Vector2.ZERO, uq: Vector2 = Vector2.ZERO, ur: Vector2 = Vector2.ZERO) -> void:
	if (p-r).cross(p-q).dot(outward)<0.0:
		var hold := q
		q = r
		r = hold
		var uv := uq
		uq = ur
		ur = uv
	st.set_uv(up)
	st.add_vertex(p)
	st.set_uv(uq)
	st.add_vertex(q)
	st.set_uv(ur)
	st.add_vertex(r)

static func begin(smooth: bool) -> SurfaceTool:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(0 if smooth else -1)
	return st

static func done(st: SurfaceTool) -> ArrayMesh:
	st.generate_normals()
	return st.commit()

## Turned on a lathe: `profile` is (radius, height) from the bottom up. Columns, urns, domes, towers, lamps.
static func lathe(profile: PackedVector2Array, sides: int = 24, smooth: bool = true) -> ArrayMesh:
	var st := begin(smooth)
	for k in profile.size()-1:
		var p := profile[k]
		var q := profile[k+1]
		for i in sides:
			var t0 := TAU*float(i)/float(sides)
			var t1 := TAU*float(i+1)/float(sides)
			var d0 := Vector3(cos(t0),0,sin(t0))
			var d1 := Vector3(cos(t1),0,sin(t1))
			# Outward is square to the profile, so an urn's lip and foot face the right way too.
			var slope := Vector3.UP*(p.x-q.x)+(d0+d1)*.5*(q.y-p.y)
			if slope.length_squared()<.0000001: slope = d0
			var lo0 := d0*p.x+Vector3.UP*p.y
			var lo1 := d1*p.x+Vector3.UP*p.y
			var hi0 := d0*q.x+Vector3.UP*q.y
			var hi1 := d1*q.x+Vector3.UP*q.y
			var u0 := float(i)/float(sides)
			var u1 := float(i+1)/float(sides)
			if q.x>.0005: tri(st,lo0,hi0,hi1,slope,Vector2(u0,p.y),Vector2(u0,q.y),Vector2(u1,q.y))
			if p.x>.0005: tri(st,lo0,hi1,lo1,slope,Vector2(u0,p.y),Vector2(u1,q.y),Vector2(u1,p.y))
	return done(st)

## A round bar along a path: rails, ribs, cables, branches. `taper` is the far end's share of the radius.
static func tube(path: Array[Vector3], radius: float, sides: int = 8, taper: float = 1.0) -> ArrayMesh:
	var st := begin(true)
	var last := path.size()-1
	var side := Vector3.ZERO
	var rings: Array = []
	for i in path.size():
		var along := (path[mini(i+1,last)]-path[maxi(i-1,0)]).normalized()
		if side==Vector3.ZERO:
			side = along.cross(Vector3.UP if absf(along.y)<.95 else Vector3.RIGHT).normalized()
		# Carried along the path, so the bar does not twist where it bends.
		side = (side-along*side.dot(along)).normalized()
		var other := along.cross(side)
		var r := radius*lerpf(1.0,taper,float(i)/float(maxi(last,1)))
		var ring := PackedVector3Array()
		for k in sides+1:
			var t := TAU*float(k)/float(sides)
			ring.append((side*cos(t)+other*sin(t))*r)
		rings.append(ring)
	for i in last:
		for k in sides:
			var r0: PackedVector3Array = rings[i]
			var r1: PackedVector3Array = rings[i+1]
			var facing := r0[k]+r0[k+1]
			var u0 := float(k)/float(sides)
			var u1 := float(k+1)/float(sides)
			tri(st,path[i]+r0[k],path[i+1]+r1[k],path[i+1]+r1[k+1],facing,Vector2(u0,i),Vector2(u0,i+1),Vector2(u1,i+1))
			tri(st,path[i]+r0[k],path[i+1]+r1[k+1],path[i]+r0[k+1],facing,Vector2(u0,i),Vector2(u1,i+1),Vector2(u1,i))
	return done(st)

## A flat outline (x right, y up) given thickness along z, centred. Gables, brackets, silhouettes, letters.
static func extrude(shape: PackedVector2Array, depth: float) -> ArrayMesh:
	var st := begin(false)
	var half := depth*.5
	var faces := Geometry2D.triangulate_polygon(shape)
	for i in range(0,faces.size(),3):
		var p := shape[faces[i]]
		var q := shape[faces[i+1]]
		var r := shape[faces[i+2]]
		tri(st,Vector3(p.x,p.y,half),Vector3(q.x,q.y,half),Vector3(r.x,r.y,half),Vector3.BACK,p,q,r)
		tri(st,Vector3(p.x,p.y,-half),Vector3(q.x,q.y,-half),Vector3(r.x,r.y,-half),Vector3.FORWARD,p,q,r)
	var turned := 0.0
	for i in shape.size():
		var p := shape[i]
		var q := shape[(i+1)%shape.size()]
		turned += p.x*q.y-q.x*p.y
	for i in shape.size():
		var p := shape[i]
		var q := shape[(i+1)%shape.size()]
		var e := q-p
		var out := Vector3(e.y,-e.x,0)*(1.0 if turned>0.0 else -1.0)
		var run := e.length()
		tri(st,Vector3(p.x,p.y,-half),Vector3(q.x,q.y,-half),Vector3(q.x,q.y,half),out,Vector2(0,0),Vector2(run,0),Vector2(run,depth))
		tri(st,Vector3(p.x,p.y,-half),Vector3(q.x,q.y,half),Vector3(p.x,p.y,half),out,Vector2(0,0),Vector2(run,depth),Vector2(0,depth))
	return done(st)

## An arch's band: `span` across, `rise` from its springing to the crown, `thick` deep in the ring and `depth` along z.
## point 1 is a round arch, up to 1.6 for a gothic one.
static func arch(span: float, rise: float, thick: float, depth: float, steps: int = 14, point: float = 1.0) -> ArrayMesh:
	var shape := PackedVector2Array()
	for i in steps+1:
		var t := PI*float(i)/float(steps)
		shape.append(arch_at(t,span*.5+thick,rise+thick,point))
	for i in steps+1:
		var t := PI*(1.0-float(i)/float(steps))
		shape.append(arch_at(t,span*.5,rise,point))
	return extrude(shape,depth)

static func arch_at(t: float, half: float, rise: float, point: float) -> Vector2:
	return Vector2(cos(t)*half,pow(maxf(sin(t),0.0),1.0/point)*rise if point<=1.0 else rise*(1.0-pow(absf(cos(t)),point)))

## A surface from a function: place.call(u,v) -> Vector3, tint.call(u,v) -> Color, each 0..1. Snowfields, hills, water, cloth.
static func sheet(across: int, along: int, place: Callable, tint: Callable = Callable(), facing: Vector3 = Vector3.UP, smooth: bool = true) -> ArrayMesh:
	var st := begin(smooth)
	var points: Array = []
	for j in along+1:
		var row := PackedVector3Array()
		for i in across+1:
			row.append(place.call(float(i)/float(across),float(j)/float(along)))
		points.append(row)
	for j in along:
		for i in across:
			var r0: PackedVector3Array = points[j]
			var r1: PackedVector3Array = points[j+1]
			var u0 := float(i)/float(across)
			var u1 := float(i+1)/float(across)
			var v0 := float(j)/float(along)
			var v1 := float(j+1)/float(along)
			# A colour belongs to the vertex that follows it, so both triangles set it for the middle of the cell.
			if tint.is_valid(): st.set_color(tint.call((u0+u1)*.5,(v0+v1)*.5))
			tri(st,r0[i],r0[i+1],r1[i+1],facing,Vector2(u0,v0),Vector2(u1,v0),Vector2(u1,v1))
			tri(st,r0[i],r1[i+1],r1[i],facing,Vector2(u0,v0),Vector2(u1,v1),Vector2(u0,v1))
	return done(st)

## Snow fallen: soft points drifting down over the rink. `amount` is how many are in the air.
func snowfall(amount: int, drift: Vector3 = Vector3(.25,0,.1), size: float = .035, height: float = 11.0) -> GPUParticles3D:
	var fall := GPUParticles3D.new()
	fall.amount = clampi(amount,8,600)
	fall.lifetime = height/1.1
	fall.preprocess = fall.lifetime
	fall.visibility_aabb = AABB(Vector3(-34,-height,-34),Vector3(68,height*2.0,68))
	fall.position = Vector3(0,height,0)
	var way := ParticleProcessMaterial.new()
	way.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	way.emission_box_extents = Vector3(32,.2,32)
	way.direction = Vector3(drift.x,-1.0,drift.z)
	way.spread = 9.0
	way.gravity = Vector3.ZERO
	way.initial_velocity_min = .8
	way.initial_velocity_max = 1.4
	way.turbulence_enabled = true
	way.turbulence_noise_strength = .35
	way.turbulence_noise_scale = 3.0
	way.scale_min = .5
	way.scale_max = 1.3
	fall.process_material = way
	var flake := QuadMesh.new()
	flake.size = Vector2(size,size)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	m.albedo_color = Color(.94,.97,1.0,.8)
	m.albedo_texture = soft_disc()
	m.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	flake.material = m
	fall.draw_pass_1 = flake
	root.add_child(fall)
	return fall
