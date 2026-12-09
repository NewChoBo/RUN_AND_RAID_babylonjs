import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { NullEngine, Scene } from '@babylonjs/core';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { createHitEffects } from '../../../src/platform/browser/babylon/effects/hit-effects.ts';
import { createFlameMaterial } from '../../../src/platform/browser/babylon/effects/ignition.ts';
import { createLightMaskPixels } from '@run-and-raid/engine-core/runtime/light-mask.ts';
import { sampleBurstLight } from '#presentation/combat/effects/burst-light.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import {
  createEditableLight,
  lightSpriteMaterial,
  prepareLightSprite,
} from '../../../src/platform/browser/babylon/effects/light-sprite.ts';

test('the FX lab samples the game burst envelope and can recolor it without caching every edit', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const style = {
    color: '#ffaa88',
    pattern: 'glint',
    opacity: 0.8,
    roughness: 0.5,
    ticks: 8,
    width: [1, 3],
  };
  const sample = sampleBurstLight(style, 4, false);
  assert.equal(sample.width, 2);
  assert.equal(sample.opacity, 0.4);
  assert.equal(sampleBurstLight(style, 8, false), undefined);

  const cached = lightSpriteMaterial(scene, style.color, style.pattern, style.roughness);
  const editable = createEditableLight(scene);
  editable.update(style);
  const materials = scene.materials.length;
  assert.equal(editable.material.diffuseTexture, cached.diffuseTexture);
  assert.equal(editable.material.alphaMode, cached.alphaMode);
  editable.update({ ...style, color: '#44aaff' });
  assert.equal(editable.material.emissiveColor.toHexString(), '#44AAFF');
  assert.equal(cached.emissiveColor.toHexString(), '#FFAA88');
  assert.equal(scene.materials.length, materials);
});

test('a burst texture keeps its alpha and can be cleared from the editable material', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const editable = createEditableLight(scene);
  const style = {
    color: '#ffffff',
    pattern: 'glint',
    opacity: 1,
    ticks: 8,
    width: [1, 2],
    texture: './assets/raid/combat-feedback/particles/spark_05.png',
  };
  editable.update(sampleBurstLight(style, 0, false));
  const sprite = editable.material.diffuseTexture;
  assert.equal(sprite.url, style.texture);
  assert.equal(sprite.hasAlpha, true);
  assert.equal(editable.material.linkEmissiveWithDiffuse, true);
  const cached = lightSpriteMaterial(scene, style.color, style.pattern, 0, style.texture);
  assert.equal(lightSpriteMaterial(scene, style.color, style.pattern, 0, style.texture), cached);

  editable.update({ ...style, texture: undefined });
  assert.equal(editable.material.linkEmissiveWithDiffuse, false);
  assert.equal(scene.textures.includes(sprite), false);
  assert.equal(
    editable.material.diffuseTexture,
    lightSpriteMaterial(scene, style.color, style.pattern).diffuseTexture,
  );
});

test('a contact flash uses its halo until the prepared sprite is ready and on a load error', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const path = './assets/raid/combat-feedback/particles/scorch_01.png';
  const getMaterial = () => lightSpriteMaterial(scene, '#fff1c1', 'halo', 0, path);
  const halo = lightSpriteMaterial(scene, '#fff1c1', 'halo');
  const sprite = prepareLightSprite(scene, path).texture;
  const ready = t.mock.method(sprite, 'isReady', () => false);
  assert.equal(getMaterial(), halo);
  ready.mock.mockImplementation(() => true);
  const loaded = getMaterial();
  assert.equal(loaded.diffuseTexture, sprite);
  assert.equal(getMaterial(), loaded);
  t.mock.getter(sprite, 'loadingError', () => true);
  assert.equal(getMaterial(), halo);
});

