// The night over the black ice, as a function of direction, so the sky and its reflection are one thing.
// Northern lights drawn as many thin sheets one above another: the same folded curtain seen at each height
// lands a little further out, which is what stands the rays up. Slow by design: nothing here blinks.

uniform sampler2D folds : repeat_enable, filter_linear_mipmap; // tiling noise, made by black_ice.gd
uniform float night = 0.0;   // seconds of this night, from the rink's own clock
uniform float surge = 0.0;   // 0..1: a landing, felt in the sky a moment later
uniform float aurora_power = 1.0;
uniform vec3 low_light : source_color = vec3(0.10, 0.98, 0.62);
uniform vec3 mid_light : source_color = vec3(0.10, 0.58, 1.00);
uniform vec3 high_light : source_color = vec3(0.66, 0.20, 1.00);
uniform vec3 zenith : source_color = vec3(0.012, 0.022, 0.062);
uniform vec3 horizon : source_color = vec3(0.045, 0.115, 0.190);

float fold(vec2 p) {
	return textureLod(folds, p, 0.0).r;
}

// `blur` is the mip whose texels are as wide as the gap between two sheets: the sheets then run into one
// another, where sharp ones left a dotted hatch.
float curtain(vec2 p, float blur) {
	// Filter the warp at the same scale as the band it bends, especially in the reflection.
	vec2 bend = vec2(textureLod(folds, p * .013 + vec2(night * .0011, .0), blur).r,
		textureLod(folds, p * .013 + vec2(.37, .61 - night * .0009), blur).r) - .5;
	vec2 q = p * 0.019 + bend * 0.34;
	float ridge = 1.0 - abs(2.0 * textureLod(folds, q + vec2(0.0, night * 0.0014), blur).r - 1.0);
	float band = smoothstep(0.80, 1.0, ridge);
	float where = smoothstep(0.36, 0.66, fold(p * 0.0061 + vec2(0.71, 0.13 + night * 0.0006)));
	return band * band * where;
}

vec3 aurora(vec3 d, int sheets, float jitter) {
	if (d.y < 0.01) return vec3(0.0);
	vec3 sum = vec3(0.0);
	float n = float(sheets);
	// Fine rays. Each one stands straight up, so it is the same ray in every sheet: it belongs to the
	// direction, not to the sheet, and it is read once. (Read per sheet it came out as a hatch.)
	float round_her = atan(d.z, d.x) / 6.2831853;
	float rays = 0.40 + 0.85 * fold(vec2(round_her * 6.0, 0.23 + night * 0.0021))
		+ 0.45 * fold(vec2(round_her * 17.0, 0.67 - night * 0.0034));
	// 9.0 * 0.75 is how far the sheets spread, 0.019 * 512 the texels in a metre of them.
	float gap = length(d.xz) / (d.y + 0.10) * 9.0 * 0.75 / n * 0.019 * 512.0;
	float blur = clamp(log2(max(gap, 1.0)) + .25, 0.0, 3.75);
	for (int i = 0; i < sheets; i++) {
		float f = (float(i) + jitter) / n;
		vec2 p = d.xz / (d.y + 0.10) * (1.0 + f * 0.75) * 9.0;
		vec3 tint = f < 0.30 ? mix(low_light, mid_light, f / 0.30) : mix(mid_light, high_light, (f - 0.30) / 0.70);
		sum += tint * rays * curtain(p, blur) * exp(-f * 2.3) * smoothstep(0.0, 0.07, f);
	}
	return sum * (6.5 / n) * smoothstep(0.01, 0.20, d.y) * aurora_power * (1.0 + surge * 0.6);
}

float star_hash(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yzx + 33.33);
	return fract((p.x + p.y) * p.z);
}

float stars(vec3 d, float grain, float rare) {
	vec3 g = d * grain;
	vec3 cell = floor(g);
	float luck = star_hash(cell);
	float spot = 1.0 - smoothstep(0.06, 0.34, length(fract(g) - 0.5));
	return spot * step(rare, luck) * (0.35 + 0.65 * star_hash(cell + 7.0));
}

vec3 deep_night(vec3 d) {
	return mix(horizon, zenith, smoothstep(0.0, 0.42, d.y));
}
