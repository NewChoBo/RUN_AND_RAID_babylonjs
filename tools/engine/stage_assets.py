"""The files a stage can name, as every engine that imports its assets ahead of time bakes them.

A model (`ModelSpec.url`), a ground texture or an ink's image is named by its path below the app's
`public` folder, such as `assets/monsters/green-blob.glb` (`bakedAssetKey` in
packages/engine-core/src/runtime/stage-requirements.ts). Each engine's bake keeps the file under
that name and lists the names it carries; the page reads the list to know which stages the engine
can draw. engines/unity/bake-assets.py and engines/unreal/Bake/prepare_assets.py use this module.

Engine importers read neither WebP images nor glTF's `EXT_texture_webp` reliably, so WebP images
become PNG and a model's images, WebP or beside the file, are embedded in it. Menu pictures are
left out: no stage names them.
"""

import base64
import io
import json
import struct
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


def stage_files(public: Path):
    """Every file a stage can name, sorted: (source path, key, 'model' or 'image')."""
    for source in sorted(public.joinpath('assets').rglob('*')):
        suffix = source.suffix.lower()
        if not source.is_file() or (suffix not in MODELS and suffix not in IMAGES):
            continue
        relative = source.relative_to(public)
        if suffix in IMAGES and MENU_FOLDERS.intersection(relative.parts):
            continue
        yield source, relative.as_posix(), 'model' if suffix in MODELS else 'image'
