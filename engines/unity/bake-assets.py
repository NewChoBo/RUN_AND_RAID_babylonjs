"""Bake every file a stage can name into the Unity project, under its path below `public`.

A model (`ModelSpec.url`), a ground texture or an ink's image is kept as
`Assets/Resources/StageAssets/<path without extension>` and listed by its path, such as
`assets/monsters/green-blob.glb`, in `stage-assets.json`: the page reads the list to know which
stages the build can draw, and the stage finds a file by the same path (StageAssets.cs).

Unity imports neither WebP images nor glTF's `EXT_texture_webp`, so WebP images become PNG and a
model's images, WebP or beside the file, are embedded in it (tools/engine/stage_assets.py, which
the Unreal bake shares). Menu pictures are left out: no stage names them. A file is written only
when its content changes, so Unity imports it again only then.

usage: bake-assets.py <public> <resources> <streaming assets>
"""

import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'engine'))
from stage_assets import bake_model, png, stage_files  # noqa: E402

# glTFast's importer, with legacy clips for pose layers (PracticeProject.Prepare checks the same).
MODEL_META = """fileFormatVersion: 2
guid: {guid}
ScriptedImporter:
  internalIDToNameTable: []
  externalObjects: {{}}
  serializedVersion: 2
  userData:
  assetBundleName:
  assetBundleVariant:
  script: {{fileID: 11500000, guid: 715df9372183c47e389bb6e19fbc3b52, type: 3}}
  editorImportSettings:
    generateSecondaryUVSet: 0
  importSettings:
    nodeNameMethod: 1
    animationMethod: 1
    generateMipMaps: 1
    texturesReadable: 0
    defaultMinFilterMode: 9729
    defaultMagFilterMode: 9729
    anisotropicFilterLevel: 1
  instantiationSettings:
    mask: -1
    layer: 0
    skinUpdateWhenOffscreen: 1
    lightIntensityFactor: 1
    sceneObjectCreation: 2
  assetDependencies: []
  reportItems: []
"""



def write(target: Path, data: bytes, written: set):
    written.add(target.resolve())
    if target.exists() and target.read_bytes() == data:
        return False
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return True


def main(public: Path, resources: Path, streaming: Path):
    out = resources / 'StageAssets'
    written, files, stems, changed = set(), [], {}, 0
    for source, key, kind in stage_files(public):
        suffix = source.suffix.lower()
        stem = key[: -len(source.suffix)]
        if stems.get((stem, kind)):
            raise SystemExit(f'{key} and {stems[(stem, kind)]} would share one Unity resource')
        stems[(stem, kind)] = key
        if kind == 'model':
            target = out / (stem + '.glb')
            changed += write(target, bake_model(source), written)
            meta = target.with_name(target.name + '.meta')
            written.add(meta.resolve())
            if not meta.exists():
                guid = hashlib.md5(key.encode()).hexdigest()
                meta.write_text(MODEL_META.format(guid=guid), newline='\n')
        elif suffix == '.webp':
            changed += write(out / (stem + '.png'), png(source.read_bytes()), written)
        else:
            changed += write(out / (stem + suffix), source.read_bytes(), written)
        files.append(key)
    manifest = json.dumps({'files': files}, indent=1).encode() + b'\n'
    write(out / 'stage-assets.json', manifest, written)
    write(streaming / 'stage-assets.json', manifest, written)
    removed = 0
    # Files of earlier bakes whose source is gone, then their Unity meta files and empty folders.
    for stale in list(out.rglob('*')):
        if stale.is_file() and stale.suffix != '.meta' and stale.resolve() not in written:
            stale.unlink()
            removed += 1
    def drop_lone_metas():
        for meta in list(out.rglob('*.meta')):
            if not meta.with_suffix('').exists():
                meta.unlink()

    drop_lone_metas()
    for folder in sorted((path for path in out.rglob('*') if path.is_dir()), reverse=True):
        if not any(folder.iterdir()):
            folder.rmdir()
    drop_lone_metas()
    models = sum(1 for key in files if key.endswith('.glb'))
    print(f'Baked {models} models and {len(files) - models} images, {changed} changed, {removed} removed.')


if __name__ == '__main__':
    main(*(Path(argument) for argument in sys.argv[1:4]))
