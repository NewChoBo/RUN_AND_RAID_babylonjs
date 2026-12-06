"""Hang a fighter's weapon bones from its spine, as its arms hang.

3ds Max Biped exports a weapon (`Bip001 Prop1`, `Prop2`) as a bone of the rig's root, beside the
pelvis, and every take moves it to where the hand holds it. Played whole, a take keeps the weapon
in the hand. The battle plays the upper body of an attack over the legs of a stride, though, and
the legs' layer moves the root, the pelvis and the spine: the hand then rides the stride's spine
while the weapon stays where the attack's root-relative keys put it, and the two part.

This moves each weapon bone under `Bip001 Spine` and bakes its keys again relative to the spine,
for its rest pose and for every take: wherever a take puts the weapon in the world, it still does.
Whatever the legs do to the spine below, the weapon and the arm now ride it together. A weapon a
take swings free of the hand, such as a thrown shield, keeps its path as well.

Run it on installed models (`python tools/assets/characters/weapon_bones.py <glb>...`); the packaging step
applies it to every outfit it installs. A model whose weapon bones already hang from the spine is
left as it is.
"""

import json
import math
import re
import struct
import sys
from pathlib import Path

WEAPON = re.compile(r"^Bip001 Prop\d+$")
SPINE = "Bip001 Spine"
COMPONENTS = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}
FLOAT = 5126


# --- GLB --------------------------------------------------------------------------------------


def read_glb(data):
    magic, version, length = struct.unpack_from("<4sII", data)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError("Expected a complete binary glTF 2.0 file")
    json_size, json_kind = struct.unpack_from("<I4s", data, 12)
    doc = json.loads(data[20 : 20 + json_size])
    offset = 20 + json_size
    bin_size, bin_kind = struct.unpack_from("<I4s", data, offset)
    if json_kind != b"JSON" or bin_kind != b"BIN\0":
        raise ValueError("Expected a JSON and a BIN chunk")
    return doc, bytearray(data[offset + 8 : offset + 8 + bin_size])


def write_glb(doc, binary):
    binary = bytes(binary) + b"\0" * (-len(binary) % 4)
    doc["buffers"][0]["byteLength"] = len(binary)
    chunk = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf8")
    chunk += b" " * (-len(chunk) % 4)
    length = 12 + 8 + len(chunk) + 8 + len(binary)
    return (
        struct.pack("<4sII", b"glTF", 2, length)
        + struct.pack("<I4s", len(chunk), b"JSON")
        + chunk
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )


def read_accessor(doc, binary, index):
    accessor = doc["accessors"][index]
    if accessor["componentType"] != FLOAT:
        raise ValueError("Animation data must be float")
    view = doc["bufferViews"][accessor["bufferView"]]
    size = COMPONENTS[accessor["type"]]
    stride = view.get("byteStride", 4 * size)
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    values = []
    for i in range(accessor["count"]):
        row = struct.unpack_from(f"<{size}f", binary, start + i * stride)
        values.append(row[0] if size == 1 else list(row))
    return values


def append_accessor(doc, binary, values, kind):
    """Add float data to the buffer and an accessor for it. Returns the accessor's index."""
    size = COMPONENTS[kind]
    binary.extend(b"\0" * (-len(binary) % 4))
    offset = len(binary)
    flat = values if size == 1 else [v for row in values for v in row]
    binary.extend(struct.pack(f"<{len(flat)}f", *flat))
    doc["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": 4 * len(flat)})
    accessor = {
        "bufferView": len(doc["bufferViews"]) - 1,
        "componentType": FLOAT,
        "count": len(values),
        "type": kind,
    }
    if kind == "SCALAR":
        accessor["min"], accessor["max"] = [min(values)], [max(values)]
    doc["accessors"].append(accessor)
    return len(doc["accessors"]) - 1


# --- transforms -------------------------------------------------------------------------------


