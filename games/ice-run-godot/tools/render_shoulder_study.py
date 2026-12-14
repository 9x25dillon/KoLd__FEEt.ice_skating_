"""Render the real Godot shoulder deformation transforms on before/after GLBs.

No reference images or clips are embedded. The JSON contains authored study
motion exported by shoulder_study.gd, not a tracked athlete performance.
"""

import argparse
import json
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_atelier_athlete import import_athlete, studio, ROOT

BODY_TO_BLENDER = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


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


def render_variant(model: Path, variant: str, study: dict, args: argparse.Namespace, frames: list[int]) -> float:
    rig = import_athlete(model)
    inverse = rig.matrix_world.inverted()
    rest = {bone.name: rig.matrix_world @ bone.matrix_local for bone in rig.data.bones}
    bones = sorted(rig.pose.bones, key=depth)
    camera = studio(args.samples, args.resolution)
    bpy.context.scene.render.resolution_y = round(args.resolution*1.25)
    camera.data.lens = 70
    camera.location = (.18, -3.45, 1.5)
    camera.rotation_euler = (Vector((0, 0, 1.4))-camera.location).to_track_quat("-Z", "Y").to_euler()
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                key.value = 0
    folder = args.out/variant
    folder.mkdir(parents=True, exist_ok=True)
    drift = 0.0
    for index in frames:
        pose = study["frames"][index][variant]
        targets = {}
        for bone in bones:
            if bone.name not in pose:
                raise ValueError(f"Pose recording is missing {bone.name}")
            delta = BODY_TO_BLENDER @ unpack(pose[bone.name]) @ BODY_TO_BLENDER.inverted()
            target = inverse @ delta @ rest[bone.name]
            targets[bone.name] = target
            bone.matrix = target
            bpy.context.view_layer.update()
        for bone in bones:
            drift = max(drift, (bone.matrix.translation-targets[bone.name].translation).length)
        if drift > .0001:
            raise ValueError(f"Blender no longer matches the recorded Godot joint positions: {drift}")
        bpy.context.scene.render.filepath = str(folder/f"frame-{index:04d}.png")
        bpy.ops.render.render(write_still=True)
        print(f"SHOULDER_RENDER {variant} {index+1}/{len(study['frames'])}", flush=True)
    return drift


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--poses", type=Path, required=True)
    parser.add_argument("--before", type=Path, required=True)
    parser.add_argument("--after", type=Path, default=ROOT/"assets/generated/skater-athlete-atelier.glb")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--frames", help="Comma-separated sample indexes; omit to render the entire moving study")
    parser.add_argument("--resolution", type=int, default=512)
    parser.add_argument("--samples", type=int, default=12)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    if not 256 <= args.resolution <= 2048 or not 1 <= args.samples <= 128:
        parser.error("Resolution must be 256..2048, samples 1..128")
    study = json.loads(args.poses.read_text())
    frames = [int(value) for value in args.frames.split(",")] if args.frames else list(range(len(study["frames"])))
    if not frames or min(frames) < 0 or max(frames) >= len(study["frames"]):
        parser.error("Requested frame is outside the recorded study")
    before = render_variant(args.before, "before", study, args, frames)
    after = render_variant(args.after, "after", study, args, frames)
    (args.out/"render.json").write_text(json.dumps({
        "fps": study["fps"], "frames": frames, "resolution": [args.resolution, round(args.resolution*1.25)],
        "max_joint_replay_error_m": max(before, after), "max_shoulder_shift_m": study["max_shoulder_shift_m"],
        "source": study["source"], "note": "Game actor bone motion under Blender studio shading; not a gameplay capture or mocap fit",
    }, indent=2)+"\n")


if __name__ == "__main__":
    main()
