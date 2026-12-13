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
    for pin, _ in inputs:
        entry = unreal.CustomInput()
        entry.set_editor_property("input_name", pin)
        pins.append(entry)
    node.set_editor_property("inputs", pins)
    for pin, expression in inputs:
        mel.connect_material_expressions(expression, "", node, pin)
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


ICE_TRACINGS = """
float2 p = WP.xy * .01;
float pixel = max(fwidth(p.x) + fwidth(p.y), .002);
float traced = 0.;
float2 cell = floor(p / 7.);
for (int i = -1; i <= 1; ++i)
for (int j = -1; j <= 1; ++j)
for (int k = 0; k < 2; ++k)
{
    float2 c = cell + float2(float(i), float(j)) + float(k) * 31.7;
    float h0 = frac(sin(dot(c, float2(127.1, 311.7))) * 43758.5453);
    float h1 = frac(sin(dot(c + 4.3, float2(127.1, 311.7))) * 43758.5453);
    float h2 = frac(sin(dot(c + 9.1, float2(127.1, 311.7))) * 43758.5453);
    float h3 = frac(sin(dot(c + 2.7, float2(127.1, 311.7))) * 43758.5453);
    float h4 = frac(sin(dot(c + 6.5, float2(127.1, 311.7))) * 43758.5453);
    float h5 = frac(sin(dot(c + 1.9, float2(127.1, 311.7))) * 43758.5453);
    float2 d = p - (cell + float2(float(i), float(j)) + float2(h0, h1)) * 7.;
    float ring = abs(length(d) - (2.5 + h2 * 5.5));
    float span = 1. + h3 * 2.4;
    float raw = atan2(d.y, d.x) - h4 * 6.2832;
    float along = raw - 6.2832 * floor(raw / 6.2832);
    float on = smoothstep(0., .3, along) * (1. - smoothstep(span - .3, span, along)) * (.45 + .55 * h5);
    traced = max(traced, (1. - smoothstep(.006, .012 + pixel * .5, ring)) * on * min(1., .04 / pixel));
}
return traced * TracingStrength;
"""

ICE_GLANCE = """
float ndv = saturate(abs(dot(normalize(N), normalize(V))));
float fresnel = .018 + (1. - .018) * pow(1. - ndv, 5.);
return smoothstep(.1, .45, fresnel) * .5 * (1. - Traced * .5);
"""

ICE_ALBEDO = """
float3 base = lerp(Base, float3(1., 1., 1.), Traced * .85);
float3 clean = min(base * float3(1.08, 1.0, .97), float3(.98, .98, .98)) * .94;
return clean * (1. - Glance);
"""

ICE_SURROUND = """
float3 surround = lerp(SurroundTint, float3(.05, .08, .16), OutdoorMode);
return surround * Glance;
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

RIBBON_LED_COLOR = """
float speed = .16 + Hype * .34 + Celebrate * .48;
float u = UV.x * 18. - Time * speed * 4.;
float chev = abs(frac(u + abs(UV.y - .5) * 1.6) - .5);
float stripe = smoothstep(.18, .04, chev);
float secondary = smoothstep(.09, .02, abs(frac(u * 2. + .25) - .5)) * .45;
float wave = .5 + .5 * sin(UV.x * 25.1327 - Time * 9.5);
float gold_mix = saturate(Celebrate * (.65 + .35 * wave) + Hype * .38);
float3 band = lerp(AccentColor, GoldColor, gold_mix);
float2 px = frac(float2(UV.x * 420., UV.y * 16.));
float diode = smoothstep(.08, .22, px.x) * smoothstep(.92, .78, px.x)
    * smoothstep(.10, .26, px.y) * smoothstep(.90, .74, px.y);
float edge_trim = smoothstep(.14, .02, UV.y) + smoothstep(.86, .98, UV.y);
float3 lit = lerp(BaseColor, band, saturate(stripe * .85 + secondary + edge_trim * .45));
return lit * (.28 + .72 * diode);
"""

RIBBON_LED_EMISSIVE = """
float speed = .16 + Hype * .34 + Celebrate * .48;
float u = UV.x * 18. - Time * speed * 4.;
float chev = abs(frac(u + abs(UV.y - .5) * 1.6) - .5);
float stripe = smoothstep(.18, .04, chev);
float secondary = smoothstep(.09, .02, abs(frac(u * 2. + .25) - .5)) * .45;
float wave = .5 + .5 * sin(UV.x * 25.1327 - Time * 9.5);
float gold_mix = saturate(Celebrate * (.65 + .35 * wave) + Hype * .38);
float3 band = lerp(AccentColor, GoldColor, gold_mix);
float2 px = frac(float2(UV.x * 420., UV.y * 16.));
float diode = smoothstep(.08, .22, px.x) * smoothstep(.92, .78, px.x)
    * smoothstep(.10, .26, px.y) * smoothstep(.90, .74, px.y);
