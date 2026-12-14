"""Render the six-takeoff atlas from tools/takeoff_atlas.gd's exported bone transforms.

Rows are the jumps (T, S, Lo, F, Lz, A), columns the takeoff moments; each cell is the game
skater before (profiles and natural free foot off) and after (on), side by side, from a
three-quarter camera that shows the arms, the free foot and the shoulders' counter-rotation.

  node games/ice-run-godot/tools/takeoff_clip.mjs /tmp/t/clip.json
  godot4 --headless --path games/ice-run-godot --script res://tools/takeoff_atlas.gd -- --clip=/tmp/t/clip.json --out=/tmp/t/poses.json
  blender -b -P games/ice-run-godot/tools/render_takeoff_atlas.py -- --poses /tmp/t/poses.json --out /tmp/t/atlas

No reference images or clips are used: the motion is the sim's, the shapes are authored.
"""

import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_atelier_athlete import import_athlete, studio, ROOT

BODY_TO_BLENDER = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
VARIANTS = ("before", "after")


def unpack(values: list[float]) -> Matrix:
    return Matrix(((values[0], values[3], values[6], values[9]),
                   (values[1], values[4], values[7], values[10]),
                   (values[2], values[5], values[8], values[11]), (0, 0, 0, 1)))


def depth(bone: bpy.types.PoseBone) -> int:
    count = 0
    while bone.parent:
        count += 1
        bone = bone.parent
    return count


def pose_rig(rig, bones, rest, inverse, pose: dict) -> float:
    targets = {}
    for bone in bones:
        if bone.name not in pose:
            raise ValueError(f"Pose recording is missing {bone.name}")
        delta = BODY_TO_BLENDER @ unpack(pose[bone.name]) @ BODY_TO_BLENDER.inverted()
        targets[bone.name] = inverse @ delta @ rest[bone.name]
        bone.matrix = targets[bone.name]
        bpy.context.view_layer.update()
    return max((bone.matrix.translation-targets[bone.name].translation).length for bone in bones)


def tile_pixels(path: Path) -> numpy.ndarray:
    image = bpy.data.images.load(str(path))
    width, height = image.size
    pixels = numpy.array(image.pixels[:], dtype=numpy.float32).reshape(height, width, 4)
    bpy.data.images.remove(image)
    return pixels


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--poses", type=Path, required=True)
    parser.add_argument("--model", type=Path, default=ROOT/"assets/generated/skater-athlete-atelier.glb")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--resolution", type=int, default=320, help="Tile width; tiles are 1.25 times as tall")
    parser.add_argument("--samples", type=int, default=10)
    parser.add_argument("--view", choices=("three-quarter", "side", "front", "back"), default="three-quarter")
    parser.add_argument("--lens", type=float, default=75, help="Focal length; longer frames tighter")
    parser.add_argument("--aim", type=float, default=.95, help="Height the camera looks at, in metres (about .45 for the skates)")
    parser.add_argument("--rows", help="Comma-separated jump names to render, e.g. S,Lz; omit for all six")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    if not 160 <= args.resolution <= 1024 or not 1 <= args.samples <= 128:
        parser.error("Resolution must be 160..1024, samples 1..128")
    study = json.loads(args.poses.read_text())
    rows = study["rows"]
    if args.rows:
        wanted = args.rows.split(",")
        rows = [row for row in rows if row["name"] in wanted]
        if not rows:
            parser.error("None of the requested jumps are in the recording")
    rig = import_athlete(args.model)
    inverse = rig.matrix_world.inverted()
    rest = {bone.name: rig.matrix_world @ bone.matrix_local for bone in rig.data.bones}
    bones = sorted(rig.pose.bones, key=depth)
    camera = studio(args.samples, args.resolution)
    height = round(args.resolution*1.25)
    bpy.context.scene.render.resolution_y = height
    camera.data.lens = args.lens
    camera.location = {"three-quarter": (2.55, -2.75, 1.25), "side": (3.7, 0, 1.2),
                       "front": (.18, -3.7, 1.25), "back": (-.18, 3.7, 1.25)}[args.view]
    camera.rotation_euler = (Vector((0, 0, args.aim))-camera.location).to_track_quat("-Z", "Y").to_euler()
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                key.value = 0
    tiles = args.out/"tiles"
    tiles.mkdir(parents=True, exist_ok=True)
    drift = 0.0
    columns = len(rows[0]["columns"])
    atlas = numpy.zeros((len(rows)*height, columns*len(VARIANTS)*args.resolution, 4), dtype=numpy.float32)
    for r, row in enumerate(rows):
        for c, column in enumerate(row["columns"]):
            for v, variant in enumerate(VARIANTS):
                drift = max(drift, pose_rig(rig, bones, rest, inverse, column[variant]))
                if drift > .0001:
                    raise ValueError(f"Blender no longer matches the recorded Godot joint positions: {drift}")
                path = tiles/f"{row['name']}-{c}-{variant}.png"
                bpy.context.scene.render.filepath = str(path)
                bpy.ops.render.render(write_still=True)
                # Images are stored bottom row first: the first jump goes at the top.
                y = (len(rows)-1-r)*height
                x = (c*len(VARIANTS)+v)*args.resolution
                atlas[y:y+height, x:x+args.resolution] = tile_pixels(path)
                print(f"TAKEOFF_RENDER {row['name']} {column['label']} {variant}", flush=True)
    image = bpy.data.images.new("takeoff-atlas", atlas.shape[1], atlas.shape[0], alpha=True)
    image.pixels[:] = atlas.ravel()
    image.filepath_raw = str(args.out/"takeoff-atlas.png")
    image.file_format = "PNG"
    image.save()
    (args.out/"atlas.json").write_text(json.dumps({
        "rows": [{"name": row["name"], "landed": row["landed"], "fall": row["fall"], "calls": row["calls"]} for row in rows],
        "columns": [column["label"] for column in rows[0]["columns"]], "cell": list(VARIANTS),
        "view": args.view, "lens": args.lens, "aim": args.aim, "tile": [args.resolution, height], "max_joint_replay_error_m": drift,
        "source": study["source"],
        "note": "Game actor bone motion under Blender studio shading; not a gameplay capture or mocap fit",
    }, indent=2)+"\n")


if __name__ == "__main__":
    main()
