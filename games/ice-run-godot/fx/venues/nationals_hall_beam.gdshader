shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_back, shadows_disabled;

// The shaft of a moving head: a cone that hangs from its lamp along -y, thickest seen through the middle and gone
// before it gets down to the skaters. The colour is the instance's.

uniform float throw_length = 16.0;
uniform float power = 0.34;
uniform float calm = 1.0;

varying vec3 world_at;

float speck(vec3 p) {
	vec3 q = fract(p*vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y)*q.z);
}

float haze(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f*f*(3.0 - 2.0*f);
	float low = mix(mix(speck(i), speck(i + vec3(1.0, 0.0, 0.0)), f.x), mix(speck(i + vec3(0.0, 1.0, 0.0)), speck(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
	float high = mix(mix(speck(i + vec3(0.0, 0.0, 1.0)), speck(i + vec3(1.0, 0.0, 1.0)), f.x), mix(speck(i + vec3(0.0, 1.0, 1.0)), speck(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
	return mix(low, high, f.z);
}

void vertex() {
	world_at = (MODEL_MATRIX*vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float along = clamp(-UV.y/throw_length, 0.0, 1.0);
	float through = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float body = through*through*sqrt(through);
	float fade = pow(1.0 - along, 1.6)*smoothstep(0.0, 0.02, along);
	// Standing low down and close to a shaft it would fill the picture, so it thins out near the eye.
	float room = smoothstep(2.0, 9.0, length(VERTEX));
	float smoke = 0.62 + 0.5*haze(world_at*vec3(0.55, 0.35, 0.55) + vec3(TIME*0.09, -TIME*0.05, TIME*0.06)*calm);
	ALBEDO = COLOR.rgb*COLOR.rgb;
	ALPHA = clamp(power*body*fade*room*smoke, 0.0, 1.0);
}
