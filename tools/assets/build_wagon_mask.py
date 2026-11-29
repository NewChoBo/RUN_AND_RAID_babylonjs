"""Create the articulated wagon rider's wooden mask in Blender and export GLB."""

from hashlib import sha256
from math import cos, pi, sin
from pathlib import Path
from random import Random

import bpy
import bmesh
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps


ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / ".asset-work/wagon-mask"
PUBLIC = ROOT / "public"
OUTPUT = PUBLIC / "assets/raid/arena/models/witchdoctor-mask.glb"
PAGE_HASHES = ROOT / ".github/pages-assets.sha256"

# Clock the right edge bottom to top, then mirror it around the plank's center.
HALF_OUTLINE = [
    (0, -.732), (.30, -.734), (.56, -.716), (.607, -.658),
    (.620, -.43), (.619, -.15), (.613, .13), (.606, .392),
    (.609, .561), (.574, .664), (.526, .680), (.460, .663),
    (.389, .528), (.310, .433), (.153, .389), (0, .379),
]
OUTLINE = HALF_OUTLINE + [(-x, y) for x, y in reversed(HALF_OUTLINE[1:-1])]
FACE_HALF_WIDTH = .620
ARC_COLUMNS = [i / 10 for i in range(-5, 6)]


def wrap_depth(x):
    return .168 * (x / FACE_HALF_WIDTH) ** 2


