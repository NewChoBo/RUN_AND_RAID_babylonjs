"""Import the prepared stage files into RaidHost and write the list the stage reads (step two).

Runs inside the Unreal editor (UnrealEditor-Cmd -run=pythonscript), after prepare_assets.py.
Models go through the engine's own glTF importer (Interchange) into one folder each under
/Game/StageModels, images into /Game/StageTextures. A file whose prepared bytes have not changed
since the last bake is not imported again. The list, `Content/StageAssets/stage-assets.json`, names
each imported file by its path below `public` with the mesh, the clip sequences by glTF animation
name, or the texture made from it, and the label font; ARaidStageActor reads it and its `hello`
tells the page which files the host carries. The surfaces the stage draws its own meshes, its labels
and a flashing model with are made here too, under /Game/StageMaterials.

The label font is an offline (bitmap) font, the only kind UTextRenderComponent draws, rendered
from an installed font family (RAID_LABEL_FONT, Noto Sans KR when unset) with every character the
locales use. RAID_LABEL_FONT_FILE names a .ttf or .otf holding that family when it is not installed.

usage: import_assets.py <plan.json>
"""

import ctypes
import json
import os
import re
import sys
from pathlib import Path

import unreal

FONT_FOLDER, FONT_NAME = '/Game/StageFonts', 'LabelFont'
MATERIAL_FOLDER = '/Game/StageMaterials'


def unreal_name(text: str) -> str:
    return re.sub(r'[^A-Za-z0-9_-]', '_', text) or '_'


def object_path(data) -> str:
    return f'{data.package_name}.{data.asset_name}'


def assets_in(folder: str):
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    registry.scan_paths_synchronous([folder], True)
    return list(registry.get_assets_by_path(folder, recursive=True))


def class_of(data) -> str:
    return str(data.asset_class_path.asset_name)


def one_mesh_per_model() -> None:
    """A stage model is one mesh: the glTF import combines the parts of a model, as Babylon shows them.

    The engine's glTF pipeline keeps each glTF mesh apart; the change lives only in this process.
    """
    pipeline = unreal.load_asset('/Interchange/Pipelines/DefaultGLTFAssetsPipeline')
    meshes = pipeline.get_editor_property('mesh_pipeline')
    meshes.set_editor_property(
        'combine_skeletal_meshes_behavior', unreal.InterchangeCombineSkeletalMeshesBehavior.BY_SKELETON
    )
    meshes.set_editor_property('combine_static_meshes_behavior', unreal.InterchangeCombineStaticMeshesBehavior.ALL)


def save_folder(folder: str) -> None:
    """Save what is still unsaved below a folder: a save can fail while another program holds the file."""
    subsystem = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    for _ in range(3):
        if subsystem.save_directory(folder, only_if_is_dirty=True, recursive=True):
            return
    unreal.log_error(f'Could not save everything below {folder}')


def import_file(source: str, folder: str, name: str = '') -> None:
    task = unreal.AssetImportTask()
    task.set_editor_property('filename', source)
    task.set_editor_property('destination_path', folder)
    if name:
        task.set_editor_property('destination_name', name)
    task.set_editor_property('automated', True)
    task.set_editor_property('replace_existing', True)
    task.set_editor_property('save', True)
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])


def describe_model(item):
    """The mesh and clips imported for a model, or None when the importer made no mesh."""
    found = assets_in(item['folder'])
    meshes = [data for data in found if class_of(data) == 'SkeletalMesh']
    meshes = meshes or [data for data in found if class_of(data) == 'StaticMesh']
    if not meshes:
        return None
    if len(meshes) > 1:
        unreal.log_warning(f'{item["key"]}: {len(meshes)} meshes, the stage shows {meshes[0].asset_name}')
    sequences = {str(data.asset_name): object_path(data) for data in found if class_of(data) == 'AnimSequence'}
    clips = {}
    # Interchange names a sequence after the file and the animation (`hammer-defaultidle`).
    stem = unreal_name(Path(item['source']).stem)
    for clip in item.get('clips', []):
        wanted = unreal_name(clip)
        match = sequences.get(stem + wanted) or sequences.get(wanted) or next(
            (path for asset, path in sorted(sequences.items()) if asset.endswith('_' + wanted)), None
        )
        if match is None and len(sequences) == 1 and len(item['clips']) == 1:
            match = next(iter(sequences.values()))
        if match:
            clips[clip] = match
        else:
            unreal.log_warning(f'{item["key"]}: no sequence for the clip {clip!r}')
    return {'mesh': object_path(meshes[0]), 'clips': clips}


