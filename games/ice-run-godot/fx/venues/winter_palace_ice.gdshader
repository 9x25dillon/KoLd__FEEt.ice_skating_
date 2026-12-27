shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;
// The fountain's water, stopped in the air. The lumps are pushed out of plain turned and bent shapes by
// noise read from the world, drawn out long the way the water was falling when it froze.

uniform vec4 deep : source_color = vec4(0.30, 0.52, 0.72, 1.0);
uniform vec4 pale : source_color = vec4(0.84, 0.93, 0.99, 1.0);
// The lamps left burning under the basin, and the palace windows seen through the thin edges.
uniform vec4 under : source_color = vec4(0.56, 0.80, 1.0, 1.0);
uniform vec4 beyond : source_color = vec4(1.0, 0.62, 0.30, 1.0);
uniform float under_glow = 0.55;
uniform float foot = 0.6;
uniform float reach = 3.4;
uniform float lumps = 0.06;
uniform float runs = 4.5;
uniform float breath = 1.0;

varying vec3 spot;
varying vec3 way;

float hash(vec3 p) {
	p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float cloudy(vec3 p) {
	vec3 c = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float low = mix(mix(hash(c), hash(c + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(c + vec3(0.0, 1.0, 0.0)), hash(c + vec3(1.0, 1.0, 0.0)), f.x), f.y);
	float top = mix(mix(hash(c + vec3(0.0, 0.0, 1.0)), hash(c + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(c + vec3(0.0, 1.0, 1.0)), hash(c + vec3(1.0, 1.0, 1.0)), f.x), f.y);
	return mix(low, top, f.z);
}

void vertex() {
	vec3 here = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float swell = cloudy(vec3(here.x * 4.2, here.y * 4.2 / runs, here.z * 4.2));
	VERTEX += NORMAL * lumps * (swell - 0.35);
	spot = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	way = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	float veins = cloudy(vec3(spot.x * 8.0, spot.y * 8.0 / runs, spot.z * 8.0));
	float milk = cloudy(spot * 1.9);
	float crack = 1.0 - smoothstep(0.0, 0.06, abs(cloudy(spot * vec3(3.1, 1.2, 3.1) + vec3(11.0)) - 0.5));
	float near_by = 1.0 - smoothstep(14.0, 60.0, length(VERTEX));

	float relief = veins * 0.030 * near_by;
	vec3 px = dFdx(VERTEX);
	vec3 py = dFdy(VERTEX);
	float hx = dFdx(relief);
	float hy = dFdy(relief);
	vec3 side_x = cross(py, NORMAL);
	vec3 side_y = cross(NORMAL, px);
	float area = dot(px, side_x);
	vec3 slope = (area < 0.0 ? -1.0 : 1.0) * (hx * side_x + hy * side_y);
	vec3 n = normalize(max(abs(area), 0.0000001) * NORMAL - slope);
	NORMAL = n;

	float graze = pow(1.0 - clamp(dot(n, VIEW), 0.0, 1.0), 2.2);
	vec3 col = mix(deep.rgb, pale.rgb, clamp(0.16 + 0.85 * veins * milk + 0.5 * graze + 0.3 * crack, 0.0, 1.0));
	float lie = smoothstep(0.62, 0.90, normalize(way).y + (milk - 0.5) * 0.5);
	ALBEDO = mix(col, vec3(0.88, 0.93, 1.0), lie * 0.85);
	ROUGHNESS = mix(mix(0.07, 0.36, milk), 0.85, lie);
	SPECULAR = 0.6;
	BACKLIGHT = under.rgb * 0.30;

	float climb = exp(-max(spot.y - foot, 0.0) / reach);
	vec3 shine = under.rgb * under_glow * climb * (0.30 + 0.70 * veins) * breath;
	// Only when the palace stands behind it does the ice take the warmth of the windows.
	vec3 eye = normalize(spot - CAMERA_POSITION_WORLD);
	shine += beyond.rgb * graze * smoothstep(0.1, 0.9, -eye.z) * 0.42;
	EMISSION = shine * (1.0 - 0.6 * lie);
}
