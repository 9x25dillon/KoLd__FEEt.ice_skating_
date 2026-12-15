shader_type canvas_item;
// Fullscreen Olympic broadcast cinema post-overlay: optical telephoto lens vignette,
// peripheral high-speed air streaks above 6 m/s, champagne-gold anamorphic landing flare,
// cool-red trauma pulse on falls, and subtle slow-motion replay cinema grading.
uniform float speed_norm = 0.0;
uniform float celebrate = 0.0;
uniform float impact = 0.0;
uniform float vignette = 0.28;
uniform float replay_mode = 0.0;

void fragment() {
	vec2 centered = UV - vec2(0.5);
	vec2 aspect = centered * vec2(1.42, 1.0);
	float r = length(aspect);
	// Smooth optical telephoto vignette framing the corners without muddying center ice.
	float vig_gain = vignette + replay_mode * 0.07;
	float vig = pow(smoothstep(0.42, 0.98, r), 1.35) * vig_gain;
	// Peripheral speed streaks at high skating velocity (strictly outer rim so center stays crisp).
	float angle = atan(centered.y, centered.x);
	float ray_a = pow(max(0.0, sin(angle * 34.0 + TIME * 18.0)), 10.0);
	float ray_b = pow(max(0.0, sin(angle * 53.0 - TIME * 23.0 + 1.7)), 12.0);
	float streaks = (ray_a * 0.6 + ray_b * 0.4) * smoothstep(0.48, 0.88, r) * speed_norm * 0.25;
	// Champagne-gold anamorphic horizontal lens flare + soft rim bloom on clean landings.
	float rim = smoothstep(0.40, 0.92, r);
	float anamorphic_y = exp(-pow(centered.y * 11.5, 2.0));
	float anamorphic_x = smoothstep(0.55, 0.05, abs(centered.x)) * (0.45 + 0.55 * rim);
	float flare = anamorphic_y * anamorphic_x * celebrate * 0.26;
	vec3 gold_flash = vec3(1.0, 0.86, 0.48) * (celebrate * rim * 0.30 + flare);
	vec3 fall_flash = vec3(0.88, 0.26, 0.24) * impact * rim * 0.36;
	vec3 speed_tint = vec3(0.76, 0.92, 1.0) * streaks;
	// Subtle warm broadcast film sheen along outer optics during slow-motion instant replay.
	vec3 replay_sheen = vec3(0.14, 0.20, 0.28) * replay_mode * rim * 0.16;
	vec3 add_col = gold_flash + fall_flash + speed_tint + replay_sheen;
	float add_a = clamp(celebrate * rim * 0.28 + flare * 0.7 + impact * rim * 0.32 + streaks + replay_mode * rim * 0.06, 0.0, 0.50);
	// Combine dark vignette and bright accent pulses cleanly in premultiplied-like alpha blend.
	float total_a = clamp(vig + add_a, 0.0, 0.62);
	vec3 out_col = total_a > 0.001 ? add_col / max(total_a, 0.25) : vec3(0.0);
	COLOR = vec4(clamp(out_col, 0.0, 1.0), total_a);
}
