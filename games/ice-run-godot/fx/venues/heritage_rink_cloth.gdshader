shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

// Cloth and paper in a light wind: awnings, pennants, the judges' baize, paper lanterns. The ripple runs
// along the mesh's own x and pushes along its normal; the phase comes from where each piece hangs, so a
// row of them scattered in one draw never moves in step.
//
// hang  0  held along the top, loose at UV.y = 1      1  a pennant, held at UV.x = 0, loose at UV.x = 1
//       2  a lantern, swinging from its own origin and hanging below it

uniform int hang = 0;
uniform vec3 color_a : source_color = vec3(0.70, 0.17, 0.14);
uniform vec3 color_b : source_color = vec3(0.95, 0.90, 0.79);
uniform float stripes = 6.0;
uniform float reach = 0.10;
uniform float waves = 2.4;
uniform float pace = 1.6;
uniform float glow = 0.0;
uniform float snow : hint_range(0.0, 1.0) = 0.0;

varying vec3 world;
varying vec3 facing;
varying float strain;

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

void vertex() {
	vec3 origin = MODEL_MATRIX[3].xyz;
	float phase = origin.x * 0.73 + origin.z * 0.51 + origin.y * 0.31;
	// The wind comes and goes across the whole ground, slowly.
	float gust = 0.62 + 0.38 * sin(TIME * 0.41 + origin.x * 0.045 + origin.z * 0.03);
	strain = 0.0;
	if (hang == 2) {
		float swing = sin(TIME * pace + phase) * reach * gust;
		float roll = sin(TIME * pace * 0.73 + phase * 1.7) * reach * 0.6 * gust;
		VERTEX.x -= VERTEX.y * swing;
		VERTEX.z -= VERTEX.y * roll;
	} else {
		float loose = hang == 1 ? UV.x : smoothstep(0.45, 1.0, UV.y);
		float run = VERTEX.x * waves - TIME * pace * 2.0 + phase;
		float second = run * 2.1 + 1.3 + UV.y * 1.4;
		float lift = loose * reach * gust;
		VERTEX += NORMAL * (sin(run) + 0.35 * sin(second)) * lift;
		float slope = (cos(run) + 0.735 * cos(second)) * waves * lift;
		NORMAL = normalize(NORMAL - vec3(1.0, 0.0, 0.0) * slope);
		strain = slope;
	}
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 tint = pow(COLOR.rgb, vec3(2.2));
	float band = 0.0;
	if (stripes > 0.0) {
		float place = UV.x * stripes;
		float soft = clamp(fwidth(place), 0.004, 0.5);
		float f = abs(fract(place) - 0.5);
		band = smoothstep(0.25 - soft, 0.25 + soft, f);
	}
	vec3 col = mix(color_a, color_b, band) * tint;
	// Sun-faded and damp in patches, as canvas left out all winter is.
	col *= 0.86 + 0.22 * mottle(world.xz * 1.3 + world.y * 2.1);
	float shade = 1.0 - 0.10 * clamp(abs(strain), 0.0, 1.0);
	float light_through = 0.5;
	vec3 shine = vec3(0.0);
	if (hang == 2) {
		// Paper over bamboo hoops, with the candle low inside.
		float hoop = abs(fract(UV.y * 17.0) - 0.5) * 2.0;
		shade *= 1.0 - 0.28 * smoothstep(0.80, 1.0, hoop);
		float belly = 1.0 - smoothstep(0.0, 0.30, abs(UV.y + 0.38));
		shine = col * glow * (0.35 + 0.95 * belly) * shade;
		light_through = 0.8;
	}
	float lying = snow * smoothstep(0.35, 0.75, normalize(facing).y + (mottle(world.xz * 2.7) - 0.6) * 1.1) * (1.0 - smoothstep(0.55, 0.72, UV.y));
	col = mix(col * shade, vec3(0.93, 0.95, 1.0), lying);
	ALBEDO = col;
	ROUGHNESS = 0.88;
	SPECULAR = 0.2;
	BACKLIGHT = col * light_through * (1.0 - lying);
	EMISSION = shine;
}
