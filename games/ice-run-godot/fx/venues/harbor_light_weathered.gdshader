shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;

// Everything the harbour is built of. Planks, courses and grain are worked out from world position, so nothing
// tiles and no texture is needed; snow lies on whatever faces the sky and rime gathers low down by the ice.
// The paint itself is the vertex (or instance) colour.

uniform int kind = 1; // 0 deck, 1 upright boards, 2 lying boards, 3 coursed stone, 4 raw rock, 5 shingles, 6 plain
uniform vec3 base_tint : source_color = vec3(1.0, 1.0, 1.0);
uniform vec3 worn_tint : source_color = vec3(0.46, 0.45, 0.45);
uniform vec3 snow_tint : source_color = vec3(0.84, 0.89, 0.97);
uniform vec3 band_tint : source_color = vec3(0.66, 0.10, 0.08);
uniform float band_height = 0.0; // metres of each painted band, 0 for none
uniform float band_from = 0.0;
uniform float board = 0.24;      // metres across one plank or course
uniform float run = 3.6;         // metres along it to the next joint
uniform float girth = 0.0;       // metres round, for a tower: its courses follow UV.x instead of the wall's own direction
uniform float snow = 0.6;
uniform float wear = 0.45;
uniform float frost = 0.35;
uniform float rough = 0.86;

varying vec3 at;
varying vec3 facing;

float hash21(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += dot(q, q.yzx + vec3(33.33));
	return fract((q.x + q.y) * q.z);
}

float hash31(vec3 p) {
	vec3 q = fract(p * 0.1031);
	q += dot(q, q.zyx + vec3(31.32));
	return fract((q.x + q.y) * q.z);
}

float cloudy(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (vec3(3.0) - 2.0 * f);
	float x00 = mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x);
	float x10 = mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x);
	float x01 = mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x);
	float x11 = mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x);
	return mix(mix(x00, x10, f.y), mix(x01, x11, f.y), f.z);
}

// A seam that fades out before it gets thinner than a pixel, so far walls stay calm.
float seam(float where_at, float width, float spread) {
	float off = abs(fract(where_at) - 0.5);
	float soft = clamp(spread, 0.0001, 0.5);
	return smoothstep(0.5 - width - soft, 0.5 - width * 0.35, off) * (1.0 - clamp(spread * 2.2, 0.0, 1.0));
}

void vertex() {
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = mat3(MODEL_MATRIX) * NORMAL;
}

void fragment() {
	vec3 n = normalize(facing);
	float level = length(n.xz);
	vec3 side = level > 0.05 ? vec3(n.z, 0.0, -n.x) / level : vec3(1.0, 0.0, 0.0);
	float along = girth > 0.0 ? UV.x * girth : dot(at, side);
	float distant = length(VERTEX);
	float close = 1.0 - smoothstep(14.0, 52.0, distant);

	float age = cloudy(at * 0.55) * 0.6 + cloudy(at * 2.3 + vec3(5.1)) * 0.4;
	vec3 paint_tint = pow(max(COLOR.rgb, vec3(0.0)), vec3(2.2)) * base_tint;
	if (band_height > 0.0) {
		float band = (at.y - band_from) / band_height + (age - 0.5) * 0.012;
		float odd = mod(floor(band), 2.0);
		paint_tint = mix(band_tint, paint_tint, odd);
	}

	// x counts the planks or courses, y runs along them in metres.
	vec2 lay = vec2(at.x / board, at.z);
	vec3 across_way = vec3(1.0, 0.0, 0.0);
	if (kind == 1) {
		lay = vec2(along / board, at.y);
		across_way = side;
	} else if (kind == 2 || kind == 3) {
		lay = vec2(at.y / board, along);
		across_way = vec3(0.0, 1.0, 0.0);
	} else if (kind == 5) {
		lay = vec2(at.y / max(level, 0.3) / board, along);
		across_way = vec3(0.0, 1.0, 0.0);
	}
	float row = floor(lay.x);
	float joint = lay.y / run + hash21(vec2(row, 7.0)) * 9.0;
	float own = hash21(vec2(row, floor(joint)));
	float lines = 0.0;
	float lip = 0.0;
	float grain = 0.0;
	if (kind != 4 && kind != 6) {
		float width = kind == 3 ? 0.07 : 0.045;
		float seam_row = seam(lay.x, width, fwidth(lay.x));
		float seam_joint = seam(joint, min(0.012 / run, 0.2), fwidth(lay.y) / run);
		lines = max(seam_row, seam_joint * 0.8);
		lip = (fract(lay.x) - 0.5) * 2.0;
		lip = lip * lip * lip;
		if (kind != 3) {
			grain = cloudy(vec3(lay.x * board * 34.0, lay.y * 1.3, own * 40.0)) * close;
		}
	}

	float bare = smoothstep(1.02 - wear, 1.24 - wear, age + (own - 0.5) * 0.4);
	vec3 tint = mix(paint_tint * (0.80 + 0.36 * own), worn_tint * (0.75 + 0.4 * own), bare * 0.75);
	tint *= 1.0 - grain * 0.32;
	tint *= 1.0 - lines * 0.72;

	vec3 bump = across_way * lip * 0.28 * close * (kind == 4 || kind == 6 ? 0.0 : 1.0);
	if (kind == 4) {
		// Rock and ice blocks: broken planes from the slope of the noise.
		float here = cloudy(at * 1.7) + cloudy(at * 5.0) * 0.4;
		vec3 slope = vec3(cloudy((at + vec3(0.12, 0.0, 0.0)) * 1.7) + cloudy((at + vec3(0.12, 0.0, 0.0)) * 5.0) * 0.4 - here,
			cloudy((at + vec3(0.0, 0.12, 0.0)) * 1.7) + cloudy((at + vec3(0.0, 0.12, 0.0)) * 5.0) * 0.4 - here,
			cloudy((at + vec3(0.0, 0.0, 0.12)) * 1.7) + cloudy((at + vec3(0.0, 0.0, 0.12)) * 5.0) * 0.4 - here);
		bump = -slope * 2.4 * (0.35 + 0.65 * close);
		tint *= 0.62 + 0.6 * smoothstep(0.35, 1.05, here);
	}

	// Snow: drifted where the wind leaves it, thinner where feet and weather have cleared it.
	float drift = cloudy(vec3(at.x * 0.42, at.y * 0.3, at.z * 0.42) + vec3(11.0)) * 0.65 + cloudy(at * 1.9) * 0.35;
	float up = smoothstep(0.30, 0.72, n.y + (drift - 0.5) * 0.45);
	float cover = up * smoothstep(1.0 - snow, 1.22 - snow, drift + (1.0 - lines) * 0.12);
	float low = 1.0 - smoothstep(0.1, 2.2, at.y);
	float rime = frost * (0.25 + 0.75 * low) * smoothstep(0.34, 0.74, drift + lines * 0.3);
	float white = clamp(cover + rime * (1.0 - cover), 0.0, 1.0);
	tint = mix(tint, snow_tint * (0.86 + 0.16 * drift), white);

	ALBEDO = tint;
	ROUGHNESS = clamp(mix(rough - (1.0 - own) * 0.10 + grain * 0.08, 0.88, white), 0.08, 1.0);
	SPECULAR = mix(0.42, 0.3, white);
	NORMAL = normalize(NORMAL + (VIEW_MATRIX * vec4(bump * (1.0 - cover * 0.8), 0.0)).xyz);
}
