shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;

// The frozen sea: plates of old ice with refrozen leads between them, wind-packed snow on top, and a haze that
// takes the last of it into the sky so the sheet has no edge.

uniform vec3 snow_tint : source_color = vec3(0.72, 0.79, 0.90);
uniform vec3 ice_tint : source_color = vec3(0.33, 0.47, 0.60);
uniform vec3 lead_tint : source_color = vec3(0.05, 0.09, 0.15);
uniform vec3 haze_tint : source_color = vec3(0.86, 0.58, 0.44);
uniform vec3 sun_tint : source_color = vec3(1.0, 0.60, 0.32);
uniform vec2 sun_way = vec2(-0.5, -0.866);
uniform float floe = 15.0;     // metres across a plate of ice
uniform float haze_from = 170.0;
uniform float haze_to = 620.0;

varying vec3 at;
varying vec3 facing;

vec2 hash22(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + vec3(33.33));
	return fract((q.xx + q.yz) * q.zy);
}

float cloudy(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (vec2(3.0) - 2.0 * f);
	float lo = mix(hash22(i).x, hash22(i + vec2(1.0, 0.0)).x, f.x);
	float hi = mix(hash22(i + vec2(0.0, 1.0)).x, hash22(i + vec2(1.0, 1.0)).x, f.x);
	return mix(lo, hi, f.y);
}

// x: how far to the nearest crack, in plates. y: a number of the plate's own.
vec2 plates(vec2 p) {
	vec2 cell = floor(p);
	vec2 f = fract(p);
	vec2 nearest = vec2(0.0);
	float best = 8.0;
	float own = 0.0;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 g = vec2(float(i), float(j));
			vec2 o = hash22(cell + g);
			vec2 r = g + o - f;
			float d = dot(r, r);
			if (d < best) {
				best = d;
				nearest = r;
				own = o.x;
			}
		}
	}
	float edge = 8.0;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 g = vec2(float(i), float(j));
			vec2 r = g + hash22(cell + g) - f;
			vec2 between = r - nearest;
			float gap = dot(between, between);
			if (gap > 0.0001) {
				edge = min(edge, dot(0.5 * (nearest + r), between / sqrt(gap)));
			}
		}
	}
	return vec2(max(edge, 0.0), own);
}

void vertex() {
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = mat3(MODEL_MATRIX) * NORMAL;
}

void fragment() {
	vec3 n = normalize(facing);
	vec2 p = at.xz;
	float out_there = length(p);
	float close = 1.0 - smoothstep(40.0, 170.0, length(VERTEX));

	vec2 bent = p + (vec2(cloudy(p * 0.13), cloudy(p * 0.13 + vec2(17.0))) - vec2(0.5)) * 9.0;
	vec2 plate = plates(bent / floe);
	float blur = fwidth(bent.x / floe) + fwidth(bent.y / floe);
	float crack = 1.0 - smoothstep(0.012, 0.05 + blur, plate.x);
	// Only some of the plates have drawn apart far enough to show dark water that froze again.
	float opened = crack * smoothstep(0.45, 0.75, cloudy(p * 0.031 + vec2(4.0)));

	float drift = cloudy(p * vec2(0.09, 0.05)) * 0.6 + cloudy(p * vec2(0.42, 0.20) + vec2(9.0)) * 0.4;
	float cover = smoothstep(0.30, 0.62, drift + (plate.y - 0.5) * 0.25);
	cover *= 1.0 - crack * 0.6;
	// The faces of the ridges are clean blue ice.
	float steep = smoothstep(0.04, 0.32, 1.0 - n.y);
	cover *= 1.0 - steep * 0.75;

	vec3 tint = mix(ice_tint * (0.8 + 0.4 * plate.y), snow_tint * (0.86 + 0.2 * drift), cover);
	tint = mix(tint, lead_tint, opened * (1.0 - steep));

	// Sastrugi: long low ripples the wind has cut across its own direction.
	float h0 = cloudy(p * vec2(1.10, 0.36));
	float hx = cloudy((p + vec2(0.22, 0.0)) * vec2(1.10, 0.36));
	float hz = cloudy((p + vec2(0.0, 0.22)) * vec2(1.10, 0.36));
	vec3 bump = vec3(h0 - hx, 0.0, h0 - hz) * 1.1 * close * cover;

	float lost = smoothstep(haze_from, haze_to, out_there);
	float sunward = pow(max(dot(p / max(out_there, 1.0), normalize(sun_way)), 0.0), 7.0);
	vec3 haze = mix(haze_tint, sun_tint, sunward * 0.7);

	ALBEDO = tint * (1.0 - lost);
	EMISSION = haze * lost * 0.82 + sun_tint * sunward * (1.0 - lost) * 0.05 * smoothstep(50.0, 170.0, out_there);
	ROUGHNESS = mix(mix(0.24, 0.80, cover), 0.10, opened * (1.0 - steep) * (1.0 - lost));
	SPECULAR = 0.4 * (1.0 - lost);
	NORMAL = normalize(NORMAL + (VIEW_MATRIX * vec4(bump, 0.0)).xyz);
}
