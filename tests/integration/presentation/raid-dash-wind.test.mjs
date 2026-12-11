import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { RaidMatch, raidRunnerPositionAfter } from '../../../src/game/raid/raid-match.ts';
import { dashWindDraws } from '#presentation/combat/effects/motion/dash-wind.ts';
import { defaultDashRibbon } from '#content/combat/hero-fx/dash-ribbon.ts';

/** The wind of every rush in a match, as every renderer draws it. */
const windOf = (match, subtick, shoulders) =>
  dashWindDraws(match, subtick, raidEffectSpace.dashPosition, shoulders);

/** Where a streak leaves its shoulder: the middle line of its first cross-section. */
const rootOf = (strip) => strip.rows[0].inner;
/** The way a streak runs back from its shoulder, on the ground. */
const runOf = (strip) => {
  const [first, last] = [strip.rows[0].inner, strip.rows.at(-1).inner];
  return Math.atan2(first.x - last.x, first.z - last.z);
};
const lengthOf = (strip) => {
  const [first, last] = [strip.rows[0].inner, strip.rows.at(-1).inner];
  return Math.hypot(first.x - last.x, first.z - last.z);
};

test('wind follows the actual ground dash and disappears on early recast', () => {
  const match = new RaidMatch('kaiken'),
    runner = match.combatants[0];
  assert.ok(match.cast(0, 0, { dx: 0.6, dz: -0.8 }));
  // A skill pressed during a cast time waits for its release (docs/architecture/COMBAT.md#스킬-입력).
  const halfMoon = match.actions.at(-1);
  while (halfMoon.releaseTick > match.tick) match.step();
  assert.ok(match.cast(0, 2));
  assert.deepEqual(windOf(match, 0), []);
  match.step();
  // Each shoulder has as many strips as the style has edges, less one.
  const strips = windOf(match, 0.5);
  const [left, right] = [strips[0], strips[strips.length / 2]];
  assert.ok(left && right && left !== right);
  const dash = runner.dash;
  const { x, z } = raidRunnerPositionAfter(runner, 0.5);
  // The two shoulders stand either side of the runner, a little under shoulder height.
  const middle = {
    x: (rootOf(left).x + rootOf(right).x) / 2,
    y: (rootOf(left).y + rootOf(right).y) / 2,
    z: (rootOf(left).z + rootOf(right).z) / 2,
  };
  assert.ok(Math.hypot(middle.x - x, middle.y - 0.88, middle.z - z) < 1e-6);
  // The streak runs straight back along the rush once its bend is taken out.
  const heading = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
  assert.ok(Math.abs(Math.cos(runOf(left) - heading)) > 0.8);
  assert.deepEqual(windOf(match, 0.5), strips);
  assert.ok(match.cast(0, 2));
  assert.deepEqual(windOf(match, 0.5), []);

  const rematch = new RaidMatch('rildin');
  assert.ok(rematch.move(0, -1, 0));
  assert.ok(rematch.cast(0, 2));
  rematch.step();
  assert.equal(windOf(rematch, 0.5).length, 2, 'one strip a shoulder');
  rematch.combatants[0].stunned = 3;
  assert.deepEqual(windOf(rematch, 0.5), []);
});

