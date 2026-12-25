shader_type spatial;
// Air going past her: thin threads of light in the world round the skater, along the way she is
// moving. INSTANCE_CUSTOM.x is a streak's age 0..1, .y its random, .z its strength. COLOR is its tint.
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled;

varying vec3 tint;
varying float strength;

void vertex() {
	tint = COLOR.rgb;
	float age = INSTANCE_CUSTOM.x;
	strength = INSTANCE_CUSTOM.z * smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.55, 1.0, age));
	// The quad lies along its own x; swing it round that axis to face the camera.
	vec3 origin = MODEL_MATRIX[3].xyz;
	vec3 along = MODEL_MATRIX[0].xyz;
	vec3 across = normalize(cross(along, CAMERA_POSITION_WORLD - origin));
	float wide = length(MODEL_MATRIX[1].xyz);
	vec3 w = origin + along * VERTEX.x + across * VERTEX.y * wide;
	POSITION = PROJECTION_MATRIX * VIEW_MATRIX * vec4(w, 1.0);
}

void fragment() {
	float across = 1.0 - abs(UV.y * 2.0 - 1.0);
	float along = smoothstep(0.0, 0.35, UV.x) * (1.0 - smoothstep(0.7, 1.0, UV.x));
	float light = across * across * along * strength;
	ALBEDO = tint * light;
	ALPHA = clamp(light, 0.0, 1.0);
}