float edge_trim = smoothstep(.14, .02, UV.y) + smoothstep(.86, .98, UV.y);
float3 lit = lerp(BaseColor, band, saturate(stripe * .85 + secondary + edge_trim * .45));
float power = (.72 + Hype * .55 + Celebrate * .95) * Brightness;
return lit * (.35 + .65 * diode) * power * 1.45;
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
float edge = pow(saturate(abs(dot(normalize(N), normalize(V)))), 2.1);
float top_fade = smoothstep(0., .16, UV.y);
float bottom_fade = smoothstep(1., .18, UV.y);
float mote_a = .5 + .5 * sin(UV.y * 18. - Time * .75 + UV.x * 12.566);
float mote_b = .5 + .5 * sin(UV.y * 31. + Time * .45 - UV.x * 18.85);
float haze = .82 + .18 * (mote_a * mote_b) * Shimmer;
float alpha = clamp(edge * top_fade * bottom_fade * Intensity * haze, 0., .45);
return BeamColor * alpha;
"""

TRACE_ALBEDO = """
float across = abs(UV.x - .5) * 2.;
float grain = frac(sin(dot(floor(WP.xy * 2.1), float2(127.1, 311.7))) * 43758.5453);
float ridge = smoothstep(.24, .56, across) * (1. - smoothstep(.56, .94, across));
float3 groove_col = float3(.23, .36, .48);
float3 frost_col = float3(.86, .93, .97);
return lerp(groove_col, frost_col, ridge * (.58 + grain * .28));
"""

TRACE_ALPHA_GLINT = """
float across = abs(UV.x - .5) * 2.;
float edge_fade = 1. - smoothstep(.66, 1., across);
float grain = frac(sin(dot(floor(WP.xy * 2.1), float2(127.1, 311.7))) * 43758.5453);
float groove = 1. - smoothstep(0., .44, across);
float ridge = smoothstep(.24, .56, across) * (1. - smoothstep(.56, .94, across));
float glint = pow(grain, 14.) * ridge * .22;
float alpha = edge_fade * .62 * (groove * .95 + ridge * .85);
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

    col = custom_node(m, "RibbonColor", RIBBON_LED_COLOR, [
        ("UV", uv), ("Time", time), ("Hype", hype), ("Celebrate", celebrate),
        ("BaseColor", base_color), ("AccentColor", accent), ("GoldColor", gold)
    ], -700, 150)
    emit = custom_node(m, "RibbonEmissive", RIBBON_LED_EMISSIVE, [
        ("UV", uv), ("Time", time), ("Hype", hype), ("Celebrate", celebrate),
        ("Brightness", brightness), ("BaseColor", base_color), ("AccentColor", accent), ("GoldColor", gold)
    ], -700, 600)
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

    beam = custom_node(m, "VolumetricBeam", VOLUMETRIC_BEAM, [
        ("BeamColor", beam_color), ("Intensity", intensity), ("Shimmer", shimmer),
        ("UV", uv), ("N", normal), ("V", view), ("Time", time)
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
    glint_tint.set_editor_property("constant", unreal.LinearColor(.78, .89, .96, 1.0))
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

    # Warm-up tracings and glancing reflection of the hall/sky (#179).
    traced = custom_node(m, "IceTracings", ICE_TRACINGS, [("WP", wp), ("TracingStrength", tracing_strength)], -800, 1050)
    traced.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    glance = custom_node(m, "IceGlance", ICE_GLANCE, [("N", normal), ("V", view), ("Traced", traced)], -550, 1450)
    glance.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    albedo = custom_node(m, "IceAlbedo", ICE_ALBEDO, [("Base", tinted), ("Traced", traced), ("Glance", glance)], -300, 0)
    surround_emissive = custom_node(m, "IceSurround", ICE_SURROUND, [("SurroundTint", surround_tint), ("OutdoorMode", outdoor_mode), ("Glance", glance)], -300, 1300)

    # Roughness: the parameter, raised by patches (+0.14), grain (+0.05), and frosted warm-up tracings (+0.25).
    patch_rough = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -800, 600)
    patch_rough.set_editor_property("const_b", .14)
    mel.connect_material_expressions(patches, "", patch_rough, "A")
    grain_rough = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -800, 780)
    grain_rough.set_editor_property("const_b", .05)
    mel.connect_material_expressions(grain, "", grain_rough, "A")
    traced_rough = mel.create_material_expression(m, unreal.MaterialExpressionMultiply, -550, 950)
    traced_rough.set_editor_property("const_b", .25)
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

    specular = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -250, 250)
    specular.set_editor_property("r", .23)

    mel.connect_material_property(albedo, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(add_c, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(specular, "", unreal.MaterialProperty.MP_SPECULAR)
    mel.connect_material_property(surround_emissive, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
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
    chiffon_material()
    fabric_material()
    sheer_material()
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
