shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
// One hit on the boards (fx/boards_fx.gd): kind 0 a ring running out on the ice, kind 1 the glass shuddering
// above the dent. life runs 0..1; the node is hidden after.

uniform int kind = 0;
uniform float life = 0.0;
uniform float strength = 0.5;

void fragment() {
	float left = 1.0 - clamp(life, 0.0, 1.0);
	float amount = 0.0;
	if (kind == 0) {
		float r = length((UV - vec2(0.5)) * 2.0);
		float edge = mix(0.12, 0.96, 1.0 - left * left);
		amount = (1.0 - smoothstep(0.0, 0.09, abs(r - edge))) * left * 0.7;
		amount += (1.0 - smoothstep(0.0, edge, r)) * left * left * 0.12;
	} else {
		// Centred a third of the way up the pane, wider than tall, ripples running outward.
		float d = length((UV - vec2(0.5, 0.68)) * vec2(1.0, 1.5));
		float wave = 0.5 + 0.5 * sin(d * 46.0 - life * 34.0);
		amount = wave * wave * (1.0 - smoothstep(0.0, 0.52, d)) * left * left * 0.45;
		amount += (1.0 - smoothstep(0.0, 0.06, abs(UV.y - 0.36))) * (1.0 - smoothstep(0.0, 0.5, abs(UV.x - 0.5))) * left * 0.35;
	}
	ALBEDO = vec3(0.74, 0.86, 1.0);
	ALPHA = clamp(amount * (0.35 + 0.65 * strength), 0.0, 1.0);
}
