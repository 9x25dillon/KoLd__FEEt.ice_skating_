"""Builds the Unreal project's generated content from the repository's sources.

Run by tools/prepare.mjs through the editor's Python plugin:

    UnrealEditor-Cmd IceRun.uproject -run=pythonscript -script=tools/build_content.py

The skaters are the Godot game's own .glb files (games/ice-run-godot/assets/generated),
imported through Interchange into /Game/Generated: the .glb stays the source, and
Content/Generated is ignored by Git, the way Godot's .godot/imported cache is.
Materials are made here as nodes, so they are text in the repository too.
"""

import json
import os

import unreal

PROJECT = os.path.abspath(unreal.Paths.project_dir())
GLB_DIR = os.path.normpath(os.path.join(PROJECT, "..", "ice-run-godot", "assets", "generated"))
GENERATED = "/Game/Generated"
MATERIALS = GENERATED + "/Materials"

# (glb file, content folder): the athlete is the default skater, as in main.gd's CHARACTERS.
SKATERS = [
    ("skater-athlete.glb", "Athlete"),
    ("skater-competition.glb", "Competition"),
    ("skater-berserker.glb", "Berserker"),
    ("skater.glb", "Violet"),
    # The career's rivals (game/cast.ts), folder named by model: the warm-up group and the podium.
    ("skater-rival-ansa.glb", "skater-rival-ansa"),
    ("skater-rival-katya.glb", "skater-rival-katya"),
    ("skater-rival-noor.glb", "skater-rival-noor"),
    ("skater-rival-remi.glb", "skater-rival-remi"),
    ("skater-rival-teodora.glb", "skater-rival-teodora"),
    ("skater-rival-lio.glb", "skater-rival-lio"),
    ("skater-rival-signe.glb", "skater-rival-signe"),
    # The pairs partner (tools/build_athlete.py --partner): the man who skates pairs with you.
    ("skater-partner.glb", "skater-partner"),
    # Coach Mara Ellison (tools/build_athlete.py --coach): seated beside the skater on the kiss-and-cry bench.
    ("coach-mara.glb", "coach-mara"),
    # Create-a-skater's builds (game/creator.ts buildModel), folder named by model; Athletic is the athlete.
    ("skater-build-light.glb", "skater-build-light"),
    ("skater-build-strong.glb", "skater-build-strong"),
]

tools = unreal.AssetToolsHelpers.get_asset_tools()
assets = unreal.EditorAssetLibrary
mel = unreal.MaterialEditingLibrary


def log(message):
    unreal.log("ICE_CONTENT: " + message)


def import_skater(glb, folder, kind="SkeletalMesh"):
    source = os.path.join(GLB_DIR, glb)
    if not os.path.exists(source):
        log("missing " + source)
        return None
    destination = GENERATED + "/" + folder
    task = unreal.AssetImportTask()
    task.filename = source
    task.destination_path = destination
    task.replace_existing = True
    task.automated = True
    task.save = True
    tools.import_asset_tasks([task])
    meshes = []
    for path in assets.list_assets(destination, recursive=True, include_folder=False):
        data = assets.find_asset_data(path)
        if data.asset_class_path.asset_name == kind:
            meshes.append(str(data.package_name) + "." + str(data.asset_name))
    log("%s -> %s: %d assets, %s %s" % (glb, destination, len(assets.list_assets(destination, recursive=True, include_folder=False)), kind, meshes))
    return meshes[0] if meshes else None


GLTF_DEFAULT = "/InterchangeAssets/gltf/M_Default.M_Default"


def morph_parent():
    """A project copy of Interchange's glTF material that allows morph targets. The athlete's Blink
    moves her lids, and the engine draws a section a morph moves (her skin, her lashes) only with a
    material that allows it, or it draws the default. The engine's own asset is left as it is."""
    path = MATERIALS + "/M_GltfMorph"
    material = assets.load_asset(path) if assets.does_asset_exist(path) else assets.duplicate_asset(GLTF_DEFAULT.split(".")[0], path)
    material.set_editor_property("used_with_skeletal_mesh", True)
    material.set_editor_property("used_with_morph_targets", True)
    assets.save_loaded_asset(material, False)
    return material


MORPH_COPIES = {}


def morph_copy(middle, parent):
    """Interchange's in-between instance (its blend mode and sidedness, e.g. MI_Default_Blend_DS),
    copied into the project and set on the morph-ready parent."""
    key = middle.get_path_name()
    if key not in MORPH_COPIES:
        path = MATERIALS + "/" + key.split("/")[-1].split(".")[0] + "_Morph"
        copy = assets.load_asset(path) if assets.does_asset_exist(path) else assets.duplicate_asset(key.split(".")[0], path)
        mel.set_material_instance_parent(copy, parent)
        # Reparenting does not mark the package dirty: saved regardless.
        assets.save_loaded_asset(copy, False)
        MORPH_COPIES[key] = copy
    return MORPH_COPIES[key]


def allow_morphs(folder, parent):
    """Every material instance Interchange made in this skater's folder, onto the morph-ready chain."""
    moved = 0
    for path in assets.list_assets(GENERATED + "/" + folder, recursive=True, include_folder=False):
        if assets.find_asset_data(path).asset_class_path.asset_name != "MaterialInstanceConstant":
            continue
        instance = assets.load_asset(path)
        middle = instance.get_editor_property("parent")
        if not middle or not middle.get_path_name().startswith("/InterchangeAssets/"):
            continue
        target = parent if middle.get_path_name() == GLTF_DEFAULT else morph_copy(middle, parent)
        mel.set_material_instance_parent(instance, target)
        assets.save_loaded_asset(instance, False)
        moved += 1
    log("%s: %d materials allow morph targets" % (folder, moved))


def parameter(material, kind, name, default, x, y):
    node = mel.create_material_expression(material, kind, x, y)
    node.set_editor_property("parameter_name", name)
    node.set_editor_property("default_value", default)
    return node


def new_material(name):
    """A fresh graph: an existing generated material is emptied and rebuilt in place."""
    path = MATERIALS + "/" + name
    if assets.does_asset_exist(path):
        material = assets.load_asset(path)
        mel.delete_all_material_expressions(material)
        return material
    return tools.create_asset(name, MATERIALS, unreal.Material, unreal.MaterialFactoryNew())


