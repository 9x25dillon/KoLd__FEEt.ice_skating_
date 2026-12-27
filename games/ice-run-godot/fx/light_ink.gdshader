shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, skip_vertex_transform;
// Light drawn by the blades (fx/light_ink.gd). One instance is one short piece of a line, and its transform
// is not a transform but the piece itself, at full precision:
//   [3] where it starts            [0] from there to where it ends
//   [1] born at the start, born at the end, colour 0..1
//   [2] heading at the start, heading at the end (radians), how high its curtain stands (m)
// INSTANCE_CUSTOM  load, edge depth, strength at the start, strength at the end
// The heading at a joint is shared by the two pieces that meet there, so the line has no seams.

uniform int kind = 0;           // 0 the cut in the ice, 1 the curtain over it, 2 a line through the air
uniform float now = 0.0;
uniform float hold = 0.80;      // what a line keeps once it has cooled
uniform float playhead = -1.0;  // the finale: the moment of the programme that is being lit again
uniform float calm = 1.0;       // 0 for a player who turned flashing lights off
uniform vec3 left_light : source_color = vec3(0.05, 0.95, 0.80);
uniform vec3 right_light : source_color = vec3(0.60, 0.28, 1.00);
uniform vec3 deep_light : source_color = vec3(1.00, 0.72, 0.30);

varying float born;
varying float across;   // -1..1, or 0..1 up a curtain
varying float core;
varying vec3 tint;
varying float strong;
varying float shown;
varying vec2 place;

void vertex() {
	vec3 from = MODEL_MATRIX[3].xyz;
	vec3 run = MODEL_MATRIX[0].xyz;
	vec3 when = MODEL_MATRIX[1].xyz;
	vec3 turn = MODEL_MATRIX[2].xyz;
	float along = UV.x;
	float over = UV.y;
	vec3 w = from + run * along;
	born = mix(when.x, when.y, along);
	float age = max(now - born, 0.0);
	float heading = along < 0.5 ? turn.x : turn.y;
	vec3 side = vec3(cos(heading), 0.0, -sin(heading));
	float away = length(CAMERA_POSITION_WORLD - w);
	float load = INSTANCE_CUSTOM.x;
	float deep = INSTANCE_CUSTOM.y;
	strong = mix(INSTANCE_CUSTOM.z, INSTANCE_CUSTOM.w, along);
	tint = mix(mix(left_light, right_light, when.z), deep_light, smoothstep(0.45, 1.0, deep) * 0.80);
	shown = 1.0;
	across = over * 2.0 - 1.0;
	if (kind == 0) {
		float half_width = 0.26 + 0.14 * deep;
		// Never thinner than a line can be seen: from the far side of the lake the whole drawing still reads.
		core = max(0.011 + 0.013 * load, away * 0.0019) / half_width;
		w += side * across * half_width;
	} else if (kind == 1) {
		across = 1.0 - over;
		float stand = smoothstep(0.10, 1.3, age) * (1.0 - smoothstep(3.2, 7.5, age));
		// In the finale the curtains stand up again where the head is passing.
		if (playhead >= 0.0) stand = exp(-pow((born - playhead) / 0.9, 2.0));
		float wave = sin(w.x * 1.7 + now * 0.9) + sin(w.z * 2.3 - now * 0.7);
		w += side * wave * 0.055 * across * across * (1.0 + age * 0.25);
		w.y += across * turn.z * stand * (0.72 + 0.28 * sin(w.x * 5.1 + w.z * 4.3 + now * 0.6));
		shown = stand;
		core = 0.0;
	} else {
		vec3 out_way = cross(run, CAMERA_POSITION_WORLD - w);
		out_way = length(out_way) > 1e-6 ? normalize(out_way) : side;
		float half_width = 0.085;
		core = max(0.009, away * 0.0011) / half_width;
		w += out_way * across * half_width;
	}
	// Never a wall in the camera's face.
	shown *= smoothstep(0.6, kind == 1 ? 4.6 : 1.6, away);
	place = w.xz;
	VERTEX = (VIEW_MATRIX * vec4(w, 1.0)).xyz;
	NORMAL = vec3(0.0, 0.0, 1.0);
}

void fragment() {
	float age = max(now - born, 0.0);
	float fresh = exp(-age * 1.15);
	float level = hold + mix(0.7, 2.2, calm) * fresh;
	if (playhead >= 0.0) {
		// Drawn again from the first push: what the head has passed stays bright.
		float past = smoothstep(playhead + 0.05, playhead - 0.4, born);
		float head = exp(-pow((born - playhead) / 0.55, 2.0));
		level = mix(0.16, hold * 1.7, past) + mix(0.8, 3.0, calm) * head;
	}
	level *= strong * (0.88 + 0.12 * sin(born * 2.6 - now * 0.8));
	vec3 light;
	if (kind == 1) {
		float rays = 0.45 + 0.55 * sin(place.x * 9.0 + sin(place.y * 7.0) * 1.4) * sin(place.y * 8.0 + now * 0.35);
		float body = exp(-across * 2.7) * (1.0 - smoothstep(0.55, 1.0, across));
		vec3 top = mix(tint, vec3(0.45, 0.30, 1.0), across * 0.75);
		light = top * body * (0.55 + 0.45 * rays) * 0.62 * strong;
	} else {
		float x = abs(across);
		float line = exp(-pow(x / max(core, 1e-3), 2.0));
		float halo = exp(-x * 5.5) * (1.0 - x) * (1.0 - x);
		light = mix(tint, vec3(1.0), (kind == 2 ? 0.10 : 0.16) + (kind == 2 ? 0.20 : 0.36) * clamp(level - hold, 0.0, 1.0)) * line * level * (kind == 2 ? 1.25 : 1.6) + tint * halo * level * (kind == 2 ? 0.75 : 0.42);
	}
	ALBEDO = light * shown;
	ALPHA = 1.0;
}
