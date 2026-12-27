shader_type spatial;
// Center-hung 4-sided broadcast Jumbotron LED backing: micro-LED pixel pitch, subtle scanlines,
// animated perimeter telemetry accents, and celebration glow frame.
uniform float hype = 0.0;
uniform float celebrate = 0.0;
uniform float brightness = 1.0;
uniform vec3 panel_dark : source_color = vec3(0.035, 0.075, 0.13);
uniform vec3 panel_glow : source_color = vec3(0.18, 0.48, 0.78);
uniform vec3 gold_tint : source_color = vec3(0.98, 0.78, 0.38);

void fragment() {
	vec2 uv = UV;
	// Subtle broadcast radial backdrop gradient + horizontal header/footer rules.
	float radial = 1.0 - clamp(length((uv - vec2(0.5, 0.5)) * vec2(1.15, 1.4)), 0.0, 1.0);
	float header = (1.0 - smoothstep(0.14, 0.17, uv.y)) * smoothstep(0.02, 0.05, uv.y);
	float footer = smoothstep(0.83, 0.86, uv.y) * (1.0 - smoothstep(0.95, 0.98, uv.y));
	float border_x = (1.0 - smoothstep(0.008, 0.035, uv.x)) + smoothstep(0.965, 0.992, uv.x);
	float border_y = (1.0 - smoothstep(0.012, 0.045, uv.y)) + smoothstep(0.955, 0.988, uv.y);
	float frame_glow = clamp(border_x + border_y, 0.0, 1.0);
	// Kinetic pulse along header/footer bars.
	float sweep = 0.5 + 0.5 * sin(uv.x * 12.566 - TIME * (2.6 + hype * 3.5));
	float scan = 0.92 + 0.08 * sin(uv.y * 140.0 + TIME * 4.0);
	vec2 px = fract(vec2(uv.x * 180.0, uv.y * 84.0));
	float diode = smoothstep(0.08, 0.24, px.x) * (1.0 - smoothstep(0.76, 0.92, px.x))
		* smoothstep(0.08, 0.24, px.y) * (1.0 - smoothstep(0.76, 0.92, px.y));
	vec3 accent = mix(panel_glow, gold_tint, clamp(celebrate * 0.85 + hype * 0.32, 0.0, 1.0));
	vec3 col = mix(panel_dark, panel_glow * 0.42, radial * 0.75);
	col = mix(col, accent, clamp((header + footer) * (0.45 + 0.35 * sweep) + frame_glow * (0.55 + celebrate * 0.45), 0.0, 1.0));
	float mask = (0.45 + 0.55 * diode) * scan;
	float emit_energy = (0.65 + hype * 0.45 + celebrate * 0.85) * brightness;
	ALBEDO = col * mask;
	EMISSION = col * mask * emit_energy;
	ROUGHNESS = 0.14;
	METALLIC = 0.08;
	SPECULAR = 0.65;
}
