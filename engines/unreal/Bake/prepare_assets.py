"""Get the game's stage files ready for the Unreal editor to import (setup.ps1, step one).

Every file a stage can name (tools/engine/stage_assets.py) is written below `<work>/Sources` as the
importer reads it best: a model with its images embedded and WebP made PNG, a WebP image as PNG.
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
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools' / 'engine'))
from stage_assets import bake_model, png, read_glb, stage_files  # noqa: E402

MODEL_ROOT = '/Game/StageModels'
TEXTURE_ROOT = '/Game/StageTextures'


def unreal_name(text: str) -> str:
    """A package path segment or asset name Unreal accepts: letters, digits, `_` and `-`."""
    return re.sub(r'[^A-Za-z0-9_-]', '_', text) or '_'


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
            data = bake_model(source)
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
