"""Get the game's stage files ready for the Unreal editor to import (setup.ps1, step one).

Every file a stage can name (tools/engine/stage_assets.py) is written below `<work>/Sources` as the
importer reads it best: a model with its images embedded and WebP made PNG and the nodes above its
skeleton folded into the skeleton (fold_skeleton_roots), a WebP image as PNG.
`<work>/plan.json` lists each with its name (its path below `public`), the folder or package it
becomes, the glTF animation names of a model and a hash of what was written, so the import step
imports only what changed. `<work>/Chars/chars.txt` holds every character the locales use, for the
label font.

usage: prepare_assets.py <public> <locales> <work> [glob ...]
A glob such as `assets/heroes/hammer/*` keeps only the files it matches; the import step then
keeps what earlier bakes imported for the rest.
"""

import fnmatch
import hashlib
import json
import re
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools' / 'engine'))
from stage_assets import bake_model, png, read_glb, stage_files, write_glb  # noqa: E402

MODEL_ROOT = '/Game/StageModels'
TEXTURE_ROOT = '/Game/StageTextures'


def unreal_name(text: str) -> str:
    """A package path segment or asset name Unreal accepts: letters, digits, `_` and `-`."""
    return re.sub(r'[^A-Za-z0-9_-]', '_', text) or '_'


def quat_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]


def quat_rotate(q, v):
    x, y, z, w = q
    cx, cy, cz = y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]
    dx, dy, dz = y * cz - z * cy, z * cx - x * cz, x * cy - y * cx
    return [v[0] + 2 * (w * cx + dx), v[1] + 2 * (w * cy + dy), v[2] + 2 * (w * cz + dz)]


def trs(node):
    return (
        list(node.get('translation', [0, 0, 0])),
        list(node.get('rotation', [0, 0, 0, 1])),
        list(node.get('scale', [1, 1, 1])),
    )


def uniform(scale) -> bool:
    return abs(scale[0] - scale[1]) < 1e-6 and abs(scale[0] - scale[2]) < 1e-6


