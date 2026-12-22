"""The skates' leather grain and heel laminations, after tools/build_content.py has imported the skaters.

Run by tools/prepare.mjs through the editor's Python plugin, right after build_content.py:

    UnrealEditor-Cmd IceRun.uproject -run=pythonscript -script=tools/skate_leather.py

skater.gd (the reference realism pass) makes two small textures in code from one integer hash: the
pebbled boot leather's normal (64 x 64, tiled six times, scale .42) and the stacked heel's
laminations (16 x 64, scale .55). Made here the same way, line for line, so both clients wear the
same grain; written as PNGs, imported as normal maps and set on every skater's own boot and heel.

Godot reads normal maps green-up and Unreal green-down, so the normals are imported with their
green channel flipped. The glTF material's bHasNormalTexture is a static switch, so it is set here
on each instance; Source/IceRun/IceSkater.cpp sets each case's NormalScale at run time (.42 native,
.36 for a dyed boot, .55 the heel). The heel's banded colour texture is left out: under the glTF
colour factor it would also darken a dyed heel, which Godot's does not.
"""

import math
import os
import struct
import zlib

import unreal

PROJECT = os.path.abspath(unreal.Paths.project_dir())
GENERATED = "/Game/Generated"
TEXTURES = GENERATED + "/Textures"

tools = unreal.AssetToolsHelpers.get_asset_tools()
assets = unreal.EditorAssetLibrary
mel = unreal.MaterialEditingLibrary

# (material asset name prefix, texture, NormalScale, tiles): skater.gd _apply_boot_leather and _apply_boot_heel.
LOOKS = (("ivory_leather_boots", "T_BootGrain_N", .42, 6.0), ("stacked_leather_heel", "T_HeelStack_N", .55, 1.0))


def log(message):
    unreal.log("ICE_CONTENT: " + message)


def hash2i(x, y):
    """skater.gd _hash2i."""
    n = (x * 374761393 + y * 668265263) & 0x7fffffff
    n = (n ^ (n >> 13)) * 1274126177
    n = n ^ (n >> 16)
    return float(n & 0xffff) / 65535.0


def byte(v):
    # GDScript's round() takes halves away from zero; clampi to 0..255.
    return max(0, min(255, int(math.floor(abs(v) + .5)) * (1 if v >= 0 else -1)))


def boot_grain():
    """skater.gd _get_boot_grain_normal: (width, height, RGB rows)."""
    size = 64
    heights = []
    for y in range(size):
        for x in range(size):
            fine = hash2i(x, y) * .60 + hash2i((x + 1) % size, y) * .20 + hash2i(x, (y + 1) % size) * .20
            heights.append(hash2i(x >> 1, y >> 1) * .35 + fine * .65)
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            dx = heights[y * size + (x + 1) % size] - heights[y * size + (x + size - 1) % size]
            dy = heights[((y + 1) % size) * size + x] - heights[((y + size - 1) % size) * size + x]
            row += bytes((byte(128.0 - dx * 52.0), byte(128.0 - dy * 52.0), 248))
        rows.append(bytes(row))
    return size, size, rows


def heel_stack():
    """skater.gd _get_heel_textures' normal: one lamination slope per row."""
    width, height = 16, 64
    rows = []
    for y in range(height):
        slope = math.cos(float(y) * 1.15)
        rows.append(bytes((128, byte(128.0 - slope * 48.0), 246)) * width)
    return width, height, rows


def png(path, image):
    width, height, rows = image
    raw = b"".join(b"\x00" + row for row in rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

    with open(path, "wb") as out:
        out.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                  + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def textures():
    """Both normals as PNGs under Intermediate/SkateTextures, imported into /Game/Generated/Textures."""
    folder = os.path.join(PROJECT, "Intermediate", "SkateTextures")
    os.makedirs(folder, exist_ok=True)
    made = {}
    for name, image in (("T_BootGrain_N", boot_grain()), ("T_HeelStack_N", heel_stack())):
        path = os.path.join(folder, name + ".png")
        png(path, image)
        task = unreal.AssetImportTask()
        task.filename = path
        task.destination_path = TEXTURES
        task.destination_name = name
        task.replace_existing = True
        task.automated = True
        task.save = False
        tools.import_asset_tasks([task])
        texture = assets.load_asset(TEXTURES + "/" + name)
        if not texture:
            log("skate texture %s did not import" % name)
            continue
        texture.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_NORMALMAP)
        texture.set_editor_property("srgb", False)
        texture.set_editor_property("flip_green_channel", True)
        assets.save_loaded_asset(texture, False)
        made[name] = texture
    log("skate textures: %s" % sorted(made))
    return made


def dress(made):
    """Every skater's own boot and heel instances under /Game/Generated wear the grain and laminations."""
    dressed = 0
    for path in assets.list_assets(GENERATED, recursive=True, include_folder=False):
        data = assets.find_asset_data(path)
        if data.asset_class_path.asset_name != "MaterialInstanceConstant":
            continue
        name = str(data.asset_name).lower()
        for prefix, texture, scale, tiles in LOOKS:
            if not name.startswith(prefix) or texture not in made:
                continue
            instance = assets.load_asset(path)
            mel.set_material_instance_static_switch_parameter_value(instance, "bHasNormalTexture", True)
            mel.set_material_instance_texture_parameter_value(instance, "NormalTexture", made[texture])
            mel.set_material_instance_vector_parameter_value(instance, "NormalTexture_OffsetScale", unreal.LinearColor(0.0, 0.0, tiles, tiles))
            mel.set_material_instance_scalar_parameter_value(instance, "NormalScale", scale)
            mel.update_material_instance(instance)
            assets.save_loaded_asset(instance, False)
            dressed += 1
    log("skate leather: %d boot and heel materials wear grain and laminations" % dressed)
    return dressed


if __name__ == "__main__":
    dress(textures())
