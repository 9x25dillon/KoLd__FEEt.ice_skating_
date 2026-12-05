shader_type canvas_item;
// Fullscreen broadcast cinema post-overlay: subtle camera lens vignette, peripheral high-speed
// air streaks above 6 m/s, golden rim-bloom on clean landings, and cool-red trauma pulse on falls.
uniform float speed_norm = 0.0;
uniform float celebrate = 0.0;
uniform float impact = 0.0;
uniform float vignette = 0.28;

void fragment() {
	vec2 centered = UV - vec2(0.5);
	vec2 aspect = centered * vec2(1.42, 1.0);
	float r = length(aspect);
	// Subtle telephoto broadcast vignette framing the corners without darkening center ice.
	float vig = smoothstep(0.46, 0.94, r) * vignette;
	// Peripheral speed streaks at high skating velocity (strictly outer rim so center stays crisp).
	float angle = atan(centered.y, centered.x);
	float ray_a = pow(max(0.0, sin(angle * 34.0 + TIME * 18.0)), 10.0);
	float ray_b = pow(max(0.0, sin(angle * 53.0 - TIME * 23.0 + 1.7)), 12.0);
	float streaks = (ray_a * 0.6 + ray_b * 0.4) * smoothstep(0.48, 0.88, r) * speed_norm * 0.24;
	// Clean landing gold rim bloom and fall impact trauma border.
	float rim = smoothstep(0.42, 0.92, r);
	vec3 gold_flash = vec3(1.0, 0.84, 0.44) * celebrate * rim * 0.34;
	vec3 fall_flash = vec3(0.88, 0.26, 0.24) * impact * rim * 0.36;
	vec3 speed_tint = vec3(0.76, 0.92, 1.0) * streaks;
	vec3 add_col = gold_flash + fall_flash + speed_tint;
	float add_a = clamp(celebrate * rim * 0.30 + impact * rim * 0.32 + streaks, 0.0, 0.48);
	// Combine dark vignette and bright accent pulses cleanly in premultiplied-like alpha blend.
	float total_a = clamp(vig + add_a, 0.0, 0.62);
	vec3 out_col = total_a > 0.001 ? add_col / max(total_a, 0.25) : vec3(0.0);
	COLOR = vec4(clamp(out_col, 0.0, 1.0), total_a);
}
