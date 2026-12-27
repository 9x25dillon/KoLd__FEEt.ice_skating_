extends "res://fx/venues/national_base.gd"
# The Ice Remembers: a lake at midnight, frozen black. No boards, no stands, one drawn line of light where the
# sheet ends, slabs of ice pushed up round it, and the northern lights above and below. What she skates stays
# lit (fx/light_ink.gd), and by the end the room is mostly her drawing.

const CLEAR := 3.2          # m past the edge before the first slab

var sheet_look: ShaderMaterial
var night_look: ShaderMaterial
var shard_look: ShaderMaterial
var ridge_look: ShaderMaterial
var ink
var host
var glow: OmniLight3D
var portrait: OmniLight3D
var glow_tint := Color(.35,.85,1.0)
var risen := 0.0            # the last shot, 0 on the ice to 1 above it

func _init(arena, parent: Node3D) -> void:
	super(arena,parent)
	kind = "black-ice"

func hides() -> Array:
	return ["boards","floor","glass","hall","roof"]

func sky() -> Dictionary: return {}
func key_light() -> Vector3: return Vector3(-38,148,0)

func build(_stones: Array) -> void:
	var folds := NoiseTexture2D.new()
	folds.width = 512
	folds.height = 512
	folds.seamless = true
	folds.generate_mipmaps = true
	var way := FastNoiseLite.new()
	way.seed = 1225
	way.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	way.frequency = .012
	way.fractal_octaves = 3
	folds.noise = way
	# 0 along a fracture, 1 in the middle of a floe: the borders of a warped cell pattern.
	var broken := FastNoiseLite.new()
	broken.seed = 31
	broken.noise_type = FastNoiseLite.TYPE_CELLULAR
	broken.cellular_return_type = FastNoiseLite.RETURN_DISTANCE2_SUB
	broken.cellular_distance_function = FastNoiseLite.DISTANCE_EUCLIDEAN
	broken.frequency = .0075
	broken.fractal_type = FastNoiseLite.FRACTAL_NONE
	broken.domain_warp_enabled = true
	broken.domain_warp_amplitude = 26.0
	broken.domain_warp_frequency = .011
	var cracks := NoiseTexture2D.new()
	cracks.width = 1024
	cracks.height = 1024
	cracks.seamless = true
	cracks.seamless_blend_skirt = .08
	cracks.generate_mipmaps = true
	cracks.noise = broken
	night_look = venue_shader("black_ice_sky",{"folds":folds})
	if night_look!=null: dome(night_look)
	sheet_look = venue_shader("black_ice",{"folds":folds,"cracks":cracks})
	if sheet_look!=null:
		var lake := PlaneMesh.new()
		lake.size = Vector2(290,290)
		put(lake,Transform3D(Basis.IDENTITY,Vector3(0,.006,0)),sheet_look,false)
	shard_look = venue_shader("black_ice_shard",{"folds":folds})
	if shard_look!=null: slabs()
	ridges(folds)
	var dust := snowfall(220,Vector3(.12,0,.05),.018,7.0)
	dust.layers = 1
	glow = light(Vector3(0,.5,0),glow_tint,0.0,6.5)
	# The one lamp that is for her: soft, a little warm, from the camera's shoulder.
	portrait = light(Vector3(0,3,0),Color(1.0,.93,.86),0.0,9.0)
	host = a.get_parent().get_parent() if a.get_parent()!=null else null
	if host!=null and host.get("link")!=null and ResourceLoader.exists("res://fx/light_ink.gd"):
		ink = load("res://fx/light_ink.gd").new()
		root.add_child(ink)
		ink.attach(host)

# Slabs in clumps, leaning out, none where they could stand between the camera and the ice.
func slabs() -> void:
	# A slab, not a crystal: near enough one thickness all the way, and snapped off across the top.
	var crystal := lathe(PackedVector2Array([Vector2(.5,0),Vector2(.49,.55),Vector2(.45,.96),Vector2(.38,1.0),Vector2(0,1.0)]),5,false)
	var places: Array[Transform3D] = []
	var colors: Array[Color] = []
	var gels: Array[Color] = [Color(.10,.85,.80),Color(.12,.58,1.0),Color(.26,.40,1.0),Color(.12,.76,1.0)]
	for seat in round_rink(CLEAR,4.6):
		var clump := rng.randi_range(2,4)
		var gel: Color = gels[rng.randi_range(0,gels.size()-1)]
		var big := rng.randf_range(.55,1.0)
		var out := seat.basis.z
		for k in clump:
			var tall := big*rng.randf_range(1.1,4.6)*(1.0 if k==0 else .55)
			var wide := tall*rng.randf_range(.20,.34)
			var at := seat.origin+out*rng.randf_range(0.0,3.6)+seat.basis.x*rng.randf_range(-1.7,1.7)
			var lean := Basis(seat.basis.x,rng.randf_range(.05,.42))*Basis(out,rng.randf_range(-.30,.30))
			# The break across the top runs uphill: the slab is sheared, and its foot sinks to match.
			var broke := tall*rng.randf_range(.16,.52)*(1.0 if rng.randf()<.5 else -1.0)
			var cut := Basis(Vector3(wide*1.9,broke,0),Vector3(0,tall,0),Vector3(0,broke*.25,wide*.50))
			places.append(Transform3D(lean*Basis(Vector3.UP,rng.randf_range(0,TAU))*cut,at-Vector3(0,.12+absf(broke)*.62,0)))
			colors.append(gel)
	scatter(crystal,places,shard_look,colors,true)

