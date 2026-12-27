shader_type spatial;
// 360-degree animated perimeter LED ribbon board: micro-LED pixel grid, scrolling kinetic
// broadcast chevrons, and championship gold celebration waves driven by live crowd hype.
uniform float hype = 0.0;
uniform float celebrate = 0.0;
uniform float brightness = 1.0;
uniform vec3 base_color : source_color = vec3(0.06, 0.16, 0.28);
uniform vec3 accent_color : source_color = vec3(0.32, 0.72, 0.96);
uniform vec3 secondary_color : source_color = vec3(0.20, 0.34, 0.88);
uniform vec3 gold_color : source_color = vec3(1.0, 0.82, 0.42);
uniform float world_mapping = 0.0;
uniform float led_cols = 420.0;
varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float speed = 0.12 + hype * 0.30 + celebrate * 0.44;
	float u_raw = world_mapping > 0.5 ? (atan(world_pos.x, world_pos.z) / 6.2831853 + 0.5) : UV.x;
	float u_repeat = world_mapping > 0.5 ? 12.0 : 18.0;
	float u = u_raw * u_repeat - TIME * speed * 1.4;
	// Bold wide sweeping broadcast chevrons and framed diamond bands inspired by championship LED dashers.
	float chev = abs(fract(u + abs(UV.y - 0.5) * 1.15) - 0.5);
	float stripe = (1.0 - smoothstep(0.05, 0.24, chev));
	float inner_echo = (1.0 - smoothstep(0.02, 0.10, abs(fract(u * 1.5 + 0.30) - 0.5))) * 0.42;
	float diamond = (1.0 - smoothstep(0.07, 0.32, abs(fract(u * 0.5) - 0.5) + abs(UV.y - 0.5) * 0.85)) * 0.42;
	// Celebration wave racing around the arena on clean landings and combos.
	float wave = 0.5 + 0.5 * sin(u_raw * 25.1327 - TIME * 8.5);
	float gold_mix = clamp(celebrate * (0.65 + 0.35 * wave) + hype * 0.34, 0.0, 1.0);
	vec3 motif = mix(accent_color, secondary_color, smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(u_raw * 12.566 + TIME * 0.28)));
	vec3 band = mix(motif, gold_color, gold_mix);
	// Physical micro-LED dot matrix: crisp dark gaps between diodes.
	vec2 px = fract(vec2(u_raw * led_cols, UV.y * 16.0));
	float diode = smoothstep(0.08, 0.22, px.x) * (1.0 - smoothstep(0.78, 0.92, px.x))
		* smoothstep(0.10, 0.26, px.y) * (1.0 - smoothstep(0.74, 0.90, px.y));
	float edge_trim = (1.0 - smoothstep(0.02, 0.12, UV.y)) + smoothstep(0.88, 0.98, UV.y);
	// Clean dark top/bottom bezel framing around rinkside LED panels.
	float bezel = world_mapping > 0.5 ? (1.0 - smoothstep(0.04, 0.075, UV.y)) + smoothstep(0.925, 0.96, UV.y) : 0.0;
	vec3 lit = mix(base_color, band, clamp(stripe * 0.85 + inner_echo + diamond + edge_trim * 0.36, 0.0, 1.0));
	lit = mix(lit, base_color * 0.32, clamp(bezel, 0.0, 1.0));
	float power = (0.76 + hype * 0.52 + celebrate * 0.90) * brightness;
	ALBEDO = lit * (0.28 + 0.72 * diode);
	EMISSION = lit * (0.38 + 0.62 * diode) * power * 1.48;
	ROUGHNESS = 0.22;
	METALLIC = 0.12;
	SPECULAR = 0.55;
}
