"""Rebind outfit pieces whose original scene bound them to the wrong bones, in the Blender archive.

Rildin's unreleased `skin3` binds its cape to a scramble of bones in the original MAX file: the
sword, the calves, the thighs, the head. The native Skin data reads the same, so there is no
original binding to recover. Every stride dragged parts of the cape with the legs and the sword,
and spikes swept out behind the feet. The cape bones are in the outfit's skin, and the default
outfit hangs its cape from them. Each vertex of a piece that hangs from a cape bone takes the
weights of the default cape's nearest surface point, interpolated across that triangle, as
Blender's Data Transfer does with "Nearest Face Interpolated".

The edit is saved into `.asset-work/player-release/Blender/<group>.blend` and recorded on the scene
as `archiveRepairs`; `assemble_player.py --outfits` bakes the outfit from it. Re-running gives the
same weights.

    uv run --no-project --python 3.13 --with bpy==5.3.0 python tools/assets/repair_archive.py rildin
"""

import argparse
from collections import defaultdict

import bpy
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

from library import WORK

# group: (outfit scene, scene lending its weights, bone prefix of the rebound pieces)
REBIND = {
    "rildin": [("rildin/rildin#skin3.max", "rildin/rildin#default.max", "cape")],
}
# Bones a vertex keeps, as the game's skinning reads four.
INFLUENCES = 4


def body(scene):
    meshes = [ob for ob in scene.objects if ob.type == "MESH" and ob.find_armature()]
    return max(meshes, key=lambda ob: len(ob.data.vertices))


def rest_points(scene, mesh):
    """Each vertex at rest, in its armature's space, so two scenes' bodies line up.

    Objects keep their placement only in the scene being shown, so each body is read on its own
    scene's first frame, as `assemble_player.py` bakes it, with the rig in its rest position.
    """
    window = bpy.context.window
    shown = window.scene
    window.scene = scene
    scene.frame_set(scene.frame_start)
    rig = mesh.find_armature()
    position = rig.data.pose_position
    rig.data.pose_position = "REST"
    graph = bpy.context.evaluated_depsgraph_get()
    graph.update()
    evaluated = mesh.evaluated_get(graph)
    to_rig = rig.matrix_world.inverted() @ mesh.matrix_world
    points = [to_rig @ v.co for v in evaluated.to_mesh().vertices]
    evaluated.to_mesh_clear()
    rig.data.pose_position = position
    window.scene = shown
    return points


def weights(mesh):
    names = {g.index: g.name for g in mesh.vertex_groups}
    return [{names[g.group]: g.weight for g in v.groups if g.weight > 0} for v in mesh.data.vertices]


def pieces(mesh, prefix):
    """The vertices of the connected pieces any of whose vertices hang from a `prefix` bone."""
    parent = list(range(len(mesh.data.vertices)))

    def root(v):
        while parent[v] != v:
            parent[v] = parent[parent[v]]
            v = parent[v]
        return v

    for polygon in mesh.data.polygons:
        first = polygon.vertices[0]
        for v in polygon.vertices[1:]:
            parent[root(v)] = root(first)
    members = defaultdict(list)
    for v in range(len(parent)):
        members[root(v)].append(v)
    shares = weights(mesh)
    return sorted(
        v
        for vertices in members.values()
        if any(bone.startswith(prefix) for v in vertices for bone in shares[v])
        for v in vertices
    )


def rebind(scene, target, lending, lender, prefix):
    lender_points = rest_points(lending, lender)
    lender_shares = weights(lender)
    lending = set(pieces(lender, prefix))
    lender.data.calc_loop_triangles()
    triangles = [
        tuple(t.vertices) for t in lender.data.loop_triangles if lending.issuperset(t.vertices)
    ]
    if not triangles:
        raise ValueError(f"No {prefix} surface on {lender.name}")
    tree = BVHTree.FromPolygons(lender_points, triangles)
    rig = target.find_armature().data.bones
    lender_rig = lender.find_armature().data.bones
    for bone in rig:
        if bone.name.startswith(prefix) and bone.name in lender_rig:
            if (bone.head_local - lender_rig[bone.name].head_local).length > 1e-3:
                raise ValueError(f"{bone.name} binds elsewhere in the lending scene")
    points = rest_points(scene, target)
    if len(points) != len(target.data.vertices) or len(lender_points) != len(lender.data.vertices):
        raise ValueError("A modifier changes the bodies' vertices")
    rebound = pieces(target, prefix)
    if not rebound:
        raise ValueError(f"No {prefix} piece on {target.name}")
    groups = target.vertex_groups
    for v in rebound:
        at, _, index, _ = tree.find_nearest(points[v])
        corners = triangles[index]
        blend = defaultdict(float)
        for corner, share in zip(
            corners, poly_3d_calc([lender_points[c] for c in corners], at)
        ):
            for bone, weight in lender_shares[corner].items():
                blend[bone] += share * weight
        strongest = sorted(blend.items(), key=lambda item: -item[1])[:INFLUENCES]
        total = sum(weight for _, weight in strongest)
        for group in groups:
            group.remove([v])
        for bone, weight in strongest:
            group = groups.get(bone) or groups.new(name=bone)
            group.add([v], weight / total, "REPLACE")
    return len(rebound)


def repair(group):
    path = WORK / "player-release" / "Blender" / f"{group}.blend"
    bpy.ops.wm.open_mainfile(filepath=str(path))
    scenes = {s["source_max"].lower(): s for s in bpy.data.scenes if "source_max" in s}
    for outfit, lending, prefix in REBIND[group]:
        target, lender = body(scenes[outfit]), body(scenes[lending])
        count = rebind(scenes[outfit], target, scenes[lending], lender, prefix)
        note = f"{prefix} pieces rebound from {lending} (tools/assets/repair_archive.py)"
        scenes[outfit]["archiveRepairs"] = note
        print(f"{outfit}: {count} vertices of {target.name} rebound from {lender.name}", flush=True)
    bpy.ops.wm.save_mainfile(filepath=str(path))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("groups", nargs="+", choices=sorted(REBIND))
    for name in parser.parse_args().groups:
        repair(name)