def fold_skeleton_roots(data: bytes) -> bytes:
    """The model with the nodes above each skeleton's root joint folded into that joint.

    A glTF skeleton's joints take the transforms of every node above them, as Babylon and Unity
    pose them. Unreal's importer takes such a node's transform into the rest pose but not into the
    animations, so an animated model loses it: the hammer's root lifts and turns its body. The
    joint's rest transform and every key of its animations take the nodes above it, and those
    nodes become plain, which leaves every joint where it was. Nodes that hold other parts, or
    transforms this cannot fold (a matrix, an uneven scale), are left as they are.
    """
    gltf, binary = read_glb(data)
    nodes = gltf.get('nodes', [])
    parent = {child: index for index, node in enumerate(nodes) for child in node.get('children', [])}
    folds, plain = {}, set()
    for skin in gltf.get('skins', []):
        joints = set(skin['joints'])
        for joint in joints:
            chain, at = [], parent.get(joint)
            while at is not None and at not in joints:
                chain.insert(0, at)
                at = parent.get(at)
            if not chain or joint in folds:
                continue
            # Only nodes that hold nothing but this skeleton and its skinned meshes.
            kept = set(chain)
            stack = [chain[0]]
            foldable = True
            while stack:
                index = stack.pop()
                node = nodes[index]
                if index in joints or index in kept:
                    pass
                elif 'skin' not in node:
                    foldable = False
                    break
                if 'matrix' in node and (index in kept or index == joint):
                    foldable = False
                    break
                if index not in joints:
                    stack.extend(node.get('children', []))
            if not foldable:
                continue
            t, r, s = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0], [1.0, 1.0, 1.0]
            for index in chain:
                nt, nr, ns = trs(nodes[index])
                if not uniform(s) or not uniform(ns):
                    foldable = False
                    break
                t = [a + b for a, b in zip(t, quat_rotate(r, [s[0] * v for v in nt]))]
                r = quat_mul(r, nr)
                s = [s[0] * v for v in ns]
            if not foldable:
                continue
            if max(abs(v) for v in t) < 1e-7 and max(abs(a - b) for a, b in zip(r, [0, 0, 0, 1])) < 1e-7 and s == [1, 1, 1]:
                continue
            folds[joint] = (t, r, s[0])
            plain.update(chain)
    if not folds:
        return data
    binary = bytearray(binary)
    views, accessors = gltf.setdefault('bufferViews', []), gltf.setdefault('accessors', [])
    if any(view.get('buffer', 0) != 0 for view in views):
        return data

    def read(index):
        accessor = accessors[index]
        width = {'VEC3': 3, 'VEC4': 4}.get(accessor['type'])
        if accessor.get('componentType') != 5126 or 'sparse' in accessor or 'bufferView' not in accessor or not width:
            return None
        view = views[accessor['bufferView']]
        stride = view.get('byteStride') or 4 * width
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return [list(struct.unpack_from(f'<{width}f', binary, start + i * stride)) for i in range(accessor['count'])]

    def append(values, kind):
        binary.extend(b'\0' * (-len(binary) % 4))
        views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': 4 * len(values) * len(values[0])})
        for value in values:
            binary.extend(struct.pack(f'<{len(value)}f', *value))
        accessors.append({'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(values), 'type': kind})
        return len(accessors) - 1

    # Every key of a folded joint, read first: keys this cannot read leave the file as it was.
    keyed = []
    for animation in gltf.get('animations', []):
        for channel in animation['channels']:
            target = channel.get('target', {})
            if target.get('node') not in folds or target.get('path') not in ('translation', 'rotation', 'scale'):
                continue
            values = read(animation['samplers'][channel['sampler']]['output'])
            if values is None:
                return data
            keyed.append((animation, channel, values))
    for joint, (t, r, s) in folds.items():
        jt, jr, js = trs(nodes[joint])
        nodes[joint]['translation'] = [a + b for a, b in zip(t, quat_rotate(r, [s * v for v in jt]))]
        nodes[joint]['rotation'] = quat_mul(r, jr)
        nodes[joint]['scale'] = [s * v for v in js]
    for animation, channel, values in keyed:
        t, r, s = folds[channel['target']['node']]
        samplers = animation['samplers']
        sampler = dict(samplers[channel['sampler']])
        # A cubic spline keeps an in-tangent, a value and an out-tangent per key.
        spline = sampler.get('interpolation') == 'CUBICSPLINE'
        path = channel['target']['path']
        for at, value in enumerate(values):
            if path == 'translation':
                moved = quat_rotate(r, [s * v for v in value])
                values[at] = moved if spline and at % 3 != 1 else [a + b for a, b in zip(t, moved)]
            elif path == 'rotation':
                values[at] = quat_mul(r, value)
            else:
                values[at] = [s * v for v in value]
        # A sampler of its own: another channel may share the one it had.
        sampler['output'] = append(values, 'VEC4' if path == 'rotation' else 'VEC3')
        samplers.append(sampler)
        channel['sampler'] = len(samplers) - 1
    for index in plain:
        for key in ('translation', 'rotation', 'scale'):
            nodes[index].pop(key, None)
    gltf['buffers'][0]['byteLength'] = len(binary) + (-len(binary) % 4)
    return write_glb(gltf, bytes(binary))


def write(target: Path, data: bytes):
    if target.exists() and target.read_bytes() == data:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)


def main(public: Path, locales: Path, work: Path, patterns: list[str]):
    sources = work / 'Sources'
    items, places = [], {}
    for source, key, kind in stage_files(public):
        if patterns and not any(fnmatch.fnmatch(key, pattern) for pattern in patterns):
            continue
        # `assets/heroes/hammer/hammer.glb` becomes /Game/StageModels/heroes/hammer/hammer.
        parts = [unreal_name(part) for part in Path(key).with_suffix('').parts[1:]]
        if kind == 'model':
            data = fold_skeleton_roots(bake_model(source))
            gltf, _ = read_glb(data)
            target = sources / (key[: -len(source.suffix)] + '.glb')
            place = '/'.join([MODEL_ROOT, *parts])
            item = {'folder': place, 'clips': [animation.get('name', '') for animation in gltf.get('animations', [])]}
        else:
            suffix = source.suffix.lower()
            data = png(source.read_bytes()) if suffix == '.webp' else source.read_bytes()
            target = sources / (key[: -len(source.suffix)] + ('.png' if suffix == '.webp' else suffix))
            place = '/'.join([TEXTURE_ROOT, *parts])
            item = {'folder': place.rsplit('/', 1)[0], 'name': parts[-1]}
        if place in places:
            raise SystemExit(f'{key} and {places[place]} would share {place}')
        places[place] = key
        write(target, data)
        items.append(
            {
                'key': key,
                'kind': kind,
                'source': target.resolve().as_posix(),
                'hash': hashlib.sha1(data).hexdigest(),
                **item,
            }
        )
    # Every character the locales use, beside the printable ASCII the font always has.
    characters = set()
    for locale in sorted(locales.glob('*.ts')):
        characters.update(char for char in locale.read_text(encoding='utf-8') if ord(char) > 126)
    chars = work / 'Chars' / 'chars.txt'
    write(chars, ''.join(sorted(characters)).encode('utf-8-sig'))
    plan = {'items': items, 'partial': bool(patterns), 'chars': chars.parent.resolve().as_posix()}
    write(work / 'plan.json', json.dumps(plan, indent=1).encode() + b'\n')
    models = sum(1 for item in items if item['kind'] == 'model')
    print(f'Prepared {models} models, {len(items) - models} images and {len(characters)} label characters.')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4:])
