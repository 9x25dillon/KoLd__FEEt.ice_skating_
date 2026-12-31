shader_type spatial;
// Aurora over the night lake: folded curtains of fine vertical rays, brightest just above a soft
// lower edge and fading out upward. UV.x runs along the curtain, UV.y from its foot (0) to its top.
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled;
uniform float glow = 1.0;
float hash(float n) { return fract(fract(n*.1031)*(fract(n*.1031)+33.33)*(fract(n*.1031)*2.0+7.7)); }
float noise(float x) { float i=floor(x),f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash(i+17.0),hash(i+18.0),f); }
void fragment() {
 float t=TIME*.045;
 float x=UV.x*34.0;
 float folds=noise(x*.8+t*2.0)*.6+noise(x*2.1-t*3.0+40.0)*.4;
 float rays=noise(x*9.0+t*5.0+90.0)*.6+noise(x*23.0-t*4.0+150.0)*.4;
 // The lower edge ripples; the rays above it reach to different heights.
 float foot=.04+.13*noise(x*1.6+t*2.5+210.0);
 float y=UV.y-foot;
 float rise=smoothstep(0.0,.10,y);
 float reach=.22+.62*folds;
 float fade=exp(-max(y,0.0)/(reach*.52))*(1.0-smoothstep(.72,1.0,UV.y));
 float ends=smoothstep(0.0,.16,UV.x)*(1.0-smoothstep(.84,1.0,UV.x));
 float a=rise*fade*(.32+.95*rays)*smoothstep(.22,.72,folds)*ends;
 ALBEDO=COLOR.rgb*a*glow;
}