test('Swift and Kaiken keep their own shoulder ribbons', () => {
  function cast(hero) {
    const match = new RaidMatch(hero);
    const [runner, , enemy] = match.combatants;
    enemy.x = runner.x + 3;
    enemy.z = runner.z;
    const aim = hero === 'swift' ? enemy.slot : undefined;
    assert.ok(match.cast(0, hero === 'swift' ? 1 : 2, aim));
    match.step();
    return windOf(match, 0.5);
  }
  /** How wide a streak's strips reach across its middle cross-section. */
  const widthOf = (strips) => {
    const middle = strips.map(({ rows }) => rows[rows.length >> 1]);
    const { inner } = middle[0];
    const { outer } = middle.at(-1);
    return Math.hypot(outer.x - inner.x, outer.y - inner.y, outer.z - inner.z);
  };
  const swift = cast('swift');
  const kaiken = cast('kaiken');
  const plain = cast('rildin');
  const perShoulder = (strips) => strips.slice(0, strips.length / 2);
  assert.ok(widthOf(perShoulder(swift)) > 2 * widthOf(perShoulder(kaiken)));
  assert.ok(widthOf(perShoulder(kaiken)) > widthOf(perShoulder(plain)));
  // The standard ribbon is one strip a shoulder, from its bright middle to its faint edge.
  assert.equal(plain.length, 2);
  const [, red, , , opacity] = defaultDashRibbon.edges[0];
  assert.equal(plain[0].innerOpacity, opacity);
  assert.equal(plain[0].innerColor, '#' + Math.round(red * 255).toString(16) + 'ebff');
  // Every streak fades to nothing at both ends.
  for (const strip of [...swift, ...kaiken, ...plain]) {
    assert.equal(strip.rows[0].alpha, 0);
    assert.ok(strip.rows.at(-1).alpha < 1e-9);
  }
  assert.ok(swift.length > plain.length);
});

test('Swift W keeps a longer ribbon behind the actual dash and hides it on arrival', () => {
  const match = new RaidMatch(['swift', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) runner.basic = 999;
  const [swift, , target] = match.combatants;
  Object.assign(swift, { x: 0, z: -24 });
  Object.assign(target, { x: 0, z: -15 });
  assert.ok(match.cast(0, 1, target.slot));
  for (let i = 0; i < 4; i++) match.step();
  const [wind] = windOf(match, 0.5);
  assert.ok(wind);
  assert.ok(lengthOf(wind) > 2 && lengthOf(wind) <= 2.8 + 0.5);
  assert.ok(!match.healthChanges.some((hit) => hit.from === swift.slot && hit.skill === 1));
  for (let i = 0; i < 2; i++) match.step();
  assert.deepEqual(windOf(match, 0), []);
  assert.ok(match.healthChanges.some((hit) => hit.from === swift.slot && hit.skill === 1));
});

test('dash streamlines start at both posed shoulders', () => {
  const match = new RaidMatch('magnus');
  match.combatants[0].rage = 100;
  assert.ok(match.cast(0, 3));
  assert.ok(match.cast(0, 0));
  match.step();
  const shoulders = [
    { x: 1.2, y: 1.4, z: 3 },
    { x: 0.6, y: 1.35, z: 3.1 },
  ];
  const strips = windOf(match, 0.5, (slot) => (slot === 0 ? shoulders : undefined));
  assert.equal(strips.length, 2);
  for (const [index, strip] of strips.entries()) assert.deepEqual(rootOf(strip), shoulders[index]);
});

test('recoil, airborne volleys and shadow blades retain their own effects', () => {
  for (const [hero, skill] of [
    ['vallet', 1],
    ['longshot', 2],
    ['kali', 3],
  ]) {
    const match = new RaidMatch(hero);
    match.combatants[0].rage = 100;
    if (hero === 'longshot') assert.ok(match.move(0, 1, 0));
    assert.ok(match.cast(0, skill, hero === 'longshot' ? undefined : { dx: 1, dz: 0 }));
    assert.ok(match.combatants[0].dash);
    match.step();
    assert.deepEqual(windOf(match, 0.5), []);
  }
});

test('Drizz leaves shoulder wind to other rushes even after his thrown hand connects', () => {
  const match = new RaidMatch(['drizz', 'magnus', 'swift', 'hof']);
  const [drizz, , target] = match.combatants;
  target.x = drizz.x;
  target.z = drizz.z + 3;
  drizz.rage = 100;
  for (const r of match.combatants) r.basic = 999;
  assert.ok(match.cast(0, 3, { dx: 0, dz: 1 }));
  assert.deepEqual(windOf(match, 0.5), []);
  while (!drizz.dash && match.tick < 24) match.step();
  assert.ok(drizz.dash);
  assert.ok(match.cast(1, 3));
  assert.ok(match.cast(1, 0));
  assert.equal(windOf(match, 0.9).length, 2);
  while (match.combatants[1].dash) match.step();
  assert.deepEqual(windOf(match, 0.5), []);
});
