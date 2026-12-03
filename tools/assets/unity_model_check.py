"""Compare a runtime GLB with a Blender FBX export for Unity, and optionally a source FBX.

uv run --no-project --python 3.13 --with bpy==5.3.0 python tools/assets/unity_model_check.py \
    public/assets/raid/characters/hammer/models/hammer-default.glb \
    --source asset-sources/baked-fbx/hammer/hammer-default-scene.fbx

Exports go to .asset-work/unity-export/ (ignored). The report lists what each path keeps:
bones, deforming vertices, clips and frame ranges, images and their sizes, and file sizes.
"""

import argparse
import json
from pathlib import Path

import bpy


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def inventory(label: str, path: Path):
    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    weighted = sum(
        sum(1 for v in o.data.vertices if v.groups) for o in meshes if o.vertex_groups
    )
    images = sorted(
        {(i.name, i.size[0], i.size[1]) for i in bpy.data.images if i.size[0] > 0}
    )
    return {
        "label": label,
        "file": str(path),
        "bytes": path.stat().st_size,
        "bones": sum(len(a.data.bones) for a in armatures),
        "meshes": len(meshes),
        "vertices": sum(len(o.data.vertices) for o in meshes),
        "weightedVertices": weighted,
        "materials": len([m for m in bpy.data.materials if m.users]),
        "images": [f"{name} {w}x{h}" for name, w, h in images],
        "actions": {
            a.name: [round(a.frame_range[0], 2), round(a.frame_range[1], 2)]
            for a in bpy.data.actions
        },
    }


def import_model(path: Path):
    if path.suffix.lower() in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    else:
        bpy.ops.import_scene.fbx(filepath=str(path), use_anim=True)


def export_unity_fbx(target: Path):
    # Unity's FBX importer: metres, Y up, -Z forward, no leaf bones, all actions as takes,
    # textures embedded so the import does not depend on a sibling folder.
    target.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.fbx(
        filepath=str(target),
        apply_scale_options="FBX_SCALE_UNITS",
        axis_forward="-Z",
        axis_up="Y",
        add_leaf_bones=False,
        use_armature_deform_only=False,
        bake_anim=True,
        bake_anim_use_all_actions=True,
        bake_anim_use_nla_strips=False,
        bake_anim_force_startend_keying=True,
        path_mode="COPY",
        embed_textures=True,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("glb", type=Path)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--out", type=Path, default=Path(".asset-work/unity-export"))
    args = parser.parse_args()

    report = []
    reset()
    import_model(args.glb)
    report.append(inventory("runtime GLB (glTFast imports this)", args.glb))
    fbx = args.out / (args.glb.stem + ".fbx")
    export_unity_fbx(fbx)
    reset()
    import_model(fbx)
    report.append(inventory("Blender FBX export for Unity", fbx))
    if args.source and args.source.exists():
        reset()
        import_model(args.source)
        report.append(inventory("source FBX (local, not distributed)", args.source))
    text = json.dumps(report, indent=2, ensure_ascii=False)
    (args.out / (args.glb.stem + "-report.json")).write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
