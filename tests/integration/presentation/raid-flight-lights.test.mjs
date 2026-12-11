import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { Mesh, NullEngine, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';
import { flareFx } from '#content/combat/hero-fx/flare.ts';
import { createFlyingShots } from '../../../src/platform/browser/babylon/effects/flying-shots.ts';
import { createCombatEffects } from '../../../src/platform/browser/babylon/effects/combat-effects.ts';
import { createHofShotEffects } from '../../../src/platform/browser/babylon/effects/heroes/hof/hof-shots.ts';

const flareCharge = flareFx.skills.q.chargeWind;

test('Vallet Q shows a dark round from a fixed muzzle flash and detonates only on contact', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene, raidEffectSpace);
  const match = new RaidMatch(['vallet', 'jade', 'flare', 'hammer']);
  const [caster, , target, nearby] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(caster, { x: 0, z: -15 });
  Object.assign(target, { x: -1.3, z: -8 });
  Object.assign(nearby, { x: -0.4, z: -8 });
  const enabled = (name) => scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.name === name);
  assert.deepEqual(match.skillRange(0, 0), { range: 10, radius: 0 });
  assert.ok(match.cast(0, 0, 2));
  // The round leaves the muzzle only once the cast gauge has filled.
  const release = match.actions[0].releaseTick;
  assert.equal(release, 11);
  draw(match, 0);
  assert.equal(match.homingShots.length, 0);
  assert.equal(enabled('skill homing projectile').length, 0);
  while (match.tick < release) match.step();
  const [shot] = match.homingShots;
  draw(match, 0);
  const [flash] = enabled('projectile release light');
  assert.ok(
    scene.textures.some((texture) => texture.name.endsWith('/particles/scorch_01.png')),
    'the impact texture starts loading before the round lands',
  );
  const [round] = enabled('skill homing projectile');
  assert.equal(round.material.diffuseColor.toHexString(), '#262126');
  assert.equal(flash.material.emissiveColor.toHexString(), '#FFF2CF');
  const muzzle = flash.position.asArray();
  match.step();
  match.step();
  draw(match, 0);
  assert.deepEqual(flash.position.asArray(), muzzle);
  assert.notDeepEqual(round.position.asArray(), muzzle);
  assert.equal(enabled('skill contact burst').length, 0);
  assert.equal(match.healthChanges.length, 0);

  while (shot.impactTick === null && match.tick < release + 35) match.step();
  assert.equal(shot.impactTick, match.tick);
  draw(match, 0);
  const colors = () =>
    enabled('skill contact burst').map((m) => m.material.emissiveColor.toHexString());
  assert.equal(enabled('skill homing projectile').length, 0);
  assert.deepEqual(colors(), ['#FFF1C1']);
  assert.deepEqual(
    match.healthChanges.map((hit) => hit.target),
    [2],
  );
  while (match.tick < shot.impactTick + 7) match.step();
  draw(match, 0);
  assert.deepEqual(colors(), ['#FF8127']);
  while (match.tick < shot.impactTick + 10) match.step();
  draw(match, 0);
  assert.deepEqual(colors(), []);
});

test('Flare basic follows a single homing shot with a tapered wake and a brief contact flash', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene, raidEffectSpace);
  const match = new RaidMatch(['flare', 'jade', 'abyss', 'hammer']);
  const [caster, ally, target, other] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(caster, { x: 4, z: -10, basic: 0 });
  Object.assign(ally, { x: -6, z: -15 });
  Object.assign(target, { x: 5.1, z: -3 });
  Object.assign(other, { x: 8, z: -2 });
  const hp = target.hp;
  const enabled = (name) => scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.name === name);
  for (let tick = 0; tick < 7; tick++) match.step(0);
  const [shot] = match.homingShots;
  assert.ok(shot && shot.impactTick === null);
  draw(match, 0);
  const [body] = enabled('basic projectile');
  const [halo] = enabled('basic flight light');
  const wake = enabled('basic flight wake');
  assert.ok(body.scaling.z > 3 * body.scaling.x);
  assert.deepEqual(halo.position.asArray(), body.position.asArray());
  assert.equal(wake.length, 5);
  assert.ok(wake[0].position.z > wake.at(-1).position.z);
  assert.ok(wake.at(-1).position.z >= shot.previous.z - 1e-9);
  assert.ok(wake[0].visibility > wake.at(-1).visibility);
  assert.equal(enabled('skill contact burst').length, 0);
  assert.equal(target.hp, hp);
  draw(match, 0, [], 0, true);
  assert.equal(enabled('basic flight wake').length, 0);
  assert.equal(enabled('basic flight light').length, 1);

  while (shot.impactTick === null && match.tick < 25) match.step(0);
  draw(match, 0);
  const [impact] = enabled('skill contact burst');
  assert.equal(shot.impactTick, match.tick);
  assert.ok(target.hp < hp);
  assert.equal(enabled('basic flight wake').length, 0);
  assert.equal(enabled('fire hit').length, 0);
  assert.equal(impact.material.emissiveColor.toHexString(), '#FFBB57');
  const hit = match.healthChanges.find((change) => change.skill === 'basic');
  assert.ok(impact.position.z < hit.z);
  assert.ok(Math.hypot(impact.position.x - hit.x, impact.position.z - hit.z) < 0.55);
  while (match.tick < shot.impactTick + 6) match.step(0);
  draw(match, 0);
  assert.equal(enabled('skill contact burst').length, 0);
  assert.equal(enabled('fire hit').length, 0);
});

