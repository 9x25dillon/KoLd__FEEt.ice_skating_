shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

// What the old pavilion, its huts, its trees and the town behind are made of. Every mark is worked out
// from where it stands in the world, so boards run on across parts that were welded together and nothing
// repeats. Snow lies on whatever faces up, thinner where `snow` is low, and drifts against the feet of walls.
//
// kind  0  lapped boards; with a tall `board` it reads as courses of stone
//       1  upright boards under battens, and planked floors
//       2  slates
//       3  a town front with its own windows, for a house mesh one unit wide, deep and high to the eaves
//       4  window glass with a lamplit room behind it
//       5  bark, clipped yew, whatever grew

uniform int kind = 0;
uniform vec3 paint_color : source_color = vec3(0.90, 0.85, 0.74);
uniform vec3 under_color : source_color = vec3(0.45, 0.36, 0.28);
uniform vec3 snow_color : source_color = vec3(0.94, 0.955, 1.0);
uniform vec3 lamp_color : source_color = vec3(1.0, 0.68, 0.34);
uniform float board = 0.18;
uniform float wear : hint_range(0.0, 1.0) = 0.25;
uniform float snow : hint_range(0.0, 1.0) = 0.5;
uniform float lit : hint_range(0.0, 1.0) = 0.6;
uniform float rough : hint_range(0.0, 1.0) = 0.7;

varying vec3 world;
varying vec3 facing;
varying vec3 own_normal;
varying vec3 own_place;
varying vec3 stretch;
varying float plot;

float hash21(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float mottle(vec2 p) {
	vec2 cell = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float lo = mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), f.x);
	float hi = mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0, 1.0)), f.x);
	return mix(lo, hi, f.y);
}

// 1 inside a band `half_width` either side of nothing, softened by the size of a pixel.
float within(float off, float half_width, float soft) {
	return 1.0 - smoothstep(half_width - soft, half_width + soft, abs(off));
}

// The room behind a pane: where the line of sight lands in a box, lit by one hanging lamp. It slides
// behind the bars as the camera moves, which is what makes a window look like a hole and not a sticker.
vec3 room_seen(vec2 pane, vec3 ray) {
	vec3 room = vec3(3.6, 3.7, 4.4);
	vec2 door = floor(pane / room.xy);
	vec3 start = vec3(pane - door * room.xy, 0.0);
	ray.x = abs(ray.x) < 0.001 ? 0.001 : ray.x;
	ray.y = abs(ray.y) < 0.001 ? 0.001 : ray.y;
	ray.z = max(ray.z, 0.05);
	vec3 far_wall = (step(vec3(0.0), ray) * room - start) / ray;
	float reach = min(far_wall.x, min(far_wall.y, far_wall.z));
	vec3 hit = start + ray * reach;
	float mood = hash21(door + 5.0);
	vec3 lamp = vec3(room.x * (0.35 + 0.3 * mood), room.y * 0.74, room.z * 0.52);
	vec3 gap = hit - lamp;
	float warmth = 1.5 / (0.9 + dot(gap, gap));
	vec3 wall = mix(vec3(0.62, 0.42, 0.26), vec3(0.50, 0.44, 0.27), mood);
	wall *= hit.y < 1.15 ? 0.45 : 1.0;                              // panelling to the dado
	wall = far_wall.y <= reach + 0.001 ? (ray.y > 0.0 ? vec3(0.82, 0.70, 0.52) : vec3(0.22, 0.12, 0.07)) : wall;
	float picture = step(abs(fract(hit.x * 0.7) - 0.5), 0.22) * step(abs(hit.y - 2.0), 0.36) * step(far_wall.z, reach + 0.001);
	wall = mix(wall, vec3(0.16, 0.13, 0.10), picture * 0.7);
	// The lamp itself, where the line of sight passes near it before the wall.
	vec3 aim = normalize(ray);
	float miss = length(cross(lamp - start, aim));
	float globe = 1.0 - smoothstep(0.08, 0.17, miss);
	return wall * lamp_color * warmth * (0.55 + 0.45 * mood) + lamp_color * globe * 2.2;
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = MODEL_NORMAL_MATRIX * NORMAL;
	own_normal = NORMAL;
	stretch = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), length(MODEL_MATRIX[2].xyz));
	own_place = VERTEX * stretch;
	plot = floor(MODEL_MATRIX[3].x * 3.0) + floor(MODEL_MATRIX[3].z * 5.0) * 0.37;
}

