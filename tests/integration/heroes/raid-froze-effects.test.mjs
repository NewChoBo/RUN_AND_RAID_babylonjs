import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { RaidMatch, raidRunnerPositionAfter } from '../../../src/game/raid/raid-match.ts';
import { createFrozeEffects } from '../../../src/platform/browser/babylon/effects/heroes/froze/froze-effects.ts';

function field(t) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const render = createFrozeEffects(scene, raidEffectSpace.homing);
  const match = new RaidMatch(['froze', 'rildin', 'magnus', 'kali']);
  for (const r of match.combatants)
    Object.assign(r, { basic: 9999, x: 0, z: r.slot === 2 ? 7 : 0 });
  return {
    match,
    scene,
    draw(view = match, sub = 0, team = 0, reduced = false) {
      render(
        view,
        view.combatants.map((r) => raidRunnerPositionAfter(r, sub)),
        sub,
        team,
        reduced,
      );
    },
    crystals: () => scene.meshes.filter((m) => m.isEnabled() && m.name === 'Froze orbit crystal'),
    lance: () => scene.meshes.find((m) => m.isEnabled() && m.name === 'Froze ice lance'),
  };
}

test('Froze shows exactly the remaining reserve and keeps its orbit on the airborne runner', (t) => {
  const { match, scene, draw, crystals } = field(t);
  draw(new RaidMatch());
  assert.equal(scene.meshes.length, 0);
  draw();
  const stock = crystals();
  assert.equal(stock.length, 5);
  assert.ok(
    stock.every(
      (m) => !m.isPickable && m.geometry === stock[0].geometry && m.material === stock[0].material,
    ),
  );
  assert.equal(stock[0].getTotalIndices(), 8 * 3);
  assert.ok(stock.every((m) => m.scaling.x / m.scaling.y < 0.25 && m.scaling.x === m.scaling.z));
  const r = match.combatants[0];
  assert.ok(match.cast(0, 1, 1));
  draw();
  assert.equal(crystals().length, 3);
  assert.ok(match.cast(0, 2));
  // Ice Blink's brief recovery holds the shield (docs/architecture/COMBAT.md#스킬-입력).
  while (match.bufferedCast(0)) match.step();
  draw();
  assert.equal(crystals().length, 2);
  const pose = crystals().map((m) => m.position.asArray());
  draw();
  assert.deepEqual(
    crystals().map((m) => m.position.asArray()),
    pose,
  );
  draw(match, 0.75);
  assert.notDeepEqual(crystals()[0].position.asArray(), pose[0]);
  draw(match, 0, 0, true);
  const groundY = crystals()[0].position.y;
  r.jumping = 10;
  draw(match, 0.6, 0, true);
  assert.ok(Math.abs(crystals()[0].position.y - groundY - combatantHeight(r, 0.6)) < 1e-8);
  r.heroView.concealedUntil = 10;
  draw(match, 0, 1);
  assert.equal(crystals().length, 0);
  draw();
  assert.equal(crystals()[0], stock[0]);
  r.respawn = 1;
  draw();
  assert.equal(crystals().length, 0);
  match.step();
  draw();
  assert.equal(crystals().length, r.heroView.iceCrystals);
  draw(new RaidMatch());
  assert.equal(crystals().length, 0);
  draw(new RaidMatch('froze'));
  assert.deepEqual(crystals(), stock);
  assert.equal(scene.meshes.length, stock.length);
});

