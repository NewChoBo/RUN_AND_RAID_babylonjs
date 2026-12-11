import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatParticle } from '#content/combat/asset-paths.ts';
import { hofTurretModel } from '#content/combat/hero-fx/hof.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { HERO_IDS, heroKit } from '#game/heroes/hero-id.ts';
import { summonModelId, summonModelSpecs } from '#presentation/combat/aim/summon-preview.ts';
import {
  combatFxPreload,
  combatWarmSpec,
  preloadMasks,
} from '#presentation/combat/effects/fx-preload.ts';

test('the turrets a skin places load with the match, and only that skin', () => {
  const western = combatFxPreload([{ hero: 'hof', outfit: 'hof/western' }]);
  assert.deepEqual(western.models, [0, 1, 2].map((slot) => hofTurretModel('western', slot)).sort());
  const plain = combatFxPreload([{ hero: 'hof' }]);
  assert.deepEqual(plain.models, [0, 1, 2].map((slot) => hofTurretModel('default', slot)).sort());
  // An outfit without turrets of its own sets down the default ones.
  assert.deepEqual(combatFxPreload([{ hero: 'hof', outfit: 'hof/unknown' }]).models, plain.models);
  assert.deepEqual(combatFxPreload([{ hero: 'vallet' }]).models, []);
});

test('the turret holograms a skin shows while aiming are models a stage loads', () => {
  const western = combatFxPreload([{ hero: 'hof', outfit: 'hof/western' }]);
  const specs = summonModelSpecs([{ hero: 'hof', outfit: 'hof/western' }]);
  assert.deepEqual(
    specs.map(({ url }) => url),
    western.models,
  );
  assert.deepEqual(
    specs.map(({ id }) => id),
    western.models.map(summonModelId),
  );
  assert.ok(specs.every(({ scale, asset }) => scale === 1 && asset.length > 0));
  assert.deepEqual(summonModelSpecs([{ hero: 'vallet' }]), []);
  assert.equal(combatWarmSpec([{ hero: 'hof', outfit: 'hof/western' }]).customs, undefined);
});

test('every light and image a hero declares is in its preload', () => {
  const preload = combatFxPreload([{ hero: 'vallet' }]);
  assert.ok(preload.textures.includes(combatParticle('scorch_01')));
  // A light nested in a basic attack's contact, with its roughness.
  assert.ok(
    preload.lights.some(
      ({ color, pattern, roughness }) =>
        color === '#ff8127' && pattern === 'halo' && roughness === 0.5,
    ),
  );
  const abyss = combatFxPreload([{ hero: 'abyss' }]);
  for (const pattern of ['gloom', 'void', 'status-spread', 'halo'])
    assert.ok(
      abyss.lights.some((light) => light.pattern === pattern),
      pattern,
    );
});

test('each kit lists the looks its attacks are drawn with', () => {
  const { kits } = combatFxPreload([{ hero: 'hammer' }, { hero: 'general' }]);
  // A borrowed body plays its kit's effects: one entry for the kit.
  assert.deepEqual(
    kits.map(({ hero }) => hero),
    ['hammer'],
  );
  for (const skill of ['basic', 0, 1, 2, 3])
    assert.ok(kits[0].visuals.includes(combatAttackEffect('hammer', skill).visual), String(skill));
});

test('a preload is the same for the same players in any order, and survives JSON', () => {
  const seats = [{ hero: 'hof', outfit: 'hof/astronaut' }, { hero: 'abyss' }, { hero: 'rend' }];
  const preload = combatFxPreload(seats);
  assert.deepEqual(combatFxPreload([...seats].reverse()), preload);
  assert.deepEqual(combatFxPreload([...seats, ...seats]), preload);
  assert.deepEqual(JSON.parse(JSON.stringify(preload)), preload);
  assert.deepEqual(preload.heroes, ['abyss', 'hof', 'rend']);
});

test('every hero has a preload, and masks are baked once per pattern and roughness', () => {
  const preload = combatFxPreload(HERO_IDS.map((hero) => ({ hero })));
  assert.equal(preload.kits.length, new Set(HERO_IDS.map(heroKit)).size);
  const masks = preloadMasks(preload);
  const keys = masks.map(({ pattern, roughness }) => pattern + '/' + roughness);
  assert.equal(new Set(keys).size, keys.length);
  for (const light of preload.lights)
    assert.ok(keys.includes(light.pattern + '/' + light.roughness));
});

test('only a stage that draws the effects itself is handed the whole preload', () => {
  const seats = [{ hero: 'vallet' }];
  const plain = combatWarmSpec(seats);
  assert.equal(plain.customs, undefined);
  assert.ok(plain.lights.length > 0);
  const own = combatWarmSpec(seats, 'raid.combat');
  assert.deepEqual(own.customs, { 'raid.combat': combatFxPreload(seats) });
  assert.deepEqual(own.lights, plain.lights);
});

test('the preload reads effect settings, never a hero by name', () => {
  const source = readFileSync(
    new URL('../../../src/presentation/combat/effects/fx-preload.ts', import.meta.url),
    'utf8',
  );
  for (const hero of HERO_IDS) assert.ok(!source.includes(`'${hero}'`), hero);
});
