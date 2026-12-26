shader_type spatial;
// The boost on the skater herself: drawn once more over her own meshes (GeometryInstance3D
// .material_overlay), light only at the edges of the body, climbing it. At level 0 fx/boost_fx.gd
// takes the overlay off altogether, so it costs nothing while she is not boosting.
render_mode blend_add, depth_draw_never, cull_back, unshaded, shadows_disabled;

uniform float level : hint_range(0.0, 1.0) = 0.0;
uniform vec3 tint : source_color = vec3(1.0, 0.9, 0.72);
uniform vec3 second : source_color = vec3(0.75, 0.88, 1.0);
uniform float rim_power : hint_range(1.0, 8.0) = 3.2;
uniform float weave : hint_range(0.0, 1.0) = 0.5; // how much of the light is threads rather than an even rim
uniform float climb = 1.1;                        // m/s the threads run up the body

varying vec3 at;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void vertex() {
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	// A hair outside the cloth, so the two surfaces never fight.
	VERTEX += NORMAL * 0.0015;
}

void fragment() {
	float facing = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float rim = pow(1.0 - facing, rim_power);
	float n = noise(vec2(at.x * 9.0 + at.z * 9.0, at.y * 3.2 - TIME * climb));
	float threads = pow(1.0 - abs(n * 2.0 - 1.0), 5.0);
	float light = rim * mix(1.0, 0.35 + 1.5 * threads, weave) + threads * 0.05 * weave;
	vec3 colour = mix(tint, second, smoothstep(0.35, 0.9, n));
	ALBEDO = colour * light * level * 1.35;
	ALPHA = clamp(light * level, 0.0, 1.0);
}
