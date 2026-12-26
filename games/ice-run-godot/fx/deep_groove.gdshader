shader_type spatial;
// The groove a loaded blade leaves: a hollow with crushed ice heaped on either side of it, lit and seen
// as a hollow. fx/deep_cut.gd lays the strip along the blade's path; this opens it out to its width.
//
// VERTEX  on the path, the same for both edges   TANGENT  the way the blade was going
// UV.x    metres along this groove, so every chip stays where it was cut
// UV.y    -1 the edge on the blade's left, +1 the edge on its right
// UV2.x   when it was cut, on deep_cut.gd's clock   UV2.y  how deep, metres
// COLOR   r press   g grip in use   b which side took the load, 0 left .. 1 right   a 0 at either end
//
// Across the groove, everything is measured in half widths: the lips are at -1 and 1.
// Authored: the widths, how deep the hollow looks for its width (a real cut is a millimetre deep and
// would show nothing at all), the colours, and the size of the chips.
render_mode blend_mix, depth_draw_never, cull_disabled;

uniform float now = 0.0;
uniform vec3 ice_tint : source_color = vec3(0.749, 0.902, 1.0);
uniform float lasts = 9.0;
uniform float fades = 3.0;
// The oldest point the ring still holds, and how many seconds after it the line is whole again.
uniform float tail_born = -1000.0;
uniform float tail_span = 1.0;
uniform float crowd : hint_range(0.0, 1.0) = 0.0;
uniform float inner_light : hint_range(0.0, 2.0) = 1.0;

const float HALF_LIGHT = 0.003;    // m: 6 mm lip to lip on a light edge
const float HALF_DEEP = 0.017;     // m: 34 mm on a full one
const float DEPTH_LIGHT = 0.0002;  // m
const float DEPTH_DEEP = 0.0012;   // m
const float REACH = 2.8;           // half widths from the middle to the edge of the strip
const float CHIP = 0.0055;         // m
const float LUMP = 0.028;          // m
const float HEAP = 0.24;           // height of the crushed ice, half widths

varying float across;     // half widths from the middle, + to the right
varying float metres;
varying float half_wide;  // m
varying float cover;      // how much of the width drawn is really there
varying float life;
varying float age;
varying vec4 cut;         // press, grip in use, side of the load -1..1, depth 0..1
varying vec3 right_v;
varying vec3 along_v;
varying vec3 up_v;

// From fragment() to light().
varying float in_hollow;
varying float hit_x;
varying float hit_down;
varying float soft_by;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// The crushed ice beside the lip: a crest close in, and crumbs that rolled further.
float heaped(float r, float grain, float lump) {
	float crest = smoothstep(0.86, 1.16, r) * (1.0 - smoothstep(1.24, 1.95 + 0.7 * lump, r));
	float crumbs = smoothstep(0.62, 0.80, grain) * smoothstep(1.15, 1.5, r) * (1.0 - smoothstep(1.7, 2.5, r));
	return crest * (0.45 + 1.1 * grain) + 0.5 * crumbs;
}

