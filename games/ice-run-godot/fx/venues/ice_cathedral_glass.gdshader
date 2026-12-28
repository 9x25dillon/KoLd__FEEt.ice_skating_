shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

// Windows of thin coloured ice with daylight behind them. The mesh's UV is in metres, so one shader draws the great
// rose (pattern 0), the lancets (1) and the ragged strip of sky in the cracked vault (2).
// The bars drawn here line up with the carved tracery that stands in front of them: twelve petals, twelve roundels.

uniform int pattern = 0;
uniform float power = 1.0;
// 0 is the sunlit rose, 1 the same window seen from its shaded end of the church.
uniform float cool : hint_range(0.0, 1.0) = 0.0;
uniform float radius = 10.5;
uniform vec2 lancet = vec2(1.25, 9.6);
uniform vec4 sun_tint : source_color = vec4(1.0, 0.86, 0.62, 1.0);

varying vec3 seat;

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

const vec3 GOLD = vec3(1.00, 0.60, 0.20);
const vec3 ROSE = vec3(0.92, 0.20, 0.24);
const vec3 VIOLET = vec3(0.34, 0.18, 0.66);
const vec3 BLUE = vec3(0.06, 0.26, 0.74);
const vec3 PALE = vec3(0.46, 0.78, 1.00);

// The pane under a point of the rose, in rose radii; the last component is how far off the nearest bar is.
vec4 rose_pane(vec2 p) {
	float r = length(p);
	float s = atan(p.y, p.x) / TAU * 12.0;
	float id = floor(s + 0.5);
	float off = (s - id) * TAU / 12.0;
	vec2 q = vec2(r * cos(off), r * sin(off));
	id = mod(id + 12.0, 12.0);
	float odd = mod(id, 2.0);
	vec3 tint = BLUE;
	float bar = 1.0;
	if (r < 0.15) {
		tint = mix(vec3(1.0, 0.86, 0.60), GOLD, smoothstep(0.03, 0.14, r));
		bar = min(abs(r - 0.15), abs(r - 0.065));
	} else if (r < 0.59) {
		float side = r * sin(max(TAU / 24.0 - abs(off), 0.0));
		float vein = abs(q.y);
		tint = mix(GOLD, mix(ROSE, VIOLET, odd), smoothstep(0.20, 0.50, r));
		// A paler almond lies inside every petal.
		float almond = length(vec2((r - 0.40) / 0.15, q.y / 0.052));
		tint = mix(mix(PALE, GOLD, 0.35 + 0.4 * odd), tint, smoothstep(0.90, 1.02, almond));
		bar = min(min(side, 0.59 - r), r - 0.15);
		bar = min(bar, abs(almond - 1.0) * 0.045);
		bar = min(bar, max(abs(r - 0.255), 0.0) + step(almond, 1.0));
		bar = min(bar, vein + 1.0 - step(almond, 1.0) + 0.004);
	} else {
		vec2 c = q - vec2(0.775, 0.0);
		float d = length(c);
		if (d < 0.17) {
			float slice = atan(c.y, c.x) / TAU * 6.0 + 0.5;
			float cell = floor(slice);
			float heart = 0.075;
			tint = d < heart ? mix(GOLD, ROSE, odd * 0.6) : mix(BLUE, PALE, 0.30 + 0.45 * hash12(vec2(id, cell + 3.0)));
			bar = min(abs(d - heart), 0.17 - d);
			float cutline = min(fract(slice), 1.0 - fract(slice)) * d * TAU / 6.0;
			bar = d < heart ? bar : min(bar, cutline);
		} else {
			tint = mix(BLUE, VIOLET, 0.35 + 0.3 * odd);
			bar = min(d - 0.17, min(r - 0.59, 1.0 - r));
			tint = mix(tint, GOLD, (1.0 - smoothstep(0.035, 0.045, length(vec2(r - 0.925, r * (TAU / 24.0 - abs(off)))))));
		}
	}
	return vec4(tint, bar);
}

