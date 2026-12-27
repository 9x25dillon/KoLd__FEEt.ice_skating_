shader_type spatial;
render_mode unshaded, fog_disabled;

// The city round the roof, all of it in one material: walls with windows, the land with its streets, and
// roads with cars on them. Patterns are laid out in metres, so a tower of any size has windows of the same
// size, and each pattern fades to its average before it gets too small to draw cleanly.

uniform int part = 0;            // 0 buildings, 1 the land and its streets, 2 a road
uniform bool drum = false;       // a building turned on a lathe: its wall is measured round it
uniform float evening = 0.0;     // 0 at sunset, 1 at night
uniform float lanes = 8.0;       // across a road
uniform float pace = 1.0;        // of its cars
uniform vec3 sunset = vec3(-0.906, 0.0, -0.423);
uniform vec3 amber : source_color = vec3(1.0, 0.62, 0.32);
uniform vec3 rose : source_color = vec3(0.72, 0.31, 0.42);
uniform vec3 violet : source_color = vec3(0.23, 0.16, 0.40);
uniform vec3 night : source_color = vec3(0.05, 0.04, 0.14);

varying vec3 spot;
varying vec3 face;
varying vec2 wall;
varying flat vec4 own;           // seed, style, how busy it is, and 1 for plain masonry or steel
varying flat vec2 panel;         // which wall this is, and how high the block stands

float hash12(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += vec3(dot(q, q.yzx + vec3(33.33)));
	return fract((q.x + q.y) * q.z);
}

// The colour of the air in a direction. The sky's horizon is the same sum, so far roofs melt into it.
vec3 air(vec3 at) {
	float toward = dot(normalize(at.xz + vec2(0.001)), sunset.xz) * 0.5 + 0.5;
	return mix(mix(violet, rose, toward), amber, pow(toward, 5.0));
}

// 1 over the water. The script shapes the land with the same sum.
float bay_at(vec2 p) {
	float r = length(p);
	float side = dot(p / max(r, 0.001), vec2(-0.766, -0.643));
	return smoothstep(0.80, 0.86, side) * smoothstep(165.0, 185.0, r) * (1.0 - smoothstep(312.0, 330.0, r));
}

