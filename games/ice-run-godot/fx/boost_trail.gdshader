shader_type spatial;
// The line a boosting blade leaves: light held in the cut, then going out along its length.
// fx/boost_fx.gd builds the strip flat on the ice.
//
// UV.x   metres along the line since it began (the pattern stays on the ice, it does not slide)
// UV.y   0..1 across
// COLOR  rgb: style colour   a: how fresh this point is, 1 just cut .. 0 gone
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

uniform float gain : hint_range(0.0, 3.0) = 1.0;
uniform float shards : hint_range(0.0, 1.0) = 0.7;

varying vec3 tint;
varying float fresh;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

void vertex() {
	tint = COLOR.rgb;
	fresh = COLOR.a;
}

void fragment() {
	float across = abs(UV.y * 2.0 - 1.0);
	// The cut itself: a hairline, hottest where it is newest.
	float cut = exp(-across * across * mix(160.0, 60.0, fresh));
	float glow = exp(-across * across * 7.0) * 0.30;
	// Shards of ice thrown to either side, catching the light one after another as it passes.
	vec2 cell = vec2(floor(UV.x * 26.0), floor(UV.y * 9.0));
	float lucky = hash(cell);
	vec2 in_cell = fract(vec2(UV.x * 26.0, UV.y * 9.0)) - 0.5;
	float spark = step(0.86, lucky) * (1.0 - smoothstep(0.05, 0.42, length(in_cell * vec2(1.0, 0.8))));
	float when = fract(lucky * 7.31 + TIME * 0.8);
	spark *= smoothstep(0.0, 0.08, when) * (1.0 - smoothstep(0.08, 0.5, when)) * (1.0 - across * 0.6);
	float life = fresh * fresh * (3.0 - 2.0 * fresh);
	vec3 hot = mix(tint, vec3(1.0), 0.65 * fresh);
	vec3 light = hot * cut * 1.5 + tint * glow + mix(tint, vec3(1.0), 0.8) * spark * shards * 1.6;
	ALBEDO = light * life * gain;
	ALPHA = clamp(life * (cut + glow + spark), 0.0, 1.0);
}
