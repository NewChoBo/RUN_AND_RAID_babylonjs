"""Complete missing battle takes on unreleased default fighters.

Private source scenes stay untouched. Values are local to the visual body; collision,
jump height and aim come from the simulation. Existing named takes always win.
"""

from bisect import bisect_right
import json
import math
import struct

from activate import write_glb_json

# Pivot in glTF coordinates, authored units per game metre, relative sway and stride time.
# The shaman and mech workshop scenes use different units and off-origin feet.
BODIES = {
    "airi": ((0, 0, 0), 1, 0.85, 0.8),
    "bird": ((0, 0, 0), 1, 0.85, 0.9),
    "demon": ((0, 0, 0), 1, 1.0, 0.72),
    "demonslayer": ((0, 0, 0), 1, 0.8, 0.75),
    "ent": ((0, 0, 0), 1, 0.7, 1.12),
    "ella": ((0, 0, 0), 1, 0.75, 0.8),
    "general": ((0, 0, 0), 1, 0.9, 0.80),
    "goblin": ((0, -2.53, 0), 50, 0.65, 0.60),
    "orc": ((0, 0, 0), 1, 1.0, 0.8),
    "shaman": ((0, -14.95, 0), 10, 0.9, 0.84),
}

# Keep the limbs moving with takes from that same body, selected for its borrowed kit.
SKILL_BASES = {
    "airi": {"bolt": "basic", "field": "pulse", "fury": "pulse"},
    "ella": {"bolt": "basic", "fury": "field"},
    "orc": {"bolt": "jump", "field": "pulse", "fury": "basic"},
}

# time fraction, pitch / yaw / roll (degrees), lift (metres).
REST = (0, 0, 0, 0, 0)
END = (1, 0, 0, 0, 0)
TAKES = {
    "idle": (2.0, [REST, (0.5, 1.5, 0, 0, 0.014), END]),
    "walk": (
        1,
        [REST, (0.25, 2, 0, 3, 0.027), (0.5, 0, 0, 0, 0), (0.75, 2, 0, -3, 0.027), END],
    ),
    "run": (
        1,
        [REST, (0.25, 4, 0, 5, 0.055), (0.5, 1, 0, 0, 0), (0.75, 4, 0, -5, 0.055), END],
    ),
    "jump": (0.75, [REST, (0.23, -9, 0, 0, 0), (0.68, 7, 0, 0, 0), END]),
    "fall": (0.78, [REST, (0.20, -7, 0, 4, 0), (0.80, 8, 0, 78, 0), (1, 5, 0, 74, 0)]),
    "basic": (0.50, [REST, (0.20, -4, -9, 0, 0), (0.46, 10, 14, 0, 0), END]),
    "pulse": (0.63, [REST, (0.25, -6, -14, 0, 0), (0.43, 13, 20, 0, 0), END]),
    "bolt": (0.72, [REST, (0.28, 5, 0, 3, 0), (0.44, -12, 0, -6, 0.025), END]),
    "field": (0.85, [REST, (0.38, -10, 0, 0, 0.06), (0.57, 15, 0, 0, 0), END]),
    "fury": (1.0, [REST, (0.40, -12, -18, 0, 0.05), (0.58, 13, 22, -6, 0), END]),
}


def rotation(pitch, yaw, roll):
    x, y, z = (math.radians(v) / 2 for v in (pitch, yaw, roll))
    a, b, c = math.cos(x), math.cos(y), math.cos(z)
    i, j, k = math.sin(x), math.sin(y), math.sin(z)
    return (
        i * b * c + a * j * k,
        a * j * c - i * b * k,
        a * b * k + i * j * c,
        a * b * c - i * j * k,
    )