// What a wall looks like by the light of the sky; `lamps` is the light that comes out of its windows.
vec3 building(vec2 at, vec4 who, vec2 which, vec3 n, vec3 into, vec3 place, out vec3 lamps) {
	lamps = vec3(0.0);
	float key = who.x * 97.3 + which.x * 11.0;
	vec3 tone = mix(vec3(0.17, 0.13, 0.15), vec3(0.42, 0.30, 0.24), fract(who.x * 5.7));
	float west = max(dot(n, sunset), 0.0);
	// Cold from above, the last warmth from the west, the glow of the streets from underneath.
	vec3 shade = violet * (0.95 + 0.6 * n.y) + mix(rose, amber, west) * west * 0.55;
	shade += vec3(1.0, 0.46, 0.15) * 0.30 * exp(-(place.y + 52.0) / 17.0);

	if (who.w > 0.5) {
		// Crowns, masts and bridge steel: no windows, and a floodlight from below where one was asked for.
		lamps = vec3(1.0, 0.64, 0.34) * who.z * 0.55 * exp(-at.y / max(which.y * 0.4, 0.5));
		return tone * shade;
	}
	if (n.y > 0.5) {
		// Roofs hold the snow, in patches, and a few have a skylight.
		float lot = hash12(floor(place.xz * 0.34) + vec2(key));
		lamps = vec3(1.0, 0.70, 0.36) * step(0.965, lot) * 0.8;
		return mix(tone * 0.45, vec3(0.62, 0.66, 0.82), 0.35 + 0.4 * lot) * violet * 1.9;
	}

	float storey = mix(3.2, 4.1, fract(who.x * 7.3));
	float span = mix(2.0, 3.6, fract(who.x * 13.7));
	vec2 cell = at / vec2(span, storey);
	vec2 id = floor(cell);
	vec2 f = cell - id;
	vec2 blur = fwidth(cell);
	float merged = smoothstep(0.4, 1.0, max(blur.x, blur.y));

	// Three sorts of building: holes in masonry, a curtain wall, ribbons of glass.
	vec2 lo = vec2(0.24, 0.24);
	vec2 hi = vec2(0.76, 0.82);
	if (who.y > 0.72) {
		lo = vec2(0.02, 0.34);
		hi = vec2(0.98, 0.84);
	} else if (who.y > 0.38) {
		lo = vec2(0.05, 0.10);
		hi = vec2(0.95, 0.94);
	}
	vec2 soft = blur * 0.75 + vec2(0.015);
	vec2 inside = smoothstep(lo - soft, lo + soft, f) * (vec2(1.0) - smoothstep(hi - soft, hi + soft, f));
	float pane = inside.x * inside.y * (1.0 - step(which.y - 1.6, at.y));
	// Every so often a plant floor, with louvres where the windows would be.
	float plant = step(0.94, fract(id.y / 17.0 + who.x * 3.0));
	pane *= 1.0 - plant;

	float h1 = hash12(id + vec2(key, key * 0.37));
	float h2 = hash12(id.yx * 1.7 + vec2(key * 1.9, 5.0));
	float office = step(0.87, hash12(vec2(id.y + key * 3.1, 2.0)));
	float share = mix(0.20, 0.50, evening) * mix(0.5, 1.4, who.z) + office * 0.45;
	// Somebody leaves a room, somebody comes home: each window thinks again at its own moment.
	float again = hash12(vec2(floor(TIME / 80.0 + h2 * 7.0), h1 * 311.0));
	float lit = mix(step(h1 * 0.86 + again * 0.14, share), clamp(share, 0.0, 1.0), merged);

	vec3 glow = mix(vec3(1.0, 0.50, 0.17), vec3(1.0, 0.74, 0.42), fract(h2 * 9.1));
	glow = mix(glow, vec3(0.62, 0.82, 1.0), max(office * 0.65, step(0.91, h2) * 0.8));
	float level = 0.30 + 1.15 * fract(h1 * 43.0 + h2 * 17.0);
	// Blinds half drawn, and a ceiling brighter than the floor.
	level *= 1.0 - 0.6 * step(0.62, fract(h2 * 23.0)) * step(0.5, f.y);
	level = mix(level * (0.7 + 0.5 * f.y), 0.75, merged);
	lamps = glow * level * lit * pane;

	// Dark panes give back the sky, most of it at a glancing look.
	vec3 back = reflect(into, n);
	float graze = 1.0 - clamp(dot(-into, n), 0.0, 1.0);
	vec3 mirrored = mix(air(back), mix(violet, night, 0.5), smoothstep(0.0, 0.55, back.y));
	vec3 glass = mirrored * (0.15 + 0.55 * graze * graze * graze);

	float belt = step(0.86, fract((id.y + 0.5) / 9.0 + who.x)) * (1.0 - merged);
	float cap = step(which.y - 1.1, at.y);
	vec3 stone = tone * (1.0 + 0.45 * belt + 0.5 * cap) * (1.0 - 0.45 * plant * step(0.5, fract(cell.y * 6.0)));
	return mix(stone * shade, glass, pane);
}

// Low roofs, lit streets and house lamps, and the bay with the sky in it.
vec3 land(vec3 place, out vec3 lamps) {
	// The grid leans with the avenue, which runs along one of its lines.
	vec2 q = vec2(place.x - place.z * 0.06 - 8.28, place.z + place.x * 0.06);
	vec2 square = vec2(34.0, 52.0);
	vec2 m = (vec2(0.5) - abs(fract(q / square) - vec2(0.5))) * square;
	float soft = max(fwidth(q.x), fwidth(q.y));
	float street = (1.0 - smoothstep(1.5, 4.5 + soft, min(m.x, m.y))) * 7.0 / (7.0 + soft);
	float drifting = 0.8 + 0.2 * sin((q.x + q.y) * 0.11 - TIME * 0.8);

	vec2 yard = q / 6.5;
	vec2 id = floor(yard);
	vec2 f = yard - id - vec2(0.5);
	float h = hash12(id);
	vec2 nudge = vec2(hash12(id + vec2(19.7)), hash12(id + vec2(47.3))) * 0.5 - vec2(0.25);
	float smear = 0.10 + max(fwidth(yard.x), fwidth(yard.y));
	float spark = 1.0 - smoothstep(smear * 0.4, smear, length(f - nudge));
	spark *= min(0.02 / (smear * smear), 1.0) * step(h, mix(0.26, 0.58, evening));
	vec3 bulb = mix(vec3(1.0, 0.52, 0.18), vec3(0.80, 0.86, 1.0), step(0.8, fract(h * 31.0)));

	float sea = bay_at(place.xz);
	float swell = sin(length(place.xz) * 0.42 + sin(atan(place.x, place.z) * 60.0 + TIME * 0.3) * 1.5);
	lamps = (vec3(1.0, 0.50, 0.17) * street * drifting * 0.42 + bulb * spark * 1.3) * (1.0 - sea);
	vec3 roofs = mix(vec3(0.16, 0.14, 0.20), vec3(0.46, 0.46, 0.58), hash12(floor(yard * 0.5) + vec2(3.0))) * violet;
	return mix(roofs, air(place) * (0.74 + 0.10 * swell), sea);
}

