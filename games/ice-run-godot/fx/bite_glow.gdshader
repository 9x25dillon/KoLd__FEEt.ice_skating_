shader_type spatial;
// The bite: the ice taking the load of one blade. A crescent on the side that is pressed, a bloom of light
// a little way down in the ice, and cracks feathering out of it when the press is hard.
//
// fx/deep_cut.gd keeps one flat quad for each blade, x along the blade and z out to its right, in metres.
// INSTANCE_CUSTOM  x press 0..1   y how far it has frayed 0..1   z side of the load, -1 left .. 1 right
//                  w heat 0..1, which goes on for a quarter of a second after the press has gone
//
// Fraying is the player's warning that the grip is nearly gone, so it is a change of shape first: the
// smooth moon breaks into tongues, lifts away from the blade and will not keep still. It turns warm as
// well, but it reads without the colour, and with the trembling off.
// Authored: every size, the colours and the rate of the tremble.
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;

uniform float now = 0.0;
uniform float tremble : hint_range(0.0, 1.0) = 1.0;
uniform vec3 ice_tint : source_color = vec3(0.749, 0.902, 1.0);
uniform vec3 warn_tint : source_color = vec3(1.0, 0.62, 0.30);
uniform float gain : hint_range(0.0, 3.0) = 1.0;

const float TOOTH = 0.0085;       // m along the blade for each tongue of the frayed edge
const float BLOOM_DOWN = 0.020;   // m below the surface
const float FAN_FROM = 0.11;      // m behind the blade, the point the cracks seem to come from
const float FAN_STEP = 0.105;     // rad between them

varying vec2 spot;                // m from the contact: along the blade, out to its right
varying vec3 eye;                 // to the camera, in the same frame: along, up, right
varying flat vec4 bite;
varying flat float which;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

// Straight lines between random heights: a torn edge, not a wavy one.
float torn(float along, float row) {
	float i = floor(along);
	return mix(hash(vec2(i, row)), hash(vec2(i + 1.0, row)), fract(along));
}

