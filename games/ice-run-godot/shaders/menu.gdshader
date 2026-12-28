shader_type canvas_item;
// Trig-free hash dither (avoids Ext:Sin while breaking 8-bit dark-navy banding).
float hash12(vec2 p) {
 vec3 p3 = fract(vec3(p.xyx) * 0.1031);
 p3 += dot(p3, p3.yzx + 33.33);
 return fract((p3.x + p3.y) * p3.z);
}
void fragment() {
 float left=1.0-smoothstep(.12,.58,UV.x);
 float right=smoothstep(.39,.66,UV.x);
 float v_vig=pow(abs(UV.y-.5)*2.0,2.2)*.14;
 float alpha=clamp(.15+left*.58+right*.72+v_vig,0.0,.92);
 float rim=exp(-pow((UV.y-.16)*4.0,2.0))*.024*(.4+.6*right);
 float band=(UV.y-.16)*4.0;
 float rim=exp(-band*band)*.024*(.4+.6*right);
 float dither=(hash12(FRAGCOORD.xy)-.5)*.004;
 vec3 base=mix(vec3(.020,.042,.068),vec3(.032,.060,.096),clamp(left*.5+rim*8.0,0.0,1.0));
 COLOR=vec4(clamp(base+vec3(dither),0.0,1.0),alpha);
}
