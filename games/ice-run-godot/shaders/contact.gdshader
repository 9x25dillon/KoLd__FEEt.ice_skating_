shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;
// Dual-lobe cool ice-blue contact shadow: grounded core under the boots with a soft
// wide penumbra that blends naturally over bright illuminated ice.
void fragment() {
 vec2 delta=(UV-vec2(.5))*vec2(2.0,2.6);
 float d=length(delta);
 float core=(1.0-smoothstep(.0,.42,d))*.46;
 float penumbra=(1.0-smoothstep(.15,.85,d))*.28;
 ALBEDO=vec3(.05,.14,.23);
 ALPHA=clamp(core+penumbra,0.0,.68);
}
