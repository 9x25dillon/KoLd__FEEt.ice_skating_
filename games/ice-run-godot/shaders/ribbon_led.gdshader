shader_type spatial;
// 360-degree animated perimeter LED ribbon board: micro-LED pixel grid, scrolling kinetic
// broadcast chevrons, and championship gold celebration waves driven by live crowd hype.
uniform float hype = 0.0;
uniform float celebrate = 0.0;
uniform float brightness = 1.0;
uniform vec3 base_color : source_color = vec3(0.06, 0.16, 0.28);
uniform vec3 accent_color : source_color = vec3(0.32, 0.72, 0.96);
uniform vec3 gold_color : source_color = vec3(1.0, 0.82, 0.42);

void fragment() {
	float speed = 0.16 + hype * 0.34 + celebrate * 0.48;
	float u = UV.x * 18.0 - TIME * speed * 4.0;
	// Scrolling kinetic chevron bands along the stadium perimeter.
	float chev = abs(fract(u + abs(UV.y - 0.5) * 1.6) - 0.5);
	float stripe = smoothstep(0.18, 0.04, chev);
	float secondary = smoothstep(0.09, 0.02, abs(fract(u * 2.0 + 0.25) - 0.5)) * 0.45;
	// Celebration wave racing around the arena on clean landings and combos.
	float wave = 0.5 + 0.5 * sin(UV.x * 25.1327 - TIME * 9.5);
	float gold_mix = clamp(celebrate * (0.65 + 0.35 * wave) + hype * 0.38, 0.0, 1.0);
	vec3 band = mix(accent_color, gold_color, gold_mix);
	// Physical micro-LED dot matrix: crisp dark gaps between diodes.
	vec2 px = fract(vec2(UV.x * 420.0, UV.y * 16.0));
	float diode = smoothstep(0.08, 0.22, px.x) * smoothstep(0.92, 0.78, px.x)
		* smoothstep(0.10, 0.26, px.y) * smoothstep(0.90, 0.74, px.y);
	float edge_trim = smoothstep(0.14, 0.02, UV.y) + smoothstep(0.86, 0.98, UV.y);
	vec3 lit = mix(base_color, band, clamp(stripe * 0.85 + secondary + edge_trim * 0.45, 0.0, 1.0));
	float power = (0.72 + hype * 0.55 + celebrate * 0.95) * brightness;
	ALBEDO = lit * (0.28 + 0.72 * diode);
	EMISSION = lit * (0.35 + 0.65 * diode) * power * 1.45;
	ROUGHNESS = 0.22;
	METALLIC = 0.12;
	SPECULAR = 0.55;
}