def paint():
    source = PUBLIC / "assets/raid/arena/textures/wagon-weathered-wood.webp"
    with Image.open(source) as wood:
        grain = ImageEnhance.Contrast(wood.convert("L").resize((512, 512))).enhance(1.45)
    bare = ImageOps.colorize(grain, "#49261b", "#dfa36e")
    red = ImageOps.colorize(grain, "#821d17", "#e36348")
    ivory = ImageOps.colorize(grain, "#977755", "#fff0d0")
    worn = Image.new("L", grain.size, 246)
    brush = ImageDraw.Draw(worn)
    rng = Random(76146)
    for _ in range(270):
        x, y = rng.randrange(512), rng.randrange(512)
        dx, dy = rng.randrange(1, 7), rng.randrange(3, 32)
        brush.polygon([(x, y), (x + dx, y + 2), (x + 1, y + dy)], fill=rng.randrange(28, 193))
    for x in (8, 89, 187, 253, 371, 503):
        for _ in range(25):
            at = x + rng.randrange(-18, 19)
            y = rng.randrange(-24, 498)
            brush.polygon([(at, y - 2), (at + rng.randrange(2, 9), y + 5),
                           (at + 2, y + rng.randrange(12, 71))], fill=rng.randrange(10, 156))
    for left in (31, 450):
        brush.polygon([(left - 9, -6), (left + 29, 7), (left + 14, 43),
                       (left + 1, 131), (left - 5, 82)], fill=9)
    panel = Image.composite(red, bare, worn)
    brush = ImageDraw.Draw(panel)
    for edge in (89, 187, 255, 367, 441):
        brush.line([(edge, 0), (edge - 2, 95), (edge + 2, 275), (edge, 512)], "#59291e", width=2)

    eye_paint = ImageOps.colorize(grain, "#d08b0b", "#ffdb43")
    eyes = Image.new("L", grain.size)
    brush = ImageDraw.Draw(eyes)
    for x, tilt in [(133, -1), (379, 1)]:
        perimeter = []
        for sample in range(36):
            angle = 2 * pi * sample / 36
            dx = cos(angle) * (67 + rng.uniform(-4, 4))
            dy = sin(angle) * (56 + rng.uniform(-3, 3))
            perimeter.append((x + dx, 235 + dy + tilt * dx * .08))
        brush.polygon(perimeter, fill=255)
        for _ in range(16):
            x0 = x + rng.randrange(-53, 54)
            y0 = 279 - int(abs(x - x0) * .17)
            brush.polygon([(x0 - 1, y0), (x0 + 3, y0), (x0 + 1, y0 + rng.randrange(11, 38))],
                          fill=rng.randrange(108, 238))
        for _ in range(65):
            x0 = x + rng.randrange(-60, 62)
            y0 = 235 + rng.randrange(-46, 48)
            brush.line((x0, y0, x0 + rng.randrange(-1, 3), y0 + rng.randrange(2, 15)),
                       fill=rng.randrange(90, 204), width=rng.randrange(1, 3))
    panel.paste(eye_paint, mask=eyes.filter(ImageFilter.GaussianBlur(.37)))

    teeth = Image.new("L", grain.size)
    brush = ImageDraw.Draw(teeth)
    for index, (x, top, width) in enumerate([(56, 356, 93), (157, 344, 103), (261, 347, 104),
                                              (365, 351, 101), (462, 362, 94)]):
        left, right = x - width // 2, x + width // 2
        brush.rounded_rectangle((left, top, right, 512), radius=width // 2, fill=255)
        brush.polygon([(left, top + width // 2), (right, top + width // 2),
                       (right - 3, 512), (left + 3, 512)], fill=255)
        chip = left + 13 + index * 4
        brush.polygon([(chip, 511), (chip + 6, 507), (chip + 2, 484)], fill=70)
    panel.paste(ivory, mask=teeth)
    brush = ImageDraw.Draw(panel)
    for x, top, width in [(56, 379, 76), (157, 370, 80), (261, 374, 81),
                          (365, 377, 80), (462, 389, 76)]:
        left, right = x - width // 2, x + width // 2
        brush.line([(left, 509), (left + 5, top + 54), (x - 17, top + 13), (x, top),
                    (x + 18, top + 14), (right - 4, top + 54), (right, 511)],
                   "#613a25", width=5, joint="curve")
    path = WORK / "witchdoctor-mask-paint.png"
    panel.save(path, optimize=True)
    return path


def surface(name, color, roughness, paint_path=None, metallic=0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Specular IOR Level"].default_value = .28
    if paint_path:
        image_node = tree.nodes.new("ShaderNodeTexImage")
        image_node.image = bpy.data.images.load(str(paint_path))
        image_node.image.pack()
        tree.links.new(image_node.outputs["Color"], shader.inputs["Base Color"])
    return material


def carve_mask(materials):
    count = len(OUTLINE)
    vertices = [
        (x * scale, depth, y * scale)
        for scale, depth in ((.974, .364), (1, .342), (1, .23))
        for x, y in OUTLINE
    ]
    faces = [tuple(range(count)), tuple(range(count * 2, count * 3))]
    for ring in (0, 1):
        for i in range(count):
            j = (i + 1) % count
            offset = ring * count
            faces.append((offset + i, offset + j, offset + count + j, offset + count + i))

    mesh = bpy.data.meshes.new("Tall ear-tipped wooden mask")
    mesh.from_pydata(vertices, [], faces)
    for material in materials:
        mesh.materials.append(material)
    mesh.validate(verbose=True)
    for poly in mesh.polygons[1:]:
        poly.material_index = 1
    mesh.polygons[0].use_smooth = True
    mesh.polygons[1].use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for x in ARC_COLUMNS:
        bmesh.ops.bisect_plane(
            bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-6,
            plane_co=(x, 0, 0), plane_no=(1, 0, 0),
        )
    # Subdivide the flat caps first so the centre and edges all follow the same curve.
    # Blender exports +Y toward Babylon's negative Z.
    for vertex in bm.verts:
        vertex.co.y -= wrap_depth(vertex.co.x)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if not all(edge.is_manifold for edge in bm.edges) or bm.calc_volume(signed=True) <= 0:
        raise RuntimeError("Mask needs a solid, closed wooden plate")
    bm.to_mesh(mesh)
    bm.free()
    uv = mesh.uv_layers.new(name="Paint layout")
    for entry in mesh.loops:
        co = mesh.vertices[entry.vertex_index].co
        uv.data[entry.index].uv = (co.x / 1.24 + .5, (co.z + .734) / 1.414)
    return mesh


def source_surface(kind):
    source = PUBLIC / f"assets/raid/arena/textures/wagon-weathered-{kind}.webp"
    path = WORK / f"mask-{kind}.jpg"
    with Image.open(source) as image:
        image = image.convert("RGB")
        image.thumbnail((512, 512), Image.Resampling.LANCZOS)
        image.save(path, quality=92)
    return path


def reinforcements(mask, wood, iron):
    def install(mesh, material, vertical_grain=True):
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = mask
        mesh.materials.append(material)
        uv = mesh.uv_layers.new(name="Hardware layout")
        for entry in mesh.loops:
            co = mesh.vertices[entry.vertex_index].co
            uv.data[entry.index].uv = (
                (.5 + co.x * .58, .5 + co.z * .65) if vertical_grain
                else (.48 + co.z * .32, .5 + co.x * .52)
            )

    def beam(name, points, width, height, material, vertical_grain):
        vertices = [
            (x, depth + transverse * width / 2, y + vertical * height / 2)
            for x, depth, y in points
            for transverse, vertical in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        ]
        faces = [(0, 3, 2, 1)]
        for i in range(len(points) - 1):
            for j in range(4):
                a, b = i * 4 + j, i * 4 + (j + 1) % 4
                faces.append((a, b, b + 4, a + 4))
        end = (len(points) - 1) * 4
        faces.append(tuple(range(end, end + 4)))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        install(mesh, material, vertical_grain)

    def brow(x):
        fade = (abs(x) / .631) ** 2
        return x, .370 - wrap_depth(x), .315 + .082 * fade

    def back(x, height):
        return x, .215 - wrap_depth(x), height + .036 * (x / .6) ** 2

    beam("Riveted brow strap", [brow(x) for x in (-.609, *ARC_COLUMNS, .609)],
         .029, .063, iron, True)
    back_heights = (-.415, .101)
    for i, height in enumerate(back_heights, 1):
        beam(f"Rear timber brace {i}", [back(x, height) for x in (-.587, *ARC_COLUMNS, .587)],
             .066, .105, wood, False)

    rivets = bmesh.new()

    def stud(x, depth, height, axis):
        flatten = Vector((.6, 1, 1, 1) if axis == "side" else (1, .62, 1, 1))
        matrix = Matrix.Translation((x, depth, height)) @ Matrix.Diagonal(flatten)
        bmesh.ops.create_icosphere(rivets, subdivisions=1, radius=.018, matrix=matrix)

    for x in (-.535, -.403, -.268, -.135, 0, .135, .268, .403, .535):
        _, depth, height = brow(x)
        stud(x, depth + .017, height, "face")
    for brace in back_heights:
        for x in (-.48, -.24, 0, .24, .48):
            _, depth, height = back(x, brace)
            stud(x, depth - .036, height, "face")
    for side in (-1, 1):
        for height in (-.64, -.41, -.15, .12):
            stud(side * .619, .262 - wrap_depth(.619), height, "side")
    fasteners = bpy.data.meshes.new("Mask iron rivets")
    rivets.to_mesh(fasteners)
    rivets.free()
    install(fasteners, iron)


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    painted = surface("Red painted planks", (.45, .10, .05), .88, paint())
    wood = surface("Exposed cut wood", (.285, .124, .052), .89, source_surface("wood"))
    iron = surface("Tarnished iron strap and rivets", (.21, .154, .092), .82,
                   source_surface("iron"), metallic=.33)
    mesh = carve_mask([painted, wood])
    mask = bpy.data.objects.new("Witch doctor carved mask", mesh)
    bpy.context.collection.objects.link(mask)
    reinforcements(mask, wood, iron)
    bpy.context.view_layer.objects.active = mask
    mask.select_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "witchdoctor-mask.blend"))
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB", export_yup=True)
    rows = dict(line.split("  ", 1)[::-1]
                for line in PAGE_HASHES.read_text(encoding="utf-8").splitlines())
    rows[OUTPUT.relative_to(PUBLIC).as_posix()] = sha256(OUTPUT.read_bytes()).hexdigest()
    PAGE_HASHES.write_text("".join(f"{digest}  {path}\n" for path, digest in sorted(rows.items())),
                           encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
