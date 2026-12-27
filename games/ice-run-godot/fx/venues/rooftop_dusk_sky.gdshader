shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled;

// The sky as a dome seen from inside: amber where the sun went down, violet overhead, thin cloud lit from
// below, and as the evening goes on the first stars. It writes depth, or the engine's own sky would cover it.

uniform float evening = 0.0;     // 0 at sunset, 1 at night
uniform vec3 sunset = vec3(-0.906, 0.0, -0.423);
uniform vec3 amber : source_color = vec3(1.0, 0.62, 0.32);
uniform vec3 rose : source_color = vec3(0.72, 0.31, 0.42);
uniform vec3 violet : source_color = vec3(0.23, 0.16, 0.40);
uniform vec3 night : source_color = vec3(0.05, 0.04, 0.14);

varying vec3 look;

float hash12(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += vec3(dot(q, q.yzx + vec3(33.33)));
	return fract((q.x + q.y) * q.z);
}

float smooth_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 s = f * f * (vec2(3.0) - 2.0 * f);
	float below = mix(hash12(i), hash12(i + vec2(1.0, 0.0)), s.x);
	float above = mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), s.x);
	return mix(below, above, s.y);
}

float billow(vec2 p) {
	vec2 q = p;
	float sum = 0.0;
	float weight = 0.5;
	for (int i = 0; i < 4; i++) {
		sum += smooth_noise(q) * weight;
		q = q * 2.03 + vec2(17.3, 9.1);
		weight *= 0.5;
	}
	return sum;
}

void vertex() {
	look = VERTEX;
}

void fragment() {
	vec3 d = normalize(look);
	float up = clamp(d.y, 0.0, 1.0);
	float toward = dot(normalize(d.xz + vec2(0.0001)), sunset.xz) * 0.5 + 0.5;

	// The horizon is the same sum as the haze over the city.
	vec3 low = mix(mix(violet, rose, toward), amber, pow(toward, 5.0));
	vec3 col = mix(low, mix(violet, rose, toward * 0.75), smoothstep(0.0, 0.17, up));
	col = mix(col, violet, smoothstep(0.09, 0.36, up));
	col = mix(col, night, smoothstep(0.24, 0.88, up));
	col += amber * exp(-up * 15.0) * pow(toward, 16.0) * 0.55;

	// Long thin cloud, drawn out across the sunset and drifting too slowly to notice.
	vec2 plane = d.xz / (up + 0.14);
	vec2 drawn = vec2(dot(plane, vec2(0.423, -0.906)) * 0.55, dot(plane, vec2(0.906, 0.423)) * 2.3);
	float cloud = smoothstep(0.47, 0.72, billow(drawn + vec2(TIME * 0.004, 3.0)));
	cloud *= smoothstep(0.015, 0.10, up) * (1.0 - smoothstep(0.32, 0.62, up));
	vec3 lining = mix(violet * 0.62, mix(rose, amber, 0.55) * 0.95, pow(toward, 2.2));
	col = mix(col, lining, cloud * 0.62);
	col *= mix(1.0, 0.56, evening);

	// The moon, up in the east as it should be when the sun has just gone.
	vec3 moon = normalize(vec3(0.86, 0.23, 0.30));
	float off = acos(clamp(dot(d, moon), -1.0, 1.0));
	float disc = (1.0 - smoothstep(0.0165, 0.0182, off)) * (1.0 - cloud * 0.6);
	float seas = smoothstep(0.35, 0.75, smooth_noise(d.yz * 95.0));
	col = mix(col, vec3(1.0, 0.80, 0.60) * (1.05 - 0.28 * seas), disc);
	col += vec3(1.0, 0.62, 0.42) * 0.09 * exp(-off * 13.0);

	vec3 grid = d * 130.0;
	vec3 cell = floor(grid);
	float pick = hash12(cell.xy + cell.z * vec2(31.7, 57.3));
	float star = step(0.993, pick) * (1.0 - smoothstep(0.08, 0.40, length(grid - cell - vec3(0.5))));
	col += vec3(0.76, 0.83, 1.0) * star * smoothstep(0.20, 0.55, up) * mix(0.18, 0.85, evening) * (1.0 - cloud);

	ALBEDO = col;
}
