shader_type spatial;
// What a loaded blade throws up: curls planed off the ice, and the powder that comes with them.
// fx/deep_cut.gd writes a flake once, when it is thrown; everything after that is worked out here.
//
// The instance's transform is not a place and a turn. Its columns are the terms of a flight:
//   [0] the throw, m/s   [1] tumble axis x rad/s   [2] born, seconds lying, heading   [3] thrown from
// INSTANCE_CUSTOM  x size, metres   y how tightly it curls 0..1   z its own seed   w 1 powder, 0 a curl
//
// It falls under gravity, bounces once, slides until the ice has stopped it, then lies there and melts.
// Authored: how springy and how slippery a flake is, how thin the air holds it, the shapes and colours.
render_mode blend_mix, depth_draw_never, cull_disabled, skip_vertex_transform;

uniform float now = 0.0;
uniform vec3 ice_tint : source_color = vec3(0.749, 0.902, 1.0);
uniform float glint : hint_range(0.0, 1.0) = 1.0;
// The oldest flake the pool still holds. When the pool is full the next one takes its seat.
uniform float tail_born = -1000.0;
uniform float crowd : hint_range(0.0, 1.0) = 0.0;

const float GRAVITY = 9.81;

varying vec2 face;            // -0.5..0.5 along it and across it
varying flat float powder;
varying flat float seed;
varying float strength;
varying float melt;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

vec3 turned(vec3 p, vec3 axis, float by) {
	float c = cos(by);
	float s = sin(by);
	return p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
}

void vertex() {
	vec3 thrown = MODEL_MATRIX[0].xyz;
	vec3 tumble = MODEL_MATRIX[1].xyz;
	float born = MODEL_MATRIX[2].x;
	float lies = max(MODEL_MATRIX[2].y, 0.01);
	float heading = MODEL_MATRIX[2].z;
	vec3 start = MODEL_MATRIX[3].xyz;
	float size = INSTANCE_CUSTOM.x;
	float curl = INSTANCE_CUSTOM.y;
	seed = INSTANCE_CUSTOM.z;
	powder = INSTANCE_CUSTOM.w;
	face = VERTEX.xz;
	float t = max(now - born, 0.0);

	// Up and down is plain falling: once from the blade, once more after the bounce.
	float met_at = sqrt(thrown.y * thrown.y + 2.0 * GRAVITY * max(start.y, 0.0));
	float first = (thrown.y + met_at) / GRAVITY;
	float spring = mix(0.36, 0.10, powder);
	float second = 2.0 * spring * met_at / GRAVITY;
	float t_air = min(t, first);
	float t_hop = clamp(t - first, 0.0, second);
	float t_ice = max(t - first - second, 0.0);
	float height = t < first
		? start.y + thrown.y * t_air - 0.5 * GRAVITY * t_air * t_air
		: spring * met_at * t_hop - 0.5 * GRAVITY * t_hop * t_hop;

	// Along the ice: the air holds powder back at once and a curl hardly at all, the bounce takes a share,
	// and sliding takes the rest.
	float drag = mix(1.0, 4.2, powder);
	float stops = mix(3.0, 7.5, powder);
	float kept = exp(-drag * first) * 0.72;
	float travel = (1.0 - exp(-drag * t_air)) / drag + kept * t_hop + kept * (1.0 - exp(-stops * t_ice)) / stops;
	vec3 centre = vec3(start.x + thrown.x * travel, max(height, 0.0), start.z + thrown.z * travel);

	melt = clamp(t_ice / lies, 0.0, 1.0);
	strength = (1.0 - melt * melt) * smoothstep(0.0, 0.02, t);
	strength *= mix(1.0, smoothstep(0.0, 0.5, born - tail_born), crowd);

	float eye = max(distance(CAMERA_POSITION_WORLD, centre), 0.01);
	float pixel = 2.0 * eye / (abs(PROJECTION_MATRIX[1][1]) * VIEWPORT_SIZE.y);

	vec3 flat_x = vec3(cos(heading), 0.0, sin(heading));
	vec3 flat_z = vec3(-sin(heading), 0.0, cos(heading));
	vec3 spot;
	vec3 facing;
	if (powder > 0.5) {
		// A pinch of grains on one card: it faces the eye in the air, spreads as it goes, and settles flat.
		float settled = smoothstep(first * 0.75, first + 0.10, t);
		float wide = size * (1.0 + 1.9 * (1.0 - exp(-5.0 * t))) * (1.0 + 0.8 * settled);
		float drawn = max(wide, 3.0 * pixel);
		strength *= wide / drawn;
		vec3 card_x = normalize(mix(INV_VIEW_MATRIX[0].xyz, flat_x, settled));
		vec3 card_y = normalize(mix(INV_VIEW_MATRIX[1].xyz, flat_z, settled));
		spot = centre + (card_x * face.x + card_y * face.y) * drawn;
		facing = normalize(mix(normalize(CAMERA_POSITION_WORLD - centre), vec3(0.0, 1.0, 0.0), 0.35 + 0.65 * settled));
	} else {
		// A shaving: bent round an arc, drawn out a little sideways like a turn of a spring.
		float drawn = max(size, 2.4 * pixel);
		strength *= size / drawn;
		drawn *= mix(1.0, 0.45, melt * melt);
		float arc = max(curl * 2.35, 0.05);
		float radius = drawn * 0.5 / arc;
		float at_arc = face.x * 2.0 * arc;
		float narrow = 1.0 - 1.7 * face.x * face.x;
		vec3 bent = vec3(radius * sin(at_arc), radius * (1.0 - cos(at_arc)) * (1.0 - 0.8 * melt),
			face.y * drawn * 0.36 * narrow + face.x * drawn * 0.45 * curl);
		vec3 out_of = vec3(-sin(at_arc), cos(at_arc), 0.0);
		bent = flat_x * bent.x + vec3(0.0, bent.y, 0.0) + flat_z * bent.z;
		out_of = flat_x * out_of.x + vec3(0.0, out_of.y, 0.0) + flat_z * out_of.z;
		// The tumble is counted back from where it comes to rest, so it always ends lying on its back.
		float left = max(first + second + 0.22 - t, 0.0);
		float rate = length(tumble);
		vec3 axis = tumble / max(rate, 0.001);
		float by = rate * left * left / (left + 0.12);
		spot = centre + turned(bent, axis, by);
		facing = turned(out_of, axis, by);
	}
	spot.y = max(spot.y, 0.0025 + 0.002 * seed);
	// Gone, or never thrown: every corner in one place draws nothing.
	spot = (strength <= 0.001 || size <= 0.0) ? vec3(0.0, -1.0, 0.0) : spot;
	VERTEX = (VIEW_MATRIX * vec4(spot, 1.0)).xyz;
	NORMAL = normalize((VIEW_MATRIX * vec4(facing, 0.0)).xyz);
}

