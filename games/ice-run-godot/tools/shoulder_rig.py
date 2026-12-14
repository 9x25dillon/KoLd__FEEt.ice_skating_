"""Optional collarbone rig and smooth upper-chest weights for the atelier export.

All original bone rest transforms, topology and facial shape keys survive.
Values are authored from visual reference, not a fitted anatomical model.
"""

import bpy
from mathutils import Vector

CLAVICLES = ("ClavicleL", "ClavicleR")


def smooth(a: float, b: float, value: float) -> float:
    t = max(0.0, min(1.0, (value-a)/(b-a)))
    return t*t*(3-2*t)


def refine_shoulders(rig: bpy.types.Object) -> dict[str, object]:
    if any(name in rig.data.bones for name in CLAVICLES):
        raise ValueError("Shoulder refinement expects the original, unmodified athlete")
    world = rig.matrix_world.copy()
    inverse = world.inverted()
    neck = world @ rig.data.bones["Head"].head_local
    shoulders = {side: world @ rig.data.bones["Arm"+side].head_local for side in ("L", "R")}
    half_width = abs(shoulders["L"].x-shoulders["R"].x)*.5
    shoulder_z = (shoulders["L"].z+shoulders["R"].z)*.5
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for side in ("L", "R"):
        arm = rig.data.edit_bones["Arm"+side]
        clavicle = rig.data.edit_bones.new("Clavicle"+side)
        sign = 1 if shoulders[side].x > 0 else -1
        root = Vector((sign*half_width*.18, neck.y-.015, shoulder_z-.015))
        clavicle.head = inverse @ root
        clavicle.tail = arm.head.copy()
        clavicle.parent = rig.data.edit_bones["Spine"]
        clavicle.use_connect = False
        arm.parent = clavicle
        arm.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    touched, clavicle_vertices, costume_head_removed = 0, 0, 0
    deform_names = set(rig.data.bones.keys())
    allowed = {"Warm porcelain", "Midnight plum satin", "Illusion sleeve", "Champagne crystals"}
    costume = allowed-{"Warm porcelain"}
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH" or not any(m.type == "ARMATURE" and m.object == rig for m in obj.modifiers):
            continue
        material_at: dict[int, set[str]] = {}
        for polygon in obj.data.polygons:
            material = obj.data.materials[polygon.material_index]
            if material and material.name in allowed:
                for index in polygon.vertices:
                    material_at.setdefault(index, set()).add(material.name)
        groups = {g.index: g.name for g in obj.vertex_groups if g.name in deform_names}
        named_groups = {g.name: g for g in obj.vertex_groups}
        for name in (*CLAVICLES, "Spine"):
            if name not in named_groups:
                named_groups[name] = obj.vertex_groups.new(name=name)
        for vertex in obj.data.vertices:
            if vertex.index not in material_at:
                continue
            point = obj.matrix_world @ vertex.co
            if point.z < shoulder_z-.19 or point.z > neck.z+.07:
                continue
            original = {groups[g.group]: g.weight for g in vertex.groups if g.group in groups and g.weight > 0}
            if not original:
                continue
            weights = original.copy()
            lateral = abs(point.x)
            side = "L" if point.x > 0 else "R"
            # Head turning must not carry the bodice or its bound neckline.
            # On bare skin, fade through the lower neck rather than make a seam.
            head_share = 1-smooth(neck.z-.045, neck.z+.035, point.z)
            if material_at[vertex.index] & costume:
                head_share = 1.0
            transfer = weights.get("Head", 0)*head_share
            weights["Head"] = weights.get("Head", 0)-transfer
            weights["Spine"] = weights.get("Spine", 0)+transfer
            if transfer > .00001 and material_at[vertex.index] & costume:
                costume_head_removed += 1
            # Central upper chest belongs to the ribcage, not either arm.
            central = (1-smooth(half_width*.22, half_width*.58, lateral))
            central *= 1-smooth(neck.z-.015, neck.z+.04, point.z)
            for name in ("ArmL", "ArmR", "ForearmL", "ForearmR", "HandL", "HandR"):
                transfer = weights.get(name, 0)*central
                weights[name] = weights.get(name, 0)-transfer
                weights["Spine"] = weights.get("Spine", 0)+transfer
            # A broad collarbone-to-deltoid blend keeps the shoulder round when
            # the upper arm rotates; spatial falloffs also cover duplicated seams.
            mask = smooth(shoulder_z-.12, shoulder_z-.025, point.z)
            mask *= 1-smooth(shoulder_z+.025, neck.z+.055, point.z)
            mask *= smooth(half_width*.28, half_width*.65, lateral)
            mask *= 1-smooth(half_width*1.05, half_width*1.6, lateral)
            clavicle = "Clavicle"+side
            for name, share in (("Spine", .75), ("Arm"+side, .50)):
                transfer = weights.get(name, 0)*mask*share
                weights[name] = weights.get(name, 0)-transfer
                weights[clavicle] = weights.get(clavicle, 0)+transfer
            strongest = sorted(((n, w) for n, w in weights.items() if w > .000001), key=lambda pair: pair[1], reverse=True)[:4]
            total = sum(w for _, w in strongest)
            if total < .00001:
                raise ValueError("Upper-body vertex lost its deform weights")
            weights = {n: w/total for n, w in strongest}
            if max(abs(weights.get(n, 0)-original.get(n, 0)) for n in set(weights) | set(original)) < .000001:
                continue
            for group in list(vertex.groups):
                if group.group in groups:
                    obj.vertex_groups[group.group].remove([vertex.index])
            for name, weight in weights.items():
                named_groups[name].add([vertex.index], weight, "REPLACE")
            touched += 1
            if weights.get(clavicle, 0) > .000001:
                clavicle_vertices += 1
    if touched == 0 or clavicle_vertices == 0:
        raise ValueError("No upper-body vertices received the optional shoulder rig")
    return {
        "added_bones": list(CLAVICLES), "retouched_vertices": touched,
        "clavicle_weighted_vertices": clavicle_vertices,
        "costume_vertices_freed_from_head": costume_head_removed,
        "shoulder_half_width_m": half_width, "shoulder_height_m": shoulder_z,
        "notes": "Artist-authored weights; original bones/topology/Blink retained. Not fitted mocap.",
    }
