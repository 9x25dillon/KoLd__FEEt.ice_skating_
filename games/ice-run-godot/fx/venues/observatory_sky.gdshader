shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// The night over the High Observatory: two depths of stars, the galactic band with its dust, the moon,
// three satellites and the meteor observatory.gd sends across. Drawn on a sphere that keeps the camera
// at its middle, so the stars never slide against the peaks.

uniform vec3 zenith : source_color = vec3(0.020, 0.036, 0.085);
uniform vec3 horizon : source_color = vec3(0.150, 0.215, 0.330);
uniform vec3 haze : source_color = vec3(0.300, 0.380, 0.520);
uniform vec3 moon_tint : source_color = vec3(0.900, 0.940, 1.000);
uniform vec3 moon = vec3(-0.850, 0.320, 0.420);
uniform vec3 band_pole = vec3(0.740, 0.420, 0.520);
uniform vec3 band_core = vec3(0.350, 0.160, -0.920);
uniform vec3 meteor_from = vec3(0.0, 1.0, 0.0);
uniform vec3 meteor_to = vec3(1.0, 0.0, 0.0);
uniform float meteor_life = 0.0;
uniform float meteor_glow = 0.0;
// 0 for a player who turned flashing lights off: the stars then hold still.
uniform float twinkle = 1.0;

varying vec3 way;

float hash13(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yxz + 33.33);
	return fract((p.xxy + p.yxx) * p.zyx);
}

float noise(vec3 p) {
	vec3 c = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a0 = mix(hash13(c), hash13(c + vec3(1.0, 0.0, 0.0)), f.x);
	float a1 = mix(hash13(c + vec3(0.0, 1.0, 0.0)), hash13(c + vec3(1.0, 1.0, 0.0)), f.x);
	float b0 = mix(hash13(c + vec3(0.0, 0.0, 1.0)), hash13(c + vec3(1.0, 0.0, 1.0)), f.x);
	float b1 = mix(hash13(c + vec3(0.0, 1.0, 1.0)), hash13(c + vec3(1.0, 1.0, 1.0)), f.x);
	return mix(mix(a0, a1, f.y), mix(b0, b1, f.y), f.z);
}

float cloudy(vec3 p) {
	float sum = noise(p) * 0.52;
	sum += noise(p * 2.07 + 11.3) * 0.27;
	sum += noise(p * 4.21 + 27.1) * 0.14;
	sum += noise(p * 8.60 + 41.7) * 0.07;
	return sum;
}

vec3 turned(vec3 v, vec3 about, float ang) {
	return v * cos(ang) + cross(about, v) * sin(ang) + about * dot(about, v) * (1.0 - cos(ang));
}

// A round point of light at `spot`, never narrower than a pixel: a star thinner than that would shimmer.
float point_at(vec3 d, vec3 spot, float size, float pixel) {
	float wide = max(size, pixel * 0.85);
	vec3 off = d - spot;
	return exp(-dot(off, off) / (wide * wide)) * (size * size) / (wide * wide);
}

// One star at most to a cell of a grid on the faces of a cube, kept off the cell's sides so that no
// neighbour has to be asked.
vec3 stars(vec3 d, float cells, float share, float size, float pixel, float seed) {
	vec3 m = abs(d);
	vec2 flat_at;
	float face;
	if (m.x >= m.y && m.x >= m.z) {
		flat_at = d.yz / m.x;
		face = d.x > 0.0 ? 1.0 : 2.0;
	} else if (m.y >= m.z) {
		flat_at = d.xz / m.y;
		face = d.y > 0.0 ? 3.0 : 4.0;
	} else {
		flat_at = d.xy / m.z;
		face = d.z > 0.0 ? 5.0 : 6.0;
	}
	vec2 cell = floor(flat_at * cells);
	vec3 dice = hash33(vec3(cell + 157.0, face * 19.0 + seed));
	vec3 more = hash33(vec3(cell + 71.0, face * 37.0 + seed + 5.0));
	vec2 at = (cell + 0.5 + (dice.xy - 0.5) * 0.72) / cells;
	vec3 spot;
	if (face < 2.5) {
		spot = vec3(face < 1.5 ? 1.0 : -1.0, at.x, at.y);
	} else if (face < 4.5) {
		spot = vec3(at.x, face < 3.5 ? 1.0 : -1.0, at.y);
	} else {
		spot = vec3(at.x, at.y, face < 5.5 ? 1.0 : -1.0);
	}
	float there = step(more.x, share);
	// Many faint, few bright, as a real sky is.
	float bright = 0.10 + 0.90 * pow(dice.z, 5.0);
	float shiver = 1.0 + 0.22 * twinkle * sin(TIME * (2.0 + 4.0 * more.y) + more.z * 50.0);
	vec3 tint = mix(vec3(0.70, 0.82, 1.00), vec3(1.00, 0.80, 0.62), smoothstep(0.55, 1.0, more.z));
	return tint * point_at(d, normalize(spot), size * (0.75 + 0.6 * bright), pixel) * bright * shiver * there;
}

