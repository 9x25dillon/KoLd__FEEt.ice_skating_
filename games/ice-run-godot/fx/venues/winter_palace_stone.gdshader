shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;
// Everything built, gilded, clipped or snowed over in the Winter Palace courtyard. All its detail comes
// from where a point stands in the world, so nothing tiles and no two bays weather alike.

uniform vec4 body : source_color = vec4(0.85, 0.86, 0.88, 1.0);
uniform vec4 stain : source_color = vec4(0.50, 0.54, 0.62, 1.0);
uniform vec4 gold : source_color = vec4(0.90, 0.66, 0.28, 1.0);
uniform float rough : hint_range(0.0, 1.0) = 0.78;
// Gold leaf: all over, or only between two heights, so a capital can be gilt on a stone column.
uniform float gilding : hint_range(0.0, 1.0) = 0.0;
uniform vec2 gilt_band = vec2(0.0, 0.0);
// Tooling or leaves: how deep in metres, and how many to the metre.
uniform float grain = 0.004;
uniform float grain_scale = 9.0;
// Blockwork: the height of a course and the length of a block in metres. 0 leaves a plain face.
uniform float course = 0.0;
uniform float block_long = 1.5;
// How readily snow lies: 0 never, 1 on anything that leans a little to the sky.
uniform float snow : hint_range(0.0, 1.0) = 0.5;
uniform float glitter = 0.3;
// 1 for the ground: flagstones where the gardeners have swept, snow everywhere else.
uniform float paving = 0.0;
// Lamps at the foot of a wall, painted on, because the courtyard may only have six real ones.
uniform vec4 lamp : source_color = vec4(1.0, 0.60, 0.28, 1.0);
uniform float lamp_glow = 0.0;
uniform float lamp_foot = 0.0;
uniform float lamp_reach = 5.0;
uniform float bay = 4.5;
uniform float bay_shift = 0.0;
// 1 when UV.x counts metres along a curved wall, 0 to count along the world's axes.
uniform float bay_by_uv = 0.0;
uniform float breath = 1.0;

varying vec3 spot;
varying vec3 way;
varying vec3 tone;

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

// Metres to the nearest swept stone, below 0 on it: a walk round the ice, one round the fountain, the
// foot of the stair and the avenue. `p` is the world's x and z.
float unswept(vec2 p) {
	vec2 q = abs(p) - vec2(19.0);
	float edge = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - 9.0;
	float round_ice = abs(edge - 2.2) - 2.7;
	float round_water = abs(length(p - vec2(0.0, -43.5)) - 8.1) - 1.6;
	float stair_foot = max(abs(p.x) - 13.0, abs(p.y + 57.0) - 6.4);
	float avenue = max(abs(p.x) - 3.8, 28.0 - p.y);
	return min(min(round_ice, round_water), min(stair_foot, avenue));
}

void vertex() {
	spot = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	way = normalize(mat3(MODEL_MATRIX) * NORMAL);
	tone = COLOR.rgb;
}