void fragment() {
	float shape;
	vec3 colour;
	if (powder > 0.5) {
		// Grains, one to a cell and none in some, with a little haze between them.
		vec2 grid = (face + 0.5) * 5.0;
		vec2 cell = floor(grid) + floor(seed * 251.0);
		float lucky = hash(cell);
		vec2 off = (vec2(hash(cell + 17.3), hash(cell.yx + 41.9)) - 0.5) * 0.5;
		float away = length(fract(grid) - 0.5 - off);
		float blur = max(fwidth(grid.x), 0.04);
		float big = mix(0.07, 0.19, fract(lucky * 7.7));
		float grains = step(0.30, lucky) * (1.0 - smoothstep(big - blur * 0.5, big + blur, away));
		float middle = 1.0 - smoothstep(0.20, 0.50, length(face));
		shape = middle * (0.85 * grains + 0.09 * (1.0 - melt));
		colour = vec3(0.92, 0.96, 1.0);
	} else {
		// A curl has a torn edge along its length, and is clearest where it is thinnest.
		float edge = abs(face.y) * 2.0;
		float torn = hash(vec2(floor(face.x * 11.0 + 40.0), floor(seed * 97.0) + (face.y < 0.0 ? 0.0 : 9.0)));
		float blur = max(fwidth(face.y) * 2.0, 0.06);
		float limit = 0.72 + 0.26 * torn;
		shape = (1.0 - smoothstep(limit - blur, limit + blur * 0.5, edge)) * (1.0 - smoothstep(0.43, 0.5, abs(face.x)));
		float planed = 0.5 + 0.5 * sin(face.y * 46.0 + seed * 30.0);
		colour = mix(mix(ice_tint, vec3(1.0), 0.35), vec3(0.96, 0.99, 1.0), 0.45 * planed + 0.4 * edge);
		shape *= mix(0.52, 0.88, edge * edge) + 0.10 * planed;
	}
	ALBEDO = mix(colour, ice_tint * 0.75, 0.6 * melt);
	// With the glints off a flake is matt, so turning over does not make it flicker.
	float shine = glint * (1.0 - powder);
	ROUGHNESS = mix(0.85, 0.16, shine);
	SPECULAR = 0.5 * mix(0.15, 1.0, shine);
	BACKLIGHT = ice_tint * mix(0.55, 0.35, powder);
	ALPHA = clamp(shape * strength, 0.0, 1.0);
}
