"""Get the game's stage files ready for the Unreal editor to import (setup.ps1, step one).

Every file a stage can name (tools/engine/stage_assets.py) is written below `<work>/Sources` as the
importer reads it best: a model with its images embedded and WebP made PNG and the nodes above its
skeleton folded into the skeleton (fold_skeleton_roots), each mesh that hangs from a joint bound to it
(skin_rigid_parts) and a material of its own on each node that shared one (material_per_node), a
WebP image as PNG.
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


def mat_mul(a, b):
    """The product of two column-major 4×4 matrices, `a` applied last."""
    return [sum(a[k * 4 + row] * b[col * 4 + k] for k in range(4)) for col in range(4) for row in range(4)]


def mat_of(node):
    if 'matrix' in node:
        return list(node['matrix'])
    (tx, ty, tz), (x, y, z, w), (sx, sy, sz) = trs(node)
    return [
        (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
        2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
        2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
        tx, ty, tz, 1,
    ]  # fmt: skip


def mat_inverse(m):
    """The inverse of an affine column-major matrix."""
    a = [[m[col * 4 + row] for col in range(3)] for row in range(3)]
    det = (
        a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
        - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
        + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
    )
    if abs(det) < 1e-12:
        return None
    inv = [[0.0] * 3 for _ in range(3)]
    for row in range(3):
        for col in range(3):
            r = [i for i in range(3) if i != col]
            c = [i for i in range(3) if i != row]
            minor = a[r[0]][c[0]] * a[r[1]][c[1]] - a[r[0]][c[1]] * a[r[1]][c[0]]
            inv[row][col] = (-1) ** (row + col) * minor / det
    t = [m[12], m[13], m[14]]
    moved = [-sum(inv[row][k] * t[k] for k in range(3)) for row in range(3)]
    return [inv[0][0], inv[1][0], inv[2][0], 0, inv[0][1], inv[1][1], inv[2][1], 0,
            inv[0][2], inv[1][2], inv[2][2], 0, moved[0], moved[1], moved[2], 1]  # fmt: skip


def skin_rigid_parts(data: bytes) -> bytes:
    """The model with each mesh that hangs from a joint unskinned (a hat, a cape, a weapon in a hand
    slot) bound to that joint alone, as a skinned mesh of the skeleton.

    Babylon and Unity draw such a mesh where its joint is posed. Unreal's importer makes a skeletal
    mesh of the skinned meshes only and leaves the rest out. Bound with a full weight to its joint,
    the mesh follows the joint as it did, keeps its node's name and so its paint. A mesh with
    morph targets or children of its own, or a model whose skinned meshes have a transform of
    their own, is left as it is.
    """
    gltf, binary = read_glb(data)
    nodes, meshes = gltf.get('nodes', []), gltf.get('meshes', [])
    skins = gltf.get('skins', [])
    views, accessors = gltf.get('bufferViews', []), gltf.get('accessors', [])
    if not skins or any(view.get('buffer', 0) != 0 for view in views):
        return data
    parent = {child: index for index, node in enumerate(nodes) for child in node.get('children', [])}
    skinned = [index for index, node in enumerate(nodes) if 'mesh' in node and 'skin' in node]
    if not skinned or any(key in nodes[skinned[0]] for key in ('matrix', 'translation', 'rotation', 'scale')):
        return data
    home = parent.get(skinned[0])
    skin_index = nodes[skinned[0]]['skin']
    skin = skins[skin_index]
    joints = skin['joints']
    binary = bytearray(binary)

    def read(index, width):
        accessor = accessors[index]
        if accessor.get('componentType') != 5126 or 'sparse' in accessor or 'bufferView' not in accessor:
            return None
        view = views[accessor['bufferView']]
        stride = view.get('byteStride') or 4 * width
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return [list(struct.unpack_from(f'<{width}f', binary, start + i * stride)) for i in range(accessor['count'])]

    def append(values, kind, code='f', component=5126, bounds=False):
        binary.extend(b'\0' * (-len(binary) % 4))
        size = struct.calcsize(f'<{code}')
        views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': size * len(values) * len(values[0])})
        for value in values:
            binary.extend(struct.pack(f'<{len(value)}{code}', *value))
        accessor = {'bufferView': len(views) - 1, 'componentType': component, 'count': len(values), 'type': kind}
        if bounds:
            accessor['min'] = [min(value[i] for value in values) for i in range(len(values[0]))]
            accessor['max'] = [max(value[i] for value in values) for i in range(len(values[0]))]
        accessors.append(accessor)
        return len(accessors) - 1

    binds = read(skin['inverseBindMatrices'], 16) if 'inverseBindMatrices' in skin else [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]] * len(joints)
    if binds is None:
        return data
    changed = False
    for index, node in enumerate(nodes):
        if 'mesh' not in node or 'skin' in node or node.get('children'):
            continue
        # The joint it hangs from, and how it hangs there.
        local, at = mat_of(node), parent.get(index)
        while at is not None and at not in joints:
            local = mat_mul(mat_of(nodes[at]), local)
            at = parent.get(at)
        if at is None:
            continue
        mesh = meshes[node['mesh']]
        if any('targets' in primitive for primitive in mesh['primitives']):
            continue
        rest = mat_inverse(binds[joints.index(at)])
        if rest is None:
            continue
        place = mat_mul(rest, local)
        normal = mat_inverse(place)
        if normal is None:
            continue

        def moved(point, m=place):
            return [sum(m[k * 4 + row] * point[k] for k in range(3)) + m[12 + row] for row in range(3)]

        def turned(vector, m=normal):
            # By the inverse transpose, so a normal stays upright to its face under any scale.
            out = [sum(m[row * 4 + k] * vector[k] for k in range(3)) for row in range(3)]
            length = sum(v * v for v in out) ** 0.5 or 1
            return [v / length for v in out]

        def along(vector, m=place):
            out = [sum(m[k * 4 + row] * vector[k] for k in range(3)) for row in range(3)]
            length = sum(v * v for v in out) ** 0.5 or 1
            return [v / length for v in out]

        primitives = []
        for primitive in mesh['primitives']:
            attributes = dict(primitive['attributes'])
            positions = read(attributes['POSITION'], 3)
            if positions is None:
                break
            attributes['POSITION'] = append([moved(p) for p in positions], 'VEC3', bounds=True)
            if 'NORMAL' in attributes:
                normals = read(attributes['NORMAL'], 3)
                if normals is None:
                    break
                attributes['NORMAL'] = append([turned(n) for n in normals], 'VEC3')
            if 'TANGENT' in attributes:
                tangents = read(attributes['TANGENT'], 4)
                if tangents is None:
                    break
                attributes['TANGENT'] = append([along(t[:3]) + [t[3]] for t in tangents], 'VEC4')
            count = len(positions)
            attributes['JOINTS_0'] = append([[joints.index(at), 0, 0, 0]] * count, 'VEC4', 'H', 5123)
            attributes['WEIGHTS_0'] = append([[1.0, 0.0, 0.0, 0.0]] * count, 'VEC4')
            primitives.append({**primitive, 'attributes': attributes})
        else:
            meshes.append({**mesh, 'primitives': primitives})
            node['mesh'] = len(meshes) - 1
            node['skin'] = skin_index
            for key in ('matrix', 'translation', 'rotation', 'scale'):
                node.pop(key, None)
            # Beside the skinned meshes, out of the joint it hung from.
            nodes[parent[index]]['children'].remove(index)
            if home is None:
                gltf['scenes'][gltf.get('scene', 0)]['nodes'].append(index)
            else:
                nodes[home]['children'].append(index)
            changed = True
    if not changed:
        return data
    gltf['buffers'][0]['byteLength'] = len(binary) + (-len(binary) % 4)
    return write_glb(gltf, bytes(binary))


def material_per_node(data: bytes) -> bytes:
    """The skinned model with a material of its own, named as its node is, on each node whose
    material another node also uses.

    Unreal's importer makes one section of a skinned model for each material, and the plugin paints
    a section by its material's name. A model's paints (`ModelSpec.paints`) name meshes as the
    browsers name them, by their node (`<node>_primitive<n>` for a mesh of several primitives), so
    a cape that shares the body's material could not be painted alone. A copy shares the images of
    the material it copies.
    """
    gltf, binary = read_glb(data)
    nodes, meshes, materials = gltf.get('nodes', []), gltf.get('meshes', []), gltf.get('materials', [])
    if not gltf.get('skins') or not materials:
        return data
    users = {}
    for index, node in enumerate(nodes):
        if 'mesh' in node:
            for primitive in meshes[node['mesh']]['primitives']:
                if 'material' in primitive:
                    users.setdefault(primitive['material'], set()).add(index)
    shared = {material for material, holders in users.items() if len(holders) > 1}
    if not shared:
        return data
    for index, node in enumerate(nodes):
        if 'mesh' not in node:
            continue
        mesh = meshes[node['mesh']]
        if not any(primitive.get('material') in shared for primitive in mesh['primitives']):
            continue
        # A mesh of its own, so that another node showing the same mesh keeps its material.
        mesh = {**mesh, 'primitives': [dict(primitive) for primitive in mesh['primitives']]}
        meshes.append(mesh)
        node['mesh'] = len(meshes) - 1
        name = node.get('name') or f'node{index}'
        for at, primitive in enumerate(mesh['primitives']):
            if primitive.get('material') not in shared:
                continue
            label = name if len(mesh['primitives']) == 1 else f'{name}_primitive{at}'
            materials.append({**materials[primitive['material']], 'name': label})
            primitive['material'] = len(materials) - 1
    return write_glb(gltf, binary)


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
            data = material_per_node(skin_rigid_parts(fold_skeleton_roots(bake_model(source))))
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
