shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;
// One faint skin of glass per roof. The glazing bars, the snow banked along them, the frost creeping in from the
// putty and the beads of condensation are all worked out here, so the whole vault is a few triangles and one blend.
// v runs up the slope on every roof, which is how the snow knows which side of a bar to lie on.

uniform vec2 count = vec2(80.0, 16.0);        // panes along u and up v
uniform vec2 pane_size = vec2(1.45, 1.55);    // metres, where the glass is an upright gable
uniform float upright = 0.0;                  // 1 sets the panes out in world metres instead of by UV
uniform float opening = 0.0;                  // radius of the hole the dome stands over
uniform vec4 glass_tint : source_color = vec4(0.17, 0.31, 0.47, 1.0);
uniform vec4 bar_tint : source_color = vec4(0.66, 0.74, 0.80, 1.0);
uniform vec4 snow_tint : source_color = vec4(0.63, 0.74, 0.90, 1.0);
uniform vec4 lamp_tint : source_color = vec4(1.0, 0.69, 0.37, 1.0);
uniform float body = 0.09;                    // how much of the night the bare glass hides
uniform float snow = 1.0;
uniform float frost = 1.0;
uniform float shimmer = 1.0;                  // 0 holds the beads still

varying vec3 world;
varying vec3 facing;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 345.45));
	p += dot(p, p + 34.345);
	return fract(p.x * p.y);
}

float grain(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float low = mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x);
	float high = mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x);
	return mix(low, high, f.y);
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	vec2 grid = mix(UV * count, world.xy / pane_size, upright);
	vec2 px = fwidth(grid);
	if (length(world.xz) < opening) {
		discard;
	}
	vec2 id = floor(grid);
	vec2 f = fract(grid);
	vec2 rim = min(f, 1.0 - f);
	// Detail finer than a pixel settles into an even veil instead of crawling.
	float close = 1.0 - smoothstep(0.06, 0.34, max(px.x, px.y));

	vec2 thick = vec2(0.030, 0.024);
	vec2 line = 1.0 - smoothstep(thick, thick + px * 1.4, rim);
	line = mix(line, thick * 2.4, smoothstep(vec2(0.25), vec2(0.75), px));
	float bars = max(line.x, line.y);

	float tilt = hash21(id + 4.7);
	float mottle = grain(grid * vec2(4.0, 5.0) + id * 3.7);

	// Flat roof holds a drift above every bar; upright glass only keeps a sill of it. Banked into the corners.
	float lie = smoothstep(0.08, 0.85, abs(facing.y));
	float heap = (0.05 + 0.30 * lie) * (0.45 + 1.0 * grain(vec2(grid.x * 2.3, id.y * 5.1 + tilt * 0.2)));
	heap *= (0.65 + 1.1 * abs(f.x - 0.5)) * snow;
	float drift = 1.0 - smoothstep(heap - 0.05, heap + 0.02 + px.y, f.y);
	drift *= step(0.001, heap);

	float edge = min(rim.x, rim.y);
	float reach = 0.08 + 0.36 * tilt * tilt;
	float needle = mix(0.6, grain(grid * vec2(27.0, 19.0)), close);
	float crystal = 1.0 - smoothstep(0.0, reach, edge + (mottle - 0.5) * 0.20);
	crystal *= (0.35 + 0.85 * needle) * frost;

	float graze = pow(1.0 - clamp(abs(dot(normalize(NORMAL), normalize(VIEW))), 0.0, 1.0), 3.0);

	// Every pane is set a hair out of true, so each catches its own share of the lamps.
	float band = (world.y - 7.0) * 0.15;
	float warm = exp(-band * band);
	float sheen = (0.05 + 0.55 * graze) * smoothstep(0.30, 1.0, tilt) * (0.25 + 0.75 * warm);

	// Condensation: a few beads in each pane that catch the light and let it go again over several seconds.
	vec2 bead_at = grid * vec2(10.0, 12.0);
	vec2 bead_id = floor(bead_at);
	float seed = hash21(bead_id + 17.3);
	float pace = 0.45 + 1.1 * hash21(bead_id + 51.9);
	vec2 off = fract(bead_at) - 0.5;
	float bead = (1.0 - smoothstep(0.05, 0.34, length(off))) * step(0.94, seed);
	float wink = mix(0.55, 0.5 + 0.5 * sin(TIME * pace + seed * 620.0), shimmer);
	bead *= wink * wink * wink * close * (0.35 + 0.65 * warm);

	vec3 col = glass_tint.rgb;
	float veil = body + 0.15 * graze;
	float ice_white = clamp(crystal * 0.40, 0.0, 0.6);
	col = mix(col, snow_tint.rgb * 0.62, clamp(ice_white * 2.2, 0.0, 1.0));
	veil += (1.0 - veil) * ice_white * 0.7;
	col = mix(col, lamp_tint.rgb, clamp(sheen * 1.6, 0.0, 0.75));
	veil += (1.0 - veil) * sheen * 0.45;

	// Lying snow is lit from below by the lamps and from above by the moon: warm under, blue over.
	vec3 lying = snow_tint.rgb * mix(0.34, 0.58, mottle) + lamp_tint.rgb * 0.16 * warm;
	col = mix(col, lying, drift);
	veil = mix(veil, 0.86, drift);

	vec3 putty = bar_tint.rgb * 0.42 + lamp_tint.rgb * 0.30 * warm;
	col = mix(col, putty, bars);
	veil = mix(veil, 0.90, bars);

	col += lamp_tint.rgb * bead * 1.8;
	veil = max(veil, clamp(bead, 0.0, 1.0) * 0.9);

	ALBEDO = col;
	ALPHA = clamp(veil, 0.0, 0.95);
}