// Leaded diamonds inside a border, with three medallions up the middle.
vec4 lancet_pane(vec2 m, float which) {
	float edge = lancet.x - abs(m.x);
	vec3 tint;
	float bar;
	if (edge < 0.20) {
		float step_up = floor(m.y / 0.42);
		tint = mix(BLUE, PALE, 0.25 + 0.5 * hash12(vec2(step_up, which)));
		bar = min(abs(edge - 0.20), abs(fract(m.y / 0.42) - 0.5) * 0.42 - 0.0);
		bar = min(abs(edge - 0.20), 0.21 - abs(fract(m.y / 0.42) - 0.5) * 0.42);
	} else {
		vec2 g = vec2(m.x / 0.62 + m.y / 0.96, m.x / 0.62 - m.y / 0.96);
		vec2 f = abs(fract(g) - 0.5);
		float luck = hash12(floor(g) + which * 7.0);
		// Blue glass from deep to clear, a jewel here and there: a window this size in pale glass is only a glare.
		tint = mix(BLUE, PALE, 0.08 + 0.55 * luck * luck);
		tint = mix(tint, luck > 0.95 ? ROSE : (luck > 0.89 ? GOLD : VIOLET), step(0.80, luck));
		bar = (0.5 - max(f.x, f.y)) * 0.42;
		// Medallions up the middle, as many as the height has room for.
		for (int k = 0; k < 4; k++) {
			if (1.7 + 2.35 * float(k) > lancet.y - 2.6) break;
			float d = length(m - vec2(0.0, 1.7 + 2.35 * float(k)));
			if (d < 0.66) {
				float slice = atan(m.y - 1.7 - 2.35 * float(k), m.x) / TAU * 4.0;
				tint = d < 0.26 ? GOLD : mix(BLUE, VIOLET, 0.5 * step(0.5, fract(slice * 0.5)));
				bar = min(min(abs(d - 0.26), 0.66 - d), d < 0.26 ? 1.0 : min(fract(slice), 1.0 - fract(slice)) * d * 1.4);
			}
		}
	}
	return vec4(tint, bar);
}

void vertex() {
	seat = MODEL_MATRIX[3].xyz;
}

void fragment() {
	vec3 shine;
	if (pattern == 0) {
		vec2 p = UV / radius;
		// The pane is a square; the window is not.
		if (length(p) > 1.005) discard;
		float blur = fwidth(length(p)) * 1.4 + 0.0008;
		vec4 pane = rose_pane(p);
		float lead = smoothstep(0.004, 0.004 + blur + 0.004, pane.w);
		// The panes are cast, not cut: they are thicker in some places than others.
		float cast = 0.62 + 0.38 * mist2(p * 11.0 + pane.rg * 9.0) + 0.16 * mist2(p * 41.0);
		// The sun stands behind it, a little off the middle, and creeps.
		vec2 sun_at = vec2(0.24 + 0.10 * sin(TIME * 0.021), 0.26 + 0.07 * cos(TIME * 0.017));
		float blaze = exp(-dot(p - sun_at, p - sun_at) * 3.2);
		vec3 warm = pane.rgb * cast * (0.62 + 1.70 * blaze) + sun_tint.rgb * blaze * blaze * 0.55;
		float grey = dot(pane.rgb, vec3(0.30, 0.50, 0.20));
		vec3 cold = mix(vec3(0.05, 0.20, 0.46), vec3(0.48, 0.74, 0.95), grey) * cast * (0.62 + 0.45 * smoothstep(-0.9, 0.9, p.y));
		shine = mix(warm, cold, cool) * mix(0.045, 1.0, lead);
		shine *= 1.0 - smoothstep(0.985, 1.005, length(p));
	} else if (pattern == 1) {
		vec4 pane = lancet_pane(UV, floor(seat.z * 3.1 + seat.x + seat.y));
		float blur = fwidth(UV.x) + fwidth(UV.y);
		float lead = smoothstep(0.010, 0.016 + blur * 0.8, pane.w);
		// Far off the leading is finer than a pixel, so it fades to its average instead of crawling.
		lead = mix(lead, 0.80, smoothstep(0.05, 0.16, blur));
		float up = clamp(UV.y / lancet.y, 0.0, 1.0);
		float cast = 0.70 + 0.40 * mist2(UV * vec2(2.2, 1.3) + seat.zy) + 0.12 * mist2(UV * 9.0);
		float sunny = smoothstep(-10.0, 10.0, seat.x);
		vec3 day = mix(vec3(0.62, 0.82, 1.00), sun_tint.rgb * 1.25, sunny * 0.75);
		shine = pane.rgb * day * cast * mix(0.62, 1.15, up) * mix(0.75, 1.10, sunny) * mix(0.10, 1.0, lead);
		// Hoar frost has grown up from the sill and in from the jambs.
		float hoar = mist2(UV * 3.6 + seat.zx) * 0.6 + mist2(UV * 11.0) * 0.4;
		float creep = 1.0 - smoothstep(0.05, 0.62, UV.y / 2.6 + (lancet.x - abs(UV.x)) * 0.32 - hoar * 0.55 + 0.25);
		shine = mix(shine, vec3(0.42, 0.60, 0.78) * mix(0.7, 1.0, sunny), creep * 0.75);
	} else {
		// Thin high cloud going over, very slowly.
		float veil = mist2(vec2(seat.x, seat.z) + UV * vec2(3.0, 14.0) + vec2(TIME * 0.02, TIME * 0.006));
		shine = mix(vec3(0.36, 0.66, 1.00), vec3(1.00, 0.94, 0.86), smoothstep(0.30, 0.85, veil)) * 1.3;
	}
	ALBEDO = shine * power;
}