void vertex() {
	bite = INSTANCE_CUSTOM;
	which = float(INSTANCE_ID);
	spot = VERTEX.xz;
	vec3 to_eye = CAMERA_POSITION_WORLD - (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	eye = vec3(dot(to_eye, MODEL_MATRIX[0].xyz), to_eye.y, dot(to_eye, MODEL_MATRIX[2].xyz));
}

void fragment() {
	float press = bite.x;
	float fray = bite.y;
	float lean = bite.z;
	float heat = bite.w;
	float pixel = max(fwidth(spot.x), fwidth(spot.y));

	// The edge is redrawn a dozen times a second and slides from one drawing to the next, so it quivers
	// without ever flashing.
	float beat = now * 12.0 * tremble + which * 40.0;
	float row = floor(beat);
	float between = smoothstep(0.0, 1.0, fract(beat));

	float hand = spot.y < 0.0 ? -1.0 : 1.0;
	float out_m = abs(spot.y);
	float share = mix(0.10, 1.0, smoothstep(0.42, 0.92, 0.5 + 0.5 * lean * hand));

	float teeth = spot.x / TOOTH + 80.0;
	float ragged = mix(torn(teeth, row + hand * 3.0), torn(teeth, row + 1.0 + hand * 3.0), between);
	float gaps = mix(torn(teeth * 0.62 + 31.0, row * 0.5 + 7.0), torn(teeth * 0.62 + 31.0, row * 0.5 + 7.5), between);

	// The moon: both arcs meet at its horns, and it is longer and fuller the harder the blade is pressed.
	float reach = mix(0.075, 0.140, press);
	float along = spot.x / reach;
	float arch = max(1.0 - along * along, 0.0);
	float outer = mix(0.016, 0.056, press) * pow(arch, 0.7) * mix(1.0, 0.40 + 1.25 * ragged, fray);
	float inner = mix(0.003, 0.013, press) * arch + 0.009 * fray * arch;
	float soft = max(0.0022, pixel);
	float moon = smoothstep(inner - soft, inner + soft, out_m) * (1.0 - smoothstep(outer - soft, outer + soft, out_m));
	moon *= mix(1.0, smoothstep(0.30, 0.46, gaps), fray);
	moon *= step(0.0001, arch) * share;
	float inside = clamp((out_m - inner) / max(outer - inner, 0.002), 0.0, 1.0);
	float rim = moon * smoothstep(0.55, 1.0, inside);

	// The blade itself, a hair of light where steel meets ice.
	float hair = max(0.0016, pixel * 0.7);
	float line = exp(-out_m * out_m / (hair * hair)) * smoothstep(0.0, 0.25, arch) * min(1.0, 0.0016 / hair + 0.35);

	// The bloom is under the surface, so it is seen shifted away from the eye, and less than it would be in
	// air because the ice bends the line of sight.
	vec2 slant = clamp(eye.xz / max(eye.y, 0.12 * length(eye)), vec2(-3.0), vec2(3.0)) * 0.7;
	vec2 under = spot - slant * BLOOM_DOWN;
	vec2 field = vec2(under.x / mix(0.075, 0.125, press), (under.y - lean * 0.020) / mix(0.026, 0.052, press));
	float away = dot(field, field);
	float bloom = exp(-away * 1.3);
	// Ice under load shows bands, like any clear thing being squeezed; they move out as the load grows.
	float bands = pow(0.5 + 0.5 * cos(sqrt(away) * 8.0 - press * 7.0), 4.0) * exp(-away * 0.9) * press;

	// Cracks, from the outer arc outwards. Each has its own angle, length and crooked line.
	float strain = smoothstep(0.70, 1.0, press);
	float fan = atan(spot.x, out_m + FAN_FROM) / FAN_STEP;
	float id = floor(fan);
	float own = hash(vec2(id + 60.0, hand * 7.0 + which * 13.0 + 3.0));
	float ray = length(vec2(spot.x, out_m + FAN_FROM));
	float begins = FAN_FROM + outer * 0.8;
	float runs = (0.020 + 0.095 * own) * strain * (0.88 + 0.12 * sin(now * (2.0 + 3.0 * own) + own * 20.0));
	float gone = clamp((ray - begins) / max(runs, 0.001), 0.0, 1.0);
	float crook = (torn(ray / 0.011, id + 20.0) - 0.5) * 0.34;
	float off_line = abs(fract(fan) - 0.5 - (own - 0.5) * 0.4 - crook) * FAN_STEP * ray;
	float thin = mix(0.0013, 0.0004, gone);
	float drawn = max(thin, pixel * 0.6);
	float cracks = (1.0 - smoothstep(drawn * 0.5, drawn * 1.6, off_line)) * thin / drawn;
	cracks *= smoothstep(0.0, 0.06, gone) * (1.0 - smoothstep(0.55, 1.0, gone)) * step(0.22, own) * strain * share;

	vec3 cool = mix(ice_tint, vec3(1.0), 0.25 + 0.45 * press);
	vec3 hue = mix(cool, warn_tint, 0.85 * fray);
	vec3 light = hue * (moon * (0.35 + 0.55 * inside) + rim * 0.9) * (0.35 + 1.25 * press);
	light += mix(vec3(1.0), warn_tint, 0.5 * fray) * line * (0.3 + 0.9 * press);
	light += ice_tint * (bloom * (0.10 + 0.34 * press) + bands * 0.16);
	light += mix(ice_tint, vec3(1.0), 0.6) * cracks * 1.1;

	// White ice swallows added light, so the shape also darkens what is under it.
	float shade = clamp(moon * 0.50 + bloom * 0.16 + cracks * 0.35, 0.0, 0.7) * heat;
	vec3 deep = ice_tint * ice_tint * vec3(0.03, 0.13, 0.30);
	float edge = smoothstep(0.0, 0.05, 0.26 - abs(spot.x)) * smoothstep(0.0, 0.05, 0.21 - out_m);
	float fill = max(shade * edge, 0.02);
	ALBEDO = deep * (shade * edge / fill) + light * heat * edge * gain / fill;
	ALPHA = fill * step(0.0005, heat * edge);
}
