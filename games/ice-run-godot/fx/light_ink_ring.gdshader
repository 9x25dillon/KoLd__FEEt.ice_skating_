shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled;
// What a landing or a turn of a spin sends through the ice: a front that runs outward, the ripples behind
// it, and frost thrown from where the blade came down.
// INSTANCE_CUSTOM  age (s), strength 0..1, colour 0..1, how far it goes (m)
uniform vec3 left_light : source_color = vec3(0.05, 0.95, 0.80);
uniform vec3 right_light : source_color = vec3(0.60, 0.28, 1.00);
uniform vec3 hot_light : source_color = vec3(1.0, 0.80, 0.45);

varying float age;
varying float strong;
varying float hue;
varying float goes;

float hash11(float p) {
	p = fract(p * 0.1031);
	p *= p + 33.33;
	return fract(p * (p + p));
}

float smooth_noise(float x) {
	float i = floor(x), f = fract(x);
	return mix(hash11(i), hash11(i + 1.0), f * f * (3.0 - 2.0 * f));
}

void vertex() {
	age = INSTANCE_CUSTOM.x;
	strong = INSTANCE_CUSTOM.y;
	hue = INSTANCE_CUSTOM.z;
	goes = INSTANCE_CUSTOM.w;
}

void fragment() {
	vec2 q = (UV * 2.0 - 1.0) * goes;
	float r = length(q);
	if (r > goes || strong <= 0.0) discard;
	float front = goes * (1.0 - exp(-age * 1.5));
	float gone = exp(-age * 1.35);
	float behind = front - r;
	float crest = exp(-pow(behind / 0.16, 2.0));
	float ripples = step(0.0, behind) * exp(-behind * 1.1) * (0.5 + 0.5 * cos(behind * 9.0)) * 0.35;
	// Frost needles: thin spokes of uneven length, there at once and slow to go.
	float angle = atan(q.y, q.x) / 6.2831853 + 0.5;
	float cell = angle * 34.0;
	float reach = 0.35 + 1.5 * hash11(floor(cell) + 5.0) * strong;
	float needle = exp(-pow((fract(cell) - 0.5) * (2.0 + r * 9.0), 2.0)) * smoothstep(reach, reach * 0.25, r) * smoothstep(0.02, 0.12, r);
	vec3 tint = mix(left_light, right_light, hue);
	vec3 light = tint * (crest * 1.1 + ripples) * gone + mix(hot_light, tint, smoothstep(0.0, 1.2, age)) * needle * exp(-age * 0.75) * 0.8;
	ALBEDO = light * strong * (1.0 - smoothstep(goes * 0.72, goes, r));
	ALPHA = 1.0;
}
