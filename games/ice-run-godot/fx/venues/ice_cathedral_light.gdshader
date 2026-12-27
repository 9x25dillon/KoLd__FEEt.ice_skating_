shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, skip_vertex_transform;

// Light you can see: a ray hanging in the cold air (kind 0), the rose window lying on the ice (1), a lancet lying on
// the ice (2). The instance's colour is the light's, its alpha how strong that one is.
// A ray is one narrow ribbon that turns about its own length to face the camera. One that comes near the camera fades
// and then folds away to nothing, so there is never a veil between the player and the skater.

uniform int kind = 0;
uniform float power = 0.3;

varying vec3 world_at;
varying float seen;
varying float luck;

float hash12(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float mist2(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float low = mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x);
	float high = mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x);
	return mix(low, high, f.y);
}

void vertex() {
	vec3 from = MODEL_MATRIX[3].xyz;
	luck = hash12(from.xz * 0.37 + from.y);
	seen = 1.0;
	if (kind == 0) {
		// The ribbon's local -y is the way the ray falls, as long as the ray is; its x is as long as the ray is wide.
		vec3 fall = -MODEL_MATRIX[1].xyz;
		float broad = length(MODEL_MATRIX[0].xyz);
		float along = clamp(dot(CAMERA_POSITION_WORLD - from, fall) / max(dot(fall, fall), 0.001), 0.0, 1.0);
		seen = smoothstep(10.0, 28.0, distance(CAMERA_POSITION_WORLD, from + fall * along));
		vec3 middle = from + fall * UV.y;
		vec3 side = cross(fall, middle - CAMERA_POSITION_WORLD);
		side /= max(length(side), 0.0001);
		world_at = middle + side * (UV.x - 0.5) * broad * mix(0.75, 1.35, UV.y);
		if (seen <= 0.0) {
			world_at = from;
		}
	} else {
		world_at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	}
	VERTEX = (VIEW_MATRIX * vec4(world_at, 1.0)).xyz;
	NORMAL = (VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
}

void fragment() {
	vec3 tint = COLOR.rgb;
	float amount = 0.0;
	if (kind == 0) {
		float across = clamp(1.0 - abs(UV.x * 2.0 - 1.0), 0.0, 1.0);
		across = across * across * (3.0 - 2.0 * across);
		float along = smoothstep(0.0, 0.10, UV.y) * mix(1.0, 0.18, UV.y);
		along *= smoothstep(-0.1, 3.0, world_at.y);
		// Slow veils of frozen mist drift through it.
		float veil = mist2(vec2(UV.x * 1.6 + luck * 19.0, UV.y * 5.0 - TIME * 0.018));
		veil = 0.62 + 0.38 * veil + 0.16 * mist2(vec2(UV.x * 5.0 + luck * 7.0, UV.y * 2.0 + TIME * 0.011));
		amount = across * along * veil * seen;
	} else if (kind == 1) {
		vec2 p = (UV - 0.5) * 2.0;
		float r = length(p);
		float s = atan(p.y, p.x) / TAU * 12.0;
		float id = floor(s + 0.5);
		float off = (s - id) * TAU / 12.0;
		float odd = mod(id + 12.0, 2.0);
		vec3 heart = vec3(1.0, 0.70, 0.32);
		vec3 petal = mix(vec3(1.0, 0.34, 0.26), vec3(0.62, 0.34, 0.86), odd);
		vec3 outer = vec3(0.22, 0.46, 1.0);
		tint = mix(heart, petal, smoothstep(0.12, 0.40, r));
		tint = mix(tint, outer, smoothstep(0.52, 0.68, r));
		// The same bars as the window, thrown a long way and gone soft.
		float spoke = smoothstep(0.0, 0.055, r * sin(max(TAU / 24.0 - abs(off), 0.0)));
		float rings = smoothstep(0.0, 0.05, abs(r - 0.59)) * smoothstep(0.0, 0.04, abs(r - 0.15));
		float roundel = 1.0 - smoothstep(0.11, 0.21, length(vec2(r * cos(off) - 0.775, r * sin(off))));
		float field = r < 0.59 ? mix(1.0, spoke, smoothstep(0.10, 0.18, r)) : 0.22 + 0.78 * roundel;
		amount = field * mix(0.45, 1.0, rings) * (1.0 - smoothstep(0.72, 1.0, r));
		amount *= 0.72 + 0.28 * mist2(p * 3.0 + vec2(TIME * 0.012, 0.0));
	} else {
		float x = abs(UV.x * 2.0 - 1.0);
		float head = clamp((UV.y - 0.66) / 0.32, 0.0, 1.0);
		float half_wide = sqrt(max(1.0 - head * head * (1.6 - 0.6 * head), 0.0));
		amount = (1.0 - smoothstep(half_wide - 0.55, half_wide, x)) * smoothstep(0.0, 0.22, UV.y) * (1.0 - smoothstep(0.86, 1.0, UV.y));
		vec2 g = vec2(UV.x * 2.6 + UV.y * 5.0, UV.x * 2.6 - UV.y * 5.0);
		vec2 f = abs(fract(g) - 0.5);
		amount *= 0.72 + 0.28 * (1.0 - smoothstep(0.36, 0.5, max(f.x, f.y)));
	}
	ALBEDO = tint;
	ALPHA = clamp(amount * power * COLOR.a, 0.0, 1.0);
}