test('roughness bakes a shared irregular mask for heavy physical hits', (t) => {
  const smooth = createLightMaskPixels('glint', 0);
  const rough = createLightMaskPixels('glint', 0.75);
  assert.deepEqual(createLightMaskPixels('glint', 0.8), rough);
  assert.notDeepEqual(smooth.pixels, rough.pixels);
  assert.equal(rough.pixels[3], 0);
  const center = Math.floor(rough.size / 2) * (rough.size + 1) * 4;
  assert.ok(rough.pixels[center + 3] > 230);
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(scene, createFlameMaterial(scene));
  const { combatants } = new RaidMatch();
  const hit = {
    visual: 'physical',
    tick: 1,
    from: 0,
    target: 2,
    amount: -28,
    x: 0,
    z: 2,
    elevation: 0,
  };
  const glint = () => scene.getMeshByName('impact glint').material;
  draw({ combatants, tick: 1, healthChanges: [{ ...hit, impact: 'heavy' }] }, 0, 0, false);
  const coarse = glint();
  assert.match(coarse.name, /glint\/0\.75\//);
  assert.equal(
    coarse.diffuseTexture,
    lightSpriteMaterial(scene, '#ffeeaa', 'glint', 0.8).diffuseTexture,
  );
  draw({ combatants, tick: 1, healthChanges: [{ ...hit, impact: 'light' }] }, 0, 0, false);
  assert.notEqual(glint().diffuseTexture, coarse.diffuseTexture);
  draw({ combatants, tick: 1, healthChanges: [{ ...hit, impact: 'heavy' }] }, 0, 0, false);
  assert.equal(glint(), coarse);
});

test('six damage families draw distinct contacts and expire without reallocating on the next hit', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(
    scene,
    createFlameMaterial(scene),
    raidEffectSpace.groundPointAfter,
  );
  const { combatants } = new RaidMatch();
  const types = ['physical', 'magic', 'fire', 'poison', 'ice', 'lightning'];
  const healthChanges = types.map((visual, i) => ({
    visual,
    tick: 1,
    from: 0,
    target: 2,
    amount: -7,
    x: i,
    z: 2,
    elevation: 1,
  }));
  const view = { combatants, tick: 1, healthChanges };
  const active = () => scene.meshes.filter((mesh) => mesh.isEnabled());
  const bodies = () => active().filter((mesh) => mesh.name.endsWith(' hit'));
  draw(view, 0, 0, false);
  const first = bodies();
  assert.deepEqual(
    first.map((mesh) => mesh.name),
    types.map((visual) => visual + ' hit'),
  );
  assert.equal(new Set(first.map((mesh) => mesh.material)).size, 6);
  assert.ok(
    first.every((mesh, i) => !mesh.isPickable && mesh.position.x === i && mesh.position.y > 2),
  );
  const [weapon, sigil, fire, drops, ice, bolts] = first;
  assert.match(sigil.material.opacityTexture.name, /magic_01/);
  assert.match(bolts.material.opacityTexture.name, /spark_05/);
  assert.ok(fire.material.diffuseTexture.hasAlpha);
  assert.ok(drops.getTotalVertices() > ice.getTotalVertices());
  assert.notDeepEqual(weapon.getVerticesData('position'), ice.getVerticesData('position'));
  draw({ ...view, tick: 13 }, 0, 0, false);
  assert.deepEqual(active(), []);
  draw(view, 0, 0, true);
  assert.deepEqual(active(), first);
  const ground = fire.position.y;
  draw(view, 0.9, 0, true);
  assert.equal(fire.position.y, ground);
  draw(view, 0.9, 0, false);
  assert.ok(fire.position.y > ground);
  combatants[2].heroView.concealedUntil = 10;
  draw(view, 0, 0, false);
  assert.deepEqual(active(), []);
  draw(view, 0, 1, false);
  assert.deepEqual(bodies(), first);
  draw({ ...view, result: {} }, 0, 1, false);
  assert.deepEqual(active(), []);
  const count = scene.meshes.length;
  draw(
    {
      ...view,
      healthChanges: [
        { ...healthChanges[0], from: null },
        { ...healthChanges[0], amount: 4, visual: 'heal' },
        { ...healthChanges[0], amount: 0 },
      ],
    },
    0,
    1,
    false,
  );
  assert.deepEqual(active(), []);
  assert.equal(scene.meshes.length, count);
});

