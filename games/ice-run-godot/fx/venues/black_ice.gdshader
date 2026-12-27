shader_type spatial;
render_mode cull_back, shadows_disabled, specular_disabled;
// Black ice at night: clear to a metre down, so there is nothing to see but what hangs in it (fracture
// sheets, strings of bubbles) and what lies on top of it (the sky, the skater, her light).
// PRESENTATION ONLY. The rink's edge is the solver's: 56 x 56 m with corners of 9.
#include "res://fx/venues/black_ice_aurora.gdshaderinc"

uniform sampler2D cracks : repeat_enable, filter_linear_mipmap_anisotropic; // 0 on a fracture, rising to 1 between them
uniform sampler2D mirror : source_color, filter_linear, repeat_disable; // the arena's live view of the skaters
uniform float mirror_on = 0.0;
uniform vec3 her_place = vec3(0.0);
uniform vec3 her_light : source_color = vec3(0.35, 0.85, 1.0);
uniform float her_power = 0.0;
uniform vec3 rim_light : source_color = vec3(0.18, 0.80, 1.0);
uniform float rim_power = 1.0;

varying vec3 world;

float hash21(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = world.xz;
	vec3 to_eye = normalize(CAMERA_POSITION_WORLD - world);
	float away = length(CAMERA_POSITION_WORLD - world);
	float edge = length(max(abs(p) - 19.0, 0.0)) - 9.0;
	float outside = smoothstep(0.6, 5.0, edge);

	// The sheet is not quite flat: long, low swells, and a finer ripple close by.
	float e = 0.9;
	float n0 = fold(p * 0.018), nx = fold((p + vec2(e, 0.0)) * 0.018), nz = fold((p + vec2(0.0, e)) * 0.018);
	vec3 face = normalize(vec3((n0 - nx) * 0.045, 1.0, (n0 - nz) * 0.045));
	vec3 up_ray = reflect(-to_eye, face);
	up_ray.y = abs(up_ray.y);

	// Ice gives back 2% from straight above and nearly all of it at a glance. The low end is lifted: a
	// screen cannot show a mirror that dark, and this one is the point of the place.
	float glance = pow(1.0 - clamp(to_eye.y, 0.0, 1.0), 3.2);
	float gives_back = mix(0.20, 0.92, glance);
	float jitter = hash21(FRAGCOORD.xy);
	// Keep the brightest curtains from drowning out blade trails and the skater's reflection.
	vec3 lights = aurora(up_ray, 16, mix(.5, jitter, .65));
	float peak = max(lights.r, max(lights.g, lights.b));
	vec3 above = deep_night(up_ray) * .8 + lights * (.83 / (1.0 + .48 * peak));

	// Down into it. The ray bends at the surface, so depth slides less than it would in air.
	vec2 sink = -to_eye.xz / sqrt(max(1.0 - dot(to_eye.xz, to_eye.xz) / 1.7161, 0.05)) / 1.31;
	float near = 1.0 - smoothstep(10.0, 34.0, away);
	float sheets = 0.0;
	float lit = 0.0;
	if (near > 0.0) {
		// A fracture is a sheet standing in the ice: the same line at every depth, leaning a little. The bright
		// line is where it meets the surface; below, the sheet itself catches light in flakes.
		// Most are hairlines; a few, here and there, run wide.
		float soft = 0.004 + away * 0.0009;
		float bold = smoothstep(0.46, 0.68, fold(p * 0.043 + 0.17));
		float top = 1.0 - smoothstep(0.0, mix(0.006, 0.017, bold) + soft, texture(cracks, p * 0.043).r);
		float fine = 1.0 - smoothstep(0.0, 0.009 + soft, texture(cracks, p.yx * 0.127 + 0.31).r);
		sheets = top * mix(0.42, 1.25, bold) + fine * 0.22;
		for (int k = 0; k < 9; k++) {
			float deep = (float(k) + jitter) * 0.075;
			vec2 q = p + sink * deep;
			float wall = 1.0 - smoothstep(0.0, 0.030, textureLod(cracks, q * 0.043 + deep * 0.010, 0.0).r);
			sheets += wall * exp(-deep * 3.4) * mix(0.05, 0.22, bold) * smoothstep(0.30, 0.75, fold(q * 0.55 + deep));
		}
		for (int k = 0; k < 3; k++) {
			vec2 q = p + sink * (0.10 + float(k) * 0.13);
			vec2 cell = floor(q / 0.85);
			float luck = hash21(cell + 3.1);
			if (luck > 0.90) {
				vec2 mid = (vec2(hash21(cell + 9.7), hash21(cell + 5.3)) * 0.5 + 0.25) * 0.85;
				float r = length(q - cell * 0.85 - mid) / (0.045 + 0.10 * fract(luck * 37.0) * (1.0 - 0.22 * float(k)));
				lit += ((1.0 - smoothstep(0.86, 1.0, r)) * (0.25 + 0.75 * smoothstep(0.45, 0.95, r))) * (0.55 - 0.13 * float(k));
			}
		}
	}

	// Her light goes down into the ice and finds what is in it.
	float reach = length(p - her_place.xz);
	float pool = exp(-reach * reach / 7.0) * her_power;
	float wide = exp(-reach * reach / 60.0) * her_power;
	vec3 inside_tint = mix(vec3(0.16, 0.44, 0.62), her_light, clamp(wide * 1.4, 0.0, 1.0));
	vec3 within = inside_tint * (sheets * 0.42 + lit * 0.20) * near * (0.35 + 2.4 * wide + 1.2 * pool) * (1.0 - glance * 0.8);

	// The live mirror: her, upside down, a little softer the further she is from the ice.
	float softening = smoothstep(.15, 2.8, reach + her_place.y);
	vec2 uv = vec2(SCREEN_UV.x, 1.0 - SCREEN_UV.y) + face.xz * mix(.025, .10, softening);
	vec2 blur = vec2(0.0, mix(.0008, .0024, softening));
	vec4 held = texture(mirror, uv) * 0.5;
	held += (texture(mirror, uv + blur) + texture(mirror, uv - blur)) * 0.25;
	held *= mirror_on;

	// The edge of the sheet: one drawn line of light, and what it spills inward.
	float px = max(fwidth(edge), 0.004);
	float line = 1.0 - smoothstep(0.035, 0.035 + px * 1.5, abs(edge));
	float spill = exp(-max(-edge, 0.0) * 0.85) * step(edge, 0.0) + exp(-max(edge, 0.0) * 1.5) * step(0.0, edge);
	vec3 rim = rim_light * (line * 2.6 + spill * 0.20) * rim_power;

	// Past the edge the lake goes on under blown snow.
	// (These read the mip the distance asks for: at a glance the full-size noise broke up into streaks.)
	float drift = smoothstep(0.42, 0.62, texture(folds, p * 0.021 + 0.4).r * 0.7 + texture(folds, p * 0.09).r * 0.3) * outside;
	float far = smoothstep(45.0, 135.0, away);
	vec3 snow = mix(vec3(0.13, 0.19, 0.30) * (0.8 + 0.4 * texture(folds, p * 0.21).r), horizon * 0.9, far);

	vec3 shown = mix(above * gives_back, held.rgb, clamp(held.a * mix(0.42, 0.85, glance), 0.0, 1.0));
	// The far shore is lost in the same haze as the mountains' feet.
	shown = mix(shown, horizon * 0.62, far * outside);
	ALBEDO = mix(vec3(0.004, 0.008, 0.016), snow, drift * (1.0 - far));
	EMISSION = mix(shown + within + her_light * pool * 0.10, snow * mix(0.20, 0.70, far), drift) + rim;
	ROUGHNESS = mix(0.16, 0.92, drift);
	SPECULAR = mix(0.35, 0.12, drift);
}
