shader_type spatial;
// The eye's image is one iris filling the frame, with sclera at its edge. The gaze slides
// it across the dome; past the image the eye carries on in the sclera's own colour, since
// clamping to the image's edge would smear its border pixels across the eye in stripes.
uniform sampler2D iris : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform vec2 gaze = vec2(0.0);
// The CC0 image labelled brown is red-orange. Its detail stays; its hue becomes this.
uniform vec3 iris_hue = vec3(2.6,1.45,.8);
uniform vec3 sclera = vec3(.5,.49,.47);
const float IRIS_EDGE = .42; // the iris's radius in the image, from build_athlete.py

void fragment() {
	vec2 at = UV + gaze;
	float out_from_centre = length(at - vec2(.5));
	vec3 c = texture(iris, clamp(at, vec2(.01), vec2(.99))).rgb;
	float over_iris = 1.0 - smoothstep(IRIS_EDGE - .02, IRIS_EDGE + .02, out_from_centre);
	// Crisp dark limbal ring framing the outer iris edge gives close-ups natural definition.
	float limbal = smoothstep(IRIS_EDGE - .075, IRIS_EDGE - .025, out_from_centre) * over_iris;
	vec3 white = mix(c*1.3, sclera, smoothstep(.44, .49, out_from_centre));
	vec3 iris_col = dot(c,vec3(.3,.59,.11))*iris_hue*(1.0 - limbal*.32);
	ALBEDO = mix(white, iris_col, over_iris);
	// Wet cornea specular catchlights anchored to overhead arena lights bring close-ups to life.
	vec3 n = normalize(NORMAL);
	vec3 v = normalize(VIEW);
	vec3 r = reflect(-v, n);
	vec3 up = normalize((VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
	vec3 side = normalize((VIEW_MATRIX * vec4(.45, .88, .18, 0.0)).xyz);
	float catch_main = pow(max(dot(r, side), 0.0), 110.0);
	float catch_fill = pow(max(dot(r, up), 0.0), 64.0) * .35;
	EMISSION = vec3(.92, .96, 1.0) * (catch_main + catch_fill) * mix(.25, .95, over_iris);
	// The sclera is wet but scatters; the cornea over the iris is glossy, and only faintly
	// reflective head on, so it does not wash the iris with the ice's light.
	ROUGHNESS = mix(.40,.08,over_iris);
	SPECULAR = mix(.32,.52,over_iris);
}