test('orb and wake track a rearward flight, reuse geometry, and keep just the steady core in reduced motion', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    ink = new StandardMaterial('fallback', scene);
  const draw = createFlyingShots(scene, () => ink, raidEffectSpace.homing);
  const match = new RaidMatch(['flare', 'jade', 'abyss', 'hammer']);
  const caster = match.combatants[0];
  caster.x = 2;
  caster.z = -10;
  assert.ok(match.cast(0, 0, { dx: 0, dz: -1 }));
  const release = match.actions.at(-1).releaseTick;
  const enabled = (name) => scene.meshes.filter((m) => m.isEnabled() && m.name === name);
  const charge = () =>
    combatSharedDraws({
      view: match,
      subtick: 0,
      positions: match.combatants.map(({ x, z }) => ({ x, z })),
      height: () => 0,
      camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
      reducedMotion: false,
    }).filter(({ kind, ink }) => kind === 'trail' || ink?.color === flareCharge.coreColor);
  draw(match, 0);
  assert.equal(charge().length, 0);
  while (match.tick < release - 1) match.step();
  draw(match, 0);
  // Flare gathers a glint and no wind.
  assert.deepEqual(
    charge().map(({ kind }) => kind),
    ['sprite'],
  );
  assert.equal(enabled('projectile release light').length, 0);
  while (match.tick <= release) match.step();
  const glow = () => scene.meshes.filter((m) => m.isEnabled() && m.name === 'orb flight light');
  draw(match, 0.5);
  const [core, wake] = glow(),
    body = scene.getMeshByName('raid projectile');
  assert.equal(charge().length, 0);
  assert.equal(enabled('projectile release light').length, 1);
  assert.equal(glow().length, 5);
  assert.ok(
    glow().every((mesh, i, meshes) => i === 0 || mesh.position.z > meshes[i - 1].position.z),
  );
  assert.deepEqual(core.position.asArray(), body.position.asArray());
  assert.ok(wake.position.z > core.position.z && wake.position.y >= core.position.y);
  assert.ok(!core.isPickable && core.billboardMode === Mesh.BILLBOARDMODE_ALL);
  assert.equal(core.geometry, wake.geometry);
  assert.equal(core.getTotalIndices(), 6);
  const size = core.scaling.x;
  draw(match, 0.9);
  assert.notEqual(core.scaling.x, size);
  draw(match, 0.4, true);
  const steady = core.scaling.x;
  assert.equal(glow().length, 1);
  draw(match, 0.9, true);
  assert.equal(core.scaling.x, steady);
  assert.deepEqual(core.position.asArray(), body.position.asArray());
  draw(new RaidMatch(), 0);
  assert.equal(glow().length, 0);
  const other = new RaidMatch(['abyss', 'hof', 'longshot', 'theresa']);
  assert.ok(other.cast(0, 0, { dx: 1, dz: 0 }));
  const orbRelease = other.actions.at(-1).releaseTick;
  while (other.tick < orbRelease) other.step();
  draw(other, 0);
  assert.equal(glow()[0], core);
  assert.equal(glow().length, 1);
  assert.ok(core.material.emissiveColor.b > core.material.emissiveColor.r);
  assert.ok(body.material.emissiveFresnelParameters.rightColor.r < 0.1);
  assert.ok(core.visibility < 0.5);
});

test('Hof highlights stay on the ice shard and live beam segment; the moving light clears on reduced motion or lost target', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    fx = createHofShotEffects(scene);
  const from = new Vector3(2, 1, 0),
    target = new Vector3(1, 2.8, 8);
  const ice = { slot: 1, tick: 0, impactTick: 12, x: 0, z: 6, toY: 1.8 };
  const lights = () =>
    scene.meshes.filter((m) => m.isEnabled() && m.name === 'Hof turret flight light');
  fx.begin(4);
  fx.shot(ice, 4, () => from);
  fx.beam(from, target, false);
  fx.end();
  const [glint, pulse] = lights(),
    shard = scene.getMeshByName('Hof ice shard');
  assert.deepEqual(glint.position.asArray(), shard.position.asArray());
  assert.ok(Vector3.Distance(pulse.position, Vector3.Lerp(from, target, 0.25)) < 1e-7);
  const core = scene.getMeshByName('Hof current beam');
  target.x = -3;
  target.y = 1.3;
  fx.begin(8);
  fx.beam(from, target, false);
  fx.end();
  assert.equal(lights().length, 1);
  assert.ok(Vector3.Distance(lights()[0].position, Vector3.Lerp(from, target, 0.5)) < 1e-7);
  fx.begin(10, true);
  fx.beam(from, target, false);
  fx.end();
  assert.equal(lights().length, 0);
  assert.ok(core.isEnabled());
  fx.begin(11);
  fx.end();
  assert.ok(!core.isEnabled());
  assert.equal(lights().length, 0);
});
