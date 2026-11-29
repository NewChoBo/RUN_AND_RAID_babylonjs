import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { battleOutfit } from '../../src/content/raid/battle-outfits.ts';
import { illustrations, illustrationSrcset } from '../../src/content/raid/gallery.ts';
import { ORIGINAL_HERO_IDS } from '../../src/game/raid/heroes/hero-id.ts';
import {
  draftCatalog,
  draftPreset,
  effectFor,
  equipmentPages,
  remainingPoints,
  selectableSkins,
} from '../../src/content/raid/draft-loadout.ts';

test('all original runners have face art and every selectable skin resolves to its catalog artwork', () => {
  assert.deepEqual(Object.keys(draftCatalog).sort(), [...ORIGINAL_HERO_IDS].sort());
  for (const [hero, { faceSource, skins }] of Object.entries(draftCatalog)) {
    assert.match(faceSource, /^https:/);
    assert.ok(
      existsSync(new URL('../../public/assets/raid/pick-faces/' + hero + '.webp', import.meta.url)),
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
      assert.ok(existsSync(new URL('../../public/' + outfit.portrait, import.meta.url)), outfit.id);
      if (skin.effect !== null) assert.ok(effectFor(skin.effect));
    }
  }
});

test('each gallery painting and its responsive preview ship with the game, including gallery-only art', () => {
  for (const art of illustrations) {
    assert.match(art.image, /^\.\/assets\/raid\/illustrations\//);
    assert.match(art.source, /^https:/);
    const [preview, original] = illustrationSrcset(art.image).split(', ');
    assert.ok(preview.endsWith(' 640w'));
    assert.equal(original, art.image + ' ' + art.width + 'w');
    for (const url of [preview.split(' ')[0], art.image])
      assert.ok(existsSync(new URL('../../public/' + url, import.meta.url)), art.caption);
  }
  assert.equal(illustrationSrcset('./assets/raid/portraits/bird.webp'), '');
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