test('the oriented ice lance puts its tip on the simulated flight and final contact, including height', (t) => {
  const { match, scene, draw, crystals, lance } = field(t);
  const foe = match.combatants[2];
  foe.jumping = 15;
  assert.ok(match.cast(0, 0, 2));
  const release = match.actions.at(-1).releaseTick;
  draw();
  assert.equal(lance(), undefined);
  while (match.tick < release) match.step();
  const shot = match.homingShots[0];
  const checkTip = (sub) => {
    draw(match, sub);
    const m = lance();
    assert.ok(m?.isEnabled() && !m.isPickable);
    const tip = Vector3.TransformCoordinates(Vector3.UpReadOnly, m.computeWorldMatrix(true));
    const pos = raidEffectSpace.homing.sample(shot, match.combatants, match.tick, sub);
    assert.ok(Vector3.Distance(tip, new Vector3(pos.x, pos.height, pos.z)) < 1e-5);
    const glint = scene.getMeshByName('Froze lance glint');
    assert.ok(glint.isEnabled() && !glint.isPickable);
    const shoulder = Vector3.Lerp(tip, m.position, 0.42 / 1.05);
    assert.ok(Vector3.Distance(shoulder, glint.position) < 1e-5);
    return tip;
  };
  const atLaunch = checkTip(0);
  const mesh = lance();
  assert.ok(mesh.getTotalIndices() > crystals()[0].getTotalIndices());
  assert.equal(mesh.material, crystals()[0].material);
  assert.equal(crystals().length, 4);
  const moving = checkTip(0.6);
  assert.ok(moving.z > atLaunch.z && moving.y > atLaunch.y);
  foe.heroView.concealedUntil = match.tick + 1;
  draw();
  assert.equal(lance(), undefined);
  assert.ok(!scene.getMeshByName('Froze lance glint').isEnabled());
  foe.heroView.concealedUntil = 0;
  match.combatants[0].respawn = 200;
  for (let i = 0; i < 20 && shot.impactTick === null; i++) {
    match.step();
    checkTip(0.35);
    assert.equal(crystals().length, 0);
  }
  assert.equal(shot.impactTick, match.tick);
  const arrival = checkTip(0);
  assert.deepEqual(checkTip(0.99).asArray(), arrival.asArray());
  match.step();
  draw();
  assert.equal(lance(), undefined);
  assert.ok(!mesh.isEnabled());
});

test('only a successful guard shows a hip-height sword orbit that follows Froze and clears on expiry', (t) => {
  const { scene, draw } = field(t);
  const match = new RaidMatch(['froze', 'longshot', 'flare', 'hammer']);
  const [froze] = match.combatants;
  const blades = () =>
    scene.meshes.filter((m) => m.name === 'Froze orbiting ice blade' && m.isEnabled());
  assert.ok(match.cast(0, 2));
  draw(match);
  assert.equal(blades().length, 0);
  // Flame Burst reaches 3 m, so Flare stands next to the guard she breaks against.
  Object.assign(match.combatants[2], { x: froze.x + 2, z: froze.z });
  assert.ok(match.cast(2, 1));
  match.step();
  froze.heroView.iceCrystals = 0;
  draw(match);
  const active = blades(),
    root = active[0].parent;
  assert.equal(active.length, 5);
  assert.ok(active.every((m) => !m.isPickable && m.geometry === active[0].geometry));
  assert.equal(root.position.y, 1.02);
  const before = root.rotation.y;
  draw(match, 0.75);
  assert.notEqual(root.rotation.y, before);
  froze.x += 3;
  froze.jumping = 12;
  draw(match, 0, 0, true);
  assert.equal(root.position.x, froze.x);
  assert.ok(Math.abs(root.position.y - combatantHeight(froze) - 1.02) < 1e-8);
  const still = root.rotation.y;
  draw(match, 0.8, 0, true);
  assert.equal(root.rotation.y, still);
  draw({ ...match, combatants: match.combatants, homingShots: [], tick: 91, result: null });
  assert.equal(blades().length, 0);
  draw(match);
  assert.deepEqual(blades(), active);
  draw({
    combatants: match.combatants,
    homingShots: [],
    tick: 3,
    result: { reason: 'time', winner: 0 },
  });
  assert.equal(blades().length, 0);
});

test('spending the final crystal, passive recharge and match end are reflected immediately', (t) => {
  const { match, draw, crystals, lance } = field(t);
  for (let i = 0; i < 5; i++) {
    // Each throw leaves the hand before the next: Ice Lance has no cooldown, only its release.
    while (match.actions.at(-1)?.releaseTick > match.tick) match.step();
    assert.ok(match.cast(0, 0, 2));
    draw();
    assert.equal(crystals().length, 4 - i);
  }
  const ended = () =>
    draw({
      combatants: match.combatants,
      homingShots: match.homingShots,
      tick: match.tick,
      result: { reason: 'time', winner: 0 },
    });
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  draw();
  assert.ok(lance());
  ended();
  assert.equal(lance(), undefined);
  for (let i = 0; i < 90; i++) match.step();
  draw();
  assert.equal(crystals().length, 1);
  ended();
  assert.equal(crystals().length, 0);
});