def battle_motion(data, hero, skin):
    if skin != "default" or hero not in BODIES:
        return data
    json_size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + json_size])
    clips = doc.setdefault("animations", [])
    existing = {a["name"]: a for a in clips}
    gait = existing.get("run") or existing.get("Animation")
    missing = [
        k
        for k in TAKES
        if k not in existing and not (k == "fall" and "death" in existing)
    ]
    if not missing:
        return data

    body_pivot, units, sway, stride = BODIES[hero]
    binary = bytearray(data[28 + json_size :][: doc["buffers"][0]["byteLength"]])
    scene = doc["scenes"][doc.get("scene", 0)]
    pivot = len(doc["nodes"])
    doc["nodes"].extend(
        [
            {
                "name": "Battle motion",
                "translation": body_pivot,
                "children": [pivot + 1],
            },
            {
                "name": "Body origin",
                "translation": [-v for v in body_pivot],
                "children": scene["nodes"],
            },
        ]
    )
    scene["nodes"] = [pivot]

    def accessor(rows, kind):
        binary.extend(bytes(-len(binary) % 4))
        offset = len(binary)
        for row in rows:
            binary.extend(struct.pack("<" + "f" * len(row), *row))
        view = len(doc["bufferViews"])
        doc["bufferViews"].append(
            {"buffer": 0, "byteOffset": offset, "byteLength": len(binary) - offset}
        )
        ac = {
            "bufferView": view,
            "componentType": 5126,
            "count": len(rows),
            "type": kind,
        }
        if kind == "SCALAR":
            ac.update(min=[rows[0][0]], max=[rows[-1][0]])
        doc["accessors"].append(ac)
        return len(doc["accessors"]) - 1

    def rescale_clock(index, duration, source_duration):
        ac = doc["accessors"][index]
        view = doc["bufferViews"][ac["bufferView"]]
        start = view.get("byteOffset", 0) + ac.get("byteOffset", 0)
        times = [
            struct.unpack_from("<f", binary, start + i * view.get("byteStride", 4))[0]
            for i in range(ac["count"])
        ]
        return accessor([(t * duration / source_duration,) for t in times], "SCALAR")

    # In the combined scene frames 5/10 lift opposite knees, 20 spreads the legs,
    # 35 raises the swords and 50 closes them. Sequence those actual joint poses.
    pose_frames = {
        "idle": [0, 25, 0],
        "walk": [0, 5, 0, 10, 0],
        "run": [0, 10, 0, 5, 0],
        "jump": [0, 10, 20, 0],
        "fall": [0, 5, 45, 45],
        "basic": [0, 45, 50, 0],
        "pulse": [0, 40, 50, 0],
        "bolt": [0, 50, 35, 0],
        "field": [0, 35, 50, 0],
        "fury": [0, 35, 40, 0],
    }

    def accessor_values(index):
        ac = doc["accessors"][index]
        view = doc["bufferViews"][ac["bufferView"]]
        at = view.get("byteOffset", 0) + ac.get("byteOffset", 0)
        width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[ac["type"]]
        fmt = "<" + "f" * width
        return [
            struct.unpack_from(fmt, binary, at + i * view.get("byteStride", 4 * width))
            for i in range(ac["count"])
        ]

    def scene_poses(sampler, frames):
        times = [row[0] for row in accessor_values(sampler["input"])]
        poses = accessor_values(sampler["output"])
        result = []
        for frame in frames:
            t = frame / 30
            # Allow for rounding of integral source frames in glTF float32 clocks.
            i = max(0, bisect_right(times, t + 1e-6) - 1)
            pose = poses[i]
            if (
                i + 1 < len(times)
                and sampler.get("interpolation", "LINEAR") == "LINEAR"
            ):
                f = max(0, (t - times[i]) / (times[i + 1] - times[i]))
                end = poses[i + 1]
                if len(pose) == 4 and sum(a * b for a, b in zip(pose, end)) < 0:
                    end = tuple(-x for x in end)
                pose = tuple(a + f * (b - a) for a, b in zip(pose, end))
                if len(pose) == 4:
                    norm = math.sqrt(sum(x * x for x in pose))
                    pose = tuple(x / norm for x in pose)
            result.append(pose)
        return result

    for name in missing:
        seconds, keys = TAKES[name]
        if hero == "orc" and name == "field":
            # Four quarter turns keep the borrowed whirlwind travelling in one direction.
            keys = [(t / 4, 0, t * 90, 0, 0) for t in range(5)]
        source_name = SKILL_BASES.get(hero, {}).get(name)
        base = existing[source_name] if source_name else gait
        if name in ("walk", "run"):
            seconds = stride * (1.35 if name == "walk" else 1)
        channels, samplers = [], []
        times = accessor([(t * seconds,) for t, *_ in keys], "SCALAR")
        if base and base["name"] == "Animation":
            for s in base["samplers"]:
                kind = doc["accessors"][s["output"]]["type"]
                poses = scene_poses(s, pose_frames[name])
                samplers.append({"input": times, "output": accessor(poses, kind)})
            channels.extend(base["channels"])
        elif base:
            clocks = {}
            source_duration = max(
                doc["accessors"][s["input"]]["max"][0] for s in base["samplers"]
            )
            for s in base["samplers"]:
                idx = s["input"]
                if idx not in clocks:
                    clocks[idx] = rescale_clock(idx, seconds, source_duration)
                samplers.append({**s, "input": clocks[idx]})
            channels.extend(base["channels"])
        strength = 1 if name == "fall" else sway
        turns = [
            rotation(x * strength, y * strength, z * strength) for _, x, y, z, _ in keys
        ]
        lifts = [
            (body_pivot[0], body_pivot[1] + dy * units, body_pivot[2])
            for *_, dy in keys
        ]
        for path, values, kind in [
            ("rotation", turns, "VEC4"),
            ("translation", lifts, "VEC3"),
        ]:
            channels.append(
                {"sampler": len(samplers), "target": {"node": pivot, "path": path}}
            )
            samplers.append({"input": times, "output": accessor(values, kind)})
        clips.append(
            {
                "name": name,
                "samplers": samplers,
                "channels": channels,
                "extras": {
                    "battleMotion": True,
                    "baseTake": base["name"] if base else None,
                },
            }
        )

    if existing:
        # Give both mixers an explicit neutral root when a native take follows a
        # lean or spin. No native bone keys or take durations change.
        rest_time = accessor([(0,)], "SCALAR")
        rest = {
            "rotation": accessor([(0, 0, 0, 1)], "VEC4"),
            "translation": accessor([body_pivot], "VEC3"),
        }
        for clip in existing.values():
            for path, output in rest.items():
                clip["channels"].append(
                    {
                        "sampler": len(clip["samplers"]),
                        "target": {"node": pivot, "path": path},
                    }
                )
                clip["samplers"].append({"input": rest_time, "output": output})

    doc["buffers"][0]["byteLength"] = len(binary)
    binary.extend(bytes(-len(binary) % 4))
    # write_glb_json keeps the BIN chunk, including its alignment padding.
    shell = data[: 20 + json_size] + struct.pack("<I4s", len(binary), b"BIN\0") + binary
    return write_glb_json(shell, doc)
