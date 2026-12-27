shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

// Carved glacier ice for the Ice Cathedral. Opaque, with its depth faked: deep blue where you look straight into the
// thick of it, near white where it thins at an edge, the glacier's years lying in it as tilted bands, and fractures and
// bubbles set a hand's breadth behind the surface. Everything comes from the world position, so nothing tiles and the
// bands run on unbroken from one carved piece into the next.

uniform vec4 deep : source_color = vec4(0.03, 0.17, 0.36, 1.0);
uniform vec4 body : source_color = vec4(0.20, 0.50, 0.72, 1.0);
uniform vec4 rim : source_color = vec4(0.88, 0.96, 1.0, 1.0);
// How much ice there is behind the surface, and how much light it carries inside.
uniform float thick : hint_range(0.0, 1.0) = 0.6;
uniform float glow : hint_range(0.0, 3.0) = 0.4;
uniform float polish : hint_range(0.0, 1.0) = 0.6;
// Snow lying on whatever faces up; powder is snow all through, for the drifts.
uniform float snow : hint_range(0.0, 1.0) = 0.3;
uniform float powder : hint_range(0.0, 1.0) = 0.0;
// Sawn paving slabs, for the floor outside the rink.
uniform float joints : hint_range(0.0, 1.0) = 0.0;
// The way the sunlight travels, and the rose window that colours what faces it.
uniform vec3 sun_way = vec3(-0.498, -0.588, 0.638);
uniform vec4 sun_tint : source_color = vec4(1.0, 0.84, 0.66, 1.0);
uniform vec3 rose_at = vec3(0.0, 15.5, -47.0);
uniform vec4 rose_tint : source_color = vec4(1.0, 0.60, 0.42, 1.0);
uniform float rose_power : hint_range(0.0, 3.0) = 0.8;

varying vec3 world_at;
varying vec3 world_face;

float hash13(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}

float mist(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a0 = mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x);
	float a1 = mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x);
	float b0 = mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x);
	float b1 = mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x);
	return mix(mix(a0, a1, f.y), mix(b0, b1, f.y), f.z);
}

// One family of fracture planes through the block. A plane is kept or dropped whole, and thins to nothing with distance
// instead of shimmering.
float fissure(vec3 p, vec3 lean, float every, float bend, float patchy) {
	float run = dot(p, lean) / every + bend;
	float spread = fwidth(run);
	float line = 1.0 - smoothstep(0.0, spread * 1.5 + 0.004, abs(fract(run) - 0.5));
	float kept = step(0.45, hash13(vec3(floor(run), lean.x * 40.0, lean.z * 40.0)));
	return line * kept * patchy * clamp(0.03 / (spread + 0.001), 0.0, 1.0);
}

// Bends the normal by a height in metres, without asking the noise for its slope.
vec3 dent(vec3 n, vec3 at, float height) {
	vec3 along = dFdx(at);
	vec3 down = dFdy(at);
	vec3 r1 = cross(down, n);
	vec3 r2 = cross(n, along);
	float det = dot(along, r1);
	vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
	return normalize(abs(det) * n - slope + n * 0.0000001);
}

void vertex() {
	world_at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_face = mat3(MODEL_MATRIX) * NORMAL;
}

