shader_type spatial;
// One puff of breath in cold air: a camera-facing sprite that starts as a tight bright core at the
// lips, curls as it slows, and tears into wisps before it is gone. fx/breath_plume.gd fills the
// MultiMesh; every number that matters arrives per puff, so one draw call carries the whole plume.
//
// INSTANCE_CUSTOM  x: age 0..1   y: the puff's own random 0..1   z: density 0..1   w: unused
// COLOR            rgb: the cloud's colour, which is how tired she is: clear, white, then a dim grey-white
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

uniform float softness : hint_range(0.02, 1.0) = 0.22; // metres over which a puff fades into what it touches
uniform float curl : hint_range(0.0, 3.0) = 1.25;
uniform float gain : hint_range(0.0, 2.0) = 1.0;
uniform float backlight : hint_range(0.0, 1.0) = 0.35; // breath glows when the lamp is behind it
uniform vec3 lamp_dir = vec3(0.25, 0.85, -0.45);
uniform sampler2D depth_texture : hint_depth_texture, filter_nearest, repeat_disable;

varying float age;
varying float seed;
varying float density;
varying vec3 tint;
varying float scatter;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float fbm(vec2 p) {
	float a = 0.0, w = 0.5;
	for (int i = 0; i < 4; i++) {
		a += w * noise(p);
		p = mat2(vec2(0.80, 0.60), vec2(-0.60, 0.80)) * p * 2.03 + 11.7;
		w *= 0.5;
	}
	return a;
}

void vertex() {
	age = INSTANCE_CUSTOM.x;
	seed = INSTANCE_CUSTOM.y;
	density = INSTANCE_CUSTOM.z;
	tint = COLOR.rgb;
	// Face the camera, keep the size the script gave it, and turn slowly in its own direction.
	float turn = (seed - 0.5) * 5.0 + (seed > 0.5 ? 1.0 : -1.0) * age * 0.9;
	float c = cos(turn), s = sin(turn);
	mat4 facing = mat4(normalize(INV_VIEW_MATRIX[0]), normalize(INV_VIEW_MATRIX[1]), normalize(INV_VIEW_MATRIX[2]), MODEL_MATRIX[3]);
	facing = facing * mat4(vec4(c, -s, 0.0, 0.0), vec4(s, c, 0.0, 0.0), vec4(0.0, 0.0, 1.0, 0.0), vec4(0.0, 0.0, 0.0, 1.0));
	float size = length(MODEL_MATRIX[0].xyz);
	MODELVIEW_MATRIX = VIEW_MATRIX * facing * mat4(vec4(size, 0.0, 0.0, 0.0), vec4(0.0, size, 0.0, 0.0), vec4(0.0, 0.0, size, 0.0), vec4(0.0, 0.0, 0.0, 1.0));
	// Forward scattering: mist between the eye and the lamp lights up.
	vec3 to_eye = normalize(CAMERA_POSITION_WORLD - MODEL_MATRIX[3].xyz);
	scatter = pow(max(0.0, dot(-to_eye, normalize(lamp_dir))), 3.0);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) discard;
	// Curling edges: the sample point is pushed round by its own noise, more as the puff ages.
	vec2 q = p * 1.35 + seed * 37.0;
	float swirl = fbm(q * 1.1 + vec2(0.0, -age * 1.8));
	q += (vec2(swirl, fbm(q + 5.2)) - 0.5) * curl * (0.35 + age);
	float body = fbm(q * 1.7 - vec2(0.0, age * 0.7));
	// Young: a round core. Old: only what the noise has not eaten.
	float core = 1.0 - smoothstep(0.0, 1.0, r);
	float torn = smoothstep(age * 0.70, age * 0.70 + 0.34, body + core * 0.42);
	// Lumps, not a disc: the noise decides where the edge is, and the disc only that there is one.
	float shape = smoothstep(0.16, 0.92, core + (body - 0.5) * 1.15) * smoothstep(0.0, 0.30, core) * torn;
	float life = smoothstep(0.0, 0.10, age) * (1.0 - smoothstep(0.45, 1.0, age));
	// Fades into the skater and the boards instead of slicing through them.
	float raw = textureLod(depth_texture, SCREEN_UV, 0.0).r;
	vec4 behind = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, raw, 1.0);
	float gap = -behind.z / behind.w + VERTEX.z;
	float soft = clamp(gap / softness, 0.0, 1.0);
	// And out of the way of a camera that skates through it.
	float near = smoothstep(0.25, 0.9, -VERTEX.z);
	float a = shape * life * density * gain * soft * near;
	// Lit from above: a little shade under each lump, or a white cloud is a flat cut-out.
	float shade = mix(0.84, 1.0, clamp(0.55 - p.y * 0.45 + (body - 0.5) * 0.5, 0.0, 1.0));
	ALBEDO = tint * shade * (1.0 + backlight * scatter * 0.4);
	ALPHA = clamp(a * 1.5, 0.0, 0.92);
}