void vertex() {
	way = VERTEX;
	VERTEX += CAMERA_POSITION_WORLD;
}

void fragment() {
	vec3 d = normalize(way);
	float pixel = max(length(dFdx(d)), length(dFdy(d)));
	vec3 col = mix(horizon, zenith, pow(smoothstep(-0.02, 0.62, d.y), 0.55));
	// The faint green of the upper air, a band low over the clouds.
	float glow_off = (d.y - 0.15) / 0.09;
	col += vec3(0.006, 0.020, 0.017) * exp(-glow_off * glow_off);

	float from_moon = acos(clamp(dot(d, normalize(moon)), -1.0, 1.0));
	float clear_air = smoothstep(0.0, 0.17, d.y) * smoothstep(0.02, 0.42, from_moon);

	// It rocks rather than turns: the band stays where the picture wants it, and the hourly wrap of TIME is no jump.
	vec3 s = turned(d, normalize(vec3(0.18, 0.70, -0.69)), 0.30 * sin(TIME * TAU / 3600.0));

	float lat = dot(s, normalize(band_pole));
	float drift = cloudy(s * 4.2 + 3.0);
	float knots = cloudy(s * 11.0 + 17.0);
	float broad = (lat + (drift - 0.5) * 0.16) / 0.20;
	float band = exp(-broad * broad) * (0.35 + 1.25 * drift * knots * 1.8);
	float core = pow(max(dot(s, normalize(band_core)), 0.0), 7.0);
	float rift = (lat - 0.015 + (drift - 0.5) * 0.12) / 0.060;
	float dust = exp(-rift * rift) * smoothstep(0.36, 0.60, cloudy(s * 7.0 + 53.0));
	band *= 1.0 - 0.86 * dust;
	vec3 band_col = mix(vec3(0.115, 0.150, 0.250), vec3(0.330, 0.250, 0.205), core);
	col += band_col * band * (0.62 + 1.35 * core) * clear_air;

	col += stars(s, 44.0, 0.42 + 0.50 * min(band, 1.0), 0.00105, pixel, 3.0) * 1.9 * clear_air;
	col += stars(s, 15.0, 0.30, 0.00185, pixel, 47.0) * 3.4 * clear_air;

	for (int i = 0; i < 3; i++) {
		float k = float(i);
		float from_side = k * 2.2 + 0.7;
		vec3 rise = normalize(vec3(cos(from_side), 0.05, sin(from_side)));
		vec3 over = normalize(cross(rise, normalize(vec3(sin(from_side), 0.42 + 0.22 * k, -cos(from_side)))));
		// Whole trips to the hour, again so that the wrap of TIME cannot be seen.
		float t = TIME * TAU * (9.0 + k * 2.0) / 3600.0 + k * 1.9;
		vec3 spot = rise * cos(t) + over * sin(t);
		float in_sun = smoothstep(0.05, 0.22, spot.y);
		col += vec3(0.95, 0.97, 1.0) * point_at(d, spot, 0.0013, pixel) * in_sun * 1.1;
	}

	if (meteor_glow > 0.001) {
		vec3 head = mix(meteor_from, meteor_to, meteor_life);
		vec3 tail = mix(meteor_from, meteor_to, max(meteor_life - 0.38, 0.0));
		vec3 run = head - tail;
		float along = clamp(dot(d - tail, run) / max(dot(run, run), 0.00001), 0.0, 1.0);
		float streak = point_at(d, normalize(tail + run * along), 0.0014 + 0.0012 * along, pixel);
		col += vec3(0.80, 0.93, 1.0) * streak * along * along * meteor_glow;
	}

	// A gibbous moon, larger than life as painters have it, with its seas.
	const float wide = 0.021;
	vec3 to_moon = normalize(moon);
	vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), to_moon));
	vec2 q = vec2(dot(d, right), dot(d, cross(to_moon, right))) / wide;
	float bulge = sqrt(max(1.0 - dot(q, q), 0.0));
	float sunlit = smoothstep(-0.05, 0.38, dot(vec3(q, bulge), normalize(vec3(0.55, 0.22, 0.72))));
	float seas = mix(1.0, 0.56, smoothstep(0.44, 0.62, cloudy(vec3(q * 1.5, 7.0))));
	float disc = 1.0 - smoothstep(wide - pixel, wide + pixel, from_moon);
	col = mix(col, horizon * 0.35 + moon_tint * sunlit * seas * 1.75, disc);
	col += moon_tint * (exp(-from_moon * 17.0) * 0.17 + exp(-from_moon * 4.6) * 0.055) * (1.0 - disc);

	// Below the clouds' far edge there is only their own light.
	ALBEDO = mix(haze, col, smoothstep(-0.045, 0.060, d.y));
}
