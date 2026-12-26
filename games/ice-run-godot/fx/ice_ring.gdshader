shader_type spatial;
// A ring opening on the ice where she left it or came back to it: a frost wave with cracks of light
// behind the front. One flat quad per ring (fx/boost_fx.gd).
//
// Per instance: `age` 0..1, `power` 0..1, `turns` (how many petals the front breaks into), `tint`.
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

instance uniform float age : hint_range(0.0, 1.0) = 0.0;
instance uniform float power : hint_range(0.0, 1.0) = 1.0;
instance uniform float turns : hint_range(0.0, 5.0) = 1.0;
instance uniform vec3 tint : source_color = vec3(0.8, 0.92, 1.0);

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

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) discard;
	float a = atan(p.y, p.x);
	// The front slows as it opens.
	float front = 0.12 + 0.82 * (1.0 - pow(1.0 - age, 2.6));
	float petals = 1.0 + 0.05 * sin(a * max(1.0, turns) * 3.0 + age * 5.0);
	float d = (r * petals - front);
	float ring = exp(-pow(d / mix(0.018, 0.060, age), 2.0));
	float wake = smoothstep(-0.55, 0.0, d) * step(d, 0.0) * 0.22;
	// Hairline cracks run out behind the front, more of them for a bigger jump.
	float spokes = noise(vec2(a * (5.0 + turns * 2.0), r * 3.0 + 2.0));
	float crack = pow(1.0 - abs(spokes * 2.0 - 1.0), 14.0) * smoothstep(front + 0.02, front - 0.25, r) * smoothstep(0.04, 0.16, r);
	float frost = noise(p * 46.0) * 0.5 + 0.5;
	float life = (1.0 - age) * (1.0 - age);
	float light = (ring * frost * 1.3 + wake * frost + crack * 0.8) * life * power;
	ALBEDO = mix(tint, vec3(1.0), ring * 0.5) * light;
	ALPHA = clamp(light, 0.0, 1.0);
}
