shader_type spatial;
render_mode cull_disabled;
// Weathered poured concrete & damp industrial asphalt for the Water Treatment Works
// (scripts/treatment_works.gd). Triplanar world-space mapping: no UVs required, works on both
// standalone meshes and MultiMesh instances. Presentation only.
uniform vec3 base_tint : source_color = vec3(.49,.53,.52);
uniform float base_roughness = .90;
uniform float formwork = 1.0;
uniform float damp_band = 1.0;
uniform float grain_scale = 1.0;

varying vec3 wpos;
varying vec3 wnorm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float tri(vec3 p, vec3 w) {
	return noise(p.yz) * w.x + noise(p.xz) * w.y + noise(p.xy) * w.z;
}

float surface_h(vec3 p, vec3 w) {
	return tri(p * 1.4 * grain_scale, w) * .52
		+ tri(p * 5.8 * grain_scale, w) * .30
		+ tri(p * 19.0 * grain_scale, w) * .18;
}

void fragment() {
	vec3 w = pow(abs(wnorm), vec3(4.0));
	w /= max(w.x + w.y + w.z, 1e-4);

	float h = surface_h(wpos, w);
	float grit = tri(wpos * 34.0 * grain_scale, w);
	vec3 col = base_tint * (.86 + .24 * h + .07 * (grit - .5));

	// Vertical poured-concrete panel seams, tie-rod dimples, and rain streaks.
	float vertical = 1.0 - smoothstep(.35, .75, abs(wnorm.y));
	float horiz_u = (w.x > w.z) ? wpos.z : wpos.x;
	float seam_x = 1.0 - smoothstep(.015, .05, abs(fract(horiz_u / 3.2 + .5) - .5) * 3.2);
	float seam_y = 1.0 - smoothstep(.015, .045, abs(fract(wpos.y / 1.2 + .5) - .5) * 1.2);
	float seams = max(seam_x, seam_y) * vertical * formwork;
	col *= 1.0 - seams * .22;

	// Subtle vertical rain/mineral runoff streaks down basin walls & piers.
	float streak = smoothstep(.52, .88, noise(vec2(horiz_u * 1.9, wpos.y * .16 + 3.1)));
	col *= 1.0 - streak * vertical * formwork * .14;

	// Damp darkened splash zone just above the frozen basin ice + faint efflorescence salt rim.
	float ice_line = wpos.y + (tri(wpos * 4.2, w) - .5) * .09;
	float wet = (1.0 - smoothstep(.0, .38, ice_line)) * vertical * damp_band;
	float salt = smoothstep(.26, .42, ice_line) * (1.0 - smoothstep(.45, .72, ice_line)) * vertical * damp_band;
	salt *= smoothstep(.42, .75, tri(wpos * 3.6 + 7.2, w));
	col *= 1.0 - wet * .32;
	col = mix(col, vec3(.84, .87, .89), salt * .26);

	// Broad damp puddles on horizontal tarmac / concrete decks.
	float flat_top = smoothstep(.75, .95, abs(wnorm.y));
	float puddle = smoothstep(.66, .84, noise(wpos.xz * .09 + 4.3)) * flat_top * (1.0 - formwork);
	col *= 1.0 - puddle * .28;

	// World-space procedural bump transformed cleanly to view space for camera-stable highlights.
	float e = .045;
	vec3 grad = vec3(
		surface_h(wpos + vec3(e, 0.0, 0.0), w) - h,
		surface_h(wpos + vec3(0.0, e, 0.0), w) - h,
		surface_h(wpos + vec3(0.0, 0.0, e), w) - h
	);
	vec3 grad_view = mat3(VIEW_MATRIX) * grad;
	NORMAL = normalize(NORMAL - grad_view * .018 / e);

	ALBEDO = col;
	float rough = mix(base_roughness + .06 * (h - .5), .42, wet * .85);
	ROUGHNESS = clamp(mix(rough, .20, puddle * .88), .16, .98);
	SPECULAR = mix(mix(.32, .52, wet), .62, puddle);
}