void vertex() {
	age = now - UV2.x;
	life = 1.0 - smoothstep(lasts - fades, lasts, age);
	life *= mix(1.0, smoothstep(0.0, max(tail_span, 0.01), UV2.x - tail_born), crowd);
	float deep = clamp((UV2.y - DEPTH_LIGHT) / (DEPTH_DEEP - DEPTH_LIGHT), 0.0, 1.0);
	cut = vec4(COLOR.rg, COLOR.b * 2.0 - 1.0, deep);
	metres = UV.x;
	half_wide = mix(HALF_LIGHT, HALF_DEEP, deep) * COLOR.a;
	vec3 along = normalize(TANGENT);
	vec3 right = normalize(cross(along, vec3(0.0, 1.0, 0.0)));

	// Far off, the whole groove is thinner than a pixel. It is drawn a pixel wide and fainter by as much,
	// which holds still where a true width would crawl and break up.
	vec3 to_eye = CAMERA_POSITION_WORLD - VERTEX;
	float eye = max(length(to_eye), 0.01);
	float pixel = 2.0 * eye / (abs(PROJECTION_MATRIX[1][1]) * VIEWPORT_SIZE.y);
	float end_on = dot(to_eye / eye, right);
	float least = 0.42 * pixel / sqrt(max(1.0 - end_on * end_on, 0.02));
	float drawn = max(half_wide, least);
	cover = half_wide / drawn;

	across = UV.y * REACH;
	VERTEX += right * across * drawn * step(0.001, life);
	right_v = (VIEW_MATRIX * vec4(right, 0.0)).xyz;
	along_v = (VIEW_MATRIX * vec4(along, 0.0)).xyz;
	up_v = (VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
}

void fragment() {
	vec3 right = normalize(right_v);
	vec3 along = normalize(along_v);
	vec3 up = normalize(up_v);

	// What is finer than a pixel is left out, not sampled at random.
	float pixel_x = fwidth(across);
	float pixel_m = max(fwidth(metres), pixel_x * half_wide);
	float chips_on = 1.0 - smoothstep(0.4, 1.4, pixel_m / CHIP);
	float lumps_on = 1.0 - smoothstep(0.4, 1.4, pixel_m / LUMP);

	// Each lip wanders by itself, in lumps and in chips; more so where the blade was close to letting go.
	float hand = across < 0.0 ? -1.0 : 1.0;
	float lump = (noise(vec2(metres / LUMP, 7.0 + hand * 5.0)) - 0.5) * lumps_on;
	float nick = (noise(vec2(metres / CHIP, 31.0 + hand * 9.0)) - 0.5) * chips_on;
	float x = across / (1.0 + 0.28 * lump + (0.16 + 0.26 * cut.y) * nick);
	float r = abs(x);

	// How far sideways the eye travels for each step down.
	float slant = clamp(dot(VIEW, right) / max(dot(VIEW, up), 0.07), -4.5, 4.5);

	// Where the line of sight meets the hollow. The hollow is a parabola, so this is exact: looking across
	// the groove, the near wall drops out of sight behind its own lip and the far one opens up.
	float frost = smoothstep(2.0, 8.5, age);
	float hollow = mix(0.45, 0.95, cut.w) * (1.0 - 0.5 * frost);
	float open = max(1.0 - x * x, 0.0);
	float qa = hollow * slant * slant;
	float qb = 1.0 - 2.0 * hollow * x * slant;
	float root = sqrt(max(qb * qb + 4.0 * qa * hollow * open, 0.0));
	float down = qb > 0.0 ? 2.0 * hollow * open / max(qb + root, 0.0001) : (root - qb) / max(2.0 * qa, 0.0001);
	down = clamp(down, 0.0, hollow);
	float hit = clamp(x - slant * down, -1.0, 1.0);
	float deepness = down / hollow;
	float lip = max(0.05, pixel_x);
	float inside = 1.0 - smoothstep(1.0 - lip, 1.0 + lip, r);

	// The heaps stand above the ice, so they are seen shifted the other way, the near one over the hollow.
	float xs = x + clamp(slant * HEAP, -0.65, 0.65);
	float across_m = xs * half_wide;
	float hand_s = xs < 0.0 ? -1.0 : 1.0;
	float load_side = 1.0 + 0.5 * cut.z * hand_s;
	float grain = mix(0.5, noise(vec2(metres, across_m) / CHIP), chips_on);
	float grain_on = mix(0.5, noise(vec2(metres + 0.0016, across_m) / CHIP), chips_on);
	float grain_out = mix(0.5, noise(vec2(metres, across_m + 0.10 * half_wide) / CHIP), chips_on);
	float heap = heaped(abs(xs), grain, lump) * load_side;
	float heap_on = heaped(abs(xs), grain_on, lump) * load_side;
	float heap_out = heaped(abs(xs + 0.10), grain_out, lump) * load_side;
	float solid = smoothstep(0.10, 0.42, heap) * (1.0 - 0.35 * frost);

	// The marks the blade left in the hollow run along it. Near the end of its grip it chattered, and those
	// run across.
	float drawn_marks = (noise(vec2(hit * 9.0, metres * 5.0)) - 0.5) * (1.0 - smoothstep(0.08, 0.3, pixel_x));
	float chatter = smoothstep(0.78, 1.0, cut.y) * sin(metres * 698.0 + 2.0 * nick) * chips_on;

	float slope_x = mix(2.0 * hollow * hit + 0.55 * drawn_marks - 0.25 * cut.z * (1.0 - hit * hit), (heap_out - heap) * HEAP / 0.10, solid);
	float slope_m = mix(0.45 * chatter, (heap_on - heap) * HEAP * half_wide / 0.0016, solid);
	NORMAL = normalize(up - right * slope_x - along * clamp(slope_m, -1.6, 1.6));

	// Light has further to go the deeper it is, and only blue comes back.
	vec3 core = ice_tint * ice_tint * vec3(0.020, 0.095, 0.270);
	vec3 wall = ice_tint * vec3(0.34, 0.55, 0.72);
	vec3 pit = mix(wall, core, smoothstep(0.08, 0.78, deepness));
	pit = mix(pit, wall, 0.45 * frost);
	vec3 crushed = mix(vec3(0.80, 0.88, 0.95), vec3(0.95, 0.98, 1.0), grain);
	ALBEDO = mix(pit, crushed, solid);
	ROUGHNESS = mix(mix(0.17, 0.42, frost), 0.80, solid);
	SPECULAR = 0.5;
	AO = mix(1.0 - 0.6 * deepness, 1.0, solid);

	float light_left = exp(-age * 1.5) * inner_light;
	EMISSION = ice_tint * (0.05 + 0.22 * cut.x) * light_left * (0.3 + 0.7 * deepness) * inside * (1.0 - solid);

	in_hollow = inside * (1.0 - solid);
	hit_x = hit;
	hit_down = down;
	soft_by = mix(0.12, 0.45, solid);

	float body = max(inside * mix(0.70, 0.96, cut.w), solid * 0.92);
	ALPHA = clamp(body * life * cover, 0.0, 1.0);
}

void light() {
	// The lip stands in the way of a low light. Follow the ray back up to the surface: if it comes out past
	// a lip, this part of the hollow is in shade. A little always leaks through, because it is ice.
	float slant = clamp(dot(LIGHT, normalize(right_v)) / max(dot(LIGHT, normalize(up_v)), 0.06), -9.0, 9.0);
	float shade = smoothstep(0.80, 1.20, abs(hit_x + hit_down * slant)) * in_hollow;
	vec3 power = LIGHT_COLOR * ATTENUATION * (1.0 - 0.85 * shade);

	float facing = dot(NORMAL, LIGHT);
	DIFFUSE_LIGHT += power * clamp((facing + soft_by) / (1.0 + soft_by), 0.0, 1.0) / PI;

	vec3 between = normalize(LIGHT + VIEW);
	float nl = clamp(facing, 0.0, 1.0);
	float nv = clamp(dot(NORMAL, VIEW), 0.001, 1.0);
	float nh = clamp(dot(NORMAL, between), 0.0, 1.0);
	float a = max(ROUGHNESS * ROUGHNESS, 0.002);
	float a2 = a * a;
	float k = nh * nh * (a2 - 1.0) + 1.0;
	float spread = a2 / (PI * k * k);
	float hidden = 0.5 / max(mix(2.0 * nl * nv, nl + nv, a), 0.0001);
	float bounce = 0.02 + 0.98 * pow(1.0 - clamp(dot(LIGHT, between), 0.0, 1.0), 5.0);
	SPECULAR_LIGHT += power * spread * hidden * bounce * nl * SPECULAR_AMOUNT;
}
