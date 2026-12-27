shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

// Whatever the wind moves. Cloth streams along its own +x from the hoist at UV.x 0; a hung thing swings about its
// origin, the hook. Each one takes its phase from where it is, so a row of them never moves as one.

uniform int kind = 0; // 0 cloth, 1 hung
uniform float amount = 0.16;
uniform float pace = 3.6;
uniform float glow = 0.0;
uniform vec3 glow_tint : source_color = vec3(1.0, 0.60, 0.26);
uniform float rough = 0.85;
uniform float metal = 0.0;

void vertex() {
	float phase = dot(MODEL_MATRIX[3].xyz, vec3(0.71, 0.37, 0.53));
	if (kind == 0) {
		float gone = UV.x;
		float gust = 0.75 + 0.25 * sin(TIME * 0.45 + phase * 0.2);
		float ripple = gone * 6.5 - TIME * pace + phase;
		VERTEX.z += sin(ripple) * amount * gone * gust;
		VERTEX.y += cos(ripple * 0.7) * amount * 0.35 * gone - gone * gone * (1.0 - gust) * 0.5;
		// The slope of the ripple, so the light runs along the cloth with it.
		NORMAL = normalize(vec3(-cos(ripple) * amount * 4.5 * gust * (0.25 + gone), 0.0, 1.0));
	} else {
		float swing = (sin(TIME * pace + phase) + 0.4 * sin(TIME * pace * 0.41 + phase * 1.9)) * amount;
		float nod = sin(TIME * pace * 0.77 + phase * 1.3) * amount * 0.6;
		float cs = cos(swing);
		float sn = sin(swing);
		float cn = cos(nod);
		float nn = sin(nod);
		vec3 v = VERTEX;
		v = vec3(v.x * cs - v.y * sn, v.x * sn + v.y * cs, v.z);
		VERTEX = vec3(v.x, v.y * cn - v.z * nn, v.y * nn + v.z * cn);
		vec3 m = NORMAL;
		m = vec3(m.x * cs - m.y * sn, m.x * sn + m.y * cs, m.z);
		NORMAL = vec3(m.x, m.y * cn - m.z * nn, m.y * nn + m.z * cn);
	}
}

void fragment() {
	vec3 tint = pow(max(COLOR.rgb, vec3(0.0)), vec3(2.2));
	ALBEDO = tint;
	ROUGHNESS = rough;
	METALLIC = metal;
	SPECULAR = 0.35;
	if (kind == 0) {
		BACKLIGHT = tint * 0.55;
	}
	// Brightest where the flame is, not flat across the glass.
	EMISSION = glow_tint * glow * (0.55 + 0.45 * abs(dot(normalize(NORMAL), normalize(VIEW))));
}
