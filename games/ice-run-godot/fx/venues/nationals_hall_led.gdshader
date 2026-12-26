shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

// Every surface in the hall that shows a picture. `picture` picks it: 0 the ribbons on the fascias, 1 the cube's
// screens, 2 the halo round the cube, 3 the way in, seen through the arch.
// Nothing in it moves faster than a walk, and `calm` at 0 holds it all still.

uniform int picture = 0;
uniform vec2 extent = vec2(1.0, 1.0);    // metres across and up; for a ribbon, across is right round the ring
uniform vec2 stretch = vec2(1.0, 1.0);   // turns UV into metres
uniform float pitch = 0.04;              // metres from one diode to the next
uniform float power = 1.5;
uniform float calm = 1.0;
uniform vec3 deep : source_color = vec3(0.05, 0.10, 0.25);
uniform vec3 royal : source_color = vec3(0.13, 0.30, 0.74);
uniform vec3 gold : source_color = vec3(0.95, 0.72, 0.33);
uniform vec3 pale : source_color = vec3(0.90, 0.95, 1.0);

varying vec3 local_at;
varying vec3 local_eye;

float line(float d, float wide, float soft) {
	return 1.0 - smoothstep(wide, wide + soft, abs(d));
}

// The way round holds a whole, even number of cells, so the picture meets itself and the two motifs take turns.
vec3 ribbon(vec2 at, float soft, float t) {
	float turns = at.x/extent.x;
	float swell = 0.5 + 0.5*sin(TAU*turns*7.0 - t*0.22 + at.y/extent.y*1.4);
	vec3 col = mix(deep, royal, 0.16 + 0.54*swell*swell);
	// Broad gold light going by behind the pattern.
	float sheen = 0.5 + 0.5*sin(TAU*turns*4.0 + t*0.17);
	col += gold*0.30*pow(sheen, 8.0);
	float cells = max(2.0*floor(extent.x/10.4), 2.0);
	float s = turns*cells - t*0.035;
	float x = (fract(s) - 0.5)*extent.x/cells;
	float y = at.y - extent.y*0.5;
	float high = extent.y*0.5;
	float ends = 1.0 - smoothstep(0.26, 0.47, abs(fract(s) - 0.5));
	if (fract(s*0.5) < 0.5) {
		// A cut stone: nested diamonds with a lit heart and a facet line each way.
		float gem = abs(x)*0.6 + abs(y);
		col = mix(col, gold, line(gem - high*0.76, high*0.05, soft));
		col = mix(col, pale, line(gem - high*0.46, high*0.03, soft)*0.8);
		col += gold*0.55*(1.0 - smoothstep(0.0, high*0.34, gem));
		float dash = line(y, high*0.035, soft)*smoothstep(high*1.5, high*1.9, abs(x))*ends;
		col = mix(col, gold, dash);
	} else {
		// Three edges cut in ice, crossing and drifting apart.
		for (int i = 0; i < 3; i++) {
			float k = float(i);
			float bend = sin(x*1.35 + k*2.1 + t*0.21)*high*0.56;
			vec3 tone = mix(pale, gold, k*0.5);
			col = mix(col, tone, line(y - bend, high*0.045, soft)*ends*0.85);
			col += tone*0.16*exp(-abs(y - bend)/(high*0.22))*ends;
		}
	}
	return mix(col, gold, line(abs(y) - high*0.93, high*0.035, soft)*0.9);
}

vec3 screen(vec2 p, float soft, float t) {
	vec2 span = extent*0.5;
	float r = length(p*vec2(0.8, 1.15));
	vec3 col = mix(royal*0.85, deep*0.7, smoothstep(0.2, span.x*1.1, r));
	float fan = 0.5 + 0.5*sin(atan(p.x, p.y + span.y*1.25)*26.0 + sin(t*0.12)*1.6);
	col += royal*0.30*fan*fan*(1.0 - smoothstep(0.4, span.x*1.2, r));
	// A figure eight, and two lights that trace it as a mirrored pair.
	vec2 q = p + vec2(0.0, span.y*0.30);
	vec2 size = vec2(span.x*0.74, span.y*0.40);
	float x2 = q.x*q.x/(size.x*size.x);
	float bow = 4.0*size.y*size.y;
	float curve = q.y*q.y - bow*x2*(1.0 - x2);
	vec2 slope = vec2(-2.0*bow*q.x/(size.x*size.x)*(1.0 - 2.0*x2), 2.0*q.y);
	float d = abs(curve)/max(length(slope), 0.03);
	col = mix(col, gold, (1.0 - smoothstep(0.022, 0.022 + soft, d))*0.92);
	col += gold*0.30*exp(-d*8.0);
	for (int i = 0; i < 2; i++) {
		float a = t*0.42 + float(i)*PI;
		vec2 e = q - vec2(sin(a)*size.x, sin(a*2.0)*size.y);
		col += mix(pale, gold, float(i)*0.55)*1.5*exp(-dot(e, e)*17.0);
	}
	// A strip along the foot, and a double frame.
	float foot = 1.0 - smoothstep(0.30, 0.30 + soft, p.y + span.y);
	float bars = smoothstep(0.40, 0.44, abs(fract(p.x*0.55 - t*0.06 + p.y*0.25) - 0.5));
	col = mix(col, mix(deep, gold*0.85, bars), foot);
	float frame = max(abs(p.x) - span.x, abs(p.y) - span.y);
	return mix(col, gold, line(frame + 0.07, 0.022, soft));
}