def surface_material():
    """One colour, roughness, metalness and glow: everything in the hall but the ice."""
    m = new_material("M_Surface")
    m.set_editor_property("two_sided", True)
    # The snow off the blades is drawn instanced (Source/IceRun/IceSpray): without the flag the game draws the default material.
    m.set_editor_property("used_with_instanced_static_meshes", True)
    color = parameter(m, unreal.MaterialExpressionVectorParameter, "Color", unreal.LinearColor(.8, .8, .8, 1), -600, 0)
    rough = parameter(m, unreal.MaterialExpressionScalarParameter, "Roughness", .5, -600, 220)
    metal = parameter(m, unreal.MaterialExpressionScalarParameter, "Metallic", 0.0, -600, 320)
    glow = parameter(m, unreal.MaterialExpressionScalarParameter, "Emissive", 0.0, -600, 420)
    lit = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -300, 400)
    mel.connect_material_expressions(color, "", lit, "A")
    mel.connect_material_expressions(glow, "", lit, "B")
    mel.connect_material_property(color, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    mel.connect_material_property(lit, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


# games/ice-run-godot/shaders/crowd.gdshader, vertex(), run in the spectator's own model space:
# Interchange brings the glTF's (x, y, z) metres in as Unreal's (x, z, y) centimetres, so the code
# turns the instance-local position back into the Godot shader's frame (y up, facing +z), moves
# it there, and hands back the offset. Each person's timing is their own custom data.
CROWD_MOVE = """
float3 p = float3(LP.x, LP.z, LP.y) * .01;
const float NECK = .998;
const float3 SHOULDER = float3(.168, .933, -.015);
float joins = step(frac(Own * 7.3), .82);
float roused = saturate(Cheer * 1.25 - frac(Own * 13.7) * .25) * joins;
if (UV.x > .5)
{
    float3 shoulder = SHOULDER * float3(sign(p.x), 1., 1.);
    float a = -2.1 * roused;
    float c = cos(a), s = sin(a);
    float3 d = p - shoulder;
    p = shoulder + float3(d.x, c * d.y - s * d.z, s * d.y + c * d.z);
    float clap = .5 + .5 * sin(T * 11. + Own * 40.);
    p.x -= sign(p.x) * .16 * UV.y * (.5 + .5 * clap) * roused;
}
float3 toward = float3(Skater.x, Skater.z, Skater.y) * .01;
float look = clamp(atan2(toward.x, toward.z), -1.15, 1.15) + sin(T * .31 + Own * 50.) * .14;
float head = smoothstep(NECK - .04, NECK + .03, p.y);
float3 neck = float3(0., NECK, 0.);
float lc = cos(look), ls = sin(look);
float3 dn = p - neck;
float3 turned = neck + float3(lc * dn.x + ls * dn.z, dn.y, -ls * dn.x + lc * dn.z);
p = lerp(p, turned, head * (1. - roused * .4));
float rock = sin(T * (.35 + Own * .5) + Own * 30.) * .018 + sin(T * 7. + Own * 25.) * .03 * roused;
float sc = cos(look * .16), ss = sin(look * .16);
p = float3(sc * p.x + ss * p.z, p.y, -ss * p.x + sc * p.z);
p.x += rock * p.y;
p.y += abs(sin(T * 5.5 + Own * 20.)) * .05 * roused + .06 * roused;
return float3(p.x, p.z, p.y) * 100. - LP;
"""

# crowd.gdshader's colours, worked per vertex from the unmoved shape as its varyings are.
CROWD_COLOUR = """
float3 p = float3(LP.x, LP.z, LP.y) * .01;
const float NECK = .998;
const float HIP = .457;
const float CROWN = 1.1;
float bare = smoothstep(NECK - .04, NECK - .005, p.y) + UV.x * smoothstep(.72, .8, UV.y);
float legs = (1. - step(.5, UV.x)) * (1. - smoothstep(HIP - .03, HIP + .05, p.y));
float shoes = (1. - step(.5, UV.x)) * (1. - smoothstep(.05, .09, p.y));
float hair = smoothstep(CROWN - .02, CROWN + .01, p.y - p.z * .55 + max(0., -p.z) * .25);
float ownHair = frac(Own * 31.7);
float3 hairColour = ownHair < .45 ? float3(.05, .035, .03) : ownHair < .75 ? float3(.16, .09, .05) : ownHair < .9 ? float3(.42, .29, .14) : float3(.34, .33, .33);
float ownLegs = frac(Own * 17.3);
float3 legColour = ownLegs < .5 ? float3(.025, .03, .045) : ownLegs < .8 ? float3(.06, .055, .05) : float3(.12, .11, .09);
float3 worn = lerp(Coat, legColour, legs);
worn = lerp(worn, float3(.02, .02, .02), shoes);
return lerp(lerp(worn, Skin, saturate(bare)), hairColour, hair) * .72;
"""


def custom_node(material, name, code, inputs, x, y):
    """An HLSL node: inputs is [(pin name, expression)]."""
    node = mel.create_material_expression(material, unreal.MaterialExpressionCustom, x, y)
    node.set_editor_property("description", name)
    node.set_editor_property("code", code)
    node.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT3)
    pins = []
    for pin, *_ in inputs:
        entry = unreal.CustomInput()
        entry.set_editor_property("input_name", pin)
        pins.append(entry)
    node.set_editor_property("inputs", pins)
    for pin, expression, *named in inputs:
        mel.connect_material_expressions(expression, named[0] if named else "", node, pin)
    return node


def scalar_custom_node(material, name, code, inputs, x, y):
    """An HLSL node returning one float. The Vulkan SM6 translator rejects a float3 Multiply fed by a
    ComponentMask of a float2 Custom output ("Arithmetic between types float3 and float2 are undefined"),
    so values that scale a colour come from their own float1 node, with no mask."""
    node = custom_node(material, name, code, inputs, x, y)
    node.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    return node


CHIFFON_OPACITY = """
float a = lerp(.66, .38, smoothstep(.15, 1., UV.x));
float ndv = clamp(abs(dot(normalize(N), normalize(V))), .12, 1.);
return clamp(1. - pow(1. - a, 1. / ndv), 0., .94);
"""

CHIFFON_WPO = """
float hem = UV.x * UV.x;
float phase = Time * 7. + P.x * .23 + P.z * .15;
float flutter = sin(phase) * 1.2 * hem * Motion;
return float3(flutter, 0., flutter * .7);
"""


def chiffon_material():
    """The Godot chiffon.gdshader: a two-sided, backlit overskirt over the opaque lining.
    UV1.x is the waist-to-hem coordinate baked by the main branch's model builder."""
    m = new_material("M_Chiffon")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_SUBSURFACE)
    m.set_editor_property("two_sided", True)
    m.set_editor_property("used_with_skeletal_mesh", True)
    tint = parameter(m, unreal.MaterialExpressionVectorParameter, "Tint", unreal.LinearColor(.05, .12, .19, 1), -1500, 0)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1500, 200)
    uv.set_editor_property("coordinate_index", 1)
    position = mel.create_material_expression(m, unreal.MaterialExpressionWorldPosition, -1500, 400)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -1500, 600)
    view = mel.create_material_expression(m, unreal.MaterialExpressionCameraVectorWS, -1500, 800)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1500, 1000)
    motion = parameter(m, unreal.MaterialExpressionScalarParameter, "Motion", 1.0, -1500, 1150)
    opacity = custom_node(m, "ChiffonOpacity", CHIFFON_OPACITY, [("UV", uv), ("N", normal), ("V", view)], -900, 200)
    opacity.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    wpo = custom_node(m, "ChiffonFlutter", CHIFFON_WPO, [("P", position), ("UV", uv), ("Time", time), ("Motion", motion)], -900, 600)
    mel.connect_material_property(wpo, "", unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    base = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -600, 0)
    base.set_editor_property("const_b", 1.08)
    mel.connect_material_expressions(tint, "", base, "A")
    mel.connect_material_property(base, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(opacity, "", unreal.MaterialProperty.MP_OPACITY)
    rough = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -600, 300)
    rough.set_editor_property("r", .62)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -600, 400)
    spec.set_editor_property("r", .28)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    back = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -300, 700)
    back.set_editor_property("const_b", .55)
    mel.connect_material_expressions(tint, "", back, "A")
    backlight = mel.create_material_expression(m, unreal.MaterialExpressionAdd, -50, 700)
    bias = parameter(m, unreal.MaterialExpressionVectorParameter, "BackLightBias", unreal.LinearColor(.04, .04, .04, 1), -300, 850)
    mel.connect_material_expressions(back, "", backlight, "A")
    mel.connect_material_expressions(bias, "", backlight, "B")
    mel.connect_material_property(backlight, "", unreal.MaterialProperty.MP_SUBSURFACE_COLOR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


FABRIC_WPO = """
float3 p = LP * .01;
float hem = (1. - smoothstep(.73, .96, p.z)) * IsSkirt;
float phase = Time * 6. + p.x * 19. + p.y * 12.;
float flutter = sin(phase) * .8 * hem * Motion;
return float3(flutter, flutter * .65, 0.);
"""

FABRIC_ALBEDO = """
float3 p = LP * .01;
float footprint = fwidth(p.x) + fwidth(p.z);
float weave = sin(p.x * 1900.) * sin(p.z * 1900.) * (1. - smoothstep(.0002, .001, footprint));
float3 n = normalize(N);
float3 v = normalize(V);
float3 up = float3(0., 0., 1.);
float ndv = saturate(abs(dot(n, v)));
float grazing = pow(1. - ndv, 2.3);
float silk_band = pow(max(0., 1. - abs(dot(reflect(-v, n), up))), 2.);
float3 albedo = Tint * (.98 + weave * .02);
if (Fabric < .5)
{
    albedo *= 1. + silk_band * .05 + grazing * .04;
}
else if (Fabric < 1.5)
{
    float plush = pow(1. - ndv, 2.6);
    albedo = lerp(albedo * .78, min(albedo * 1.32 + float3(.04, .04, .04), float3(1., 1., 1.)), plush * .65);
}
else if (Fabric >= 2.5 && Fabric < 3.5)
{
    albedo *= .92;
}
else if (Fabric >= 3.5)
{
    float3 disc = p * 330.;
    float3 dcell = floor(disc);
    float tip = frac(sin(dot(dcell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    float dot_ = (1. - smoothstep(.30, .44, length(frac(disc) - .5))) * (1. - smoothstep(.002, .006, footprint));
    albedo *= lerp(.88, 1.16, tip * dot_);
}
if (Crystals > 0.)
{
    float3 cell = floor(p * 220.);
    float h = frac(sin(dot(cell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    float near = 1. - smoothstep(.002, .006, footprint);
    if (h < Crystals * .35)
    {
        float gem = (1. - smoothstep(.20, .32, length(frac(p * 220.) - .5))) * near;
        float3 facet = normalize(n + float3(frac(h * 91.7) - .5, frac(h * 53.1) - .5, frac(h * 17.3) - .5) * 1.45);
        float prism = frac(h * 19.3 + dot(v, facet) * 2.2) * 6.283185;
        float3 ab = float3(.86 + .24 * sin(prism), .86 + .24 * sin(prism + 2.094), .86 + .24 * sin(prism + 4.188));
        float3 stone = lerp(CrystalTint, CrystalTint * ab, .45);
        albedo = lerp(albedo, stone, gem * .58);
    }
    albedo = lerp(albedo, CrystalTint, (1. - near) * Crystals * .14);
}
return albedo;
"""

FABRIC_ROUGH_SPEC = """
float3 p = LP * .01;
float footprint = fwidth(p.x) + fwidth(p.z);
float weave = sin(p.x * 1900.) * sin(p.z * 1900.) * (1. - smoothstep(.0002, .001, footprint));
float3 n = normalize(N);
float3 v = normalize(V);
float3 up = float3(0., 0., 1.);
float silk_band = pow(max(0., 1. - abs(dot(reflect(-v, n), up))), 2.);
float rough = (IsSleeve > .5 ? .62 : (IsSkirt > .5 ? .58 : .46)) + weave * .032 - silk_band * .06;
float spec = (IsSkirt > .5 ? .24 : .35) + silk_band * .10;
if (Fabric >= .5 && Fabric < 1.5)
{
    rough = .88; spec = .12;
}
else if (Fabric >= 1.5 && Fabric < 2.5)
{
    rough = .26 + weave * .02; spec = .56;
}
else if (Fabric >= 2.5 && Fabric < 3.5)
{
    rough = .96; spec = .06;
}
else if (Fabric >= 3.5)
{
    float3 disc = p * 330.;
    float3 dcell = floor(disc);
    float tip = frac(sin(dot(dcell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    float dot_ = (1. - smoothstep(.30, .44, length(frac(disc) - .5))) * (1. - smoothstep(.002, .006, footprint));
    rough = .30; spec = .58 + .32 * tip * dot_;
}
if (Crystals > 0.)
{
    float3 cell = floor(p * 220.);
    float h = frac(sin(dot(cell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    float near = 1. - smoothstep(.002, .006, footprint);
    if (h < Crystals * .35)
    {
        float gem = (1. - smoothstep(.20, .32, length(frac(p * 220.) - .5))) * near;
        rough = lerp(rough, .05, gem);
        spec = lerp(spec, .94, gem);
    }
}
return float2(clamp(rough, .05, 1.), spec);
"""

FABRIC_GLOW = """
float3 p = LP * .01;
float footprint = fwidth(p.x) + fwidth(p.z);
float3 n = normalize(N);
float3 v = normalize(V);
float3 up = float3(0., 0., 1.);
float3 glow = float3(0., 0., 0.);
if (Fabric >= 3.5)
{
    float3 disc = p * 330.;
    float3 dcell = floor(disc);
    float tip = frac(sin(dot(dcell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    float dot_ = (1. - smoothstep(.30, .44, length(frac(disc) - .5))) * (1. - smoothstep(.002, .006, footprint));
    float3 dfacet = normalize(n + float3(frac(tip * 71.3) - .5, frac(tip * 39.7) - .5, frac(tip * 13.1) - .5) * 1.2);
    float flash = pow(max(dot(reflect(-v, dfacet), up), 0.), 28.);
    glow += lerp(Tint, float3(1., 1., 1.), .55) * dot_ * flash * 1.4;
}
if (Crystals > 0.)
{
    float3 cell = floor(p * 220.);
    float h = frac(sin(dot(cell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    float near = 1. - smoothstep(.002, .006, footprint);
    if (h < Crystals * .35)
    {
        float gem = (1. - smoothstep(.20, .32, length(frac(p * 220.) - .5))) * near;
        float3 facet = normalize(n + float3(frac(h * 91.7) - .5, frac(h * 53.1) - .5, frac(h * 17.3) - .5) * 1.45);
        float glint = pow(max(dot(reflect(-v, facet), up), 0.), 36.);
        float prism = frac(h * 19.3 + dot(v, facet) * 2.2) * 6.283185;
        float3 ab = float3(.86 + .24 * sin(prism), .86 + .24 * sin(prism + 2.094), .86 + .24 * sin(prism + 4.188));
        float3 stone = lerp(CrystalTint, CrystalTint * ab, .45);
        glow += stone * gem * glint * 3.2;
    }
}
return glow;
"""

SHEER_ALBEDO = """
float3 p = LP * .01;
float footprint = fwidth(p.x) + fwidth(p.z);
float near = 1. - smoothstep(.0006, .0028, footprint);
float2 diag = float2(p.x + p.z, p.x - p.z) * 680.;
float thread = max(abs(sin(diag.x)), abs(sin(diag.y)));
float tulle = smoothstep(.82, .96, thread) * near;
return Tint * (.96 + tulle * .12);
"""

SHEER_OPACITY_ROUGH = """
float3 p = LP * .01;
float edge = pow(1. - saturate(dot(normalize(N), normalize(V))), 1.6);
float footprint = fwidth(p.x) + fwidth(p.z);
float near = 1. - smoothstep(.0006, .0028, footprint);
float2 diag = float2(p.x + p.z, p.x - p.z) * 680.;
float thread = max(abs(sin(diag.x)), abs(sin(diag.y)));
float tulle = smoothstep(.82, .96, thread) * near;
float alpha = (.26 + edge * .56 + tulle * .14) * smoothstep(0., 1., UV.x);
return float2(alpha, .58 - tulle * .10);
"""


def fabric_material():
    """fabric.gdshader: 5 Atelier fabrics (satin, velvet, lycra, mesh, sequin), Aurora Borealis
    crystal sparkle, and motion-driven skirt hem flutter."""
    m = new_material("M_Fabric")
    m.set_editor_property("two_sided", True)
    m.set_editor_property("used_with_skeletal_mesh", True)
    m.set_editor_property("used_with_morph_targets", True)
    tint = parameter(m, unreal.MaterialExpressionVectorParameter, "Tint", unreal.LinearColor(.05, .12, .19, 1), -1500, 0)
    crystal_tint = parameter(m, unreal.MaterialExpressionVectorParameter, "CrystalTint", unreal.LinearColor(.91, .80, .63, 1), -1500, 180)
    is_skirt = parameter(m, unreal.MaterialExpressionScalarParameter, "IsSkirt", 0.0, -1500, 360)
    is_sleeve = parameter(m, unreal.MaterialExpressionScalarParameter, "IsSleeve", 0.0, -1500, 480)
    fabric = parameter(m, unreal.MaterialExpressionScalarParameter, "Fabric", 0.0, -1500, 600)
    crystals = parameter(m, unreal.MaterialExpressionScalarParameter, "Crystals", 0.0, -1500, 720)
    motion = parameter(m, unreal.MaterialExpressionScalarParameter, "Motion", 0.0, -1500, 840)
    lp = mel.create_material_expression(m, unreal.MaterialExpressionLocalPosition, -1500, 960)
    lp.set_editor_property("included_offsets", unreal.PositionIncludedOffsets.EXCLUDE_OFFSETS)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -1500, 1100)
    view = mel.create_material_expression(m, unreal.MaterialExpressionCameraVectorWS, -1500, 1240)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1500, 1380)

    albedo = custom_node(m, "FabricAlbedo", FABRIC_ALBEDO, [
        ("LP", lp), ("N", normal), ("V", view), ("Tint", tint),
        ("CrystalTint", crystal_tint), ("Fabric", fabric), ("Crystals", crystals)
    ], -800, 0)
    rs = custom_node(m, "FabricRoughSpec", FABRIC_ROUGH_SPEC, [
        ("LP", lp), ("N", normal), ("V", view), ("IsSkirt", is_skirt),
        ("IsSleeve", is_sleeve), ("Fabric", fabric), ("Crystals", crystals)
    ], -800, 400)
    rs.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT2)
    glow = custom_node(m, "FabricGlow", FABRIC_GLOW, [
        ("LP", lp), ("N", normal), ("V", view), ("Tint", tint),
        ("CrystalTint", crystal_tint), ("Fabric", fabric), ("Crystals", crystals)
    ], -800, 800)
    wpo = custom_node(m, "FabricFlutter", FABRIC_WPO, [
        ("LP", lp), ("IsSkirt", is_skirt), ("Motion", motion), ("Time", time)
    ], -800, 1150)

    rough = mel.create_material_expression(m, unreal.MaterialExpressionComponentMask, -400, 350)
    rough.set_editor_property("r", True)
    mel.connect_material_expressions(rs, "", rough, "")
    spec = mel.create_material_expression(m, unreal.MaterialExpressionComponentMask, -400, 480)
    spec.set_editor_property("g", True)
    mel.connect_material_expressions(rs, "", spec, "")
    metal = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -400, 220)
    metal.set_editor_property("r", 0.0)

    mel.connect_material_property(albedo, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.connect_material_property(glow, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(wpo, "", unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def sheer_material():
    """sheer.gdshader: illusion mesh diamond tulle weave over skin for skater-athlete sleeves."""
    m = new_material("M_Sheer")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    m.set_editor_property("two_sided", False)
    m.set_editor_property("used_with_skeletal_mesh", True)
    m.set_editor_property("used_with_morph_targets", True)
    tint = parameter(m, unreal.MaterialExpressionVectorParameter, "Tint", unreal.LinearColor(.31, .23, .23, 1), -1200, 0)
    lp = mel.create_material_expression(m, unreal.MaterialExpressionLocalPosition, -1200, 180)
    lp.set_editor_property("included_offsets", unreal.PositionIncludedOffsets.EXCLUDE_OFFSETS)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1200, 340)
    uv.set_editor_property("coordinate_index", 1)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -1200, 500)
    view = mel.create_material_expression(m, unreal.MaterialExpressionCameraVectorWS, -1200, 660)

    albedo = custom_node(m, "SheerAlbedo", SHEER_ALBEDO, [("LP", lp), ("Tint", tint)], -700, 0)
    ar = custom_node(m, "SheerAlphaRough", SHEER_OPACITY_ROUGH, [("LP", lp), ("UV", uv), ("N", normal), ("V", view)], -700, 320)
    ar.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT2)
    alpha = mel.create_material_expression(m, unreal.MaterialExpressionComponentMask, -350, 260)
    alpha.set_editor_property("r", True)
    mel.connect_material_expressions(ar, "", alpha, "")
    rough = mel.create_material_expression(m, unreal.MaterialExpressionComponentMask, -350, 380)
    rough.set_editor_property("g", True)
    mel.connect_material_expressions(ar, "", rough, "")
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -350, 500)
    spec.set_editor_property("r", .32)

    mel.connect_material_property(albedo, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(alpha, "", unreal.MaterialProperty.MP_OPACITY)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


# skater.gd _get_heel_textures: exact 16x64 stacked walnut heel laminations (colour + green-down normal).
# Runtime scalar Banded (1.0 native, 0.0 dyed) keeps a dyed heel clean and undarkened, avoiding the
# glTF base-colour static switch problem.
HEEL_SURFACE = """
float2 uv = frac(UV);
int x = clamp(int(floor(uv.x * 16.)), 0, 15);
int y = clamp(int(floor(uv.y * 64.)), 0, 63);
uint n = uint((x * 374761393 + y * 668265263) & 0x7fffffff);
n = (n ^ (n >> 13u)) * 1274126177u;
n = n ^ (n >> 16u);
float h = float(n & 0xffffu) / 65535.;
float layer = .5 + .5 * sin(float(y) * 1.15);
float dark = .82 + .26 * layer;
float jitter = (h - .5) * .06;
float3 srgb = saturate(float3(112., 81., 59.) * (dark + jitter) / 255.);
float3 band = lerp(srgb / 12.92, pow((srgb + .055) / 1.055, 2.4), step(.04045, srgb));
float slope = cos(float(y) * 1.15);
// Godot green-up (128 - slope * 48) flipped to Unreal green-down (+slope * 48 / 127.5).
float ny = (slope * 48. / 127.5) * NormalScale;
Normal = normalize(float3(0., ny, 246. / 127.5 - 1.));
return lerp(BaseColorFactor.rgb, band, Banded);
"""


def heel_material():
    """M_Heel: stacked walnut heel laminations for native heels without darkening dyed heels."""
    m = new_material("M_Heel")
    # Worn on the skater's skinned body, whose morphs (Blink) move every section, in place of a
    # double-sided glTF instance (MI_Default_Opaque_DS): without these the packaged game draws the
    # default material on the heel.
    m.set_editor_property("used_with_skeletal_mesh", True)
    m.set_editor_property("used_with_morph_targets", True)
    m.set_editor_property("two_sided", True)
    base_color = parameter(m, unreal.MaterialExpressionVectorParameter, "BaseColorFactor", unreal.LinearColor(.144, .074, .040, 1.0), -900, 0)
    rough = parameter(m, unreal.MaterialExpressionScalarParameter, "RoughnessFactor", .58, -900, 180)
    metal = parameter(m, unreal.MaterialExpressionScalarParameter, "MetallicFactor", 0.0, -900, 260)
    spec = parameter(m, unreal.MaterialExpressionScalarParameter, "SpecularFactor", .24, -900, 340)
    banded = parameter(m, unreal.MaterialExpressionScalarParameter, "Banded", 1.0, -900, 420)
    normal_scale = parameter(m, unreal.MaterialExpressionScalarParameter, "NormalScale", .55, -900, 500)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -900, 580)
    node = outputs(custom_node(m, "HeelSurface", HEEL_SURFACE, [
        ("UV", uv), ("BaseColorFactor", base_color), ("Banded", banded), ("NormalScale", normal_scale)
    ], -500, 0), [("Normal", unreal.CustomMaterialOutputType.CMOT_FLOAT3)])
    mel.connect_material_property(node, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(node, "Normal", unreal.MaterialProperty.MP_NORMAL)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def hidden_cover_material():
    """An explicit masked zero-opacity material for a coloured boot's removed tights cover."""
    m = new_material("M_HiddenCover")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_MASKED)
    m.set_editor_property("two_sided", True)
    m.set_editor_property("used_with_skeletal_mesh", True)
    m.set_editor_property("opacity_mask_clip_value", .5)
    zero = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -300, 0)
    zero.set_editor_property("r", 0.0)
    mel.connect_material_property(zero, "", unreal.MaterialProperty.MP_OPACITY_MASK)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def crowd_material():
    """The audience (Source/IceRun/IceRink's crowd): crowd.gdshader as two HLSL nodes on instanced spectators.
    Custom data per person: the coat (0-2), the skin (3-5), their own timing (6). The game sets Skater
    (where she is, world centimetres) and Cheer (how roused the hall is) every frame."""
    m = new_material("M_Crowd")
    m.set_editor_property("used_with_instanced_static_meshes", True)
    local = mel.create_material_expression(m, unreal.MaterialExpressionLocalPosition, -1400, 0)
    local.set_editor_property("included_offsets", unreal.PositionIncludedOffsets.EXCLUDE_OFFSETS)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1400, 150)
    coat = mel.create_material_expression(m, unreal.MaterialExpressionPerInstanceCustomData3Vector, -1400, 300)
    coat.set_editor_property("data_index", 0)
    skin = mel.create_material_expression(m, unreal.MaterialExpressionPerInstanceCustomData3Vector, -1400, 450)
    skin.set_editor_property("data_index", 3)
    own = mel.create_material_expression(m, unreal.MaterialExpressionPerInstanceCustomData, -1400, 600)
    own.set_editor_property("data_index", 6)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1400, 750)
    skater = parameter(m, unreal.MaterialExpressionVectorParameter, "Skater", unreal.LinearColor(0, 0, 0, 0), -1700, 900)
    seen = mel.create_material_expression(m, unreal.MaterialExpressionTransformPosition, -1400, 900)
    seen.set_editor_property("transform_source_type", unreal.MaterialPositionTransformSource.TRANSFORMPOSSOURCE_WORLD)
    seen.set_editor_property("transform_type", unreal.MaterialPositionTransformSource.TRANSFORMPOSSOURCE_INSTANCE)
    mel.connect_material_expressions(skater, "", seen, "")
    cheer = parameter(m, unreal.MaterialExpressionScalarParameter, "Cheer", 0.0, -1400, 1050)
    move = custom_node(m, "CrowdMove", CROWD_MOVE, [("LP", local), ("UV", uv), ("Own", own), ("T", time), ("Skater", seen), ("Cheer", cheer)], -900, 600)
    offset = mel.create_material_expression(m, unreal.MaterialExpressionTransform, -500, 600)
    offset.set_editor_property("transform_source_type", unreal.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_INSTANCE)
    offset.set_editor_property("transform_type", unreal.MaterialVectorCoordTransform.TRANSFORM_WORLD)
    mel.connect_material_expressions(move, "", offset, "")
    mel.connect_material_property(offset, "", unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    colour = custom_node(m, "CrowdColour", CROWD_COLOUR, [("LP", local), ("UV", uv), ("Coat", coat), ("Skin", skin), ("Own", own)], -900, 100)
    carried = mel.create_material_expression(m, unreal.MaterialExpressionVertexInterpolator, -500, 100)
    mel.connect_material_expressions(colour, "", carried, "")
    mel.connect_material_property(carried, "", unreal.MaterialProperty.MP_BASE_COLOR)
    rough = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -500, 300)
    rough.set_editor_property("r", .82)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -500, 400)
    spec.set_editor_property("r", .25)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