def compose(t, r, s):
    """A column-major 4×4 matrix from translation, rotation (x, y, z, w) and scale."""
    x, y, z, w = r
    return [
        (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
        2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
        2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
        t[0], t[1], t[2], 1,
    ]


def multiply(a, b):
    return [
        sum(a[k * 4 + row] * b[col * 4 + k] for k in range(4)) for col in range(4) for row in range(4)
    ]


def invert(m):
    """The inverse of an affine matrix (rotation, scale and translation, no projection)."""
    a = [[m[col * 4 + row] for col in range(3)] for row in range(3)]
    det = (
        a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
        - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
        + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
    )
    inv = [[0.0] * 3 for _ in range(3)]
    for row in range(3):
        for col in range(3):
            minor = [
                [a[r][c] for c in range(3) if c != row] for r in range(3) if r != col
            ]
            cofactor = minor[0][0] * minor[1][1] - minor[0][1] * minor[1][0]
            inv[row][col] = (-1) ** (row + col) * cofactor / det
    t = [m[12], m[13], m[14]]
    it = [-sum(inv[row][k] * t[k] for k in range(3)) for row in range(3)]
    out = [0.0] * 16
    for col in range(3):
        for row in range(3):
            out[col * 4 + row] = inv[row][col]
    out[12], out[13], out[14], out[15] = it[0], it[1], it[2], 1.0
    return out


def decompose(m):
    t = [m[12], m[13], m[14]]
    columns = [[m[c * 4 + r] for r in range(3)] for c in range(3)]
    s = [math.sqrt(sum(v * v for v in column)) for column in columns]
    det = (
        columns[0][0] * (columns[1][1] * columns[2][2] - columns[2][1] * columns[1][2])
        - columns[1][0] * (columns[0][1] * columns[2][2] - columns[2][1] * columns[0][2])
        + columns[2][0] * (columns[0][1] * columns[1][2] - columns[1][1] * columns[0][2])
    )
    if det < 0:
        s[0] = -s[0]
    r = [[columns[c][row] / s[c] for c in range(3)] for row in range(3)]
    trace = r[0][0] + r[1][1] + r[2][2]
    if trace > 0:
        k = 0.5 / math.sqrt(trace + 1)
        q = [(r[2][1] - r[1][2]) * k, (r[0][2] - r[2][0]) * k, (r[1][0] - r[0][1]) * k, 0.25 / k]
    elif r[0][0] > r[1][1] and r[0][0] > r[2][2]:
        k = 2 * math.sqrt(1 + r[0][0] - r[1][1] - r[2][2])
        q = [0.25 * k, (r[0][1] + r[1][0]) / k, (r[0][2] + r[2][0]) / k, (r[2][1] - r[1][2]) / k]
    elif r[1][1] > r[2][2]:
        k = 2 * math.sqrt(1 + r[1][1] - r[0][0] - r[2][2])
        q = [(r[0][1] + r[1][0]) / k, 0.25 * k, (r[1][2] + r[2][1]) / k, (r[0][2] - r[2][0]) / k]
    else:
        k = 2 * math.sqrt(1 + r[2][2] - r[0][0] - r[1][1])
        q = [(r[0][2] + r[2][0]) / k, (r[1][2] + r[2][1]) / k, 0.25 * k, (r[1][0] - r[0][1]) / k]
    length = math.sqrt(sum(v * v for v in q))
    return t, [v / length for v in q], s


def slerp(a, b, t):
    dot = sum(x * y for x, y in zip(a, b))
    if dot < 0:
        b, dot = [-v for v in b], -dot
    if dot > 0.9995:
        out = [x + (y - x) * t for x, y in zip(a, b)]
    else:
        theta = math.acos(dot)
        sa, sb = math.sin((1 - t) * theta), math.sin(t * theta)
        out = [(x * sa + y * sb) / math.sin(theta) for x, y in zip(a, b)]
    length = math.sqrt(sum(v * v for v in out))
    return [v / length for v in out]


# --- takes ------------------------------------------------------------------------------------


def rest(node):
    if "matrix" in node:
        return decompose(node["matrix"])
    return (
        list(node.get("translation", [0, 0, 0])),
        list(node.get("rotation", [0, 0, 0, 1])),
        list(node.get("scale", [1, 1, 1])),
    )


class Curve:
    def __init__(self, times, values, interpolation, rotation):
        self.times, self.values = times, values
        self.interpolation, self.rotation = interpolation, rotation
        if interpolation == "CUBICSPLINE":
            # In-tangent, value, out-tangent: keep the values; the keys are close enough to bake.
            self.values = values[1::3]

    def at(self, time):
        times, values = self.times, self.values
        if time <= times[0]:
            return values[0]
        if time >= times[-1]:
            return values[-1]
        lo, hi = 0, len(times) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if times[mid] <= time:
                lo = mid
            else:
                hi = mid
        if self.interpolation == "STEP":
            return values[lo]
        t = (time - times[lo]) / (times[hi] - times[lo])
        if self.rotation:
            return slerp(values[lo], values[hi], t)
        return [a + (b - a) * t for a, b in zip(values[lo], values[hi])]


def local_at(node, curves, time):
    t, r, s = rest(node)
    return compose(
        curves["translation"].at(time) if "translation" in curves else t,
        curves["rotation"].at(time) if "rotation" in curves else r,
        curves["scale"].at(time) if "scale" in curves else s,
    )


def hang_weapons(data):
    """The model with its weapon bones under its spine. Unchanged when there are none to move."""
    doc, binary = read_glb(data)
    nodes = doc.get("nodes", [])
    parent = {child: index for index, node in enumerate(nodes) for child in node.get("children", [])}
    spines = [i for i, node in enumerate(nodes) if node.get("name") == SPINE]
    if len(spines) != 1:
        return data
    spine = spines[0]
    # The bones from the weapon's parent down to the spine: the spine's place relative to it.
    path = [spine]
    while path[0] in parent and not any(
        WEAPON.match(nodes[c].get("name", "")) for c in nodes[parent[path[0]]].get("children", [])
    ):
        path.insert(0, parent[path[0]])
    if path[0] not in parent:
        return data
    root = parent[path[0]]
    weapons = [
        c for c in nodes[root].get("children", []) if WEAPON.match(nodes[c].get("name", ""))
    ]
    if not weapons:
        return data

    def chain(curves_of, time):
        matrix = compose([0, 0, 0], [0, 0, 0, 1], [1, 1, 1])
        for index in path:
            matrix = multiply(matrix, local_at(nodes[index], curves_of(index), time))
        return matrix

    # Every take bakes the weapon's keys again at every time its spine path or weapon moves.
    for animation in doc.get("animations", []):
        tracks = {}
        for channel in animation["channels"]:
            target = channel["target"]
            if "node" not in target or target["path"] not in ("translation", "rotation", "scale"):
                continue
            sampler = animation["samplers"][channel["sampler"]]
            times = read_accessor(doc, binary, sampler["input"])
            values = read_accessor(doc, binary, sampler["output"])
            tracks.setdefault(target["node"], {})[target["path"]] = Curve(
                times,
                values,
                sampler.get("interpolation", "LINEAR"),
                target["path"] == "rotation",
            )
        curves_of = lambda index: tracks.get(index, {})  # noqa: E731
        moving = set(path) | set(weapons)
        times = sorted({t for index in moving for c in curves_of(index).values() for t in c.times})
        if not times:
            continue
        for weapon in weapons:
            baked = [
                decompose(
                    multiply(
                        invert(chain(curves_of, t)), local_at(nodes[weapon], curves_of(weapon), t)
                    )
                )
                for t in times
            ]
            channels = [c for c in animation["channels"] if c["target"].get("node") == weapon]
            animation["channels"] = [
                c for c in animation["channels"] if c["target"].get("node") != weapon
            ]
            reuse = [c["sampler"] for c in channels]
            moment = append_accessor(doc, binary, times, "SCALAR")
            for key, (path_name, kind) in enumerate(
                (("translation", "VEC3"), ("rotation", "VEC4"), ("scale", "VEC3"))
            ):
                output = append_accessor(doc, binary, [row[key] for row in baked], kind)
                sampler = {"input": moment, "output": output, "interpolation": "LINEAR"}
                if reuse:
                    index = reuse.pop()
                    animation["samplers"][index] = sampler
                else:
                    animation["samplers"].append(sampler)
                    index = len(animation["samplers"]) - 1
                animation["channels"].append(
                    {"sampler": index, "target": {"node": weapon, "path": path_name}}
                )
            # A sampler no channel uses any more: point it at the new rotation so none dangles.
            for index in reuse:
                animation["samplers"][index] = dict(animation["samplers"][index])

    # The rest pose: the weapon keeps its place in the world under its new parent.
    rest_chain = chain(lambda _: {}, 0)
    for weapon in weapons:
        node = nodes[weapon]
        t, r, s = decompose(multiply(invert(rest_chain), compose(*rest(node))))
        node.pop("matrix", None)
        node["translation"], node["rotation"], node["scale"] = t, r, s
        nodes[root]["children"].remove(weapon)
        nodes[spine].setdefault("children", []).append(weapon)
    return write_glb(doc, binary)


def main(paths):
    for name in paths:
        path = Path(name)
        data = path.read_bytes()
        hung = hang_weapons(data)
        if hung != data:
            path.write_bytes(hung)
            print("hung weapons from the spine:", path)


if __name__ == "__main__":
    main(sys.argv[1:])
