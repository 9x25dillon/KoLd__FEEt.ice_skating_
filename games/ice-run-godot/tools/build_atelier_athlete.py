"""Build an additive, rigged atelier athlete from the existing CC0-based GLB.

Run with Blender, not system Python:
  blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
    --python games/ice-run-godot/tools/build_atelier_athlete.py -- \
    --preview-dir /tmp/edgework-atelier-preview

The original GLB and .blend are never written. SVG art becomes small skinned
meshes, not a decal tied to the camera. A packed .blend remains editable.
Optional previews re-import the exported GLB: these are authored Blender pose
studies, NOT captures of the game's animation or measurements of biomechanics.
"""

import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import struct
import shutil
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from atelier_motif import read_motif
from shoulder_rig import refine_shoulders, CLAVICLES

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/source/atelier"
ORIGINAL = ROOT / "assets/generated/skater-athlete.glb"
OUTPUT = ROOT / "assets/generated/skater-athlete-atelier.glb"
SVG = SOURCE / "aurora-embroidery.svg"
THREAD = "Atelier embroidery"
SIDES = 6


def import_athlete(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    rigs = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    if len(rigs) != 1:
        raise ValueError(f"Expected one athlete armature, found {len(rigs)}")
    return rigs[0]


def inventory():
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    triangles = 0
    for obj in meshes:
        obj.data.calc_loop_triangles()
        triangles += len(obj.data.loop_triangles)
    return {
        "triangles": triangles,
        "mesh_objects": len(meshes),
        "bones": sorted(b.name for o in bpy.context.scene.objects if o.type == "ARMATURE" for b in o.data.bones),
        "morph_targets": sorted({k.name for o in meshes if o.data.shape_keys for k in o.data.shape_keys.key_blocks if k != o.data.shape_keys.reference_key}),
        "materials": sorted({m.name for o in meshes for m in o.data.materials if m}),
    }


def rest_frames(rig):
    return {bone.name: rig.matrix_world @ bone.matrix_local for bone in rig.data.bones}


def principled(material):
    if material and material.use_nodes:
        return next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    return None


def refine_materials():
    for mat in bpy.data.materials:
        node = principled(mat)
        if not node:
            continue
        if mat.name in {"Midnight plum satin", "Flowing skirt satin", "Illusion sleeve"}:
            node.inputs["Metallic"].default_value = 0.0
            node.inputs["Roughness"].default_value = .46 if mat.name == "Midnight plum satin" else .58
        elif mat.name in {"Skin-tone tights", "Tights over boot", "Tights over collar"}:
            node.inputs["Metallic"].default_value = 0.0
            node.inputs["Roughness"].default_value = .64
        elif mat.name == "Warm porcelain":
            node.inputs["Roughness"].default_value = .46
        elif mat.name == "Champagne crystals":
            node.inputs["Roughness"].default_value = .24
        if mat.name == "Eyes":
            # Iris UVs deliberately run outside 0..1 on the surrounding sclera.
            # Clamp the edge instead of repeating the iris around the eyeball.
            for image_node in mat.node_tree.nodes:
                if image_node.type == "TEX_IMAGE":
                    image_node.extension = "EXTEND"
    material = bpy.data.materials.new(THREAD)
    material.use_nodes = True
    shader = principled(material)
    shader.inputs["Base Color"].default_value = (.8, .57, .29, 1)
    shader.inputs["Metallic"].default_value = .65
    shader.inputs["Roughness"].default_value = .32
    return material


class GarmentSurface:
    """Rest-space front bodice raycasts with barycentric deform-weight transfer."""

    def __init__(self, rig):
        self.positions, self.weights, self.faces = [], [], []
        names = set(rig.data.bones.keys())
        for obj in bpy.context.scene.objects:
            if obj.type != "MESH":
                continue
            mesh = obj.data
            mesh.calc_loop_triangles()
            slots = {i for i, m in enumerate(mesh.materials) if m and m.name == "Midnight plum satin"}
            groups = {g.index: g.name for g in obj.vertex_groups if g.name in names}
            for tri in mesh.loop_triangles:
                if tri.material_index not in slots:
                    continue
                start = len(self.positions)
                for vertex_id in tri.vertices:
                    vertex = mesh.vertices[vertex_id]
                    self.positions.append(obj.matrix_world @ vertex.co)
                    self.weights.append({groups[g.group]: g.weight for g in vertex.groups if g.group in groups and g.weight > 0})
                self.faces.append((start, start+1, start+2))
        if not self.faces:
            raise ValueError("No Midnight plum satin garment surface found")
        self.bvh = BVHTree.FromPolygons(self.positions, self.faces, all_triangles=True)
        self.low = Vector(tuple(min(p[k] for p in self.positions) for k in range(3)))
        self.high = Vector(tuple(max(p[k] for p in self.positions) for k in range(3)))
        self.hits = 0
        self.misses = 0

    def project(self, point, view):
        u, v = (point[0]-view[0])/view[2], (point[1]-view[1])/view[3]
        x = self.low.x + (.06+.88*u)*(self.high.x-self.low.x)
        z = self.low.z + (.06+.88*(1-v))*(self.high.z-self.low.z)
        location, normal, index, _ = self.bvh.ray_cast(Vector((x, self.low.y-1, z)), Vector((0, 1, 0)))
        if index is None:
            self.misses += 1
            return None
        self.hits += 1
        ids = self.faces[index]
        a, b, c = (self.positions[i] for i in ids)
        ab, ac, ap = b-a, c-a, location-a
        aa, bb, cc = ab.dot(ab), ab.dot(ac), ac.dot(ac)
        denominator = aa*cc-bb*bb
        if abs(denominator) < 1e-20:
            raise ValueError("Degenerate garment triangle under embroidery")
        wb = (cc*ap.dot(ab)-bb*ap.dot(ac))/denominator
        wc = (aa*ap.dot(ac)-bb*ap.dot(ab))/denominator
        weights = defaultdict(float)
        for vertex_id, fraction in zip(ids, (1-wb-wc, wb, wc)):
            for name, value in self.weights[vertex_id].items():
                weights[name] += max(0, fraction)*value
        strongest = sorted(weights.items(), key=lambda pair: pair[1], reverse=True)[:4]
        total = sum(weight for _, weight in strongest)
        if total < 1e-8:
            raise ValueError("Garment is missing deform weights")
        if normal.y > 0:
            normal = -normal
        return location, normal.normalized(), {name: value/total for name, value in strongest}


class OrnamentMesh:
    def __init__(self):
        self.vertices, self.faces, self.weights = [], [], []

    def vertex(self, position, weights):
        self.vertices.append(position)
        self.weights.append(weights)

    def tube(self, samples, radius):
        if len(samples) < 2:
            return
        start = len(self.vertices)
        for i, (position, normal, weights) in enumerate(samples):
            tangent = samples[min(i+1, len(samples)-1)][0]-samples[max(0, i-1)][0]
            side = tangent.cross(normal).normalized()
            if side.length_squared < .5:
                raise ValueError("Collapsed embroidery segment")
            center = position + normal*radius*.7
            for j in range(SIDES):
                angle = math.tau*j/SIDES
                self.vertex(center + radius*(math.cos(angle)*side + math.sin(angle)*normal), weights)
        for i in range(len(samples)-1):
            for j in range(SIDES):
                a = start+i*SIDES+j
                b = start+i*SIDES+(j+1)%SIDES
                self.faces.append((a, a+SIDES, b+SIDES, b))
        self.faces.append(tuple(start+j for j in range(SIDES)))
        end = start+(len(samples)-1)*SIDES
        self.faces.append(tuple(end+j for j in reversed(range(SIDES))))

    def stone(self, sample, radius):
        position, normal, weights = sample
        side = Vector((1, 0, 0)).cross(normal).normalized()
        across = normal.cross(side).normalized()
        start = len(self.vertices)
        self.vertex(position+normal*radius*1.15, weights)
        for j in range(8):
            angle = math.tau*j/8
            self.vertex(position+normal*.0003+radius*(math.cos(angle)*side+math.sin(angle)*across), weights)
        self.vertex(position-normal*.0001, weights)
        for j in range(8):
            a, b = start+1+j, start+1+(j+1)%8
            self.faces.extend(((start, a, b), (start+9, b, a)))

    def create(self, name, rig, material, smooth):
        if not self.vertices:
            raise ValueError(f"Empty ornament: {name}")
        inverse = rig.matrix_world.inverted()
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([inverse @ v for v in self.vertices], [], self.faces)
        mesh.materials.append(material)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = rig
        obj.matrix_basis = Matrix.Identity(4)
        groups = {name: obj.vertex_groups.new(name=name) for name in sorted({n for w in self.weights for n in w})}
        for vertex, weights in enumerate(self.weights):
            for name, weight in weights.items():
                groups[name].add([vertex], weight, "REPLACE")
        modifier = obj.modifiers.new("Follow athlete rig", "ARMATURE")
        modifier.object = rig
        for polygon in mesh.polygons:
            polygon.use_smooth = smooth
        return obj


def embroidery(rig, material):
    motif = read_motif(SVG)
    surface = GarmentSurface(rig)
    view = motif["view_box"]
    scale = .88*(surface.high.x-surface.low.x)/view[2]
    threads, stones = OrnamentMesh(), OrnamentMesh()
    for points, width in motif["strokes"]:
        segment = []
        radius = max(.00035, min(.0008, width*scale*.5))
        for point in points:
            sample = surface.project(point, view)
            if sample:
                segment.append(sample)
            else:
                threads.tube(segment, radius)
                segment = []
        threads.tube(segment, radius)
    for x, y, r in motif["stones"]:
        sample = surface.project((x, y), view)
        if sample:
            stones.stone(sample, max(.0008, min(.002, r*scale)))
    if surface.misses/max(1, surface.hits+surface.misses) > .15:
        raise ValueError("More than 15% of SVG samples miss the garment; adjust the motif mapping")
    threads.create("Aurora embroidered threads", rig, material, True)
    crystal = bpy.data.materials.get("Champagne crystals")
    if crystal is None:
        raise ValueError("The athlete must have its crystal material")
    stones.create("Aurora hand-set stones", rig, crystal, False)
    return {"projected_samples": surface.hits, "missed_samples": surface.misses, "thread_paths": len(motif["strokes"]), "stone_sites": len(motif["stones"])}


def aim_bone(rig, name, head, tail):
    bone = rig.pose.bones.get(name)
    if bone is None:
        return
    rest = bone.bone.matrix_local
    rotation = rest.to_3x3().col[1].rotation_difference((tail-head).normalized())
    transform = (rotation.to_matrix() @ rest.to_3x3()).to_4x4()
    transform.translation = head
    bone.matrix = transform
    bpy.context.view_layer.update()


def pose_study(rig, kind):
    # In armature space; imported glTF bones may not share world up.
    inv = rig.matrix_world.inverted().to_3x3()
    down, forward = inv @ Vector((0, 0, -1)), inv @ Vector((0, -1, 0))
    right = inv @ Vector((1, 0, 0))
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    if kind.startswith("flex"):
        # Lower the pelvis but retain each rest ankle position: the blades stay
        # planted while the thigh/shin form a bent two-segment chain.
        hips = rig.pose.bones["Hips"]
        transform = hips.matrix.copy()
        transform.translation += down*.085
        hips.matrix = transform
        bpy.context.view_layer.update()
        spine = rig.pose.bones["Spine"]
        head = spine.head.copy()
        target = (-down+forward*.22+right*.12).normalized()
        aim_bone(rig, "Spine", head, head+target*spine.length)
        for suffix in ("L", "R"):
            thigh, shin = rig.pose.bones["Thigh"+suffix], rig.pose.bones["Shin"+suffix]
            foot = rig.data.bones["Foot"+suffix]
            hip, ankle = thigh.head.copy(), foot.head_local.copy()
            delta = ankle-hip
            direction = delta.normalized()
            upper, lower = thigh.length, shin.length
            reach = max(abs(upper-lower)+.0001, min(delta.length, upper+lower-.0001))
            bend = (forward-direction*forward.dot(direction)).normalized()
            along = (upper*upper-lower*lower+reach*reach)/(2*reach)
            knee = hip+direction*along+bend*math.sqrt(max(0, upper*upper-along*along))
            aim_bone(rig, thigh.name, hip, knee)
            aim_bone(rig, shin.name, knee, ankle)
            aim_bone(rig, foot.name, ankle, ankle+foot.tail_local-foot.head_local)
    for suffix, sign in (("L", 1), ("R", -1)):
        arm = rig.pose.bones.get("Arm"+suffix)
        forearm = rig.pose.bones.get("Forearm"+suffix)
        hand = rig.pose.bones.get("Hand"+suffix)
        if not (arm and forearm and hand):
            continue
        shoulder = arm.head.copy()
        upper_length, lower_length = arm.length, forearm.length
        direction = (down*.94+right*sign*.34).normalized()
        elbow = shoulder+direction*upper_length
        aim_bone(rig, arm.name, shoulder, elbow)
        wrist = elbow+(direction+forward*.12).normalized()*lower_length
        aim_bone(rig, forearm.name, elbow, wrist)
        aim_bone(rig, hand.name, wrist, wrist+direction*hand.length)
    bpy.context.view_layer.update()
    if kind.startswith("flex"):
        settle_preview_skirt(rig)


def settle_preview_skirt(rig):
    """Static capsule clearance for study images only, not the runtime cloth sim.

    Follows skater.gd's panel lengths and outward/upward clearance convention.
    No new rig or deformed rest mesh is exported: this runs after GLB re-import.
    """
    world, inverse = rig.matrix_world, rig.matrix_world.inverted()
    bones = sorted((b for b in rig.pose.bones if b.name.startswith("Skirt")), key=lambda b: b.name)
    if not bones:
        return
    hip = world @ rig.pose.bones["Hips"].head
    hem = (world @ rig.data.bones["ThighL"].head_local).z-.205
    pivots, tips, lengths = [], [], []
    for bone in bones:
        rest = world @ bone.bone.head_local
        rest_direction = (world.to_3x3() @ bone.bone.matrix_local.to_3x3().col[1]).normalized()
        length = (rest.z-hem)/max(.2, -rest_direction.z)
        pivot = world @ bone.head
        direction = (world.to_3x3() @ bone.matrix.to_3x3().col[1]).normalized()
        pivots.append(pivot)
        tips.append(pivot+direction*length)
        lengths.append(length)
    gap = (tips[0]-tips[1]).length
    capsules = []
    for suffix in ("L", "R"):
        for name, radius in (("Thigh", .085), ("Shin", .055)):
            bone = rig.pose.bones[name+suffix]
            capsules.append((world @ bone.head, world @ bone.tail, radius+.03))

    def penetration(point):
        deepest = 0
        for a, b, radius in capsules:
            segment = b-a
            t = max(0, min(1, (point-a).dot(segment)/max(1e-8, segment.length_squared)))
            deepest = max(deepest, radius-(point-a-t*segment).length)
        return deepest

    count = len(bones)
    for _ in range(18):
        for i in range(count):
            j = (i+1)%count
            between = tips[j]-tips[i]
            wanted = max(gap*.55, min(between.length, gap*1.7))
            if between.length > .0001:
                correction = between.normalized()*(between.length-wanted)*.5
                tips[i] += correction
                tips[j] -= correction
        for i in range(count):
            j = (i+1)%count
            for reach in (.35, .5, .75, 1.0):
                point = pivots[i].lerp(tips[i], reach)
                midpoint = (point+pivots[j].lerp(tips[j], reach))*.5
                for site, neighbours in ((point, (i,)), (midpoint, (i, j))):
                    depth = penetration(site)
                    if depth <= 0:
                        continue
                    outward = site-hip
                    outward.z = 0
                    push = (outward.normalized()*.8+Vector((0, 0, .45)))*depth/reach
                    for neighbour in neighbours:
                        tips[neighbour] += push
            hanging = tips[i]-pivots[i]
            if hanging.length > lengths[i]:
                hanging *= lengths[i]/hanging.length
            hanging.z = min(hanging.z, -.07)
            tips[i] = pivots[i]+hanging
    for bone, pivot, tip in zip(bones, pivots, tips):
        aim_bone(rig, bone.name, inverse @ pivot, inverse @ tip)


def studio(samples, resolution):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    # CPU is deliberate: the workstation's single GPU is shared with local agents.
    scene.cycles.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 8
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Atelier studio world")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.11, .15, .22, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .28
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -.5
    for name, position, power, size, color in (
        ("Softbox key", (-2.4, -3.2, 3.6), 420, 2.4, (1, .88, .76)),
        ("Softbox fill", (2.6, -2, 2), 170, 2.8, (.70, .82, 1)),
        ("Cool rim", (.3, 2.5, 3.2), 600, 2.0, (.65, .82, 1)),
    ):
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.shape, data.size, data.color = power, "DISK", size, color
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = position
        obj.rotation_euler = (Vector((0, 0, 1.15))-obj.location).to_track_quat("-Z", "Y").to_euler()
    camera = bpy.data.objects.new("Atelier portrait camera", bpy.data.cameras.new("Atelier portrait camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.lens = 85
    return camera


def studio_floor():
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.004))
    floor = bpy.context.object
    floor.name = "Preview floor — not exported"
    material = bpy.data.materials.new("Studio ice")
    material.use_nodes = True
    shader = principled(material)
    shader.inputs["Base Color"].default_value = (.07, .12, .16, 1)
    shader.inputs["Roughness"].default_value = .28
    floor.data.materials.append(material)


def preview(path, output, kind, samples, resolution):
    rig = import_athlete(path)
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                key.value = 0
    pose_study(rig, kind)
    camera = studio(samples, resolution)
    if kind == "portrait":
        target, location = (0, -.02, 1.37), (.34, -2.2, 1.53)
    else:
        studio_floor()
        target = (0, -.02, .80)
        location = (4.9, -1.4, 1.35) if kind == "flex-side" else (1.4, -4.9, 1.35)
    camera.location = location
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = str(output)
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview-dir", type=Path)
    parser.add_argument("--save-baseline", type=Path, help="Preserve the existing atelier GLB once, before refinement; never overwrite this comparison copy")
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--resolution", type=int, default=1024)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    if not 1 <= args.samples <= 512 or not 256 <= args.resolution <= 4096:
        parser.error("samples must be 1..512 and resolution 256..4096")
    if args.save_baseline and not args.save_baseline.exists():
        if not OUTPUT.is_file():
            parser.error("Build the original atelier export before saving a comparison baseline")
        args.save_baseline.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(OUTPUT, args.save_baseline)
    rig = import_athlete(ORIGINAL)
    before = inventory()
    original_rest = rest_frames(rig)
    rigging = refine_shoulders(rig)
    expected_bones = sorted(before["bones"]+list(CLAVICLES))
    art = embroidery(rig, refine_materials())
    after = inventory()
    added = after["triangles"]-before["triangles"]
    if added > 24000 or after["bones"] != expected_bones or after["morph_targets"] != before["morph_targets"]:
        raise ValueError("Atelier budget or skeleton/morph preservation failed")
    SOURCE.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / "athlete-atelier.blend"))
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        if obj.type in {"ARMATURE", "MESH"}:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB", use_selection=True,
                              export_animations=False, export_apply=False, export_morph=True,
                              export_skins=True, export_def_bones=False)
    exported_rig = import_athlete(OUTPUT)
    roundtrip = inventory()
    if roundtrip["bones"] != expected_bones or roundtrip["morph_targets"] != before["morph_targets"]:
        raise ValueError("Export round-trip changed the athlete skeleton or morph targets")
    exported_rest = rest_frames(exported_rig)
    rest_position_error = max((original_rest[n].translation-exported_rest[n].translation).length for n in original_rest)
    rest_matrix_error = max(abs(original_rest[n][r][c]-exported_rest[n][r][c]) for n in original_rest for r in range(4) for c in range(4))
    if rest_position_error > .00001 or rest_matrix_error > .0001:
        raise ValueError("Export round-trip changed the skeleton's rest transforms")
    ornaments = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith("Aurora ")]
    if len(ornaments) != 2:
        raise ValueError("Export lost an embroidery mesh")
    for obj in ornaments:
        if not any(m.type == "ARMATURE" and m.object for m in obj.modifiers):
            raise ValueError("Export lost the embroidery's armature binding")
        for vertex in obj.data.vertices:
            weights = [g.weight for g in vertex.groups if g.weight > 0]
            if not weights or len(weights) > 4 or abs(sum(weights)-1) > .0001:
                raise ValueError("Export lost normalized embroidery skin weights")
    binary = OUTPUT.read_bytes()
    json_length = struct.unpack_from("<I", binary, 12)[0]
    gltf = json.loads(binary[20:20+json_length])
    eye = next(m for m in gltf["materials"] if m["name"] == "Eyes")
    eye_texture = gltf["textures"][eye["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    eye_sampler = gltf["samplers"][eye_texture["sampler"]]
    if eye_sampler.get("wrapS") != 33071 or eye_sampler.get("wrapT") != 33071:
        raise ValueError("Iris texture lost its clamp-to-edge sampler during export")
    manifest = {
        "source": str(ORIGINAL.relative_to(ROOT)), "output": str(OUTPUT.relative_to(ROOT)),
        "motif": str(SVG.relative_to(ROOT)), "motif_sha256": hashlib.sha256(SVG.read_bytes()).hexdigest(),
        "source_sha256": hashlib.sha256(ORIGINAL.read_bytes()).hexdigest(),
        "blender": bpy.app.version_string, "before": before, "after_export": roundtrip,
        "added_triangles": added, "embroidery": art, "eye_sampler": eye_sampler, "shoulder_rig": rigging,
        "max_rest_position_error_m": rest_position_error, "max_rest_matrix_component_error": rest_matrix_error,
        "notes": ["Original athlete retained", "Weights barycentrically sampled from the dress, at most four per ornament vertex",
                  "Two optional clavicles added; original bone rest transforms and Blink retained",
                  "Preview poses are authored Blender studies, not game captures or biomechanical measurements",
                  "Bent-knee preview uses static panel/capsule clearance, not Godot cloth dynamics"],
    }
    (SOURCE / "athlete-atelier.json").write_text(json.dumps(manifest, indent=2)+"\n")
    print("ATELIER_BUILD "+json.dumps(manifest))
    if args.preview_dir:
        args.preview_dir.mkdir(parents=True, exist_ok=True)
        preview(ORIGINAL, args.preview_dir / "before-portrait.png", "portrait", args.samples, args.resolution)
        preview(OUTPUT, args.preview_dir / "after-portrait.png", "portrait", args.samples, args.resolution)
        preview(OUTPUT, args.preview_dir / "after-flex.png", "flex", args.samples, args.resolution)
        preview(OUTPUT, args.preview_dir / "after-flex-side.png", "flex-side", args.samples, args.resolution)


if __name__ == "__main__":
    main()