// Four soft comets walking round a ring of warm segments.
vec3 ring_light(float s, float up, float t) {
	float comet = fract(s*4.0 - t*0.028);
	float tail = pow(comet, 6.0)*(1.0 - smoothstep(0.965, 1.0, comet));
	float gap = 1.0 - smoothstep(0.43, 0.47, abs(fract(s*60.0) - 0.5));
	float across = 1.0 - smoothstep(0.55, 1.0, abs(up)/(extent.y*0.5));
	return (gold*0.62 + pale*1.7*tail)*(0.35 + 0.65*gap)*(0.45 + 0.55*across);
}

// A room that is not there: the look is carried on behind the picture until it meets a wall, so the tunnel has
// depth from anywhere on the ice.
vec3 corridor(vec3 from, vec3 way, float t) {
	vec3 d = way;
	if (abs(d.x) < 0.0005) { d.x = 0.0005; }
	if (abs(d.y) < 0.0005) { d.y = 0.0005; }
	if (d.z > -0.0005) { d.z = -0.0005; }
	vec2 span = extent*0.5;
	float far_end = 16.0;
	float to_side = ((d.x > 0.0 ? span.x : -span.x) - from.x)/d.x;
	float to_deck = ((d.y > 0.0 ? span.y : -span.y) - from.y)/d.y;
	float to_end = (-far_end - from.z)/d.z;
	float go = min(min(to_side, to_deck), to_end);
	vec3 hit = from + d*go;
	float depth = clamp(-hit.z/far_end, 0.0, 1.0);
	vec3 col;
	if (go == to_end) {
		// The bright room the skaters come from.
		vec2 e = hit.xy/span;
		col = mix(pale*1.9, gold*1.2, smoothstep(0.1, 1.2, length(e*vec2(0.9, 0.8))));
	} else {
		float rib = smoothstep(0.80, 0.90, abs(fract(hit.z*0.42)*2.0 - 1.0));
		float walk = 0.72 + 0.28*sin(hit.z*0.9 - t*1.1);
		vec3 wall = mix(royal*0.34, deep*0.9, smoothstep(0.0, 0.6, depth));
		if (go == to_deck && d.y < 0.0) {
			float runner = line(abs(hit.x) - span.x*0.62, 0.05, 0.03);
			col = mix(deep*0.6, gold*0.8, runner) + gold*0.55*depth*depth + gold*rib*0.12;
		} else {
			col = wall + gold*rib*walk*1.15 + gold*0.42*depth*depth;
		}
	}
	return col;
}

void vertex() {
	local_at = VERTEX;
	local_eye = (inverse(MODEL_MATRIX)*vec4(INV_VIEW_MATRIX[3].xyz, 1.0)).xyz;
}

void fragment() {
	float t = TIME*calm;
	vec3 col = vec3(0.0);
	if (picture == 3) {
		col = corridor(local_at, normalize(local_at - local_eye), t);
	} else {
		vec2 at = UV*stretch;
		if (picture == 1) {
			at = vec2(UV.x - 0.5, 0.5 - UV.y)*extent;
		}
		// Close to, the picture breaks up into diodes; far off it is smooth, or it would crawl.
		vec2 grid = at/pitch;
		float blur = max(length(dFdx(grid)), length(dFdy(grid)));
		float close = 1.0 - smoothstep(0.22, 0.75, blur);
		float soft = max(blur*pitch, 0.006);
		vec2 seen = mix(at, (floor(grid) + 0.5)*pitch, close);
		if (picture == 0) {
			col = ribbon(seen, soft, t);
		} else if (picture == 1) {
			col = screen(seen, soft, t);
		} else {
			col = ring_light(UV.x, UV.y, t);
		}
		float lens = 1.0 - smoothstep(0.24, 0.50, length(fract(grid) - 0.5));
		col *= mix(1.0, 0.25 + lens*1.5, close*0.75);
	}
	ALBEDO = col*power;
}