def describe_texture(item):
    path = f'{item["folder"]}/{item["name"]}'
    found = [data for data in assets_in(item['folder']) if str(data.asset_name) == item['name']]
    return f'{path}.{item["name"]}' if found and class_of(found[0]) == 'Texture2D' else None


def bake_font(family: str, font_file: str, chars: str):
    """The label font: every locale character, rendered once from the font family."""
    if font_file:
        # The family becomes known to this process only, for the importer to render from.
        ctypes.windll.gdi32.AddFontResourceExW(font_file, 0x10, 0)
    subsystem = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    path = f'{FONT_FOLDER}/{FONT_NAME}'
    if subsystem.does_asset_exist(path):
        subsystem.delete_asset(path)
    factory = unreal.TrueTypeFontFactory()
    options = factory.get_editor_property('import_options')
    data = options.get_editor_property('data')
    for key, value in {
        'font_name': family,
        'height': 40.0,
        # Bold, as the label painter (engine-core label-painter.ts) letters labels.
        'enable_bold': True,
        'enable_antialiasing': True,
        'chars_file_path': chars,
        'chars_file_wildcard': 'chars.txt',
        'include_ascii_range': True,
        'texture_page_width': 2048,
        'texture_page_max_height': 2048,
        'x_padding': 4,
        'y_padding': 4,
        # The engine's text material reads a distance field, as its own Roboto for world text has.
        'use_distance_field_alpha': True,
        'distance_field_scale_factor': 16,
    }.items():
        data.set_editor_property(key, value)
    options.set_editor_property('data', data)
    font = unreal.AssetToolsHelpers.get_asset_tools().create_asset(FONT_NAME, FONT_FOLDER, unreal.Font, factory)
    if font is None:
        unreal.log_error(f'Could not make the label font from {family!r}')
        return ''
    save_folder(FONT_FOLDER)
    return f'{path}.{FONT_NAME}'


