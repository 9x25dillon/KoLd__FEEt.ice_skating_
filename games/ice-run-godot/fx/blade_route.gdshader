shader_type spatial;
// The blade route on the ice (fx/blade_route.gd, tools/ice-lab/game/route.ts): a pair of fine blade
// lines with light running along them the way she should go, warm where the ice asks for more speed,
// cool where she has it. It is meant to sit IN the ice: thin, no glow spilling over the skating.
//
// UV.x     metres along the line
// UV.y     0..1 across
// CUSTOM0  x: phase (route.ts PHASES)   y: the curve, 1/m, signed   z: speed asked for, m/s   w: 0..1 along the whole line
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

uniform float at = 0.0;          // metres she has covered
uniform float ahead = 16.0;      // metres shown in front of her
uniform float on_line : hint_range(0.0, 1.0) = 1.0;
uniform float speed_now = 0.0;   // m/s
uniform float gain : hint_range(0.0, 2.0) = 1.0;
uniform float beat = 0.0;        // 0..1, the music's beat, or 0
uniform vec3 calm : source_color = vec3(0.62, 0.90, 1.0);
uniform vec3 warm : source_color = vec3(1.0, 0.74, 0.36);
uniform vec3 press : source_color = vec3(1.0, 0.45, 0.55);
uniform vec3 land : source_color = vec3(0.62, 1.0, 0.80);

varying vec4 info;

void vertex() {
	info = CUSTOM0;
}

float line(float across, float centre, float width) {
	float w = fwidth(across) + 1e-4;
	return 1.0 - smoothstep(width, width + w * 1.5, abs(across - centre));
}

void fragment() {
	float s = UV.x;
	float across = UV.y * 2.0 - 1.0;
	float phase = info.x;
	float gone = s - at;
	// Behind her it goes out over half a metre; far ahead it has not come up yet.
	float shown = smoothstep(-0.5, 0.15, gone) * (1.0 - smoothstep(ahead * 0.6, ahead, gone));
	if (shown <= 0.003) discard;
	bool loading = phase > 2.5 && phase < 3.5;
	bool flying = phase > 3.5 && phase < 4.5;
	bool landing = phase > 4.5 && phase < 6.5;
	// The groove the blade should cut, and its two lips. It widens on the side the edge leans to.
	float lean = clamp(info.y * 5.0, -0.6, 0.6);
	float groove = line(across, lean * 0.25, 0.055);
	float lips = (line(across, lean * 0.25 - 0.30, 0.022) + line(across, lean * 0.25 + 0.30, 0.022)) * 0.55;
	// Chevrons run at the speed being asked for, so the pace can be felt before it is read.
	float run = s * 1.6 - TIME * max(1.5, info.z) * 0.55;
	float v = fract(run + abs(across) * 0.42);
	float chevron = smoothstep(0.0, 0.10, v) * (1.0 - smoothstep(0.10, 0.34, v)) * (1.0 - smoothstep(0.45, 0.95, abs(across)));
	// Over the flight there is nothing to skate on: only a dotted shadow of the arc.
	float dots = step(0.5, fract(s * 3.0)) * line(across, 0.0, 0.07);
	float short_of = clamp((info.z - speed_now) / 2.2, 0.0, 1.0);
	vec3 colour = mix(calm, warm, phase < 2.5 ? short_of : 0.0);
	if (loading) colour = press;
	if (landing) colour = land;
	float light = flying ? dots * 0.5 : groove * 0.9 + lips + chevron * (0.34 + 0.22 * beat);
	if (loading) {
		// The knee's window: a solid bar that fills as she reaches it.
		float fill = (1.0 - smoothstep(0.75, 0.95, abs(across))) * (0.30 + 0.35 * (1.0 - smoothstep(0.0, 1.2, gone)));
		light = max(light, fill);
	}
	// The nearest stretch is brightest; off the line the whole thing asks to be found.
	float near = 0.55 + 0.45 * exp(-max(gone, 0.0) * 0.16);
	float seek = 1.0 + (1.0 - on_line) * (0.35 + 0.25 * sin(TIME * 5.0));
	ALBEDO = colour * (0.95 + 0.5 * groove + 0.25 * chevron);
	ALPHA = clamp(light * shown * near * seek * gain, 0.0, 0.92);
}
