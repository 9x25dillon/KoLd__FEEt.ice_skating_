extends RefCounted
# Shapes the outdoor rinks share: a mountain range round the rink, a broken crag, and the sky.
# Presentation only. Everything is seeded, so a rink looks the same every time.

# A full ring of mountains. Ridges and gullies come from ridged noise over the ground, so each peak
# has spurs and valleys. The ring rises from `inner` to its crest at `crest` and falls away behind.
# `keep(x,z)` (optional) scales the height, to leave a gap where a river runs through.
static func range_mesh(inner: float, crest: float, outer: float, low: float, high: float, seed: int, rough: float = 1.0, keep: Callable = Callable()) -> ArrayMesh:
	var big := FastNoiseLite.new()
	big.seed = seed
	big.frequency = .0105
	big.fractal_type = FastNoiseLite.FRACTAL_RIDGED
	big.fractal_octaves = 3
	var small := FastNoiseLite.new()
	small.seed = seed+1
	small.frequency = .036
	small.fractal_type = FastNoiseLite.FRACTAL_RIDGED
	small.fractal_octaves = 4
	var segs := 288
	var rings := 22
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in segs+1:
		var a := TAU*float(i%segs)/float(segs)
		for j in rings+1:
			var r := lerpf(inner,outer,float(j)/float(rings))
			var x := cos(a)*r
			var z := sin(a)*r
			var up := smoothstep(inner,crest,r) if r < crest else 1.0-.75*smoothstep(crest,outer,r)
			var peak := clampf(big.get_noise_2d(x,z)*.5+.5,0.0,1.0)
			var spur := clampf(small.get_noise_2d(x,z)*.5+.5,0.0,1.0)
			var h := up*(lerpf(low,high,pow(peak,1.4))*(1.0-.38*rough+.62*rough*spur*up))
			if keep.is_valid(): h *= float(keep.call(x,z))
			st.add_vertex(Vector3(x,h-.6,z))
	for i in segs:
		for j in rings:
			var p := i*(rings+1)+j
			var q := p+rings+1
			st.add_index(p); st.add_index(p+1); st.add_index(q)
			st.add_index(q); st.add_index(p+1); st.add_index(q+1)
	st.generate_normals()
	return st.commit()

static func mountain_mat(settings: Dictionary) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/mountain.gdshader")
	for k in settings: m.set_shader_parameter(k,settings[k])
	return m

static func sky(settings: Dictionary) -> Sky:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/outdoor_sky.gdshader")
	for k in settings: m.set_shader_parameter(k,settings[k])
	var s := Sky.new()
	s.sky_material = m
	return s

# A rock about a metre in radius, cut by flat planes the way frost splits it. Its faces are flat.
static func crag_mesh(seed: int, cuts: int = 13) -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed
	var planes: Array[Vector4] = []
	for k in cuts:
		# Spread round the rock, a little more upright than level.
		var y := 1.0-2.0*(float(k)+.5)/float(cuts)
		var a := float(k)*2.39996+rng.randf_range(-.5,.5)
		var s := sqrt(1.0-y*y)
		var n := Vector3(cos(a)*s,y*.8,sin(a)*s).normalized()
		planes.append(Vector4(n.x,n.y,n.z,rng.randf_range(.62,.95)))
	var sphere := SphereMesh.new()
	sphere.radial_segments = 28
	sphere.rings = 16
	var arrays := sphere.get_mesh_arrays()
	var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(-1)
	for i in arrays[Mesh.ARRAY_INDEX]:
		var d := verts[i].normalized()
		var r := 1.25
		for p in planes:
			var along := d.x*p.x+d.y*p.y+d.z*p.z
			if along > .05: r = minf(r,p.w/along)
		st.add_vertex(d*r)
	st.generate_normals()
	return st.commit()