test('weapon contacts keep separate silhouettes alongside the elemental hit effects', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(scene, createFlameMaterial(scene));
  const cases = [
    ['hammer', 0, 'blunt'],
    ['kaiken', 0, 'slash'],
    ['longshot', 'basic', 'arrow'],
    ['vallet', 'basic', 'bullet'],
    ['flare', 0, 'fire'],
    ['froze', 0, 'ice'],
    ['jade', 'basic', 'lightning'],
    ['kali', 1, 'poison'],
    ['alice', 'basic', 'magic'],
  ];
  const changes = cases.map(([hero, skill], from) => ({
    visual: combatAttackEffect(hero, skill).visual,
    from,
    skill,
    impact: 'heavy',
    tick: 2,
    target: 9,
    amount: -28,
    x: from,
    z: 2,
    elevation: 0,
  }));
  const combatants = [
    ...cases.map(([hero]) => ({ hero, team: 0, heroView: {} })),
    { hero: 'rend', team: 1, heroView: {} },
  ];
  const at = (tick, healthChanges = changes) =>
    draw({ combatants, tick, healthChanges }, 0, 0, false);
  const live = () => scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.name.endsWith(' hit'));
  at(1);
  assert.deepEqual(live(), []);
  at(2);
  assert.deepEqual(
    live().map(({ name }) => name),
    cases.map(([, , kind]) => kind + ' hit'),
  );
  const weaponMeshes = live().slice(0, 4);
  for (const [index, body] of weaponMeshes.entries()) {
    const vertices = body.getVerticesData('position');
    for (const other of weaponMeshes.slice(index + 1))
      assert.notDeepEqual(vertices, other.getVerticesData('position'));
  }
  at(9);
  assert.ok(weaponMeshes.every((mesh) => !mesh.isEnabled()));
  at(14);
  assert.deepEqual(live(), []);
  at(2, [{ ...changes[1], amount: 0, absorbed: 8 }]);
  assert.deepEqual(
    live().map(({ name }) => name),
    ['slash hit'],
  );
  assert.equal(scene.getMeshByName('impact glint').material.emissiveColor.toHexString(), '#74CEF5');
});

test('real Q contacts in practice reach the matching Babylon impact renderer', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(scene, createFlameMaterial(scene));
  for (const [hero, aim, kind] of [
    ['hammer', undefined, 'blunt'],
    ['kaiken', { dx: 0, dz: 1 }, 'slash'],
    ['flare', { dx: 0, dz: 1 }, 'fire'],
  ]) {
    const { match } = new HeroPractice(hero);
    assert.ok(match.cast(0, 0, aim), hero);
    const contact = () =>
      match.healthChanges.find((hit) => hit.from === 0 && hit.target === 1 && hit.skill === 0);
    while (!contact() && match.tick < 45) match.step(-1);
    assert.ok(contact()?.amount < 0, hero);
    draw(match, 0, 0, false);
    assert.ok(scene.getMeshByName(kind + ' hit')?.isEnabled(), hero);
  }
});

test('local contact lights and silhouettes follow the age of each hit and settle in reduced motion', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(
    scene,
    createFlameMaterial(scene),
    raidEffectSpace.groundPointAfter,
  );
  const { combatants } = new RaidMatch();
  const kinds = ['magic', 'fire', 'poison', 'ice', 'lightning'];
  const hits = kinds.map((visual, i) => ({
    visual,
    tick: 10,
    from: 0,
    target: 2,
    amount: -9,
    x: i,
    z: 0,
    elevation: 0,
  }));
  hits.push({ ...hits[3], tick: 13, x: 10 });
  const frame = (tick, reduced = false) =>
    draw({ tick, combatants, healthChanges: hits }, 0, 0, reduced, 10);
  const mesh = (name) => scene.getMeshByName(name);
  frame(11);
  const arc = mesh('lightning hit'),
    glow = mesh('lightning contact light'),
    heat = mesh('fire contact light'),
    ice = mesh('ice contact light'),
    sigil = mesh('magic hit'),
    poison = mesh('poison hit');
  const early = {
    arc: arc.visibility,
    heatX: heat.position.x,
    iceX: ice.position.x,
    sigil: sigil.rotation.z,
    poisonY: poison.position.y,
  };
  frame(16);
  assert.ok(arc.visibility < early.arc / 4 && glow.visibility > arc.visibility);
  assert.notEqual(heat.position.x, early.heatX);
  assert.ok(
    ice.position.x > early.iceX &&
      sigil.rotation.z > early.sigil &&
      poison.position.y > early.poisonY,
  );
  const glints = scene.meshes.filter((m) => m.name === 'ice contact light' && m.isEnabled());
  assert.equal(glints.length, 2);
  assert.equal(glints[0].material, glints[1].material);
  assert.ok(glints[0].visibility > glints[1].visibility);
  frame(19);
  assert.ok(!glow.isEnabled() && !arc.isEnabled());
  assert.ok(poison.position.y < early.poisonY);
  frame(15, true);
  const staticScale = poison.scaling.clone();
  assert.ok(!scene.meshes.some((m) => m.name.endsWith(' contact light') && m.isEnabled()));
  assert.equal(sigil.rotation.z, 0);
  frame(16, true);
  assert.deepEqual(poison.scaling, staticScale);
  const meshCount = scene.meshes.length,
    materialCount = scene.materials.length;
  frame(26);
  frame(15);
  assert.equal(scene.meshes.length, meshCount);
  assert.equal(scene.materials.length, materialCount);
});

