shader_type spatial;
render_mode cull_disabled, depth_draw_never;
// The chiffon overskirt (tools/build_athlete.py) over its opaque lining. One layer of chiffon is
// sheer face-on and thickens where it is seen edge-on, with more cloth in the line of sight, as
// the gathers do. It is denser at the waist, where it gathers into the band, than at the hem.
// UV2.x runs from the waist (0) to the hem (1).
uniform vec4 tint : source_color = vec4(.05,.12,.19,1.0);
uniform float motion = 0.0;
varying float drop;
void vertex() {
 drop=UV2.x;
 // Lighter than the lining, so it flutters further at the hem when the skater moves.
 float hem=drop*drop;
 float phase=TIME*7.0+VERTEX.x*23.0+VERTEX.z*15.0;
 float flutter=sin(phase)*.012*hem*motion;
 VERTEX.x+=flutter; VERTEX.z+=flutter*.7;
}
void fragment() {
 float ndv=clamp(abs(dot(normalize(NORMAL),normalize(VIEW))),.12,1.0);
 float face_on=mix(.66,.38,smoothstep(.15,1.0,drop));
 // Beer-Lambert through one layer: the path through the cloth grows as 1/cos of the view angle.
 float cover=1.0-pow(1.0-face_on,1.0/ndv);
 ALBEDO=tint.rgb*1.08;
 ALPHA=clamp(cover,0.0,.94);
 ROUGHNESS=.62;
 SPECULAR=.28;
 RIM=.3;
 RIM_TINT=.7;
 // Arena light coming through from behind.
 BACKLIGHT=tint.rgb*.55+vec3(.04);
}
