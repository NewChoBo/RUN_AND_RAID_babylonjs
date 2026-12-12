"""Bake every file a stage can name into the Unity project, under its path below `public`.

A model (`ModelSpec.url`), a ground texture or an ink's image is kept as
`Assets/Resources/StageAssets/<path without extension>` and listed by its path, such as
`assets/monsters/green-blob.glb`, in `stage-assets.json`: the page reads the list to know which
stages the build can draw, and the stage finds a file by the same path (StageAssets.cs).

Unity imports neither WebP images nor glTF's `EXT_texture_webp`, so WebP images become PNG and a
model's images, WebP or beside the file, are embedded in it. Menu pictures are left out: no stage
names them. A file is written only when its content changes, so Unity imports it again only then.

usage: bake-assets.py <public> <resources> <streaming assets>
"""

import base64
import hashlib
import io
import json
import struct
import sys
from pathlib import Path
from urllib.parse import unquote

from PIL import Image

MODELS = {'.glb'}
IMAGES = {'.png', '.jpg', '.jpeg', '.webp'}
# Pictures only menus show: portraits, skill icons, previews and the like.
MENU_FOLDERS = {
    'chapters',
    'evidence',
    'gear-icons',
    'illustrations',
    'lobby',
    'pick-faces',
    'portraits',
    'previews',
    'skill-icons',
    'skin-previews',
}
JSON_CHUNK, BIN_CHUNK = 0x4E4F534A, 0x004E4942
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


def png(raw: bytes) -> bytes:
    """An image as lossless PNG, its alpha kept."""
    image = Image.open(io.BytesIO(raw))
    image = image.convert('RGBA' if image.mode in ('RGBA', 'LA', 'P') or 'A' in image.getbands() else 'RGB')
    out = io.BytesIO()
    image.save(out, 'PNG', optimize=True)
    return out.getvalue()


def is_webp(raw: bytes) -> bool:
    return raw[:4] == b'RIFF' and raw[8:12] == b'WEBP'


def mime_of(raw: bytes) -> str:
    if raw[:8] == b'\x89PNG\r\n\x1a\n':
        return 'image/png'
    if raw[:3] == b'\xff\xd8\xff':
        return 'image/jpeg'
    if is_webp(raw):
        return 'image/webp'
    raise ValueError('unknown image format')


def read_glb(data: bytes):
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    if magic != b'glTF' or version != 2:
        raise ValueError('not a glTF 2 binary')
    gltf, binary, offset = None, b'', 12
    while offset < length:
        size, kind = struct.unpack_from('<II', data, offset)
        chunk = data[offset + 8 : offset + 8 + size]
        if kind == JSON_CHUNK:
            gltf = json.loads(chunk)
        elif kind == BIN_CHUNK:
            binary = bytes(chunk)
        offset += 8 + size
    return gltf, binary


def write_glb(gltf, binary: bytes) -> bytes:
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    binary += b'\0' * (-len(binary) % 4)
    chunks = struct.pack('<II', len(text), JSON_CHUNK) + text
    if binary:
        chunks += struct.pack('<II', len(binary), BIN_CHUNK) + binary
    return struct.pack('<4sII', b'glTF', 2, 12 + len(chunks)) + chunks


def bake_model(path: Path) -> bytes:
    """The model with every image in its own buffer, WebP images as PNG."""
    data = path.read_bytes()
    gltf, binary = read_glb(data)
    changed = False
    for texture in gltf.get('textures', []):
        extensions = texture.get('extensions', {})
        webp = extensions.pop('EXT_texture_webp', None)
        if webp is None:
            continue
        texture['source'] = webp['source']
        if not extensions:
            texture.pop('extensions', None)
        changed = True
    views = gltf.setdefault('bufferViews', [])
    binary = bytearray(binary)
    for image in gltf.get('images', []):
        uri = image.get('uri')
        if uri is not None:
            if uri.startswith('data:'):
                raw = base64.b64decode(uri.split(',', 1)[1])
            else:
                raw = (path.parent / unquote(uri)).read_bytes()
        else:
            view = views[image['bufferView']]
            start = view.get('byteOffset', 0)
            raw = bytes(binary[start : start + view['byteLength']])
            if not is_webp(raw):
                continue
        if is_webp(raw):
            raw = png(raw)
        binary += b'\0' * (-len(binary) % 4)
        views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(raw)})
        binary += raw
        image.pop('uri', None)
        image['bufferView'] = len(views) - 1
        image['mimeType'] = mime_of(raw)
        changed = True
    if not changed:
        return data
    for key in ('extensionsUsed', 'extensionsRequired'):
        if key in gltf:
            gltf[key] = [name for name in gltf[key] if name != 'EXT_texture_webp']
            if not gltf[key]:
                del gltf[key]
    buffers = gltf.setdefault('buffers', [])
    if not buffers:
        buffers.append({})
    buffers[0].pop('uri', None)
    buffers[0]['byteLength'] = len(binary) + (-len(binary) % 4)
    return write_glb(gltf, bytes(binary))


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
    for source in sorted(public.joinpath('assets').rglob('*')):
        suffix = source.suffix.lower()
        if not source.is_file() or (suffix not in MODELS and suffix not in IMAGES):
            continue
        key = source.relative_to(public).as_posix()
        if suffix in IMAGES and MENU_FOLDERS.intersection(source.relative_to(public).parts):
            continue
        stem = key[: -len(source.suffix)]
        kind = 'model' if suffix in MODELS else 'image'
        if stems.get((stem, kind)):
            raise SystemExit(f'{key} and {stems[(stem, kind)]} would share one Unity resource')
        stems[(stem, kind)] = key
        if suffix in MODELS:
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