void fragment() {
	vec3 n = normalize(facing);
	float level = length(n.xz);
	vec2 dir = level > 0.02 ? n.xz / level : vec2(0.0, 1.0);
	vec3 side = vec3(dir.y, 0.0, -dir.x);
	float along = dot(world, side);
	// Up the face rather than up the sky, so slates keep their size on a slope.
	float rise = world.y / max(level, 0.25);
	float away = length(VERTEX);
	float crisp = 1.0 - smoothstep(20.0, 85.0, away);
	vec3 tint = pow(COLOR.rgb, vec3(2.2));

	vec3 col = paint_color;
	vec3 shine = vec3(0.0);
	vec3 bend = vec3(0.0);
	float groove = 0.0;
	float gloss = rough;
	float spec = 0.35;
	float bare = 0.0;
	float settle = 1.0;

	if (kind == 0) {
		float lane = rise / board;
		float row = floor(lane);
		float f = fract(lane);
		float run_long = board * 19.0;
		float from_end = (along + hash21(vec2(row, 3.0)) * run_long) / run_long;
		float butt = abs(fract(from_end) - 0.5);
		groove = smoothstep(0.82, 0.97, f) + smoothstep(0.4965, 0.4990, butt) * 0.6;
		bend = vec3(0.0, 0.10 - 0.65 * smoothstep(0.86, 1.0, f), 0.0);
		float grain = mottle(vec2(along * 2.4 + row * 11.0, rise * 64.0));
		col *= 0.90 + 0.13 * hash21(vec2(row, floor(from_end))) + 0.09 * (grain - 0.5) * crisp;
		bare = wear;
	} else if (kind == 1) {
		float lane = along / board;
		float row = floor(lane);
		float f = fract(lane) - 0.5;
		float joint = abs(f) * 2.0;
		float batten = smoothstep(0.80, 0.85, joint);
		groove = smoothstep(0.62, 0.80, joint) * (1.0 - batten);
		bend = side * sign(f) * (smoothstep(0.76, 0.80, joint) - smoothstep(0.84, 0.88, joint)) * -0.7;
		float grain = mottle(vec2(along * 58.0, world.y * 2.0 + (world.x + world.z) * 0.8 + row * 7.0));
		col *= 0.91 + 0.12 * hash21(vec2(row, 9.0)) + 0.10 * (grain - 0.5) * crisp;
		bare = wear;
	} else if (kind == 2) {
		float course = rise / board;
		float row = floor(course);
		float f = fract(course);
		float across = along / (board * 1.3) + 0.5 * mod(row, 2.0);
		float tone = hash21(vec2(row, floor(across)));
		float gap = abs(fract(across) - 0.5) * 2.0;
		groove = max(1.0 - smoothstep(0.02, 0.16, f), smoothstep(0.92, 0.99, gap) * 0.8);
		col = mix(col, under_color, smoothstep(0.72, 0.95, tone) * 0.7) * (0.72 + 0.5 * tone);
		bend = vec3(dir.x, 0.0, dir.y) * (tone - 0.5) * 0.22;
		gloss = mix(0.42, 0.75, tone);
	} else if (kind == 3) {
		// Windows are counted out on each house's own width, so none is ever cut by a corner.
		bool end_wall = abs(own_normal.x) < abs(own_normal.z);
		float width = end_wall ? stretch.x : stretch.z;
		float run = (end_wall ? own_place.x : own_place.z) + width * 0.5;
		float bays = max(floor(width / 2.5), 1.0);
		float bay = run / width * bays;
		float storey = own_place.y / 2.9;
		vec2 cell = vec2(floor(bay), floor(storey));
		vec2 off = vec2((fract(bay) - 0.5) * width / bays, (fract(storey) - 0.54) * 2.9);
		float soft = 0.015 + away * 0.0009;
		// Above the eaves there is only the gable, with one light in its middle.
		float room_for = own_place.y < stretch.y - 0.4 ? 1.0 : (end_wall ? step(abs(run - width * 0.5), width / bays * 0.5) * step(own_place.y, stretch.y + 2.6) : 0.0);
		room_for *= step(abs(own_normal.y), 0.3);
		float pane = within(off.x, 0.46, soft) * within(off.y, 0.78, soft) * room_for;
		float casing = within(off.x, 0.62, soft) * within(off.y, 0.95, soft) * room_for;
		float bars = max(within(off.x, 0.035, soft), within(off.y - 0.24, 0.035, soft));
		float who = hash21(cell + vec2(plot, plot * 1.7));
		vec3 stucco = col * tint * (0.88 + 0.2 * mottle(world.xy * 0.5 + world.z * 0.4));
		stucco *= 0.82 + 0.18 * smoothstep(0.0, 1.4, own_place.y);
		stucco = mix(stucco, vec3(0.86, 0.82, 0.74), casing * 0.75);
		vec3 dark = vec3(0.09, 0.11, 0.15);
		col = mix(stucco, dark, pane * (1.0 - bars * 0.8));
		shine = lamp_color * pane * (1.0 - bars) * step(who, lit) * (0.35 + 0.75 * hash21(cell + plot + 4.0));
		gloss = mix(0.9, 0.25, pane);
		tint = vec3(1.0);
	} else if (kind == 4) {
		vec3 look = normalize(world - CAMERA_POSITION_WORLD);
		vec3 ray = vec3(dot(look, side), look.y, -dot(look, n));
		vec3 seen = room_seen(vec2(along, world.y + 0.1), ray);
		// Net curtains, drawn back to the sides.
		float net = smoothstep(0.24, 0.44, abs(UV.x - 0.5)) * (0.7 + 0.3 * sin(UV.x * 85.0));
		seen = mix(seen, vec3(0.75, 0.62, 0.44) * 0.42, net * 0.75);
		float graze = pow(1.0 - clamp(-dot(look, n), 0.0, 1.0), 4.0);
		col = vec3(0.035, 0.04, 0.05);
		shine = seen * lit * (1.0 - 0.8 * graze);
		gloss = 0.07;
		spec = 0.65;
		// Old glass was never flat.
		bend = side * (mottle(vec2(along, world.y) * 3.1) - 0.5) * 0.05 + vec3(0.0, (mottle(vec2(along, world.y) * 2.3 + 9.0) - 0.5) * 0.04, 0.0);
		settle = 0.0;
		tint = vec3(1.0);
	} else {
		float coarse = mottle(world.xy * vec2(7.0, 2.1) + world.z * 5.3);
		float fine = mottle(world.xz * 17.0 + world.y * 11.0);
		col = mix(under_color, paint_color, clamp(coarse * 0.7 + fine * 0.5 - 0.1, 0.0, 1.0));
		bend = vec3(coarse - 0.5, fine - 0.5, 0.5 - coarse) * 0.45;
		gloss = 0.92;
		spec = 0.2;
	}

	// Paint gone from the grain, most where the weather gets at it.
	float flake = mottle(vec2(along * 0.8, rise * 2.7)) * 0.6 + mottle(vec2(along * 4.5, rise * 21.0)) * 0.4;
	float gone = bare * smoothstep(0.62, 0.80, flake) * (0.6 + 0.4 * crisp);
	col = mix(col, under_color * (0.8 + 0.4 * flake), gone);
	gloss = mix(gloss, 0.92, gone);
	col *= tint;
	col *= 1.0 - 0.58 * clamp(groove, 0.0, 1.0) * (0.25 + 0.75 * crisp);

	float drift = mottle(world.xz * 0.9 + world.y * 0.31) * 0.6 + mottle(world.xz * 3.7 + world.y * 1.3) * 0.4;
	float lying = smoothstep(0.30, 0.58, n.y * 1.15 + (drift - 0.5) * 0.8 - (1.0 - snow) * 0.9);
	float foot = (1.0 - smoothstep(0.05, 0.62, world.y + (0.5 - drift) * 0.7)) * step(n.y, 0.6);
	lying = max(lying, foot * smoothstep(0.2, 0.5, snow)) * settle;

	ALBEDO = mix(col, snow_color, lying);
	METALLIC = 0.0;
	ROUGHNESS = mix(gloss, 0.86, lying);
	SPECULAR = mix(spec, 0.25, lying);
	EMISSION = shine * (1.0 - lying);
	vec3 rounded = vec3(drift - 0.5, 0.35, 0.5 - drift) * lying * 0.5;
	vec3 bent = normalize(n + bend * (1.0 - lying) * (0.3 + 0.7 * crisp) + rounded);
	NORMAL = normalize((VIEW_MATRIX * vec4(bent, 0.0)).xyz);
}