# Mountains all the way round, far enough that they only cut the lights off.
func ridges(folds: Texture2D) -> void:
	var shape := FastNoiseLite.new()
	shape.seed = 77
	shape.frequency = 1.0
	shape.fractal_octaves = 4
	var high := func(u: float) -> float:
		var t := u*TAU
		return 7.0+20.0*pow(clampf(.5+.75*shape.get_noise_2d(cos(t)*2.2,sin(t)*2.2),0.0,1.0),1.5)
	var place := func(u: float, v: float) -> Vector3:
		var t := u*TAU
		var r := lerpf(104.0,136.0,v)
		var rough := shape.get_noise_2d(cos(t)*9.0+v*2.0,sin(t)*9.0-v)*4.0*v
		return Vector3(cos(t)*r,-.5+(high.call(u)+rough)*pow(v,.85),sin(t)*r)
	ridge_look = venue_shader("black_ice_ridge",{"folds":folds})
	if ridge_look!=null: put(sheet(360,10,place),Transform3D.IDENTITY,ridge_look,false)

func animate(dt: float) -> void:
	super(dt)
	var surge := 0.0
	if ink!=null:
		ink.flash_policy = flash_policy
		ink.drive(dt)
		surge = ink.surge
	for look in [night_look,sheet_look,shard_look,ridge_look]:
		if look==null: continue
		look.set_shader_parameter("night",clock)
		look.set_shader_parameter("surge",surge)
	if host==null or host.get("skater")==null or sheet_look==null:
		return
	if a.mirror_view!=null:
		sheet_look.set_shader_parameter("mirror",a.mirror_view.get_texture())
		sheet_look.set_shader_parameter("mirror_on",1.0)
	var her: Vector3 = host.skater.global_position
	var state = host.frame.get("state")
	var pace := 0.0
	if state is Dictionary: pace = Vector2(float(state.vel.x),float(state.vel.y)).length()
	var bright := clampf(.45+pace*.09+surge*.5,0.0,1.4)
	sheet_look.set_shader_parameter("her_place",her)
	sheet_look.set_shader_parameter("her_power",bright)
	sheet_look.set_shader_parameter("her_light",glow_tint)
	if glow!=null:
		glow.position = her+Vector3(0,-.15,0)
		glow.light_energy = bright*.30
	var lens: Camera3D = host.camera
	if portrait!=null and lens!=null:
		var toward := (lens.global_position-her)*Vector3(1,0,1)
		toward = toward.normalized() if toward.length()>.1 else Vector3.BACK
		portrait.position = her+toward*2.6+toward.cross(Vector3.UP)*1.3+Vector3(0,2.5,0)
		portrait.light_energy = 1.9
	last_shot(lens,dt)

# The programme is over: the camera climbs off the ice until her whole drawing is under it, and goes slowly
# round while it is lit again. scripts/main.gd has already placed the camera this frame (this node runs after
# it, being further down the tree) and places it afresh the next, so letting go is all it takes to give it back.
func last_shot(lens: Camera3D, dt: float) -> void:
	var over: bool = ink!=null and ink.finale>=0.0 and lens!=null and not host.podium.visible and not host.kiss_cry.visible
	if not over:
		risen = 0.0
		return
	risen = minf(1.0,risen+dt/4.2)
	var share := smoothstep(0.0,1.0,risen)
	var round_it := .55+clock*.030
	# As high and as far back as it takes to hold everything she drew.
	var middle := Vector3.ZERO
	var wide := 14.0
	if ink.drawn_high.x>=ink.drawn_low.x:
		var box: Vector3 = ink.drawn_high-ink.drawn_low
		middle = (ink.drawn_low+ink.drawn_high)*.5
		wide = clampf(Vector2(box.x,box.z).length()*.5,7.0,28.0)
	middle.y = 0.0
	var high := middle+Vector3(sin(round_it),0,cos(round_it))*(wide*1.20+6.0)+Vector3(0,wide*1.12+5.0,0)
	var facing := Quaternion(Basis.looking_at(middle-high))
	var from := Quaternion(lens.global_basis.orthonormalized())
	lens.global_transform = Transform3D(Basis(from.slerp(facing,share)),lens.global_position.lerp(high,share))
	lens.fov = lerpf(lens.fov,54.0,share)
	a.update_mirror(lens)