def bake_materials():
    """The four surfaces the stage draws its own meshes with (ARaidStageActor's materials), the
    one its labels are drawn with and the one a flashing model is covered with.

    Each multiplies the vector parameter `Color` by the vertex colour: `lit` takes light, matte,
    the texture parameter `Texture` (the ground's image) and gives off the scalar parameter `Glow`
    of its colour; `ink` is unlit, translucent and two-sided;
    `additive` adds its colour; `shell` is ink whose edges, seen side on, are the most opaque.
    The unlit three are shaped by the texture parameter `Mask` (a light, brush or skin mask, or an
    ink's image), read as the scalars `Picture` and `Luminance` say.
    """
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    subsystem = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    graph = unreal.MaterialEditingLibrary
    made = {}

    def node(material, kind, x, y, **properties):
        expression = graph.create_material_expression(material, kind, x, y)
        for key, value in properties.items():
            expression.set_editor_property(key, value)
        return expression

    def feed(source, output, target, *inputs):
        # A single input's name differs between expressions and engine versions: the first that takes it.
        if not any(graph.connect_material_expressions(source, output, target, name) for name in inputs):
            raise RuntimeError(f'cannot connect {source.get_name()} to {target.get_name()}')

    def times(material, a, a_out, b, b_out, x, y):
        product = node(material, unreal.MaterialExpressionMultiply, x, y)
        graph.connect_material_expressions(a, a_out, product, 'A')
        graph.connect_material_expressions(b, b_out, product, 'B')
        return product

    surfaces = {
        'lit': ('StageLit', unreal.BlendMode.BLEND_OPAQUE),
        'ink': ('StageInk', unreal.BlendMode.BLEND_TRANSLUCENT),
        'additive': ('StageAdditive', unreal.BlendMode.BLEND_ADDITIVE),
        'shell': ('StageShell', unreal.BlendMode.BLEND_TRANSLUCENT),
    }
    for surface, (name, blend) in surfaces.items():
        path = f'{MATERIAL_FOLDER}/{name}'
        if subsystem.does_asset_exist(path):
            subsystem.delete_asset(path)
        material = tools.create_asset(name, MATERIAL_FOLDER, unreal.Material, unreal.MaterialFactoryNew())
        lit = surface == 'lit'
        material.set_editor_property('blend_mode', blend)
        material.set_editor_property(
            'shading_model', unreal.MaterialShadingModel.MSM_DEFAULT_LIT if lit else unreal.MaterialShadingModel.MSM_UNLIT
        )
        material.set_editor_property('two_sided', not lit)
        # The lit surface also paints skinned models; a game run compiles no usage it was not given
        # and draws such a surface with the engine's default material.
        material.set_editor_property('used_with_skeletal_mesh', lit)
        color = node(
            material,
            unreal.MaterialExpressionVectorParameter,
            -900,
            0,
            parameter_name='Color',
            default_value=unreal.LinearColor(1, 1, 1, 1),
        )
        vertex = node(material, unreal.MaterialExpressionVertexColor, -900, 300)
        rgb = times(material, color, '', vertex, '', -600, 0)
        alpha = times(material, color, 'A', vertex, 'A', -600, 300)
        if not lit:
            # An image shapes the unlit surfaces: a mask, or a picture an ink names. `Mask`
            # gives how much shows in its alpha, or in its brightness when `Luminance` is 1; when
            # `Picture` is 1 its colours are multiplied by the ink's. White leaves the ink as it is.
            shape = node(
                material,
                unreal.MaterialExpressionTextureSampleParameter2D,
                -1200,
                600,
                parameter_name='Mask',
                texture=unreal.load_asset('/Engine/EngineResources/WhiteSquareTexture'),
                # Each mask says how it repeats: a light mask stops at its edges, a brush or a skin
                # repeats along U.
                sampler_source=unreal.SamplerSourceMode.SSM_FROM_TEXTURE_ASSET,
            )
            picture = node(
                material, unreal.MaterialExpressionScalarParameter, -1200, 900, parameter_name='Picture', default_value=0.0
            )
            luminance = node(
                material, unreal.MaterialExpressionScalarParameter, -1200, 1000, parameter_name='Luminance', default_value=0.0
            )
            shade = node(material, unreal.MaterialExpressionLinearInterpolate, -900, 600, const_a=1.0)
            graph.connect_material_expressions(shape, 'RGB', shade, 'B')
            graph.connect_material_expressions(picture, '', shade, 'Alpha')
            weights = node(
                material,
                unreal.MaterialExpressionConstant3Vector,
                -1200,
                1100,
                constant=unreal.LinearColor(0.3, 0.59, 0.11, 0),
            )
            brightness = node(material, unreal.MaterialExpressionDotProduct, -900, 1000)
            # The browser drivers read a particle's brightness from its stored (sRGB) values; the
            # sampler gives them linear, so they go back to about what was stored first.
            stored = node(material, unreal.MaterialExpressionPower, -1050, 1000, const_exponent=1 / 2.2)
            feed(shape, 'RGB', stored, 'Base')
            feed(stored, '', brightness, 'A')
            graph.connect_material_expressions(weights, '', brightness, 'B')
            cover = node(material, unreal.MaterialExpressionLinearInterpolate, -750, 900)
            graph.connect_material_expressions(shape, 'A', cover, 'A')
            graph.connect_material_expressions(brightness, '', cover, 'B')
            graph.connect_material_expressions(luminance, '', cover, 'Alpha')
            rgb = times(material, rgb, '', shade, '', -450, 0)
            alpha = times(material, alpha, '', cover, '', -450, 300)
        if lit:
            texture = node(
                material,
                unreal.MaterialExpressionTextureSampleParameter2D,
                -900,
                -300,
                parameter_name='Texture',
                texture=unreal.load_asset('/Engine/EngineResources/WhiteSquareTexture'),
            )
            base = times(material, rgb, '', texture, 'RGB', -300, 0)
            graph.connect_material_property(base, '', unreal.MaterialProperty.MP_BASE_COLOR)
            # A model's parts and paints give off a share of their colour, as Babylon's emissive does.
            share = node(
                material, unreal.MaterialExpressionScalarParameter, -600, -450, parameter_name='Glow', default_value=0.0
            )
            glow = times(material, base, '', share, '', -150, -300)
            # A metal part's highlight, as the browser drivers' classic specular term draws it:
            # `Shine` (linear) times (N·H) to the power `ShinePower` times `SunLight`, with H halfway
            # between `SunDirection` (toward the sun) and the eye. The engine's own highlight cannot
            # take a colour of its own over a full diffuse colour. Black for every other surface.
            shine = node(
                material,
                unreal.MaterialExpressionVectorParameter,
                -1500,
                -1100,
                parameter_name='Shine',
                default_value=unreal.LinearColor(0, 0, 0, 0),
            )
            power = node(
                material, unreal.MaterialExpressionScalarParameter, -1500, -950, parameter_name='ShinePower', default_value=1.0
            )
            sun = node(
                material,
                unreal.MaterialExpressionVectorParameter,
                -1500,
                -800,
                parameter_name='SunDirection',
                default_value=unreal.LinearColor(0, 0, 1, 0),
            )
            sunlight = node(
                material,
                unreal.MaterialExpressionVectorParameter,
                -1500,
                -650,
                parameter_name='SunLight',
                default_value=unreal.LinearColor(0, 0, 0, 0),
            )
            eye = node(material, unreal.MaterialExpressionCameraVectorWS, -1500, -500)
            normal = node(material, unreal.MaterialExpressionPixelNormalWS, -1500, -400)
            between = node(material, unreal.MaterialExpressionAdd, -1300, -700)
            graph.connect_material_expressions(sun, '', between, 'A')
            graph.connect_material_expressions(eye, '', between, 'B')
            half = node(material, unreal.MaterialExpressionNormalize, -1150, -700)
            feed(between, '', half, '', 'VectorInput')
            facing = node(material, unreal.MaterialExpressionDotProduct, -1000, -600)
            graph.connect_material_expressions(normal, '', facing, 'A')
            graph.connect_material_expressions(half, '', facing, 'B')
            clamped = node(material, unreal.MaterialExpressionSaturate, -850, -600)
            feed(facing, '', clamped, '', 'Input')
            narrowed = node(material, unreal.MaterialExpressionPower, -700, -600)
            graph.connect_material_expressions(clamped, '', narrowed, 'Base')
            graph.connect_material_expressions(power, '', narrowed, 'Exp')
            tinted = times(material, shine, '', sunlight, '', -850, -900)
            highlight = times(material, tinted, '', narrowed, '', -550, -750)
            emissive = node(material, unreal.MaterialExpressionAdd, -100, -500)
            graph.connect_material_expressions(glow, '', emissive, 'A')
            graph.connect_material_expressions(highlight, '', emissive, 'B')
            graph.connect_material_property(emissive, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
            # Matte, as the other drivers light the stage's own meshes: no highlight, no sheen.
            matte = node(material, unreal.MaterialExpressionConstant, -300, 300, r=0.0)
            graph.connect_material_property(matte, '', unreal.MaterialProperty.MP_SPECULAR)
            rough = node(material, unreal.MaterialExpressionConstant, -300, 400, r=1.0)
            graph.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
        elif surface == 'additive':
            glow = times(material, rgb, '', alpha, '', -300, 0)
            graph.connect_material_property(glow, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
        else:
            graph.connect_material_property(rgb, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
            opacity = alpha
            if surface == 'shell':
                edge = node(material, unreal.MaterialExpressionFresnel, -600, 500)
                rim = node(material, unreal.MaterialExpressionLinearInterpolate, -450, 500, const_a=0.25, const_b=1.0)
                graph.connect_material_expressions(edge, '', rim, 'Alpha')
                opacity = times(material, alpha, '', rim, '', -300, 300)
            graph.connect_material_property(opacity, '', unreal.MaterialProperty.MP_OPACITY)
        graph.recompile_material(material)
        made[surface] = f'{path}.{name}'
    # Label text: unlit in the colour the label gives (the vertex colour, linear), cut out of the
    # font's distance field at its edge. The scalar `Reach` widens the cut by that much of the
    # field, and the band it adds takes the vector `Outline`, as the label painter strokes the
    # letters before it fills them. The engine's own text material takes light.
    name = 'StageText'
    path = f'{MATERIAL_FOLDER}/{name}'
    if subsystem.does_asset_exist(path):
        subsystem.delete_asset(path)
    material = tools.create_asset(name, MATERIAL_FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    material.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MASKED)
    material.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    material.set_editor_property('two_sided', True)
    material.set_editor_property('opacity_mask_clip_value', 0.5)
    vertex = node(material, unreal.MaterialExpressionVertexColor, -900, 0)
    glyphs = node(
        material,
        unreal.MaterialExpressionFontSampleParameter,
        -900,
        300,
        parameter_name='Font',
        font=unreal.load_asset('/Engine/EngineFonts/RobotoDistanceField'),
        font_texture_page=0,
    )
    reach = node(material, unreal.MaterialExpressionScalarParameter, -900, 500, parameter_name='Reach', default_value=0.0)
    outline = node(
        material,
        unreal.MaterialExpressionVectorParameter,
        -900,
        -250,
        parameter_name='Outline',
        default_value=unreal.LinearColor(0, 0, 0, 1),
    )
    mask = node(material, unreal.MaterialExpressionAdd, -600, 400)
    graph.connect_material_expressions(glyphs, 'A', mask, 'A')
    graph.connect_material_expressions(reach, '', mask, 'B')
    graph.connect_material_property(mask, '', unreal.MaterialProperty.MP_OPACITY_MASK)
    # The fill starts at the letters' edge (0.5 of the field) and fades into the outline over
    # the inner half of the band, or at once without one.
    half = node(material, unreal.MaterialExpressionMultiply, -700, 600, const_b=0.5)
    graph.connect_material_expressions(reach, '', half, 'A')
    start = node(material, unreal.MaterialExpressionSubtract, -550, 600, const_a=0.5)
    graph.connect_material_expressions(half, '', start, 'B')
    span = node(material, unreal.MaterialExpressionMax, -550, 700, const_b=0.01)
    graph.connect_material_expressions(half, '', span, 'A')
    inside = node(material, unreal.MaterialExpressionSubtract, -400, 600)
    graph.connect_material_expressions(glyphs, 'A', inside, 'A')
    graph.connect_material_expressions(start, '', inside, 'B')
    share = node(material, unreal.MaterialExpressionDivide, -300, 600)
    graph.connect_material_expressions(inside, '', share, 'A')
    graph.connect_material_expressions(span, '', share, 'B')
    fill = node(material, unreal.MaterialExpressionSaturate, -200, 600)
    graph.connect_material_expressions(share, '', fill, '')
    color = node(material, unreal.MaterialExpressionLinearInterpolate, -100, 0)
    graph.connect_material_expressions(outline, '', color, 'A')
    graph.connect_material_expressions(vertex, '', color, 'B')
    graph.connect_material_expressions(fill, '', color, 'Alpha')
    graph.connect_material_property(color, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    graph.recompile_material(material)
    made['text'] = f'{path}.{name}'
    # A model's flash: drawn over the model (its overlay material), `Color` at its alpha.
    name = 'StageFlash'
    path = f'{MATERIAL_FOLDER}/{name}'
    if subsystem.does_asset_exist(path):
        subsystem.delete_asset(path)
    material = tools.create_asset(name, MATERIAL_FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    material.set_editor_property('blend_mode', unreal.BlendMode.BLEND_TRANSLUCENT)
    material.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    color = node(
        material,
        unreal.MaterialExpressionVectorParameter,
        -600,
        0,
        parameter_name='Color',
        default_value=unreal.LinearColor(1, 1, 1, 0),
    )
    graph.connect_material_property(color, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    graph.connect_material_property(color, 'A', unreal.MaterialProperty.MP_OPACITY)
    graph.recompile_material(material)
    made['flash'] = f'{path}.{name}'
    save_folder(MATERIAL_FOLDER)
    return made


def main(plan_file: str):
    plan = json.loads(Path(plan_file).read_text(encoding='utf-8'))
    content = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_content_dir()))
    list_file = content / 'StageAssets' / 'stage-assets.json'
    state_file = Path(plan_file).with_name('imported.json')
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    previous = json.loads(list_file.read_text(encoding='utf-8')) if list_file.exists() else {}
    models = dict(previous.get('models', {})) if plan['partial'] else {}
    textures = dict(previous.get('textures', {})) if plan['partial'] else {}
    subsystem = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    imported = failed = 0
    one_mesh_per_model()
    for item in plan['items']:
        key, model = item['key'], item['kind'] == 'model'
        known = (models if model else textures).get(key) or (previous.get('models' if model else 'textures', {})).get(key)
        if state.get(key) != item['hash'] or not known:
            if model and subsystem.does_directory_exist(item['folder']):
                # A model imported again leaves nothing of its last import behind.
                subsystem.delete_directory(item['folder'])
            import_file(item['source'], item['folder'], item.get('name', ''))
            save_folder(item['folder'])
            imported += 1
        found = describe_model(item) if model else describe_texture(item)
        if found is None:
            unreal.log_error(f'{key}: the importer made nothing the stage can use')
            state.pop(key, None)
            (models if model else textures).pop(key, None)
            failed += 1
            continue
        # A model missing a clip (a package the editor failed to save) is imported again next time.
        complete = not model or len(found['clips']) == len(item.get('clips', []))
        if complete:
            state[key] = item['hash']
        else:
            state.pop(key, None)
        (models if model else textures)[key] = found
    if not plan['partial']:
        # Files whose source is gone leave with their folders.
        planned = {item['key'] for item in plan['items']}
        for key, entry in previous.get('models', {}).items():
            folder = entry['mesh'].rsplit('/', 1)[0]
            if key not in planned and subsystem.does_directory_exist(folder):
                subsystem.delete_directory(folder)
        for key, path in previous.get('textures', {}).items():
            if key not in planned and subsystem.does_asset_exist(path.split('.')[0]):
                subsystem.delete_asset(path.split('.')[0])
        state = {key: value for key, value in state.items() if key in planned}
    family = os.environ.get('RAID_LABEL_FONT') or 'Noto Sans KR'
    font = bake_font(family, os.environ.get('RAID_LABEL_FONT_FILE', ''), plan['chars'])
    listed = {
        'files': sorted([*models, *textures]),
        'models': dict(sorted(models.items())),
        'textures': dict(sorted(textures.items())),
        'font': font,
        'materials': bake_materials(),
    }
    list_file.parent.mkdir(parents=True, exist_ok=True)
    list_file.write_text(json.dumps(listed, indent=1) + '\n', encoding='utf-8', newline='\n')
    state_file.write_text(json.dumps(state, indent=1) + '\n')
    unreal.log(
        f'Raid bake: {len(models)} models and {len(textures)} images listed, '
        f'{imported} imported, {failed} failed, font {font or "missing"}.'
    )


if __name__ == '__main__':
    main(sys.argv[1])
