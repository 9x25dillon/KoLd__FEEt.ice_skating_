shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled, depth_draw_never, world_vertex_coords;
// The sky over the black ice, on a ball that keeps the camera at its middle.
#include "res://fx/venues/black_ice_aurora.gdshaderinc"

varying vec3 way;

void vertex() {
	way = VERTEX - MODEL_MATRIX[3].xyz;
	VERTEX = CAMERA_POSITION_WORLD + way;
}

void fragment() {
	vec3 d = normalize(way);
	// Plain grain, not an ordered pattern: what is left of the gaps between sheets then has no direction.
	float jitter = fract(sin(dot(floor(FRAGCOORD.xy), vec2(12.9898, 78.233))) * 43758.5453);
	vec3 lights = aurora(d, 44, jitter);
	float veil = clamp(dot(lights, vec3(0.6)), 0.0, 1.0);
	float field = stars(d, 170.0, 0.9955) + stars(d.zxy, 95.0, 0.9972) * 1.6;
	ALBEDO = deep_night(d) + lights + vec3(0.80, 0.90, 1.0) * field * (1.0 - veil * 0.7) * smoothstep(0.0, 0.16, d.y);
}