void fragment() {
	vec3 look = world_at - CAMERA_POSITION_WORLD;
	float away = max(length(look), 0.01);
	look /= away;
	vec3 face = normalize(world_face + vec3(0.0, 0.00001, 0.0));
	float square = clamp(dot(-look, face), 0.0, 1.0);

	float mass = mist(world_at * vec3(0.10, 0.17, 0.10));
	float cloud = mist(world_at * 0.85 + mass * 3.0);
	float dimple = mist(world_at * vec3(2.6, 1.7, 2.6));

	// Straight in is the thick of it; a grazing look only crosses the edge.
	float within = clamp(thick * (0.55 + 0.70 * mass) + (square - 0.5) * 0.55, 0.0, 1.0);
	vec3 tone = mix(rim.rgb, body.rgb, smoothstep(0.02, 0.42, within));
	tone = mix(tone, deep.rgb, smoothstep(0.38, 0.95, within));

	// Each year's snow is a milky band, with finer ones between.
	float years = world_at.y * 1.3 + world_at.x * 0.21 - world_at.z * 0.13 + mass * 4.0;
	float milk = smoothstep(0.55, 1.0, sin(years) * 0.5 + 0.5) * 0.6;
	milk += smoothstep(0.70, 1.0, sin(years * 5.3 + cloud * 4.0) * 0.5 + 0.5) * 0.4 * (1.0 - smoothstep(20.0, 60.0, away));
	tone = mix(tone, mix(body.rgb, rim.rgb, 0.6), milk * 0.22);

	// The flaws sit behind the surface, so they slide against it as the camera moves.
	vec3 into = refract(look, face, 0.76);
	vec3 inside = world_at + into * 0.30;
	float flaw = fissure(inside, vec3(0.64, 0.42, 0.64), 2.7, cloud * 0.9, smoothstep(0.35, 0.70, mass));
	flaw = max(flaw, fissure(inside, vec3(-0.55, 0.30, 0.78), 1.9, cloud * 0.7 + mass, smoothstep(0.40, 0.65, cloud)));
	flaw = max(flaw, fissure(world_at + into * 0.7, vec3(0.80, -0.50, 0.33), 3.6, mass * 2.0, 0.6));
	flaw *= 1.0 - smoothstep(16.0, 60.0, away);

	vec3 grid = (world_at + into * 0.16) * 4.5;
	float pick = hash13(floor(grid));
	vec3 seat = vec3(pick, fract(pick * 17.3), fract(pick * 71.9)) * 0.5 + 0.25;
	float wide = 0.05 + 0.10 * fract(pick * 37.7);
	float bubble = 1.0 - smoothstep(wide * 0.55, wide, length(fract(grid) - seat));
	bubble *= step(0.55, fract(pick * 7.1)) * (1.0 - smoothstep(6.0, 20.0, away));

	float edge = 1.0 - square;
	tone = mix(tone, rim.rgb, clamp(edge * edge * edge * 0.75 + flaw * 0.55 + bubble * 0.45, 0.0, 1.0));

	// Paving: sawn slabs laid in a running bond, frost caught in the cuts.
	float blur = fwidth(world_at.x) + fwidth(world_at.z);
	vec2 slab = world_at.xz / 2.4;
	slab.x += 0.5 * mod(floor(slab.y), 2.0);
	vec2 gap = abs(fract(slab) - 0.5);
	float cut = smoothstep(0.490 - blur, 0.494, max(gap.x, gap.y)) * joints * step(0.6, face.y);
	cut *= 1.0 - smoothstep(0.05, 0.40, blur);
	tone *= 0.90 + 0.16 * hash13(vec3(floor(slab), 3.0)) * joints + 0.10 * (1.0 - joints);
	tone = mix(tone, rim.rgb, cut * 0.45);

	float cover = clamp(smoothstep(0.30, 0.80, face.y + (cloud - 0.5) * 0.55) * snow * 1.4, 0.0, 1.0);
	cover = max(cover, powder);
	vec3 fallen = mix(vec3(0.42, 0.58, 0.78), vec3(0.90, 0.95, 1.0), clamp(0.35 + 0.55 * cloud + 0.25 * dimple, 0.0, 1.0));
	tone = mix(tone, fallen, cover);

	// Cheap light through the ice: it lights up when the sun is behind it, and a little on the side that faces the sun.
	float toward = clamp(dot(look, -sun_way), 0.0, 1.0);
	float wrapped = clamp(dot(face, -sun_way) * 0.5 + 0.5, 0.0, 1.0);
	float thin = 1.0 - within;
	vec3 carried = mix(body.rgb, rim.rgb, thin) * (0.10 + 0.24 * wrapped);
	carried += sun_tint.rgb * toward * toward * toward * (0.12 + 0.88 * thin) * 0.55;
	vec3 to_rose = rose_at - world_at;
	float span = dot(to_rose, to_rose);
	float warmth = clamp(dot(face, to_rose / sqrt(span + 1.0)) * 0.65 + 0.35, 0.0, 1.0) / (1.0 + span / 420.0);

	// The vaults go up into the dark, and everything sits a shade darker where it meets the floor.
	float gloom = mix(1.0, 0.40, smoothstep(13.0, 48.0, world_at.y));
	float foot = mix(0.55, 1.0, smoothstep(0.0, 0.9, world_at.y));

	ALBEDO = tone * mix(0.72, 1.0, foot) * mix(1.0, 0.8, 1.0 - gloom);
	NORMAL = dent(NORMAL, VERTEX, (dimple * 0.030 + cloud * 0.075) * (1.0 - smoothstep(12.0, 44.0, away)));
	ROUGHNESS = clamp(mix(mix(0.50, 0.10, polish) + dimple * 0.14, 0.93, cover), 0.05, 1.0);
	SPECULAR = mix(0.5, 0.2, cover);
	EMISSION = (carried * glow * (1.0 - cover * 0.45) + rose_tint.rgb * warmth * rose_power * (0.35 + 0.65 * thin)) * gloom * foot;
	EMISSION += rim.rgb * (flaw * 0.16 + bubble * 0.10) * glow * gloom;
}