void fragment() {
	vec3 n = normalize(way);
	float away = length(VERTEX);
	float near_by = 1.0 - smoothstep(12.0, 48.0, away);
	float broad = cloudy(spot * 0.42) * 0.62 + cloudy(spot * 1.7) * 0.38;
	float fine = mix(0.5, cloudy(spot * grain_scale), near_by);
	float along = (abs(n.x) > abs(n.z)) ? spot.z : spot.x;
	float run = mix(along, UV.x, bay_by_uv);
	// Weather runs down a wall, so its stains are drawn out tall and thin.
	float tears = cloudy(vec3(run * 1.9, spot.y * 0.22, 7.0));
	float leaf = max(gilding, step(gilt_band.x, spot.y) * step(spot.y, gilt_band.y) * step(0.01, gilt_band.y));

	vec3 col = body.rgb * tone;
	col = mix(col, stain.rgb * tone, smoothstep(0.42, 0.95, broad * 0.55 + tears * 0.5) * 0.34);
	col *= 0.88 + 0.24 * fine;
	col = mix(col, gold.rgb * (0.78 + 0.4 * broad), leaf);
	float relief = fine * grain;
	float joint = 0.0;
	float lie = 0.0;

	if (course > 0.0) {
		float row = spot.y / course;
		float col_at = along / block_long + 0.5 * mod(floor(row), 2.0);
		vec2 cell = vec2(fract(col_at), fract(row));
		vec2 lip = min(cell, 1.0 - cell) * vec2(block_long, course);
		float upright = 1.0 - smoothstep(0.6, 0.85, abs(n.y));
		joint = (1.0 - smoothstep(0.02, 0.05 + away * 0.0011, min(lip.x, lip.y))) * upright;
		col *= 0.93 + 0.13 * hash(vec3(floor(col_at), floor(row), 3.0));
		col *= 1.0 - 0.42 * joint;
		relief -= joint * 0.016;
	}
	if (paving > 0.5) {
		vec2 slab = vec2(spot.x / 1.5, spot.z / 0.95);
		slab.x += 0.5 * mod(floor(slab.y), 2.0);
		vec2 cell = fract(slab);
		vec2 lip = min(cell, 1.0 - cell) * vec2(1.5, 0.95);
		joint = 1.0 - smoothstep(0.012, 0.045 + away * 0.0016, min(lip.x, lip.y));
		joint *= 1.0 - smoothstep(18.0, 55.0, away);
		col *= 0.80 + 0.34 * hash(vec3(floor(slab), 5.0));
		// The broom leaves a ragged edge, and some snow down in the joints.
		lie = smoothstep(-0.9, 0.35, unswept(spot.xz) + (broad - 0.5) * 2.6 + (fine - 0.5) * 0.5);
		lie = max(lie, joint * 0.62);
		relief += lie * (0.03 + 0.05 * broad);
	} else {
		float from = 0.95 - 0.7 * snow;
		float lean = n.y + (broad - 0.5) * 0.5 + (fine - 0.5) * 0.14;
		lie = smoothstep(from, from + 0.18, lean) * step(0.01, snow);
		// Drifted against the foot of whatever stands on the ground.
		lie = max(lie, (1.0 - smoothstep(0.02, 0.30, spot.y + (broad - 0.5) * 0.42)) * 0.85 * snow);
		relief += lie * 0.012;
	}

	vec3 drift = mix(vec3(0.60, 0.70, 0.88), vec3(0.90, 0.94, 1.0), 0.35 + 0.65 * broad);
	col = mix(col, drift, lie);
	ALBEDO = col;
	METALLIC = leaf * (1.0 - lie) * 0.8;
	ROUGHNESS = mix(mix(rough * (0.86 + 0.24 * broad), 0.26 + 0.22 * broad, leaf), 0.88, lie);
	SPECULAR = mix(0.5, 0.3, lie);
	AO = 1.0 - 0.45 * joint * (1.0 - lie);
	AO_LIGHT_AFFECT = 0.35;

	// A bump from the relief by screen derivatives, taken outside every branch.
	vec3 px = dFdx(VERTEX);
	vec3 py = dFdy(VERTEX);
	float hx = dFdx(relief);
	float hy = dFdy(relief);
	vec3 side_x = cross(py, NORMAL);
	vec3 side_y = cross(NORMAL, px);
	float area = dot(px, side_x);
	vec3 slope = (area < 0.0 ? -1.0 : 1.0) * (hx * side_x + hy * side_y) * near_by;
	NORMAL = normalize(max(abs(area), 0.0000001) * NORMAL - slope);

	// Light from below finds soffits first, then dies away up the wall.
	float beat = 0.5 + 0.5 * cos(TAU * (run / bay - bay_shift));
	float glow = lamp_glow * (0.62 - 0.38 * n.y) * mix(0.3, 1.0, beat * beat) * exp(-max(spot.y - lamp_foot, 0.0) / lamp_reach);
	if (paving > 0.5) {
		// The ground floor's windows laid out across the snow in front of the palace.
		glow = lamp_glow * mix(0.3, 1.0, beat) * exp(-abs(spot.z + 65.0) / lamp_reach) * (1.0 - smoothstep(44.0, 58.0, abs(spot.x)));
	}
	vec3 shine = col * lamp.rgb * glow * breath;

	// Frost catching the light, close to the eye only.
	float grit = hash(floor(spot * 46.0));
	float wink = pow(max(sin(grit * 512.0 + dot(VIEW, vec3(23.0, 31.0, 17.0))), 0.0), 20.0);
	shine += vec3(0.75, 0.86, 1.0) * step(0.985, grit) * wink * lie * near_by * near_by * glitter;
	EMISSION = shine;
}
