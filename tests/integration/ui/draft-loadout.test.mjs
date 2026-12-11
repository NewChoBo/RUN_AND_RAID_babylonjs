import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { battleOutfit } from '../../../src/content/characters/catalogs/battle-outfits.ts';
import {
  illustrations,
  illustrationSrcset,
} from '../../../src/content/characters/catalogs/gallery.ts';
import { ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { battleIconIndex, skillIconPath } from '../../../src/features/combat/skill-icon.ts';
import skillIconSources from '../../../src/content/characters/catalogs/skill-icons.json' with { type: 'json' };
import gearIconSources from '../../../src/content/items/gear-icons.json' with { type: 'json' };
import { equipmentPages, gearIcon } from '../../../src/content/items/gear-pages.ts';
import { draftCatalog } from '../../../src/content/characters/catalogs/draft-catalog.ts';
import {
  draftPreset,
  effectFor,
  remainingPoints,
  selectableSkins,
} from '../../../src/content/raid/draft/draft-loadout.ts';

test('skill and draft equipment icons resolve to bundled images for every sourced entry', () => {
  for (const hero of ORIGINAL_HERO_IDS) {
    for (const [index] of skillIconSources[hero].entries()) {
      const path = skillIconPath(hero, index);
      assert.equal(path, `./assets/raid/characters/${hero}/skill-icons/${hero}${index}.png`);
      assert.ok(existsSync(new URL('../../../public/' + path, import.meta.url)), path);
    }
    assert.equal(skillIconPath(hero, skillIconSources[hero].length), undefined);
  }
  assert.equal(skillIconPath('dwight', 1), skillIconPath('abyss', 1));
  assert.equal(skillIconPath('bastion', 1), undefined);
  assert.equal(
    skillIconPath('magnus', battleIconIndex('magnus', 3)),
    './assets/raid/characters/magnus/skill-icons/magnus8.png',
  );
  assert.equal(
    skillIconPath('magnus', battleIconIndex('magnus', 3, true)),
    './assets/raid/characters/magnus/skill-icons/magnus4.png',
  );
  const items = Object.values(equipmentPages).flatMap((page) => page.map((piece) => piece.item));
  // The original's bow art has not been found yet; its slot shows the item's name.
  const iconless = ['bow'];
  assert.deepEqual(
    [...new Set(items)].filter((item) => !iconless.includes(item)).sort(),
    Object.keys(gearIconSources).sort(),
  );
  for (const item of iconless) assert.equal(gearIcon(item), undefined);
  for (const item of items.filter((item) => !iconless.includes(item))) {
    const path = gearIcon(item);
    assert.equal(path, './assets/raid/draft/gear-icons/' + item + '.png');
    assert.ok(existsSync(new URL('../../../public/' + path, import.meta.url)), path);
  }
});

test('all original runners have face art and every selectable skin resolves to its catalog artwork', () => {
  assert.deepEqual(Object.keys(draftCatalog).sort(), [...ORIGINAL_HERO_IDS].sort());
  for (const [hero, { faceSource, skins }] of Object.entries(draftCatalog)) {
    assert.match(faceSource, /^https:/);
    assert.ok(
      existsSync(
        new URL(
          `../../../public/assets/raid/characters/${hero}/pick-faces/${hero}.webp`,
          import.meta.url,
        ),
      ),
    );
    assert.equal(new Set(skins.map((s) => s.art)).size, skins.length);
    assert.equal(new Set(skins.map((s) => s.modelSkin)).size, skins.length);
    assert.ok(skins.some((s) => s.modelSkin === 'default'));
    assert.deepEqual(selectableSkins(hero), skins);
    for (const skin of skins) {
      const outfit = battleOutfit(hero, hero + '/' + skin.modelSkin);
      assert.ok(outfit.image, skin.art);
      assert.equal(outfit.skinInfo.art, skin.art);
      assert.ok(outfit.model.endsWith('.glb'));
      assert.ok(
        existsSync(new URL('../../../public/' + outfit.portrait, import.meta.url)),
        outfit.id,
      );
      if (skin.effect !== null) assert.ok(effectFor(skin.effect));
    }
  }
});

test('each gallery painting and its responsive preview ship with the game, including gallery-only art', () => {
  for (const art of illustrations) {
    assert.match(art.image, /^\.\/assets\/raid\/characters\/[^/]+\/illustrations\//);
    assert.match(art.source, /^https:/);
    const [preview, original] = illustrationSrcset(art.image).split(', ');
    assert.ok(preview.endsWith(' 640w'));
    assert.equal(original, art.image + ' ' + art.width + 'w');
    for (const url of [preview.split(' ')[0], art.image])
      assert.ok(existsSync(new URL('../../../public/' + url, import.meta.url)), art.caption);
  }
  assert.equal(illustrationSrcset('./assets/raid/characters/bird/portraits/bird.webp'), '');
});

test('skin art, stat option and equipment are independent and only legal point splits survive loading', () => {
  const chosen = { ranks: [1, 1, 4], art: '정장 카이켄', option: '카이켄 기본', gear: 'empty' };
  const preset = draftPreset('kaiken', chosen);
  assert.deepEqual(preset, chosen);
  assert.equal(remainingPoints(preset), 0);
  for (const ranks of [[0, 2, 4], [4, 4, 4], [1, 2.5, 1], [1, 2], 'bad']) {
    assert.equal(remainingPoints(draftPreset('kaiken', { ...chosen, ranks })), 3);
  }
  const other = draftPreset('hammer', { ...chosen, gear: 'removed' });
  assert.equal(other.art, '해머 기본');
  assert.equal(other.option, '');
  assert.equal(equipmentPages[other.gear].length, 0);
  assert.equal(draftPreset('hammer').gear, 'empty');
  assert.equal(draftPreset('kaiken').gear, 'empty');
  assert.equal(draftPreset('freesia').gear, 'empty');
  assert.equal(effectFor(draftCatalog.freesia.skins[0].effect), undefined);
});
