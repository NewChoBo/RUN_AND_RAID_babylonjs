import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine, Scene } from '@babylonjs/core';
import { RaidMatch, RAID_HZ } from '../../src/game/raid/raid-match.ts';
import { createRaidHitEffects } from '../../src/platform/babylon/raid/raid-hit-effects.ts';
import { createFlameMaterial } from '../../src/platform/babylon/raid/raid-ignition.ts';

test('six damage families draw distinct contacts and expire without reallocating on the next hit', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidHitEffects(scene, createFlameMaterial(scene));
  const { runners } = new RaidMatch();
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
  const view = { runners, tick: 1, healthChanges };
  const active = () => scene.meshes.filter((mesh) => mesh.isEnabled());
  draw(view, 0, 0, false);
  const first = active();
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
  runners[2].heroView.concealedUntil = 10;
  draw(view, 0, 0, false);
  assert.deepEqual(active(), []);
  draw(view, 0, 1, false);
  assert.deepEqual(active(), first);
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

test('Magnus magnetic field keeps its magic hit when a shield taunt is cast in the same fight', () => {
  const match = new RaidMatch(['magnus', 'froze', 'hammer', 'kali']);
  for (const r of match.runners) Object.assign(r, { x: r.slot * 0.4, z: 1, basic: 999 });
  assert.ok(match.cast(0, 1));
  assert.ok(match.cast(0, 3));
  assert.ok(match.cast(0, 1));
  match.step();
  const first = match.healthChanges.filter((h) => h.from === 0 && h.target === 2);
  assert.deepEqual(
    first.map((h) => h.visual),
    ['physical'],
  );
  for (let i = 1; i < RAID_HZ; i++) match.step();
  assert.ok(match.runners[0].heroView.shieldMode);
  assert.ok(
    match.healthChanges.some((h) => h.tick === RAID_HZ && h.target === 2 && h.visual === 'magic'),
  );
});
