shader_type spatial;
// The breath scarf: one long ribbon of mist drawn from the lips along the air the skater has just
// skated through. ITS LENGTH IS THE STAMINA BAR (fx/breath_plume.gd): a full breath trails far
// behind, a spent one is a stub at the mouth.
//
// UV.x   0 at the lips .. 1 at the tail   (of what is drawn)
// UV.y   0..1 across
// COLOR  rgb: tint   a: this point's own strength (an exhale is thick, an inhale is thin)
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

uniform float reserve : hint_range(0.0, 1.0) = 1.0;
uniform float boost : hint_range(0.0, 1.0) = 0.0;
uniform float warn : hint_range(0.0, 1.0) = 0.0; // rises as the breath runs out
uniform float gain : hint_range(0.0, 2.0) = 0.8;
uniform float flow = 0.0; // metres of mist that have passed the lips: the texture rides with the breath
uniform vec3 low_tint : source_color = vec3(0.98, 0.62, 0.42);

varying vec3 tint;
varying float strength;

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
	tint = COLOR.rgb;
	strength = COLOR.a;
}

void fragment() {
	float along = UV.x;
	float across = abs(UV.y * 2.0 - 1.0);
	// Strands: long along the ribbon, fine across it, so it reads as drawn-out mist and not a band.
	float s1 = noise(vec2(along * 7.0 - flow * 2.1, UV.y * 5.0));
	float s2 = noise(vec2(along * 17.0 - flow * 4.7, UV.y * 13.0 + 4.0));
	float strands = 0.45 + 0.75 * s1 * (0.55 + 0.6 * s2);
	// The edge is eaten by the same strands, so it frays.
	float edge = 1.0 - smoothstep(0.35 + 0.45 * s1, 1.0, across);
	// Thick at the lips, thinning, with a brighter bead at the very end: that bead is the reading.
	float body = pow(1.0 - along, 0.55);
	float bead = exp(-pow((along - 0.955) / 0.035, 2.0)) * (1.0 - across * across);
	float near = smoothstep(0.2, 0.8, -VERTEX.z);
	float a = (body * strands * edge * 0.52 + bead * 0.55) * strength * gain * near;
	vec3 mist = mix(vec3(0.84, 0.91, 1.0), tint, clamp(boost * 0.85 + 0.10, 0.0, 1.0));
	mist = mix(mist, low_tint, warn * (0.35 + 0.65 * bead));
	ALBEDO = mist * (1.0 + bead * (0.6 + boost * 0.9) + boost * 0.35 * (1.0 - across));
	ALPHA = clamp(a * mix(0.72, 1.0, reserve), 0.0, 0.8);
}
