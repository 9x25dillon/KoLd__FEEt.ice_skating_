shader_type spatial;
render_mode cull_back, depth_draw_never;
// Illusion mesh over skin: fine anti-aliased diamond tulle weave that stays nearly clear
// face-on and thickens softly where the arm turns away. UV2.x fades out cleanly at the shoulder.
uniform vec4 tint : source_color = vec4(.31,.23,.23,1.0);
varying vec3 mesh_pos;
void vertex() { mesh_pos=VERTEX; }
void fragment() {
 float edge=pow(1.0-clamp(dot(normalize(NORMAL),normalize(VIEW)),0.0,1.0),1.6);
 float footprint=fwidth(mesh_pos.x)+fwidth(mesh_pos.y);
 float near=1.0-smoothstep(.0006,.0028,footprint);
 vec2 diag=vec2(mesh_pos.x+mesh_pos.y,mesh_pos.x-mesh_pos.y)*680.0;
 float thread=max(abs(sin(diag.x)),abs(sin(diag.y)));
 float tulle=smoothstep(.82,.96,thread)*near;
 ALBEDO=tint.rgb*(.96+tulle*.12);
 ALPHA=(.26+edge*.56+tulle*.14)*smoothstep(0.0,1.0,UV2.x);
 ROUGHNESS=.58-tulle*.10;
 SPECULAR=.32;
}
