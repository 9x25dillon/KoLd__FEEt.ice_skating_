shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled;
// All that shines by itself at the Winter Palace: the lit rooms behind its windows, its candle flames, and
// the sky a little after sunset. The rooms have depth: the line of sight is followed in to their walls.

// 0 a window, 1 a flame, 2 the sky.
uniform int kind = 0;
uniform vec4 warm : source_color = vec4(1.0, 0.64, 0.30, 1.0);
uniform vec4 cold : source_color = vec4(0.42, 0.55, 0.84, 1.0);
uniform float power = 1.6;
// 0 holds the flames and the windows still.
uniform float flicker : hint_range(0.0, 1.0) = 1.0;

varying vec3 ray;
varying vec2 at;
varying vec2 extent;
varying vec4 card;
varying float high;

float hash(vec3 p) {
	p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float cloudy(vec3 p) {
	vec3 c = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float low = mix(mix(hash(c), hash(c + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(c + vec3(0.0, 1.0, 0.0)), hash(c + vec3(1.0, 1.0, 0.0)), f.x), f.y);
	float top = mix(mix(hash(c + vec3(0.0, 0.0, 1.0)), hash(c + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(c + vec3(0.0, 1.0, 1.0)), hash(c + vec3(1.0, 1.0, 1.0)), f.x), f.y);
	return mix(low, top, f.z);
}

// A bar `wide` to each side of its middle, thinned out instead of shimmering once it is under a pixel.
float bar(float off, float wide, float px) {
	return (1.0 - smoothstep(wide, wide + px, off)) * min(1.0, 2.0 * wide / px);
}

// What is seen through the glass at `p`: panelled walls, a bright ceiling, a chandelier.
vec3 room(vec2 p, vec3 look, vec2 opening) {
	vec2 lean = look.xy / max(look.z, 0.06);
	vec2 toward = vec2(lean.x < 0.0 ? -1.0 : 1.0, lean.y < 0.0 ? -1.0 : 1.0);
	vec2 wall = opening * 0.5 + vec2(1.1, 0.5);
	vec2 far_off = (wall - p * toward) / max(abs(lean), vec2(0.0001));
	float in_by = min(5.0, min(far_off.x, far_off.y));
	vec3 hit = vec3(p + lean * in_by, in_by);
	float overhead = (lean.y > 0.0 && far_off.y <= in_by) ? 1.0 : 0.0;
	vec3 candles = vec3(0.0, opening.y * 0.30, 2.3);
	vec3 apart = hit - candles;
	float lit = 1.0 / (1.0 + 0.20 * dot(apart, apart));
	vec3 paper = mix(warm.rgb * vec3(1.0, 0.80, 0.62), vec3(1.0, 0.84, 0.60), overhead);
	paper *= 0.82 + 0.18 * smoothstep(0.05, 0.12, abs(fract(hit.x * 0.7) - 0.5));
	vec3 dir = normalize(vec3(lean, 1.0));
	vec3 to_candles = candles - vec3(p, 0.0);
	float miss = length(to_candles - dir * dot(to_candles, dir));
	return paper * lit * 1.35 + vec3(1.0, 0.80, 0.50) * exp(-miss * miss * 5.0) * 1.1;
}

vec3 evening(vec3 d) {
	float up = max(d.y, 0.0);
	float west = 0.5 + 0.5 * dot(normalize(d.xz + vec2(0.0001, 0.0)), vec2(-0.38, -0.925));
	float ember = west * west * west;
	vec3 col = mix(vec3(0.100, 0.190, 0.420), vec3(0.018, 0.044, 0.145), smoothstep(0.05, 0.70, up));
	vec3 rim = mix(vec3(0.190, 0.235, 0.420), vec3(0.640, 0.360, 0.300), ember);
	col = mix(col, rim, exp(-up * 7.5) * 0.92);
	// Opposite the sunset the earth's own shadow comes up, with the pink edge it has on a clear evening.
	float belt = (up - 0.16) / 0.07;
	col += vec3(0.150, 0.066, 0.100) * exp(-belt * belt) * (1.0 - west);

	vec2 p = d.xz / (up + 0.14);
	vec2 blown = vec2(TIME * 0.004, 0.0);
	float veil = cloudy(vec3(p * vec2(0.8, 2.1) + blown, 2.0)) * 0.6 + cloudy(vec3(p * vec2(2.1, 5.2) + blown * 2.0, 5.0)) * 0.4;
	float bars = smoothstep(0.50, 0.86, veil) * smoothstep(0.02, 0.13, up) * (1.0 - smoothstep(0.55, 0.95, up));
	vec3 lining = mix(vec3(0.120, 0.160, 0.300), vec3(0.860, 0.400, 0.310), ember * exp(-up * 3.0));
	col = mix(col, lining, bars * 0.68);

	vec3 grid = d * 210.0;
	float star = step(0.9968, hash(floor(grid))) * (1.0 - smoothstep(0.05, 0.40, length(fract(grid) - vec3(0.5))));
	col += vec3(0.75, 0.84, 1.0) * star * smoothstep(0.20, 0.55, up) * (1.0 - bars) * 0.8;

	// A young moon, following the sun down over the left wing: its lit edge looks the way the sun went.
	vec3 moon = normalize(vec3(-0.36, 0.335, -0.93));
	float off = length(d - moon);
	float disc = 1.0 - smoothstep(0.0150, 0.0164, off);
	float dark = 1.0 - smoothstep(0.0150, 0.0170, length(d - moon - vec3(0.0030, 0.0080, 0.0015)));
	col += vec3(1.0, 0.94, 0.82) * (disc * (1.0 - dark) * 1.5 + disc * 0.03 + exp(-off * 30.0) * 0.10);
	return col;
}

void vertex() {
	extent = vec2(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz));
	at = VERTEX.xy * extent;
	high = VERTEX.y;
	card = COLOR;
	if (kind == 1) {
		float own = hash(floor(MODEL_MATRIX[3].xyz * 16.0)) * TAU;
		// Three slow sways laid together, the quickest under twice a second.
		float sway = 0.5 * sin(TIME * 4.1 + own) + 0.3 * sin(TIME * 7.3 + own * 2.0) + 0.2 * sin(TIME * 11.3 + own * 3.0);
		float loose = high * high * flicker;
		VERTEX.x += sway * 0.17 * loose;
		VERTEX.z += cos(TIME * 3.3 + own * 1.7) * 0.10 * loose;
		VERTEX.y *= 1.0 + 0.13 * sway * flicker;
	}
	vec3 look = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz - CAMERA_POSITION_WORLD;
	ray = look;
	if (kind == 0) {
		ray = vec3(dot(look, MODEL_MATRIX[0].xyz) / extent.x, dot(look, MODEL_MATRIX[1].xyz) / extent.y, -dot(look, normalize(MODEL_MATRIX[2].xyz)));
	}
}

void fragment() {
	if (kind == 2) {
		ALBEDO = evening(normalize(ray));
	} else if (kind == 1) {
		vec3 col = mix(vec3(0.16, 0.24, 0.85), vec3(1.0, 0.74, 0.36) * 4.6, smoothstep(0.04, 0.30, high));
		col = mix(col, vec3(1.0, 0.44, 0.13) * 2.4, smoothstep(0.55, 1.0, high));
		ALBEDO = col * (0.55 + 0.45 * abs(dot(normalize(NORMAL), VIEW)));
	} else {
		// A round head is cut out of the pane; the moulding round it hides the edge.
		vec2 crown = vec2(at.x, at.y - (extent.y - extent.x) * 0.5);
		float px = max(max(fwidth(at.x), fwidth(at.y)), 0.0005);
		if (card.r > 0.5 && crown.y > 0.0 && length(crown) > extent.x * 0.5) {
			discard;
		}
		vec3 look = normalize(ray);
		float bright = card.g * (1.0 + 0.055 * flicker * sin(TIME * 0.55 + card.b * TAU));
		vec3 col = room(at, look, extent) * bright;

		// Curtains tied back at both sides, lit through from behind.
		float across = abs(at.x) / extent.x;
		float level = at.y / extent.y + 0.5;
		float hang = 0.30 + 0.11 * sin(level * 3.6 + 0.4) + 0.05 * card.b;
		float cloth = smoothstep(hang, hang + 0.035, across);
		float fold = 0.72 + 0.28 * sin(at.x * 46.0 + level * 3.0);
		col = mix(col, warm.rgb * vec3(0.62, 0.36, 0.26) * fold * bright, cloth * 0.85);

		float pane = extent.y / 5.0;
		float thin = min(abs(abs(at.x) - extent.x * 0.25), abs(fract(at.y / pane) - 0.5) * pane);
		float thick = min(abs(at.x), abs(at.y - pane * 1.5));
		if (card.r > 0.5) {
			// A fan of bars in the round head, square panes below it.
			float fan = min(abs(dot(crown, vec2(0.7071, 0.7071))), abs(dot(crown, vec2(0.7071, -0.7071))));
			thin = crown.y > 0.0 ? fan : thin;
			thick = min(abs(at.x), abs(crown.y));
		}
		float bars = max(bar(thin, 0.018, px), bar(thick, 0.042, px));
		col = mix(col, vec3(0.13, 0.13, 0.17) + warm.rgb * 0.05 * bright, bars * 0.92);

		// Frost creeps in from the corners of the glass, and the cold sky lies over it at a slant.
		float rime = cloudy(vec3(at * 3.4, card.b * 40.0)) * 0.6 + cloudy(vec3(at * 9.0, card.b * 70.0)) * 0.4;
		float corner = smoothstep(0.52, 0.80, length(vec2(across * 1.25, max(0.62 - level, 0.0))) + (rime - 0.5) * 0.45);
		col = mix(col, cold.rgb * 0.55 + warm.rgb * 0.20 * bright, corner * 0.6);
		float slant = 1.0 - clamp(look.z, 0.0, 1.0);
		col = mix(col, cold.rgb * 0.5, 0.05 + 0.5 * slant * slant * slant);
		ALBEDO = col * power;
	}
}
