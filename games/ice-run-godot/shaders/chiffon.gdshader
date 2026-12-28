shader_type spatial;
render_mode cull_disabled, depth_draw_never;
// The chiffon overskirt (tools/build_athlete.py) over its opaque lining. One layer of chiffon is
// sheer face-on and thickens where it is seen edge-on, with more cloth in the line of sight, as
// the gathers do. It is denser at the waist, where it gathers into the band, than at the hem.
// UV2.x runs from the waist (0) to the hem (1).
uniform vec4 tint : source_color = vec4(.05,.12,.19,1.0);
uniform float motion = 0.0;
varying float drop;
varying vec3 chiffon_pos;
void vertex() {
 drop=UV2.x;
 chiffon_pos=VERTEX;
 // Lighter than the lining, so it flutters further at the hem with layered multi-frequency ripples.
 float hem=drop*drop;
 float phase=TIME*7.2+VERTEX.x*23.0+VERTEX.z*15.0;
 float ripple=sin(TIME*9.5-VERTEX.x*34.0+VERTEX.z*29.0)*.004;
 float flutter=(sin(phase)*.013+ripple)*hem*motion;
 VERTEX.x+=flutter; VERTEX.z+=flutter*.72;
}
void fragment() {
 vec3 n=normalize(NORMAL);
 vec3 v=normalize(VIEW);
 vec3 up=normalize((VIEW_MATRIX*vec4(0.0,1.0,0.0,0.0)).xyz);
 float ndv=clamp(abs(dot(n,v)),.12,1.0);
 // Delicate vertical micro-pleat tone + whispered translucent hem feathering.
 float pleat=sin(atan(chiffon_pos.x,chiffon_pos.z)*44.0)*.05*smoothstep(.05,.55,drop);
 float hem_feather=1.0-smoothstep(.88,1.0,drop)*.28;
 float face_on=mix(.64,.33,smoothstep(.12,1.0,drop))*hem_feather;
 // Beer-Lambert through one layer: the path through the cloth grows as 1/cos of the view angle.
 float cover=1.0-pow(1.0-face_on,1.0/ndv);
 // Cool softbox bounce rising from the illuminated ice sheet underneath the skirt.
 float ice_bounce=max(0.0,-dot(n,up))*.22;
 ALBEDO=tint.rgb*(1.08+pleat)+vec3(.12,.18,.24)*ice_bounce;
 ALPHA=clamp(cover,0.0,.92);
 ROUGHNESS=.58;
 SPECULAR=.30;
 RIM=.34;
 RIM_TINT=.75;
 // Arena light & upward ice glow coming through from behind/below.
 BACKLIGHT=tint.rgb*.62+vec3(.07,.10,.14);
}