# games/ice-run-godot/shaders/eye.gdshader: the eye's image is one iris filling the frame, sclera at
# its edge. The gaze slides it across the dome; past the image the eye carries on in the sclera's
# colour. The CC0 image labelled brown is red-orange: its detail stays, its hue becomes iris_hue.
EYE_AT = "return clamp(UV + Gaze.xy, .01, .99);"
EYE_COLOUR = """
float r = length(UV + Gaze.xy - .5);
float overIris = 1. - smoothstep(.42 - .02, .42 + .02, r);
float3 white = lerp(C * 1.3, float3(.5, .49, .47), smoothstep(.44, .49, r));
return lerp(white, dot(C, float3(.3, .59, .11)) * float3(2.6, 1.45, .8), overIris);
"""
EYE_GLOSS = """
float r = length(UV + Gaze.xy - .5);
float overIris = 1. - smoothstep(.42 - .02, .42 + .02, r);
return float2(lerp(.42, .12, overIris), lerp(.3, .4, overIris));
"""


def eye_material():
    """The athlete's eyes (Source/IceRun/IceSkater's face): the game sets Iris (the model's own image) and Gaze."""
    m = new_material("M_Eye")
    m.set_editor_property("used_with_skeletal_mesh", True)
    m.set_editor_property("used_with_morph_targets", True)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1200, 0)
    gaze = parameter(m, unreal.MaterialExpressionVectorParameter, "Gaze", unreal.LinearColor(0, 0, 0, 0), -1200, 150)
    at = custom_node(m, "EyeAt", EYE_AT, [("UV", uv), ("Gaze", gaze)], -900, 0)
    at.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT2)
    iris = mel.create_material_expression(m, unreal.MaterialExpressionTextureSampleParameter2D, -600, 0)
    iris.set_editor_property("parameter_name", "Iris")
    iris.set_editor_property("texture", unreal.load_asset("/Engine/EngineResources/DefaultTexture"))
    mel.connect_material_expressions(at, "", iris, "UVs")
    colour = custom_node(m, "EyeColour", EYE_COLOUR, [("UV", uv), ("Gaze", gaze), ("C", iris)], -300, 0)
    mel.connect_material_property(colour, "", unreal.MaterialProperty.MP_BASE_COLOR)
    gloss = custom_node(m, "EyeGloss", EYE_GLOSS, [("UV", uv), ("Gaze", gaze)], -300, 300)
    gloss.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT2)
    rough = mel.create_material_expression(m, unreal.MaterialExpressionComponentMask, 0, 250)
    rough.set_editor_property("r", True)
    mel.connect_material_expressions(gloss, "", rough, "")
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionComponentMask, 0, 350)
    spec.set_editor_property("g", True)
    mel.connect_material_expressions(gloss, "", spec, "")
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


BREATH_OPACITY = """
float r = saturate(length(UV - float2(.5, .5)) * 2.);
float radial = r < .45 ? lerp(1., .45, r / .45) : lerp(.45, 0., (r - .45) / .55);
return radial * Fade * .12;
"""


