shader_type spatial;
render_mode cull_disabled;

// What the hall wears for the night. `kind` is the stuff: 0 painted and gilded set pieces, 1 hanging banners,
// 2 the carpet round the ice.
// The colour comes from the vertex or the instance, and its alpha says what it is made of: 1 is paint, .9 is metal,
// and from .8 down to 0 more and more of it is light. So one mesh can carry its own lamps.

uniform int kind = 0;
uniform float calm = 1.0;
uniform float lamp = 2.3;
uniform vec2 extent = vec2(1.4, 4.3);    // a banner's width and drop, metres
uniform vec3 gold : source_color = vec3(0.86, 0.65, 0.29);
uniform vec3 pale : source_color = vec3(0.92, 0.95, 1.0);
uniform vec3 deep : source_color = vec3(0.05, 0.10, 0.25);

varying vec3 world_at;
varying vec4 coat;

float speck(vec3 p) {
	vec3 q = fract(p*vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y)*q.z);
}

// Smooth noise over the world, so nothing tiles and neighbours differ.
float mottle(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f*f*(3.0 - 2.0*f);
	float low = mix(mix(speck(i), speck(i + vec3(1.0, 0.0, 0.0)), f.x), mix(speck(i + vec3(0.0, 1.0, 0.0)), speck(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
	float high = mix(mix(speck(i + vec3(0.0, 0.0, 1.0)), speck(i + vec3(1.0, 0.0, 1.0)), f.x), mix(speck(i + vec3(0.0, 1.0, 1.0)), speck(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
	return mix(low, high, f.z);
}

float strip(float v, float from, float to, float soft) {
	return smoothstep(from - soft, from, v)*(1.0 - smoothstep(to, to + soft, v));
}

// An abstract device, nobody's arms: a six-petalled flower in a ring, and edges falling away below it.
vec3 device(vec3 field, vec2 at, float soft) {
	float bright = step(0.30, dot(field, vec3(0.3, 0.6, 0.1)));
	float gilded = step(0.16, field.r - field.b);
	vec3 mark = mix(pale, deep, max(bright, gilded));
	vec3 trim = mix(gold, deep, gilded);
	vec3 col = field*(1.0 - 0.28*at.y/extent.y);
	float rim = extent.x*0.5 - abs(at.x);
	col = mix(col, trim, strip(rim, 0.08, 0.15, soft));
	col = mix(col, trim, strip(rim, 0.19, 0.21, soft));
	vec2 q = at - vec2(0.0, extent.y*0.30);
	float r = length(q);
	float petal = 0.31*(0.56 + 0.44*cos(atan(q.x, q.y)*6.0));
	col = mix(col, mark, 1.0 - smoothstep(petal, petal + soft, r));
	col = mix(col, trim, 1.0 - smoothstep(0.075, 0.075 + soft, r));
	col = mix(col, trim, strip(r, 0.38, 0.43, soft));
	float inside = smoothstep(0.24, 0.24 + soft, rim);
	for (int i = 0; i < 4; i++) {
		float k = float(i);
		float edge = at.y - extent.y*(0.50 + 0.085*k) + abs(at.x)*(0.55 + 0.10*k);
		col = mix(col, mix(trim, mark, k*0.33), strip(edge, -0.030 + 0.005*k, 0.030 - 0.005*k, soft)*inside);
	}
	return col;
}

void vertex() {
	coat = vec4(pow(COLOR.rgb, vec3(2.2)), COLOR.a);
	if (kind == 1) {
		// Fixed along the pole and free at the hem: pleats that drift across, and one slow swing.
		float phase = dot(MODEL_MATRIX[3].xz, vec2(0.37, 0.53));
		float loose = 0.22 + 0.78*UV.y;
		float turn = UV.x*9.5 + phase + TIME*0.42*calm;
		float swing = sin(TIME*0.5*calm + phase + UV.y*1.7);
		VERTEX.z += sin(turn)*0.055*loose + swing*0.12*UV.y*UV.y;
		NORMAL = normalize(vec3(-cos(turn)*0.055*loose*9.5/extent.x, swing*0.055*UV.y, 1.0));
	}
	world_at = (MODEL_MATRIX*vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float wear = mottle(world_at*1.7);
	vec3 col = coat.rgb;
	float rough = 0.5;
	float shine = 0.0;
	if (kind == 1) {
		vec2 at = vec2((UV.x - 0.5)*extent.x, UV.y*extent.y);
		float soft = max(fwidth(at.x), fwidth(at.y)) + 0.004;
		col = device(col, at, soft);
		rough = 0.78;
		// Cloth lets the rig behind it show through a little.
		BACKLIGHT = col*0.25;
		EMISSION = col*0.05;
	} else if (kind == 2) {
		// UV is metres: x round the rink, y out from the boards.
		float soft = max(fwidth(UV.y), 0.004)*1.5;
		float far_off = smoothstep(0.02, 0.10, fwidth(UV.x));
		float cell = fract(UV.x*0.5) - 0.5;
		float gem = abs(cell)*2.0 + abs(UV.y - 1.75);
		col = mix(col, col*1.9, (1.0 - smoothstep(0.42, 0.44 + soft, gem))*(1.0 - far_off*0.5));
		col = mix(col, gold*0.75, strip(UV.y, 0.30, 0.36, soft));
		col = mix(col, gold*0.75, strip(UV.y, 3.05, 3.14, soft));
		col *= 0.78 + 0.44*mix(mottle(world_at*26.0), 0.5, far_off);
		rough = 0.95;
	} else {
		float metal = step(0.85, coat.a)*step(coat.a, 0.95);
		float glow = 1.0 - clamp(coat.a/0.8, 0.0, 1.0);
		shine = metal*0.62;
		rough = mix(0.46, 0.27, metal) + (wear - 0.5)*0.18;
		// The lamps in the set breathe very slightly, a slow wave passing through the hall.
		float breath = 1.0 + 0.13*calm*sin(dot(world_at, vec3(0.45, 0.30, 0.65)) - TIME*0.8);
		EMISSION = col*(glow*lamp*breath + metal*0.05);
		col *= 1.0 - glow*0.7;
	}
	ALBEDO = col*(0.90 + 0.20*wear);
	METALLIC = shine;
	ROUGHNESS = clamp(rough, 0.05, 1.0);
}