// Cars. `at` is (across 0..1, metres along): tail lamps go one way on one side, headlamps come back on the other.
vec3 traffic(vec2 at, out vec3 lamps) {
	float across = at.x * lanes;
	float lane = floor(across);
	float away = step(lane, lanes * 0.5 - 0.5);
	float speed = pace * mix(6.0, 10.0, hash12(vec2(lane, 3.0)));
	float s = (at.y - TIME * speed * (away * 2.0 - 1.0)) / 12.0 + lane * 3.71;
	float car = floor(s);
	float soft = fwidth(at.y) / 12.0;
	float reach = 0.08 + soft;
	float blob = (1.0 - smoothstep(reach * 0.35, reach, abs(s - car - 0.5))) * min(0.13 / reach, 1.0);
	float spread = 0.28 + fwidth(at.x) * lanes;
	blob *= (1.0 - smoothstep(spread * 0.4, spread, abs(across - lane - 0.5))) * min(0.34 / spread, 1.0);
	float there = mix(step(hash12(vec2(car, lane * 7.0 + 1.0)), 0.70), 0.70, smoothstep(0.3, 0.8, soft));
	vec3 lamp = mix(vec3(1.0, 0.84, 0.60) * 2.1, vec3(1.0, 0.09, 0.03) * 1.9, away);
	lamps = lamp * blob * there + mix(vec3(1.0, 0.62, 0.30), vec3(1.0, 0.24, 0.08), away) * 0.13;
	return vec3(0.02, 0.016, 0.03);
}

void vertex() {
	vec3 size = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), length(MODEL_MATRIX[2].xyz));
	spot = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	face = normalize(mat3(MODEL_MATRIX) * (NORMAL / (size * size)));
	own = COLOR;
	float along = abs(NORMAL.x) > abs(NORMAL.z) ? VERTEX.z * size.z : VERTEX.x * size.x;
	float side = floor(NORMAL.x * 1.5 + 2.5) + 5.0 * floor(NORMAL.z * 1.5 + 2.5);
	if (drum) {
		along = UV.x * PI * size.x;
		side = 0.0;
	}
	wall = part == 2 ? UV : vec2(along, VERTEX.y * size.y);
	panel = vec2(side, size.y);
}

void fragment() {
	vec3 n = normalize(face);
	vec3 into = normalize(spot - CAMERA_POSITION_WORLD);
	vec3 lamps = vec3(0.0);
	vec3 body = vec3(0.0);
	if (part == 0) {
		body = building(wall, own, panel, n, into, spot, lamps);
	} else if (part == 1) {
		body = land(spot, lamps);
	} else {
		body = traffic(wall, lamps);
	}
	// Haze thickens with distance and lies low, so each ring of towers stands paler than the one before it.
	float veil = 1.0 - exp(-max(length(spot.xz) - 55.0, 0.0) * 0.0046);
	veil *= mix(1.0, 0.58, smoothstep(-20.0, 55.0, spot.y));
	vec3 haze = air(spot) * mix(0.82, 0.46, evening);
	ALBEDO = mix(body, haze, veil) + lamps * (1.0 - 0.6 * veil);
}