test('a fully absorbed hit still renders its elemental contact and a shield halo', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(
    scene,
    createFlameMaterial(scene),
    raidEffectSpace.groundPointAfter,
  );
  const { combatants } = new RaidMatch();
  const healthChanges = [
    {
      visual: 'ice',
      tick: 2,
      from: 0,
      target: 2,
      amount: 0,
      absorbed: 12,
      x: 2,
      z: 3,
      elevation: 0,
    },
  ];
  draw({ combatants, tick: 1, healthChanges }, 0, 0, false);
  assert.equal(scene.meshes.length, 0);
  draw({ combatants, tick: 2, healthChanges }, 0, 0, false);
  assert.ok(scene.getMeshByName('ice hit').isEnabled());
  const halo = scene.getMeshByName('impact glint');
  assert.ok(halo.isEnabled());
  assert.match(halo.material.name, /halo/);
  draw({ combatants, tick: 6, healthChanges }, 0, 0, false);
  assert.ok(!halo.isEnabled());
});

test('Magnus magnetic field keeps its magic hit when a shield taunt is cast in the same fight', () => {
  const match = new RaidMatch(['magnus', 'froze', 'hammer', 'kali']);
  for (const r of match.combatants) Object.assign(r, { x: r.slot * 0.4, z: 1, basic: 999 });
  assert.ok(match.cast(0, 1));
  assert.ok(match.cast(0, 3));
  assert.ok(match.cast(0, 1));
  match.step();
  assert.equal(match.combatants[2].taunt?.from, 0);
  const first = match.healthChanges.filter((h) => h.from === 0 && h.target === 2);
  assert.deepEqual(
    first.map((h) => h.visual),
    [],
  );
  for (let i = 1; i < RAID_HZ; i++) match.step();
  assert.ok(match.combatants[0].heroView.shieldMode);
  assert.ok(
    match.healthChanges.some((h) => h.tick === RAID_HZ && h.target === 2 && h.visual === 'magic'),
  );
});

test('a confirmed hit accents its own contact for 117 ms and overlaps select one glint per target', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHitEffects(
    scene,
    createFlameMaterial(scene),
    raidEffectSpace.groundPointAfter,
  );
  const { combatants } = new RaidMatch();
  const basic = {
    visual: 'physical',
    tick: 10,
    from: 0,
    target: 2,
    amount: -7,
    x: -2,
    z: 4,
    elevation: 1,
  };
  const heavy = { ...basic, impact: 'heavy', visual: 'ice', amount: -25, x: 0.5 };
  const repeated = { ...heavy, impact: 'repeated', amount: -30, x: 3 };
  const frame = (time, hits, reduced = false) =>
    draw({ tick: Math.floor(time), combatants, healthChanges: hits }, time % 1, 0, reduced, 10);
  const glints = () => scene.meshes.filter((m) => m.name === 'impact glint' && m.isEnabled());

  frame(9.9, [basic]);
  assert.deepEqual(glints(), []);
  frame(10, [basic]);
  const [contact] = glints();
  const basicSize = contact.scaling.x;
  const basicIntensity = contact.visibility;
  assert.deepEqual(contact.position.asArray(), [-2, 2.05, 4 - 0.55 - 0.08]);
  assert.ok(!contact.isPickable && contact.renderingGroupId === 0);

  frame(10, [basic, repeated, heavy, { ...basic, impact: 'light', target: 3, x: 2 }]);
  assert.equal(glints().length, 2);
  assert.equal(glints()[0], contact);
  assert.equal(contact.position.x, heavy.x);
  assert.ok(contact.scaling.x > 1.5 * basicSize && contact.visibility > basicIntensity);
  frame(12, [heavy]);
  assert.ok(contact.visibility < basicIntensity);
  frame(13.5, [heavy]);
  assert.deepEqual(glints(), []);
  assert.ok(scene.getMeshByName('ice hit').isEnabled());

  frame(10, [repeated]);
  assert.deepEqual(glints(), []);
  frame(10, [heavy], true);
  assert.deepEqual(glints(), []);
  combatants[2].heroView.concealedUntil = 15;
  frame(10, [heavy]);
  assert.deepEqual(glints(), []);
});