def breath_material():
    """skater.gd (#180): soft radial breath puff, unlit, camera-facing instanced quad.
    Custom data 0 carries each puff's lifetime alpha ramp (0 -> 1 at 25% -> 0 at end)."""
    m = new_material("M_Breath")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    m.set_editor_property("two_sided", True)
    m.set_editor_property("used_with_instanced_static_meshes", True)
    color = parameter(m, unreal.MaterialExpressionVectorParameter, "Color", unreal.LinearColor(.88, .94, 1.0, 1.0), -900, 0)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -900, 200)
    fade = mel.create_material_expression(m, unreal.MaterialExpressionPerInstanceCustomData, -900, 350)
    fade.set_editor_property("data_index", 0)
    opacity = custom_node(m, "BreathOpacity", BREATH_OPACITY, [("UV", uv), ("Fade", fade)], -500, 250)
    opacity.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    mel.connect_material_property(color, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(opacity, "", unreal.MaterialProperty.MP_OPACITY)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


CONTACT_SHADOW_OPACITY = """
float2 delta = (UV - float2(.5, .5)) * float2(2.0, 2.6);
float d = length(delta);
float core = (1. - smoothstep(0., .42, d)) * .46;
float penumbra = (1. - smoothstep(.15, .85, d)) * .28;
return clamp(core + penumbra, 0., .68) * Opacity;
"""


def contact_shadow_material():
    """contact.gdshader: dual-lobe cool ice-blue contact shadow under the skater's boots."""
    m = new_material("M_ContactShadow")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    m.set_editor_property("two_sided", True)
    color = parameter(m, unreal.MaterialExpressionVectorParameter, "Color", unreal.LinearColor(.05, .14, .23, 1.0), -900, 0)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -900, 200)
    opacity_scale = parameter(m, unreal.MaterialExpressionScalarParameter, "Opacity", 1.0, -900, 350)
    opacity = custom_node(m, "ContactShadowOpacity", CONTACT_SHADOW_OPACITY, [("UV", uv), ("Opacity", opacity_scale)], -500, 250)
    opacity.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    mel.connect_material_property(color, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(opacity, "", unreal.MaterialProperty.MP_OPACITY)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


# ice.gdshader's indoor sheet (agy's reference realism pass): a cooler translucent slab, hairline
# blade scratches at three scales, the follow-spot pool, the LED boards' bounce and pin-point frost
# glints. Worked in metres from the sheet centre (WP.xy * .01), as ICE_NATURAL. Not ported: the live
# mirror (Lumen reflects instead) and the skate-wear map (the Unreal sheet has none yet), so the
# terms they feed count as zero, and the scratch normal (M_Ice takes no normal).
ICE_COMMON = """
struct FSheet
{
    float hash(float2 q) { return frac(sin(dot(q, float2(127.1, 311.7))) * 43758.5453); }
    float noise(float2 q)
    {
        float2 i = floor(q), f = frac(q);
        f = f * f * (3. - 2. * f);
        return lerp(lerp(hash(i), hash(i + float2(1, 0)), f.x), lerp(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
    }
    float fresnel(float3 n, float3 v)
    {
        float ndv = saturate(abs(dot(normalize(n), normalize(v))));
        return .018 + (1. - .018) * pow(1. - ndv, 5.);
    }
    float spot(float2 p, float2 at, float radius, float strength)
    {
        float d = length(p - at);
        float core = exp(-pow(d / max(radius, 1.), 2.));
        float halo = exp(-pow(d / max(radius * 2.15, 1.), 2.));
        return (core * .90 + halo * .32) * strength;
    }
    float3 to_linear(float3 c) { return lerp(c / 12.92, pow((max(c, 0.) + .055) / 1.055, 2.4), step(.04045, c)); }
};
FSheet s;
float2 p = WP.xy * .01;
float pixel = max(fwidth(p.x) + fwidth(p.y), .002);
"""

ICE_TRACINGS = ICE_COMMON + """
float worn = s.noise(p * .55 + 11.) * .6 + s.noise(p * 2.3) * .4;
float scuff = smoothstep(.40, .84, worn);
float center_zone = smoothstep(27., 5.5, length(p));
float arc_break = smoothstep(.12, .82, s.noise(p * 1.45 + 3.7) * .65 + s.noise(p * 4.8 + 11.2) * .35);
// (1) warm-up arcs: three per 7 m cell, 2.1-8 m radius, hairlines broken along their length.
float traced = 0.;
float traced_grad = 0.;
float2 cell = floor(p / 7.);
for (int i = -1; i <= 1; ++i)
for (int j = -1; j <= 1; ++j)
for (int k = 0; k < 3; ++k)
{
    float2 c = cell + float2(float(i), float(j)) + float(k) * 31.7;
    float2 d = p - (cell + float2(float(i), float(j)) + float2(s.hash(c), s.hash(c + 4.3))) * 7.;
    float r_arc = 2.1 + s.hash(c + 9.1) * 5.9;
    float d_len = length(d);
    float ring = abs(d_len - r_arc);
    float span = .85 + s.hash(c + 2.7) * 2.4;
    float raw = atan2(d.y, d.x) - s.hash(c + 6.5) * 6.2832;
    float along = raw - 6.2832 * floor(raw / 6.2832);
    float on = smoothstep(0., .38, along) * (1. - smoothstep(span - .45, span, along)) * (.28 + .72 * s.hash(c + 1.9));
    float stroke = (1. - smoothstep(.0022, .0072 + pixel * .36, ring)) * on * min(1., .032 / pixel);
    traced = max(traced, stroke * (.48 + .52 * arc_break));
    // Which side of the arc: the bevel of ice.gdshader's NORMAL_MAP (-1 inside, +1 outside).
    traced_grad += (step(r_arc, d_len) * 2. - 1.) * stroke;
}
// (2) denser turns and spin-entry wisps (3.1 m cells), stronger near centre ice.
float mid_arcs = 0.;
float2 mcell = floor(p / 3.1);
for (int mi = -1; mi <= 1; ++mi)
for (int mj = -1; mj <= 1; ++mj)
for (int mk = 0; mk < 2; ++mk)
{
    float2 mc = mcell + float2(float(mi), float(mj)) + float(mk) * 19.3 + 7.7;
    float2 md = p - (mcell + float2(float(mi), float(mj)) + float2(s.hash(mc), s.hash(mc + 3.1))) * 3.1;
    float mring = abs(length(md) - (.72 + s.hash(mc + 8.2) * 2.6));
    float mspan = .75 + s.hash(mc + 5.4) * 2.4;
    float mraw = atan2(md.y, md.x) - s.hash(mc + 11.9) * 6.2832;
    float malong = mraw - 6.2832 * floor(mraw / 6.2832);
    float mon = smoothstep(0., .30, malong) * (1. - smoothstep(mspan - .38, mspan, malong)) * (.22 + .78 * s.hash(mc + 2.3));
    float ms = (1. - smoothstep(.0018, .0060 + pixel * .30, mring)) * mon * min(1., .026 / pixel);
    mid_arcs = max(mid_arcs, ms * (.40 + .60 * arc_break));
}
mid_arcs *= .42 + .58 * center_zone;
// (3) faint crossing micro-scuffs.
float rot_a = p.x * .866 - p.y * .5;
float rot_b = p.x * .5 + p.y * .866;
float micro_lines = max(smoothstep(.88, .98, s.noise(float2(rot_a * 14., p.y * 1.2))), smoothstep(.89, .98, s.noise(float2(rot_b * 16., p.x * 1.4 + 5.3))))
    * min(1., .045 / pixel) * (.24 + .36 * scuff + .32 * center_zone);
Grad = traced_grad;
MidArcs = mid_arcs;
return saturate(traced * .88 + mid_arcs * .44 + micro_lines * .26) * TracingStrength;
"""

ICE_GLANCE = """
float ndv = saturate(abs(dot(normalize(N), normalize(V))));
float fresnel = .018 + (1. - .018) * pow(1. - ndv, 5.);
return smoothstep(.08, .44, fresnel) * .56 * (1. - Traced * .42);
"""

# The slab: ice.gdshader no longer brightens the sheet by (1.2, 1.3, 1.36) nor lifts it by
# (1.08, 1.0, .97); its tone is sheet_tint (a source_color, so linearised) over (.72, .79, .86).
ICE_ALBEDO = ICE_COMMON + """
float3 tint = s.to_linear(SheetTint.rgb) / float3(.72, .79, .86);
float3 base = Base / float3(1.2, 1.3, 1.36) * tint;
float spot_lit = s.spot(p, SpotPoolPos.xy, SpotPoolRadius, SpotPoolStrength);
float3 frost_white = lerp(float3(.88, .93, .98), float3(1., 1., 1.), saturate(.35 + spot_lit * .65));
base = lerp(base, frost_white, Traced * .44);
float3 clean = min(base, float3(.96, .96, .96)) * .92;
return clean * (1. - Glance);
"""

# Glow in ice.gdshader's units, times Nits so it reads under the hall's fixed exposure (as SkyGlow).
ICE_SURROUND = ICE_COMMON + """
float fresnel = s.fresnel(N, V);
float3 surround = lerp(SurroundTint, float3(.05, .08, .16), OutdoorMode) * Glance;
float2 q = abs(p) - 19.;
float rink_sdf = length(max(q, float2(0., 0.))) + min(max(q.x, q.y), 0.);
float dist_boards = max(0., 9. - rink_sdf);
float led_az = atan2(p.x, p.y) / 6.2831853 + .5;
float led_wave = .58 + .42 * smoothstep(.42, .08, abs(frac(led_az * 14. - Time * .05) - .5));
float3 led_mix = lerp(BoardLedColor.rgb, BoardLedAlt.rgb, smoothstep(.15, .85, .5 + .5 * sin(led_az * 12.566 + Time * .18)));
float3 board_bounce = led_mix * led_wave * exp(-dist_boards * .092) * (.18 + .82 * fresnel) * BoardLedStrength * .46 * (1. - Traced * .22);
float spot_lit = s.spot(p, SpotPoolPos.xy, SpotPoolRadius, SpotPoolStrength);
float glint_fade = 1. - smoothstep(.0035, .018, pixel);
float2 g_uv = p * 135.;
float2 g_cell = floor(g_uv);
float g_h = s.hash(g_cell + floor(normalize(V).xy * 8.) * .17);
float2 g_ctr = float2(s.hash(g_cell + 3.7), s.hash(g_cell + 9.2)) * .68 + .16;
float g_dot = 1. - smoothstep(.02, .13, length(frac(g_uv) - g_ctr));
float micro = g_dot * step(.935, g_h) * glint_fade * (fresnel * .36 * (1. - OutdoorMode) + spot_lit * .48);
float frost_sparkle = g_dot * step(.84, g_h) * glint_fade * Traced * .18 * (.30 + spot_lit * .75);
float3 spot_glow = SpotPoolColor.rgb * spot_lit * (.26 + .58 * Traced + .22 * frost_sparkle);
return surround + (board_bounce + spot_glow + micro * .78) * Nits;
"""

# ice.gdshader's NORMAL_MAP and NORMAL_MAP_DEPTH (lines 272-273), term for term: the bevel across
# each warm-up arc (Grad, the 7 m arcs' side), the 3.1 m wisps (MidArcs), fine noise and the 270/m
# frost grain, deepened by the scratches (Traced is the fine_scratches mix). Godot keeps it on outdoor
# rinks too; Unreal has no skate-wear map, so wear is 0. Godot encodes .5-centred and mixes by depth,
# so the tangent offset is 2 x offset x depth.
ICE_NORMAL = ICE_COMMON + """
float grain = s.hash(floor(p * 270.));
float2 offs = float2((s.noise(p * 24.) - .5) * .024 + clamp(Grad, -1., 1.) * .045 * TracingStrength,
                     (grain - .5) * .020 + MidArcs * .032 * TracingStrength);
float depth = .18 + Traced * .14;
return normalize(float3(offs * 2. * depth, 1.));
"""

GLASS_SURFACE = """
float3 n = normalize(N);
float3 v = normalize(V);
float ndv = saturate(abs(dot(n, v)));
float fresnel = .04 + .96 * pow(1. - ndv, 4.2);
float top_bevel = smoothstep(.045, .005, UV.y);
float glint = pow(max(dot(reflect(-v, n), float3(0., 0., 1.)), 0.), 24.) * Sheen;
return lerp(Tint, float3(.92, .97, 1.), saturate(fresnel + top_bevel * .6));
"""

GLASS_EMIT_ALPHA = """
float3 n = normalize(N);
float3 v = normalize(V);
float ndv = saturate(abs(dot(n, v)));
float fresnel = .04 + .96 * pow(1. - ndv, 4.2);
float top_bevel = smoothstep(.045, .005, UV.y);
float glint = pow(max(dot(reflect(-v, n), float3(0., 0., 1.)), 0.), 24.) * Sheen;
float emit = glint * .35 + top_bevel * .26 * Sheen;
float alpha = clamp(.042 + fresnel * .24 + top_bevel * .22 + glint * .08, .04, .42);
return float2(emit, alpha);
"""
GLASS_EMIT = GLASS_EMIT_ALPHA.replace("return float2(emit, alpha);", "return emit;")
GLASS_ALPHA = GLASS_EMIT_ALPHA.replace("return float2(emit, alpha);", "return alpha;")

RIBBON_LED_COMMON = """
float speed = .12 + Hype * .30 + Celebrate * .44;
float u_raw = WorldMapping > .5 ? atan2(WP.x, WP.y) / 6.2831853 + .5 : UV.x;
float u = u_raw * (WorldMapping > .5 ? 12. : 18.) - Time * speed * 1.4;
float chev = abs(frac(u + abs(UV.y - .5) * 1.15) - .5);
float stripe = smoothstep(.24, .05, chev);
float inner_echo = smoothstep(.10, .02, abs(frac(u * 1.5 + .30) - .5)) * .42;
float diamond = smoothstep(.32, .07, abs(frac(u * .5) - .5) + abs(UV.y - .5) * .85) * .42;
float wave = .5 + .5 * sin(u_raw * 25.1327 - Time * 8.5);
float gold_mix = saturate(Celebrate * (.65 + .35 * wave) + Hype * .34);
float3 motif = lerp(AccentColor.rgb, SecondaryColor.rgb, smoothstep(.15, .85, .5 + .5 * sin(u_raw * 12.566 + Time * .28)));
float3 band = lerp(motif, GoldColor.rgb, gold_mix);
float2 px = frac(float2(u_raw * LedCols, UV.y * 16.));
float diode = smoothstep(.08, .22, px.x) * smoothstep(.92, .78, px.x)
    * smoothstep(.10, .26, px.y) * smoothstep(.90, .74, px.y);
float edge_trim = smoothstep(.12, .02, UV.y) + smoothstep(.88, .98, UV.y);
float bezel = WorldMapping > .5 ? (1. - smoothstep(.04, .075, UV.y)) + smoothstep(.925, .96, UV.y) : 0.;
float3 lit = lerp(BaseColor.rgb, band, saturate(stripe * .85 + inner_echo + diamond + edge_trim * .36));
lit = lerp(lit, BaseColor.rgb * .32, saturate(bezel));
"""

RIBBON_LED_COLOR = RIBBON_LED_COMMON + """
return lit * (.28 + .72 * diode);
"""

# Glow in ribbon_led.gdshader's units, times Nits so it reads under the hall's fixed exposure.
RIBBON_LED_EMISSIVE = RIBBON_LED_COMMON + """
float power = (.76 + Hype * .52 + Celebrate * .90) * Brightness;
return lit * (.38 + .62 * diode) * power * 1.48 * Nits;
"""

JUMBOTRON_COLOR = """
float radial = 1. - saturate(length((UV - float2(.5, .5)) * float2(1.15, 1.4)));
float header = smoothstep(.17, .14, UV.y) * smoothstep(.02, .05, UV.y);
float footer = smoothstep(.83, .86, UV.y) * smoothstep(.98, .95, UV.y);
float border_x = smoothstep(.035, .008, UV.x) + smoothstep(.965, .992, UV.x);
float border_y = smoothstep(.045, .012, UV.y) + smoothstep(.955, .988, UV.y);
float frame_glow = saturate(border_x + border_y);
float sweep = .5 + .5 * sin(UV.x * 12.566 - Time * (2.6 + Hype * 3.5));
float scan = .92 + .08 * sin(UV.y * 140. + Time * 4.);
float2 px = frac(float2(UV.x * 180., UV.y * 84.));
float diode = smoothstep(.08, .24, px.x) * smoothstep(.92, .76, px.x)
    * smoothstep(.08, .24, px.y) * smoothstep(.92, .76, px.y);
float3 accent = lerp(PanelGlow, GoldTint, saturate(Celebrate * .85 + Hype * .32));
float3 col = lerp(PanelDark, PanelGlow * .42, radial * .75);
col = lerp(col, accent, saturate((header + footer) * (.45 + .35 * sweep) + frame_glow * (.55 + Celebrate * .45)));
float mask = (.45 + .55 * diode) * scan;
return col * mask;
"""

VOLUMETRIC_BEAM = """
float edge = pow(saturate(abs(dot(normalize(N), normalize(V)))), 2.35);
float top_fade = smoothstep(0., .14, UV.y);
float bottom_fade = smoothstep(1., .12, UV.y);
float mote_a = .5 + .5 * sin(UV.y * 18. - Time * .75 + UV.x * 12.566);
float mote_b = .5 + .5 * sin(UV.y * 31. + Time * .45 - UV.x * 18.85);
float haze = .78 + .22 * (mote_a * mote_b) * Shimmer;
float alpha = edge * top_fade * bottom_fade * Intensity * haze;
// volumetric_beam.gdshader is blend_add, which weights its albedo by its alpha; here that product, times Nits.
return BeamColor * alpha * 1.12 * clamp(alpha, 0., .50) * Nits;
"""

# trace.gdshader's clean cut (no skid: the Unreal groove carries no cut data), the default load .65:
# a cool incised hollow flanked by bright crystalline frost lips. WP is in cm, so 240/m is 2.4.
TRACE_ALBEDO = """
float across = abs(UV.x - .5) * 2.;
float grain = frac(sin(dot(floor(WP.xy * 2.4), float2(127.1, 311.7))) * 43758.5453);
float ridge = smoothstep(.22, .56, across) * (1. - smoothstep(.56, .95, across));
float3 groove_col = float3(.14, .26, .40);
float3 frost_col = float3(.93, .97, 1.);
return lerp(groove_col, frost_col, ridge * (.70 + grain * .24));
"""

TRACE_ALPHA_GLINT = """
float across = abs(UV.x - .5) * 2.;
float edge_fade = 1. - smoothstep(.66, 1., across);
float grain = frac(sin(dot(floor(WP.xy * 2.4), float2(127.1, 311.7))) * 43758.5453);
float fine_chip = pow(frac(sin(dot(floor(WP.xy * 3.9 + float2(7.3, 3.1)), float2(127.1, 311.7))) * 43758.5453), 10.);
float groove = 1. - smoothstep(0., .42, across);
float ridge = smoothstep(.22, .56, across) * (1. - smoothstep(.56, .95, across));
float glint = (pow(grain, 14.) + fine_chip * .65) * ridge * .24;
float alpha = edge_fade * (.46 + .24 * .65) * (groove * .90 + ridge * .88);
return float2(alpha, glint);
"""
TRACE_ALPHA = TRACE_ALPHA_GLINT.replace("return float2(alpha, glint);", "return alpha;")
TRACE_GLINT = TRACE_ALPHA_GLINT.replace("return float2(alpha, glint);", "return glint;")


def glass_material():
    """glass.gdshader: tempered competition acrylic rink glass above the boards."""
    m = new_material("M_Glass")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    m.set_editor_property("two_sided", True)
    tint = parameter(m, unreal.MaterialExpressionVectorParameter, "Tint", unreal.LinearColor(.78, .90, .96, 1.0), -1200, 0)
    sheen = parameter(m, unreal.MaterialExpressionScalarParameter, "Sheen", 1.0, -1200, 180)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1200, 320)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -1200, 480)
    view = mel.create_material_expression(m, unreal.MaterialExpressionCameraVectorWS, -1200, 640)

    albedo = custom_node(m, "GlassAlbedo", GLASS_SURFACE, [("Tint", tint), ("Sheen", sheen), ("UV", uv), ("N", normal), ("V", view)], -700, 0)
    emit_scale = scalar_custom_node(m, "GlassEmit", GLASS_EMIT, [("Sheen", sheen), ("UV", uv), ("N", normal), ("V", view)], -700, 360)
    alpha = scalar_custom_node(m, "GlassAlpha", GLASS_ALPHA, [("Sheen", sheen), ("UV", uv), ("N", normal), ("V", view)], -700, 560)
    emit_tint = mel.create_material_expression(m, unreal.MaterialExpressionConstant3Vector, -400, 120)
    emit_tint.set_editor_property("constant", unreal.LinearColor(.76, .88, .98, 1.0))
    emissive = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -200, 180)
    mel.connect_material_expressions(emit_tint, "", emissive, "A")
    mel.connect_material_expressions(emit_scale, "", emissive, "B")
    rough = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -200, 520)
    rough.set_editor_property("r", .05)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -200, 620)
    spec.set_editor_property("r", .62)

    mel.connect_material_property(albedo, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(emissive, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(alpha, "", unreal.MaterialProperty.MP_OPACITY)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def ribbon_led_material():
    """ribbon_led.gdshader: 360-degree animated perimeter LED ribbon board."""
    m = new_material("M_RibbonLED")
    hype = parameter(m, unreal.MaterialExpressionScalarParameter, "Hype", 0.0, -1300, 0)
    celebrate = parameter(m, unreal.MaterialExpressionScalarParameter, "Celebrate", 0.0, -1300, 140)
    brightness = parameter(m, unreal.MaterialExpressionScalarParameter, "Brightness", 1.0, -1300, 280)
    base_color = parameter(m, unreal.MaterialExpressionVectorParameter, "BaseColor", unreal.LinearColor(.06, .16, .28, 1.0), -1300, 420)
    accent = parameter(m, unreal.MaterialExpressionVectorParameter, "AccentColor", unreal.LinearColor(.32, .72, .96, 1.0), -1300, 600)
    gold = parameter(m, unreal.MaterialExpressionVectorParameter, "GoldColor", unreal.LinearColor(1.0, .82, .42, 1.0), -1300, 780)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1300, 960)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1300, 1100)
    # The rinkside dasher boards (arena.gd board_leds) map round the sheet in world space: WorldMapping 1.
    secondary = parameter(m, unreal.MaterialExpressionVectorParameter, "SecondaryColor", unreal.LinearColor(.20, .34, .88, 1.0), -1600, 0)
    world_mapping = parameter(m, unreal.MaterialExpressionScalarParameter, "WorldMapping", 0.0, -1600, 180)
    led_cols = parameter(m, unreal.MaterialExpressionScalarParameter, "LedCols", 420.0, -1600, 280)
    nits = parameter(m, unreal.MaterialExpressionScalarParameter, "Nits", 600.0, -1600, 380)
    wp = mel.create_material_expression(m, unreal.MaterialExpressionWorldPosition, -1600, 480)
    pins = [("UV", uv), ("Time", time), ("Hype", hype), ("Celebrate", celebrate), ("BaseColor", base_color), ("AccentColor", accent),
            ("SecondaryColor", secondary), ("GoldColor", gold), ("WorldMapping", world_mapping), ("LedCols", led_cols), ("WP", wp)]

    col = custom_node(m, "RibbonColor", RIBBON_LED_COLOR, pins, -700, 150)
    emit = custom_node(m, "RibbonEmissive", RIBBON_LED_EMISSIVE, pins + [("Brightness", brightness), ("Nits", nits)], -700, 600)
    rough = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -300, 350)
    rough.set_editor_property("r", .22)
    metal = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -300, 450)
    metal.set_editor_property("r", .12)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -300, 550)
    spec.set_editor_property("r", .55)

    mel.connect_material_property(col, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(emit, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def jumbotron_material():
    """jumbotron.gdshader: center-hung 4-sided broadcast Jumbotron LED backing."""
    m = new_material("M_Jumbotron")
    hype = parameter(m, unreal.MaterialExpressionScalarParameter, "Hype", 0.0, -1300, 0)
    celebrate = parameter(m, unreal.MaterialExpressionScalarParameter, "Celebrate", 0.0, -1300, 140)
    brightness = parameter(m, unreal.MaterialExpressionScalarParameter, "Brightness", 1.0, -1300, 280)
    panel_dark = parameter(m, unreal.MaterialExpressionVectorParameter, "PanelDark", unreal.LinearColor(.035, .075, .13, 1.0), -1300, 420)
    panel_glow = parameter(m, unreal.MaterialExpressionVectorParameter, "PanelGlow", unreal.LinearColor(.18, .48, .78, 1.0), -1300, 600)
    gold_tint = parameter(m, unreal.MaterialExpressionVectorParameter, "GoldTint", unreal.LinearColor(.98, .78, .38, 1.0), -1300, 780)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1300, 960)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1300, 1100)

    col = custom_node(m, "JumbotronColor", JUMBOTRON_COLOR, [
        ("UV", uv), ("Time", time), ("Hype", hype), ("Celebrate", celebrate),
        ("PanelDark", panel_dark), ("PanelGlow", panel_glow), ("GoldTint", gold_tint)
    ], -750, 180)
    energy = custom_node(m, "JumbotronEnergy", "return (.65 + Hype * .45 + Celebrate * .85) * Brightness;", [
        ("Hype", hype), ("Celebrate", celebrate), ("Brightness", brightness)
    ], -750, 560)
    energy.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    emit = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -350, 350)
    mel.connect_material_expressions(col, "", emit, "A")
    mel.connect_material_expressions(energy, "", emit, "B")
    rough = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -350, 520)
    rough.set_editor_property("r", .14)
    metal = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -350, 620)
    metal.set_editor_property("r", .08)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -350, 720)
    spec.set_editor_property("r", .65)

    mel.connect_material_property(col, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(emit, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def volumetric_beam_material():
    """volumetric_beam.gdshader: additive unshaded arena spotlight shaft with drifting ice haze."""
    m = new_material("M_VolumetricBeam")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_ADDITIVE)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    m.set_editor_property("two_sided", True)
    beam_color = parameter(m, unreal.MaterialExpressionVectorParameter, "BeamColor", unreal.LinearColor(.86, .93, 1.0, 1.0), -1100, 0)
    intensity = parameter(m, unreal.MaterialExpressionScalarParameter, "Intensity", .16, -1100, 180)
    shimmer = parameter(m, unreal.MaterialExpressionScalarParameter, "Shimmer", 1.0, -1100, 300)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1100, 440)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -1100, 580)
    view = mel.create_material_expression(m, unreal.MaterialExpressionCameraVectorWS, -1100, 720)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1100, 860)
    nits = parameter(m, unreal.MaterialExpressionScalarParameter, "Nits", 600.0, -1100, 1000)

    beam = custom_node(m, "VolumetricBeam", VOLUMETRIC_BEAM, [
        ("BeamColor", beam_color), ("Intensity", intensity), ("Shimmer", shimmer),
        ("UV", uv), ("N", normal), ("V", view), ("Time", time), ("Nits", nits)
    ], -550, 260)
    mel.connect_material_property(beam, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def trace_material():
    """trace.gdshader: incised dark blade groove flanked by bright frosted snow-shaving lips."""
    m = new_material("M_Trace")
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    m.set_editor_property("two_sided", False)
    uv = mel.create_material_expression(m, unreal.MaterialExpressionTextureCoordinate, -1100, 0)
    wp = mel.create_material_expression(m, unreal.MaterialExpressionWorldPosition, -1100, 180)

    albedo = custom_node(m, "TraceAlbedo", TRACE_ALBEDO, [("UV", uv), ("WP", wp)], -650, 0)
    alpha = scalar_custom_node(m, "TraceAlpha", TRACE_ALPHA, [("UV", uv), ("WP", wp)], -650, 260)
    glint_scale = scalar_custom_node(m, "TraceGlint", TRACE_GLINT, [("UV", uv), ("WP", wp)], -650, 420)
    glint_tint = mel.create_material_expression(m, unreal.MaterialExpressionConstant3Vector, -350, 480)
    glint_tint.set_editor_property("constant", unreal.LinearColor(.86, .94, 1.0, 1.0))
    emissive = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -150, 380)
    mel.connect_material_expressions(glint_tint, "", emissive, "A")
    mel.connect_material_expressions(glint_scale, "", emissive, "B")
    rough = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -150, 520)
    rough.set_editor_property("r", .56)
    spec = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -150, 620)
    spec.set_editor_property("r", .38)

    mel.connect_material_property(albedo, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(alpha, "", unreal.MaterialProperty.MP_OPACITY)
    mel.connect_material_property(emissive, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def ice_material():
    """Ice (#179 parity with ice.gdshader): whiter neutral sheet, warm-up blade arc tracings
    (two arcs per 7 m cell, 2.5-8 m radius), glancing reflection of the dark stands or night
    sky, and broad resurfacing patches + fine grain varying roughness and tone."""
    m = new_material("M_Ice")
    color = parameter(m, unreal.MaterialExpressionVectorParameter, "Color", unreal.LinearColor(.86, .92, .96, 1), -1200, 0)
    rough = parameter(m, unreal.MaterialExpressionScalarParameter, "Roughness", .06, -1200, 300)
    parameter(m, unreal.MaterialExpressionScalarParameter, "Metallic", 0.0, -1200, 400)
    parameter(m, unreal.MaterialExpressionScalarParameter, "Emissive", 0.0, -1200, 500)
    tracing_strength = parameter(m, unreal.MaterialExpressionScalarParameter, "TracingStrength", 1.0, -1200, 1100)
    outdoor_mode = parameter(m, unreal.MaterialExpressionScalarParameter, "OutdoorMode", 0.0, -1200, 1250)
    surround_tint = parameter(m, unreal.MaterialExpressionVectorParameter, "SurroundTint", unreal.LinearColor(.09, .13, .19, 1.0), -1200, 1400)

    wp = mel.create_material_expression(m, unreal.MaterialExpressionWorldPosition, -1200, 950)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -1200, 1600)
    view = mel.create_material_expression(m, unreal.MaterialExpressionCameraVectorWS, -1200, 1750)

    patches = mel.create_material_expression(m, unreal.MaterialExpressionNoise, -1200, 600)
    patches.set_editor_property("scale", .0016)
    patches.set_editor_property("quality", 2)
    patches.set_editor_property("levels", 4)
    patches.set_editor_property("output_min", 0.0)
    patches.set_editor_property("output_max", 1.0)
    grain = mel.create_material_expression(m, unreal.MaterialExpressionNoise, -1200, 780)
    grain.set_editor_property("scale", .09)
    grain.set_editor_property("levels", 2)
    grain.set_editor_property("output_min", 0.0)
    grain.set_editor_property("output_max", 1.0)

    # Tone: a touch darker where the patches are thin.
    tone = mel.create_material_expression(m, unreal.MaterialExpressionLinearInterpolate, -800, 100)
    tone.set_editor_property("const_a", .9)
    tone.set_editor_property("const_b", 1.0)
    mel.connect_material_expressions(patches, "", tone, "Alpha")
    tinted = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -600, 0)
    mel.connect_material_expressions(color, "", tinted, "A")
    mel.connect_material_expressions(tone, "", tinted, "B")

    # The slab, the LED boards' bounce and the follow-spot pool (ice.gdshader sheet_tint, board_led_*,
    # spot_pool_*). IceRink.cpp sets them per venue and moves the pool with the skater.
    sheet_tint = parameter(m, unreal.MaterialExpressionVectorParameter, "SheetTint", unreal.LinearColor(.72, .79, .86, 1.0), -1600, 0)
    led_strength = parameter(m, unreal.MaterialExpressionScalarParameter, "BoardLedStrength", 0.0, -1600, 150)
    led_color = parameter(m, unreal.MaterialExpressionVectorParameter, "BoardLedColor", unreal.LinearColor(.16, .56, .98, 1.0), -1600, 250)
    led_alt = parameter(m, unreal.MaterialExpressionVectorParameter, "BoardLedAlt", unreal.LinearColor(.28, .32, .92, 1.0), -1600, 400)
    pool_strength = parameter(m, unreal.MaterialExpressionScalarParameter, "SpotPoolStrength", 0.0, -1600, 550)
    pool_pos = parameter(m, unreal.MaterialExpressionVectorParameter, "SpotPoolPos", unreal.LinearColor(0.0, 0.0, 0.0, 0.0), -1600, 650)
    pool_color = parameter(m, unreal.MaterialExpressionVectorParameter, "SpotPoolColor", unreal.LinearColor(.95, .98, 1.0, 1.0), -1600, 800)
    pool_radius = parameter(m, unreal.MaterialExpressionScalarParameter, "SpotPoolRadius", 5.4, -1600, 950)
    nits = parameter(m, unreal.MaterialExpressionScalarParameter, "Nits", 600.0, -1600, 1050)
    time = mel.create_material_expression(m, unreal.MaterialExpressionTime, -1600, 1150)

    # Hairline blade scratches at three scales and the glancing reflection of the hall/sky (#179).
    traced = custom_node(m, "IceTracings", ICE_TRACINGS, [("WP", wp), ("TracingStrength", tracing_strength)], -800, 1050)
    outputs(traced, [("Grad", unreal.CustomMaterialOutputType.CMOT_FLOAT1), ("MidArcs", unreal.CustomMaterialOutputType.CMOT_FLOAT1)])
    traced.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    glance = custom_node(m, "IceGlance", ICE_GLANCE, [("N", normal), ("V", view), ("Traced", traced)], -550, 1450)
    glance.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    albedo = custom_node(m, "IceAlbedo", ICE_ALBEDO, [
        ("Base", tinted), ("Traced", traced), ("Glance", glance), ("WP", wp), ("SheetTint", sheet_tint),
        ("SpotPoolPos", pool_pos), ("SpotPoolRadius", pool_radius), ("SpotPoolStrength", pool_strength)
    ], -300, 0)
    surround_emissive = custom_node(m, "IceSurround", ICE_SURROUND, [
        ("SurroundTint", surround_tint), ("OutdoorMode", outdoor_mode), ("Glance", glance), ("WP", wp), ("N", normal), ("V", view),
        ("Time", time), ("Traced", traced), ("BoardLedStrength", led_strength), ("BoardLedColor", led_color), ("BoardLedAlt", led_alt),
        ("SpotPoolPos", pool_pos), ("SpotPoolRadius", pool_radius), ("SpotPoolStrength", pool_strength), ("SpotPoolColor", pool_color), ("Nits", nits)
    ], -300, 1300)

    # Roughness: the parameter, raised by patches (+0.14), grain (+0.05), and frosted scratches (+0.30).
    patch_rough = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -800, 600)
    patch_rough.set_editor_property("const_b", .14)
    mel.connect_material_expressions(patches, "", patch_rough, "A")
    grain_rough = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -800, 780)
    grain_rough.set_editor_property("const_b", .05)
    mel.connect_material_expressions(grain, "", grain_rough, "A")
    traced_rough = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -550, 950)
    traced_rough.set_editor_property("const_b", .30)
    mel.connect_material_expressions(traced, "", traced_rough, "A")
    add_a = mel.create_material_expression(m, unreal.MaterialExpressionAdd, -550, 400)
    mel.connect_material_expressions(rough, "", add_a, "A")
    mel.connect_material_expressions(patch_rough, "", add_a, "B")
    add_b = mel.create_material_expression(m, unreal.MaterialExpressionAdd, -400, 450)
    mel.connect_material_expressions(add_a, "", add_b, "A")
    mel.connect_material_expressions(grain_rough, "", add_b, "B")
    add_c = mel.create_material_expression(m, unreal.MaterialExpressionAdd, -250, 500)
    mel.connect_material_expressions(add_b, "", add_c, "A")
    mel.connect_material_expressions(traced_rough, "", add_c, "B")

    # The rink's colour, roughness and glow pass through ICE_NATURAL, which takes over on natural ice
    # (and holds the rink's specular, .23).
    ice_normal = custom_node(m, "IceNormal", ICE_NORMAL, [("WP", wp), ("Traced", traced), ("Grad", traced, "Grad"), ("MidArcs", traced, "MidArcs"), ("TracingStrength", tracing_strength)], -250, 820)
    natural = natural_ice(m, wp, albedo, add_c, surround_emissive, traced)
    mel.connect_material_property(natural, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(natural, "Rough", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(natural, "Spec", unreal.MaterialProperty.MP_SPECULAR)
    mel.connect_material_property(natural, "Emit", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(ice_normal, "", unreal.MaterialProperty.MP_NORMAL)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


# games/ice-run-godot/shaders/ice.gdshader's natural ice (river_mode), as the Glacial Tarn lane
# carries it (~/ew/ew-glacial-tarn): clear black ice over a stony bed river_depth below, up to four
# granite boulders (arena.gd boulder_shape) standing up through it, the tarn's methane columns and
# bubble guide rings, old cracks, spokes split round each stone, and snow past the shovelled sheet.
# Worked in Godot's own frame (x, up, z) in metres, so every number is the shader's: Unreal's
# world (X, Y, Z) cm is Godot's (x, z, y) m (Source/IceRun/IceSimSpace.h). Off the river the
# rink's own colour, roughness and glow pass straight through. Not ported: the live mirror (Lumen
# reflects instead) and the skate-wear map (the Unreal sheet has none yet), so both count as zero.
ICE_NATURAL = """
struct FNatural
{
    float hash(float2 p) { return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }
    float noise(float2 p)
    {
        float2 i = floor(p), f = frac(p);
        f = f * f * (3. - 2. * f);
        return lerp(lerp(hash(i), hash(i + float2(1, 0)), f.x), lerp(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
    }
    float river_centre(float x) { return x > 50. ? .0012 * (x - 50.) * (x - 50.) : (x < -50. ? -.0012 * (x + 50.) * (x + 50.) : 0.); }
    float river_half(float x) { return 42. + 2.5 * sin(x * .031 + 1.3) + 1.5 * sin(x * .083); }
    float bed_y(float2 q, float depth, float tarn)
    {
        float across = tarn > .5 ? length(q * float2(.82, 1.)) / 58. : abs(q.y - river_centre(q.x)) / river_half(q.x);
        float d = depth * clamp(1. - across * across * .9, .12, 1.) * (.8 + .4 * noise(q * .09));
        return -d + (noise(q * .8) - .5) * .07;
    }
    float4 pebbles(float2 q)
    {
        float2 c = floor(q);
        float d1 = 9., d2 = 9.;
        float2 id = c;
        for (int i = -1; i <= 1; ++i)
        for (int j = -1; j <= 1; ++j)
        {
            float2 g = c + float2(float(i), float(j));
            float2 r = g + float2(hash(g), hash(g + 17.3)) * .85 + .075 - q;
            float d = dot(r, r);
            if (d < d1) { d2 = d1; d1 = d; id = g; } else if (d < d2) { d2 = d; }
        }
        return float4(id, sqrt(d1), sqrt(d2) - sqrt(d1));
    }
    float3 stone_tone(float h)
    {
        return h < .25 ? float3(.36, .35, .33) : (h < .45 ? float3(.34, .28, .21) : (h < .62 ? float3(.44, .38, .28) : (h < .82 ? float3(.24, .25, .25) : float3(.52, .50, .46))));
    }
    float4 stones_of(float2 q, float share, float seed)
    {
        float4 c = pebbles(q);
        float size = .27 + .15 * hash(c.xy + seed);
        float here = step(1. - share, hash(c.xy + seed + 5.1));
        float on = (1. - smoothstep(size - .06, size + .015, c.z)) * here;
        float dome = on * sqrt(max(0., 1. - c.z * c.z / (size * size)));
        float shadow = (1. - smoothstep(size, size + .14, c.z)) * (1. - on) * here;
        return float4(on, dome, hash(c.xy + seed + 9.), shadow);
    }
    float3 river_bed(float2 q, float pixel)
    {
        float3 col = float3(.31, .27, .21) * (.82 + .36 * noise(q * 17.)) * (.9 + .2 * hash(floor(q * 60.)));
        float4 a = stones_of(q * 7., .72, 1.7);
        col *= 1. - .25 * a.w;
        col = lerp(col, stone_tone(a.z) * (.42 + .45 * a.y) * (.8 + .3 * noise(q * 40.)), a.x);
        float4 b = stones_of(q * 2.2, .3, 4.4);
        col *= 1. - .4 * b.w;
        col = lerp(col, stone_tone(frac(b.z * 7.3)) * (.4 + .5 * b.y) * (.8 + .3 * noise(q * 25.)), b.x);
        col = lerp(col, float3(.30, .27, .21), smoothstep(.04, .2, pixel));
        float weed = smoothstep(.68, .8, noise(q * .5 + 3.));
        col = lerp(col, float3(.12, .15, .08) * (.7 + .6 * noise(q * 12.)), weed * .45);
        return col * .85;
    }
};
FNatural F;
Emit = RinkEmit;
Rough = RinkRough;
Spec = .23;
if (RiverMode < .5) return RinkAlbedo;
float3 world = float3(WP.x, WP.z, WP.y) * .01;
float3 cam = float3(Cam.x, Cam.z, Cam.y) * .01;
float2 p = world.xz;
float2 sq = abs(p) - 19.;
float rink_sdf = length(max(sq, 0.)) + min(max(sq.x, sq.y), 0.);
float pixel = max(fwidth(p.x) + fwidth(p.y), 1e-4);
float3 to_eye = normalize(cam - world);
float fresnel = .018 + .982 * pow(1. - saturate(to_eye.y), 5.);
float worn = F.noise(p * .55 + 11.) * .6 + F.noise(p * 2.3) * .4;
float scuff = smoothstep(.45, .85, worn);
// Through the ice and the water under it, refracted (n 1.31).
float3 down = refract(-to_eye, float3(0., 1., 0.), 1. / 1.31);
float dy = max(-down.y, .3);
float t = RiverDepth / dy;
for (int i = 0; i < 4; ++i) { float3 h = world + down * t; t = max(0., -F.bed_y(h.xz, RiverDepth, TarnMode)) / dy; }
float3 bed_at = world + down * t;
float3 seen = F.river_bed(bed_at.xz, pixel * (1. + t * .3));
// The boulders' bulk below the ice, wet and darker, lit from above (up to four).
float3 SC[4] = {S0, S1, S2, S3};
float3 SR[4] = {R0, R1, R2, R3};
int stones = int(StoneCount + .5);
for (int si = 0; si < 4; ++si)
{
    if (si >= stones) break;
    float3 sc = SC[si], sr = max(SR[si], float3(.01, .01, .01));
    float3 o = (world - sc) / sr, d = down / sr;
    float qa = dot(d, d), qb = 2. * dot(o, d), qc = dot(o, o) - 1., disc = qb * qb - 4. * qa * qc;
    if (disc > 0.)
    {
        float ts = (-qb - sqrt(disc)) / (2. * qa);
        if (ts > 0. && ts < t)
        {
            float3 hp = world + down * ts;
            float3 n = normalize((o + d * ts) / sr);
            float g = F.noise(hp.xz * 3. + hp.y * 2. + float(si) * 3.1) * .6 + F.noise(hp.xz * 11. - hp.y * 5.) * .4;
            float3 dark_rock = lerp(float3(.16, .16, .15), float3(.13, .15, .18), TarnMode);
            float3 lit_rock = lerp(float3(.32, .31, .29), float3(.28, .31, .35), TarnMode);
            seen = lerp(dark_rock, lit_rock, g) * (.5 + .5 * max(n.y, 0.));
            t = ts;
        }
    }
}
// River water takes the red first -> silt-teal; deep glacial tarn drops into rich sapphire-indigo.
float3 absorb = lerp(float3(.6, .24, .17), float3(1.05, .46, .19), TarnMode);
float3 deep_col = lerp(float3(.018, .048, .055), float3(.006, .024, .064), TarnMode);
float3 T = exp(-absorb * t);
float3 under = seen * T + deep_col * (1. - T);
// Frozen into the ice: strings of small bubbles at three depths.
float bubbles = 0.;
for (int k = 0; k < 3; ++k)
{
    float2 pb = p + down.xz * ((.02 + float(k) * .06) / dy);
    float2 cell = floor(pb * 45.);
    float dens = smoothstep(.5, .85, F.noise(pb * .7 + float(k) * 5.));
    float r = length(frac(pb * 45.) - float2(F.hash(cell + 3.), F.hash(cell + 7.)) * .6 - .2);
    bubbles += step(1. - .25 * dens, F.hash(cell + float(k) * 13.1)) * (1. - smoothstep(.05, .16, r)) * (.6 - .15 * float(k));
}
bubbles *= min(1., .012 / pixel);
// The tarn's stacked methane columns, frozen at staggered depths.
float methane = 0.;
if (TarnMode > .5)
{
    for (int k = 0; k < 5; ++k)
    {
        float depth = .03 + float(k) * .075;
        float2 pm = p + down.xz * (depth / dy);
        float2 mc = floor(pm * 2.2);
        float col_on = step(.62, F.hash(mc + 19.3));
        float2 drift = float2(F.hash(mc + float(k) * 4.1) - .5, F.hash(mc + float(k) * 9.7) - .5) * .14;
        float2 centre = float2(F.hash(mc + 1.7), F.hash(mc + 6.3)) * .62 + .19 + drift;
        float disc_r = (.055 + .085 * F.hash(mc + float(k) * 2.9 + 2.1)) * (1. - .11 * float(k));
        float dm = length(frac(pm * 2.2) - centre);
        methane = max(methane, (1. - smoothstep(disc_r * .65, disc_r, dm)) * col_on * (.78 - .12 * float(k)));
    }
    methane *= min(1., .05 / pixel);
}
// Bubble guide rings beneath the glass (x, z, radius); the next one glows.
float3 RG[4] = {G0, G1, G2, G3};
int rings = int(RingCount + .5);
float ring_bubbles = 0., ring_active = 0.;
for (int bi = 0; bi < 4; ++bi)
{
    if (bi >= rings) break;
    for (int k = 0; k < 3; ++k)
    {
        float depth = .035 + float(k) * .07;
        float2 pr = p + down.xz * (depth / dy);
        float dist = abs(length(pr - RG[bi].xy) - RG[bi].z);
        if (dist < .52)
        {
            float band = 1. - smoothstep(.04, .38, dist);
            float2 rc = floor(pr * 9.5);
            float2 rpos = float2(F.hash(rc + float(k) * 3.7), F.hash(rc + float(k) * 7.9)) * .55 + .225;
            float rr = .16 + .16 * F.hash(rc + float(k) * 5.3 + 1.1);
            float disc = 1. - smoothstep(rr * .55, rr, length(frac(pr * 9.5) - rpos));
            float fine = smoothstep(.45, .88, F.noise(pr * 18. + float(k) * 4.)) * (1. - smoothstep(.02, .18, dist));
            float layer = (disc * .82 + fine * .42) * band * (.9 - .2 * float(k));
            if (layer > ring_bubbles) { ring_bubbles = layer; ring_active = abs(float(bi) - RingNext) < .5 ? 1. : 0.; }
        }
    }
}
float2 pc = p + down.xz * (.06 / dy);
float4 cr = F.pebbles((pc + (float2(F.noise(pc * 1.3), F.noise(pc * 1.3 + 9.)) - .5) * .9) * .3);
float crack = (1. - smoothstep(0., .006 + pixel * .25, cr.w * 3.33)) * step(.72, F.hash(cr.xy + 11.)) * min(1., .03 / pixel) * .4;
// Long sweeping crystalline pressure fractures inside deep glacial black ice (two parallax depths).
float fault = 0.;
if (TarnMode > .5)
{
    for (int fk = 0; fk < 2; ++fk)
    {
        float2 pf = p + down.xz * ((.04 + float(fk) * .09) / dy);
        float2 wpf = pf + (float2(F.noise(pf * .22 + float(fk) * 7.), F.noise(pf * .22 + 19. + float(fk) * 7.)) - .5) * 2.4;
        float4 fc = F.pebbles(wpf * .09 + float(fk) * 3.1);
        float fl = (1. - smoothstep(0., .008 + pixel * .22, fc.w * 11.)) * step(.52, F.hash(fc.xy + float(fk) * 5.7)) * min(1., .05 / pixel);
        fault = max(fault, fl * (.75 - .25 * float(fk)));
    }
}
// Round every boulder: the ice split in spokes where it froze against the rock, and snow drifted in.
float radial = 0., stone_drift = 0.;
for (int si = 0; si < 4; ++si)
{
    if (si >= stones) break;
    float3 sc = SC[si], sr = max(SR[si], float3(.01, .01, .01));
    float r_ice = sr.x * sqrt(max(0., 1. - pow(sc.y / sr.y, 2.)));
    float2 rel = p - sc.xz;
    float from_edge = length(rel) - r_ice;
    float ang = atan2(rel.y, rel.x);
    float s = ang * 9. / 6.2832;
    float id = floor(s) + float(si) * 13.;
    float wander = (F.noise(rel * 1.1 + id) - .5) * .5 / max(length(rel), .5) + (F.noise(rel * 4.) - .5) * .04;
    float spoke = abs(frac(s + wander) - (.2 + .6 * F.hash(float2(id, 3.)))) * 6.2832 / 9. * length(rel);
    float reach = 1.2 + 2.6 * F.hash(float2(id, 8.));
    radial = max(radial, (1. - smoothstep(0., .005 + pixel * .3, spoke)) * pow(saturate(1. - from_edge / reach), 1.5) * step(0., from_edge) * step(.3, F.hash(float2(id, 5.))));
    float lee = .5 + .5 * cos(ang - 2.2);
    float bank = .12 + .5 * lee * F.noise(float2(ang * 3. + float(si), 2.)) + .25 * F.noise(rel * 2.6);
    stone_drift = max(stone_drift, (1. - smoothstep(bank * .4, bank, from_edge)) * smoothstep(.25, .55, F.noise(rel * 5.) + .35 * (1. - smoothstep(0., .25, from_edge))));
}
// Snow past the shovelled sheet: wind-scoured on the river, a continuous mantle on the tarn.
float cleared = 1. - smoothstep(8.9, 9.6, rink_sdf);
float drift = F.noise(p * .25) * .6 + F.noise(p * 1.3) * .4;
float outer_snow = lerp(smoothstep(.17, .28, drift), smoothstep(.02, .11, drift), TarnMode);
float snow_cover = max((1. - cleared) * outer_snow, stone_drift * cleared);
float3 ring_tint = lerp(float3(.78, .89, .95), float3(1., .91, .74), ring_active * .55);
float3 ice_col = under + float3(.80, .86, .90) * (bubbles * .55 + crack * .6 + radial * .4) + float3(.74, .90, .98) * (fault * .65) + float3(.80, .90, .96) * (methane * .56) + ring_tint * (ring_bubbles * .78);
// Skating frosts black ice white: a few old arcs, the worn patches.
float frost = saturate(Traced * .75 + scuff * .04) * cleared;
ice_col = lerp(ice_col, float3(.84, .89, .92), frost);
float3 snow_col = lerp(float3(.86, .89, .94), float3(.92, .88, .84), TarnMode * .35) * (.93 + .07 * F.noise(p * 3.));
float clear_ice = 1. - snow_cover;
// Black ice is a mirror: the sky at every angle and golden sun glint path on the tarn.
float sky_ref = fresnel * lerp(.85, .92, TarnMode) * (1. - frost * .6) * clear_ice;
float3 wavy = normalize(float3((F.noise(p * .9) - .5) * .012, 1., (F.noise(p * .9 + 7.) - .5) * .012));
float3 sun_dir = normalize(float3(.76, .20, .62));
float sun_glint = pow(max(dot(reflect(-to_eye, wavy), sun_dir), 0.), 42.) * TarnMode * (1. - frost * .7) * clear_ice;
Emit = (SkyTint * sky_ref * 1.1 + float3(1., .82, .58) * (sun_glint * .85) + ring_tint * (ring_bubbles * ring_active * .32 * clear_ice)) * SkyGlow;
Rough = lerp(clamp(.05 + frost * .4 + scuff * .05, 0., .7), .9, snow_cover);
Spec = lerp(.5, .3, snow_cover);
return lerp(ice_col * (1. - sky_ref), snow_col, snow_cover);
"""

# shaders/rock.gdshader: granite, triplanar from world position, in Godot's frame (y up, metres).
ROCK_SURFACE = """
struct FRock
{
    float hash(float2 p) { return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }
    float noise(float2 p)
    {
        float2 i = floor(p), f = frac(p);
        f = f * f * (3. - 2. * f);
        return lerp(lerp(hash(i), hash(i + float2(1, 0)), f.x), lerp(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
    }
    float tri(float3 p, float3 w) { return noise(p.yz) * w.x + noise(p.xz) * w.y + noise(p.xy) * w.z; }
    float rock_h(float3 p, float3 w)
    {
        float macro = tri(p * 2.6, w) * .55 + tri(p * 8.8, w) * .30 + tri(p * 26., w) * .15;
        float seam = abs(tri(p * 1.9 + 4.7, w) - .5) * 2.;
        float crack = 1. - smoothstep(.02, .16, seam);
        return macro - crack * .32;
    }
};
FRock F;
float3 wpos = float3(WP.x, WP.z, WP.y) * .01;
float3 wnorm = normalize(float3(N.x, N.z, N.y));
float3 w = pow(abs(wnorm), 4.);
w /= w.x + w.y + w.z;
float g = F.tri(wpos * 2.6, w) * .5 + F.tri(wpos * 9., w) * .3 + F.tri(wpos * 31., w) * .2;
float seam = abs(F.tri(wpos * 1.9 + 4.7, w) - .5) * 2.;
float crevice = 1. - smoothstep(.02, .18, seam);
float3 col = lerp(float3(.24, .235, .23), float3(.48, .46, .43), g) * (1. - crevice * .34);
float mica = smoothstep(.74, .86, F.tri(wpos * 72., w));
float feldspar = smoothstep(.80, .92, F.tri(wpos * 54. + 3., w));
col = lerp(col, float3(.07, .075, .085), mica * .62);
col = lerp(col, float3(.72, .69, .64), feldspar * .48);
float lichen = smoothstep(.55, .70, F.tri(wpos * 1.15 + 7., w)) * smoothstep(.15, .48, wpos.y);
float rust_mix = smoothstep(.48, .68, F.tri(wpos * 4.2 + 2.3, w));
col = lerp(col, lerp(float3(.40, .43, .32), float3(.52, .37, .22), rust_mix), lichen * .62);
float wet = 1. - smoothstep(0., .28, wpos.y + (F.tri(wpos * 5., w) - .5) * .08);
col *= 1. - wet * .34;
float snow_raw = wnorm.y + (F.tri(wpos * 3.5, w) - .5) * .35;
float snow = smoothstep(.48, .76, snow_raw) * smoothstep(.1, .4, wpos.y);
float snow_lip = smoothstep(.36, .50, snow_raw) * (1. - snow) * smoothstep(.1, .4, wpos.y);
col = lerp(col, col * float3(.78, .84, .94), snow_lip * .35);
float rime = (1. - smoothstep(0., .20, wpos.y + (F.tri(wpos * 6., w) - .5) * .11)) * .78;
float frost_mask = max(snow, rime);
float e = .035;
float h0 = F.rock_h(wpos, w);
float3 grad = float3(F.rock_h(wpos + float3(e, 0, 0), w) - h0, F.rock_h(wpos + float3(0, e, 0), w) - h0, F.rock_h(wpos + float3(0, 0, e), w) - h0);
float3 gnorm = normalize(wnorm - grad * lerp(.65, .18, snow) / e * .025);
Normal = float3(gnorm.x, gnorm.z, gnorm.y);
float rock_rough = clamp(.85 - mica * .34 - crevice * .06 + lichen * .08, .36, .96);
rock_rough = lerp(rock_rough, .28, wet * (1. - rime * .7));
Rough = lerp(rock_rough, .86, snow);
Spec = lerp(lerp(.36, .58, mica), lerp(.52, .32, snow), max(snow, wet * .65));
return lerp(col, lerp(float3(.82, .87, .94), float3(.90, .92, .95), frost_mask), frost_mask);
"""

# shaders/snow.gdshader: wind-packed sastrugi snow, loam banks, multi-scale diamond-dust glints.
SNOW_SURFACE = """
struct FSnow
{
    float hash(float2 p) { return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }
    float noise(float2 p)
    {
        float2 i = floor(p), f = frac(p);
        f = f * f * (3. - 2. * f);
        return lerp(lerp(hash(i), hash(i + float2(1, 0)), f.x), lerp(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
    }
    float drift_h(float2 p)
    {
        float warp = noise(p * .26 + 3.1) * 3.6 + noise(p * .72 - 1.4) * 1.1;
        float sastrugi = pow(abs(sin(p.x * 1.55 + p.y * .58 + warp)), 4.5);
        float fine = pow(abs(sin(p.x * 3.4 + p.y * 1.25 + warp * 1.7 + 5.2)), 3.) * .28;
        return sastrugi * .76 + fine * .24;
    }
};
FSnow F;
float3 wpos = float3(WP.x, WP.z, WP.y) * .01;
float3 wnorm = normalize(float3(N.x, N.z, N.y));
float2 p = wpos.xz;
float n = F.noise(p * .7) * .55 + F.noise(p * 3.1) * .30 + F.noise(p * 13.) * .15;
float grit = F.noise(p * 27. + 4.3);
float up = abs(wnorm.y);
float bare = (1. - smoothstep(.61, .81, up + (n - .5) * .24)) * EarthShows;
float damp_rim = smoothstep(.08, .38, bare) * (1. - smoothstep(.45, .88, bare)) * EarthShows;
float h = F.drift_h(p);
float hx = F.drift_h(p + float2(.16, 0.)) - h;
float hz = F.drift_h(p + float2(0., .16)) - h;
float crest = smoothstep(.35, .88, h);
float3 snow_tint = float3(.86, .89, .94);
float3 col = lerp(snow_tint * float3(.88, .94, 1.06), snow_tint * float3(1.03, 1.02, 1.), crest) * (.92 + .08 * n);
float3 loam = float3(.17, .15, .13) * (.62 + .58 * F.noise(p * 5.) + .18 * (grit - .5)) * (1. - damp_rim * .26);
col = lerp(col, loam, bare);
float3 cam = float3(Cam.x, Cam.z, Cam.y) * .01;
float3 to_eye = normalize(cam - wpos);
float pixel = max(fwidth(p.x) + fwidth(p.y), 1e-4);
float aa = min(1., .025 / pixel);
float2 g1 = p * 68. + floor(to_eye.xz * 8.5) * 1.37;
float2 c1 = floor(g1);
float h1 = F.hash(c1 + 2.1);
float dot1 = 1. - smoothstep(.08, .24, length(frac(g1) - (float2(F.hash(c1 + 4.3), F.hash(c1 + 8.7)) * .56 + .22)));
float2 g2 = p * 125. + floor(to_eye.xz * 11.) * 2.11;
float2 c2 = floor(g2);
float h2 = F.hash(c2 + 7.9);
float dot2 = 1. - smoothstep(.06, .20, length(frac(g2) - (float2(F.hash(c2 + 1.9), F.hash(c2 + 5.5)) * .58 + .21)));
float glint = (dot1 * smoothstep(.978, .996, h1) + dot2 * smoothstep(.982, .998, h2) * .68) * (1. - bare) * aa;
float3 glint_col = lerp(float3(.82, .93, 1.), float3(1., .99, .96), F.hash(c1 + 11.3));
float nx = (hx * 1.45 + (F.noise(p * 9.) - .5) * .28) * (1. - bare) + (F.noise(p * 14.) - .5) * .55 * bare;
float nz = (hz * 1.45 + (F.noise(p * 9. + 5.) - .5) * .28) * (1. - bare) + (F.noise(p * 14. + 7.) - .5) * .55 * bare;
float3 gnorm = normalize(wnorm + float3(clamp(nx, -.45, .45), 0., clamp(nz, -.45, .45)) * lerp(.52, .65, bare));
Normal = float3(gnorm.x, gnorm.z, gnorm.y);
float snow_rough = lerp(.82, .58, crest) + .05 * (grit - .5);
Rough = clamp(lerp(snow_rough, lerp(.94, .72, damp_rim), bare), .45, .97);
Spec = lerp(lerp(.30, .46, crest), .24, bare);
Emit = glint_col * glint * .72 * Glow;
return col;
"""


def outputs(node, named):
    """A Custom node's extra outputs: [(name, CustomMaterialOutputType)]."""
    extra = []
    for name, kind in named:
        entry = unreal.CustomOutput()
        entry.set_editor_property("output_name", name)
        entry.set_editor_property("output_type", kind)
        extra.append(entry)
    node.set_editor_property("additional_outputs", extra)
    return node


def natural_ice(m, wp, albedo, rough, emit, traced):
    """ICE_NATURAL on M_Ice: its parameters (IceRink.cpp sets them per venue) and its node, fed the
    rink's own colour, roughness and glow, which it hands back unchanged off the river."""
    names = ["RiverMode", "TarnMode", "RiverDepth", "StoneCount", "RingCount", "RingNext", "SkyGlow"]
    defaults = [0.0, 0.0, 1.1, 0.0, 0.0, -1.0, 1.0]
    scalars = [(n, parameter(m, unreal.MaterialExpressionScalarParameter, n, d, -1600, 2000 + 80 * i)) for i, (n, d) in enumerate(zip(names, defaults))]
    vectors = []
    for i in range(4):
        vectors.append(("S%d" % i, parameter(m, unreal.MaterialExpressionVectorParameter, "Stone%d" % i, unreal.LinearColor(0, -.35, 0, 0), -1900, 2000 + 80 * i)))
        vectors.append(("R%d" % i, parameter(m, unreal.MaterialExpressionVectorParameter, "StoneRadii%d" % i, unreal.LinearColor(1, 1, 1, 0), -1900, 2400 + 80 * i)))
        vectors.append(("G%d" % i, parameter(m, unreal.MaterialExpressionVectorParameter, "Ring%d" % i, unreal.LinearColor(0, 0, 0, 0), -1900, 2800 + 80 * i)))
    sky = parameter(m, unreal.MaterialExpressionVectorParameter, "SkyTint", unreal.LinearColor(.66, .76, .86, 1), -1600, 2600)
    cam = mel.create_material_expression(m, unreal.MaterialExpressionCameraPositionWS, -1600, 2700)
    pins = [("WP", wp), ("Cam", cam), ("RinkAlbedo", albedo), ("RinkRough", rough), ("RinkEmit", emit), ("Traced", traced), ("SkyTint", sky)] + scalars + vectors
    node = custom_node(m, "IceNatural", ICE_NATURAL, pins, -100, 600)
    outputs(node, [("Emit", unreal.CustomMaterialOutputType.CMOT_FLOAT3), ("Rough", unreal.CustomMaterialOutputType.CMOT_FLOAT1), ("Spec", unreal.CustomMaterialOutputType.CMOT_FLOAT1)])
    return node


def rock_material():
    """The boulders and shore stones (Source/IceRun/IceRink's natural ice): rock.gdshader."""
    m = new_material("M_Rock")
    m.set_editor_property("tangent_space_normal", False)
    wp = mel.create_material_expression(m, unreal.MaterialExpressionWorldPosition, -900, 0)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -900, 150)
    node = outputs(custom_node(m, "RockSurface", ROCK_SURFACE, [("WP", wp), ("N", normal)], -500, 0), [
        ("Rough", unreal.CustomMaterialOutputType.CMOT_FLOAT1),
        ("Spec", unreal.CustomMaterialOutputType.CMOT_FLOAT1),
        ("Normal", unreal.CustomMaterialOutputType.CMOT_FLOAT3),
    ])
    mel.connect_material_property(node, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(node, "Rough", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(node, "Spec", unreal.MaterialProperty.MP_SPECULAR)
    mel.connect_material_property(node, "Normal", unreal.MaterialProperty.MP_NORMAL)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def snow_material():
    """The banks, the basin and the shovelled bank round the sheet: snow.gdshader. EarthShows 0 is
    shovelled snow, all snow however steep; Glow scales the crystals' glints to the scene's light."""
    m = new_material("M_Snow")
    m.set_editor_property("two_sided", True)
    m.set_editor_property("tangent_space_normal", False)
    earth = parameter(m, unreal.MaterialExpressionScalarParameter, "EarthShows", 1.0, -900, 300)
    glow = parameter(m, unreal.MaterialExpressionScalarParameter, "Glow", 1.0, -900, 400)
    wp = mel.create_material_expression(m, unreal.MaterialExpressionWorldPosition, -900, 0)
    normal = mel.create_material_expression(m, unreal.MaterialExpressionVertexNormalWS, -900, 150)
    cam = mel.create_material_expression(m, unreal.MaterialExpressionCameraPositionWS, -900, 500)
    node = custom_node(m, "SnowSurface", SNOW_SURFACE, [("WP", wp), ("N", normal), ("Cam", cam), ("EarthShows", earth), ("Glow", glow)], -500, 0)
    outputs(node, [
        ("Rough", unreal.CustomMaterialOutputType.CMOT_FLOAT1),
        ("Spec", unreal.CustomMaterialOutputType.CMOT_FLOAT1),
        ("Emit", unreal.CustomMaterialOutputType.CMOT_FLOAT3),
        ("Normal", unreal.CustomMaterialOutputType.CMOT_FLOAT3),
    ])
    mel.connect_material_property(node, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(node, "Rough", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(node, "Spec", unreal.MaterialProperty.MP_SPECULAR)
    mel.connect_material_property(node, "Emit", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(node, "Normal", unreal.MaterialProperty.MP_NORMAL)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def sky_material():
    """The day sky over natural ice: a dome whose vertex colours are Godot's ProceduralSkyMaterial
    bands (IceRink.cpp works them), unlit, Glow bringing them up to the scene's light."""
    m = new_material("M_Sky")
    m.set_editor_property("two_sided", True)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    glow = parameter(m, unreal.MaterialExpressionScalarParameter, "Glow", 1.0, -600, 200)
    colour = mel.create_material_expression(m, unreal.MaterialExpressionVertexColor, -600, 0)
    lit = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -300, 0)
    mel.connect_material_expressions(colour, "", lit, "A")
    mel.connect_material_expressions(glow, "", lit, "B")
    mel.connect_material_property(lit, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


def tinted_material():
    """Vertex colours, lit: the spruces (arena.gd pine_mesh) and the tarn's ridges, both two-sided."""
    m = new_material("M_Tinted")
    m.set_editor_property("two_sided", True)
    colour = mel.create_material_expression(m, unreal.MaterialExpressionVertexColor, -600, 0)
    rough = parameter(m, unreal.MaterialExpressionScalarParameter, "Roughness", .92, -600, 200)
    mel.connect_material_property(colour, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.recompile_material(m)
    assets.save_loaded_asset(m)
    return m


# tools/prepare.mjs makes these: each track's audio alone, as Ogg Vorbis.
AUDIO_DIR = os.path.join(PROJECT, "Intermediate", "Music")
TRACKS = os.path.normpath(os.path.join(PROJECT, "..", "..", "tools", "ice-lab", "game", "audio", "tracks.json"))
MUSIC = GENERATED + "/Music"


def import_music():
    """The five tracks, as games/ice-run-godot/tools/prepare.mjs converts them to Ogg Vorbis."""
    out = {}
    if not os.path.exists(TRACKS):
        log("no " + TRACKS)
        return out
    with open(TRACKS) as f:
        tracks = json.load(f)
    for track in tracks:
        source = os.path.join(AUDIO_DIR, track["id"] + ".ogg")
        if not os.path.exists(source):
            log("missing " + source)
            continue
        task = unreal.AssetImportTask()
        task.filename = source
        task.destination_path = MUSIC
        task.destination_name = track["id"]
        task.replace_existing = True
        task.automated = True
        task.save = True
        tools.import_asset_tasks([task])
        path = MUSIC + "/" + track["id"]
        if assets.does_asset_exist(path):
            out[track["id"]] = path + "." + track["id"]
    log("music: " + json.dumps(out))
    return out


def main():
    log("project " + PROJECT)
    log("skaters from " + GLB_DIR)
    surface_material()
    ice_material()
    rock_material()
    snow_material()
    sky_material()
    tinted_material()
    chiffon_material()
    fabric_material()
    sheer_material()
    heel_material()
    hidden_cover_material()
    crowd_material()
    eye_material()
    breath_material()
    contact_shadow_material()
    glass_material()
    ribbon_led_material()
    jumbotron_material()
    volumetric_beam_material()
    trace_material()
    # The audience: one seated spectator (the Godot arena's), instanced by Source/IceRun/IceRink.
    spectator = import_skater("spectator.glb", "Spectator", "StaticMesh")
    if spectator:
        # A small body drawn thousands of times, moved by M_Crowd's world position offset: the
        # classic path, where the material's per-vertex colour reaches the pixel. Not Nanite.
        mesh = unreal.load_asset(spectator)
        nanite = mesh.get_editor_property("nanite_settings")
        nanite.set_editor_property("enabled", False)
        mesh.set_editor_property("nanite_settings", nanite)
        assets.save_loaded_asset(mesh)
    with open(os.path.join(PROJECT, "Content", "Generated", "crowd.json"), "w") as out:
        json.dump({"mesh": spectator, "material": MATERIALS + "/M_Crowd.M_Crowd"}, out, indent=2)
    music = import_music()
    with open(os.path.join(PROJECT, "Content", "Generated", "music.json"), "w") as out:
        json.dump(music, out, indent=2)
    manifest = {}
    morphs = morph_parent()
    for glb, folder in SKATERS:
        mesh = import_skater(glb, folder)
        if mesh:
            manifest[folder] = mesh
            allow_morphs(folder, morphs)
    path = os.path.join(PROJECT, "Content", "Generated", "skaters.json")
    with open(path, "w") as out:
        json.dump(manifest, out, indent=2)
    log("wrote " + path + ": " + json.dumps(manifest))


main()
