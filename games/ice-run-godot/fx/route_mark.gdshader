shader_type spatial;
// The marks on the blade route: where the knee goes down, where the blade or the pick leaves, where
// she comes back, where a spin centres. One flat quad each, drawn from distances so they stay crisp.
// The quad's -v (top of the texture) is the way she is travelling.
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

// 0 knee, 1 toe pick, 2 edge takeoff, 3 landing, 4 spin centre, 5 change of edge
instance uniform int kind = 2;
instance uniform float turns = 1.0;
instance uniform float near : hint_range(0.0, 1.0) = 0.0; // rises as she reaches it
instance uniform vec3 momentum = vec3(0.0);               // along, round, up: each 0..1 of what the jump asks
instance uniform vec3 tint : source_color = vec3(1.0);
instance uniform float fade : hint_range(0.0, 1.0) = 1.0;

const float PI2 = 6.28318530718;

float stroke(float d, float w) {
	float e = fwidth(d) + 1e-4;
	return 1.0 - smoothstep(w, w + e * 1.5, abs(d));
}

float solid(float d) {
	float e = fwidth(d) + 1e-4;
	return 1.0 - smoothstep(0.0, e * 1.5, d);
}

float segment(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a, ba = b - a;
	return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// An arc of a ring from the top, clockwise, `share` of the way round.
float gauge(vec2 p, float r, float w, float share) {
	float a = fract(atan(p.x, -p.y) / PI2 + 1.0);
	return stroke(length(p) - r, w) * step(a, share);
}

// A blade seen from above: long, thin, a little rocker to its sides, the toe forward.
float blade(vec2 p) {
	float body = abs(p.x) - 0.035 * (1.0 - p.y * p.y * 2.4);
	return max(body, abs(p.y) - 0.50);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float light = 0.0;
	vec3 colour = tint;
	if (kind == 0) {
		// Knee: two chevrons closing on the ice, nearer together the nearer she is.
		float gap = mix(0.42, 0.16, near);
		for (int i = 0; i < 2; i++) {
			float y = i == 0 ? -gap : gap;
			float point = i == 0 ? y + 0.16 : y - 0.16;
			light += stroke(segment(p, vec2(-0.46, y), vec2(0.0, point)), 0.035) + stroke(segment(p, vec2(0.46, y), vec2(0.0, point)), 0.035);
		}
	} else if (kind == 1 || kind == 2) {
		// The takeoff: the blade as it should lie, or the pick's five teeth, and what she brings to it round the outside.
		if (kind == 2) light += solid(blade(p * 1.25)) * 0.95;
		else {
			for (int i = 0; i < 5; i++) {
				float a = (float(i) - 2.0) * 0.34;
				light += solid(segment(p, vec2(sin(a) * 0.10, -cos(a) * 0.10), vec2(sin(a) * 0.36, -cos(a) * 0.36)) - 0.030);
			}
			light += solid(length(p) - 0.075);
		}
		float along = gauge(p, 0.66, 0.030, 1.0) * 0.16 + gauge(p, 0.66, 0.030, momentum.x);
		float round_it = gauge(p, 0.76, 0.030, 1.0) * 0.16 + gauge(p, 0.76, 0.030, momentum.y);
		float up = gauge(p, 0.86, 0.030, 1.0) * 0.16 + gauge(p, 0.86, 0.030, momentum.z);
		vec3 rings = vec3(0.55, 0.85, 1.0) * along + vec3(1.0, 0.80, 0.40) * round_it + vec3(1.0, 0.50, 0.62) * up;
		float ring_light = along + round_it + up;
		colour = mix(tint, rings / max(ring_light, 1e-3), step(0.6, r));
		light += ring_light;
		// One notch for each turn it wants.
		for (int i = 0; i < 4; i++) {
			if (float(i) >= turns) break;
			float a = (float(i) - (turns - 1.0) * 0.5) * 0.24 + PI2 * 0.5;
			light += solid(length(p - vec2(sin(a), -cos(a)) * 0.52) - 0.042);
		}
	} else if (kind == 3) {
		// The landing: an open curve like the edge she should be on, and a soft place to come down.
		light += stroke(length(p - vec2(-0.62, 0.0)) - 0.62, 0.035) * step(p.x, 0.22) * (1.0 - smoothstep(0.3, 1.0, abs(p.y)));
		light += (1.0 - smoothstep(0.0, 0.85, r)) * 0.20;
		light += stroke(r - mix(0.85, 0.35, near), 0.025) * 0.7;
	} else if (kind == 4) {
		// The spin's centre: a spiral winding in.
		float a = atan(p.y, p.x) / PI2;
		float wind = fract(r * 4.0 - a - TIME * 0.5);
		light += smoothstep(0.42, 0.5, wind) * (1.0 - smoothstep(0.5, 0.62, wind)) * (1.0 - smoothstep(0.7, 0.95, r)) + solid(r - 0.06);
	} else {
		// A change of edge: a small cross-stroke on the line.
		light += stroke(segment(p, vec2(-0.5, 0.18), vec2(0.5, -0.18)), 0.04);
	}
	if (r > 1.0) light = 0.0;
	ALBEDO = colour * (1.0 + 0.7 * near);
	ALPHA = clamp(light, 0.0, 1.0) * (0.55 + 0.45 * near) * fade;
}
