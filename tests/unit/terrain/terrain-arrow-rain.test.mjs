import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { aimGuideDraws } from '#presentation/combat/aim/aim-guide.ts';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
test('arrow rain previews and hits both sides of a ledge on its four pulses, including a jumping target', async () => {
  const center = { x: 0, z: 6 };
  const map = buildTerrain({
    id: 'rain',
    sizeX: 40,
    sizeZ: 40,
    cell: 1,
    base: 0,
    spawn: { x: 0, z: 0 },
    shapes: [{ kind: 'platform', x: 4, z: 6, halfX: 3, halfZ: 5, top: 3.5 }],
  });
  await loadHeroes(['longshot', 'rend']);
  const p = new HeroPractice('longshot', 'practice', 1, map);
  const [caster, high, low, outside, ...others] = p.match.runners;
  Object.assign(caster, { x: 0, z: 0 });
  for (const r of others) Object.assign(r, { x: 14, z: 14, floor: 0 });
  for (const [r, x] of [
    [high, 2],
    [low, -3],
    [outside, -3.1],
  ])
    Object.assign(r, { x, z: 6, floor: map.groundAt(x, 6), trainingDummy: false });
  const aim = p.previewSkill(1, center);
  assert.equal(aim.count, 2);
  const fill = aimGuideDraws(aim, undefined, undefined, map.groundAt).filter(
    (d) => d.ink.opacity === 0.18,
  );
  assert.ok(fill.some((d) => d.points.some((v) => v.y > 3.5)));
  assert.ok(fill.some((d) => d.points.some((v) => v.y < 0.1)));
  assert.ok(p.match.cast(0, 1, center));
  const ticks = [[], [], []];
  const started = p.tick,
    rate = p.tickRate;
  for (let i = 1; i <= 2.5 * rate; i++) {
    if (i === Math.round(rate / 2) - 3) p.match.jump(low.slot);
    if (i === rate + 1) Object.assign(outside, { x: -2.5 });
    p.step(idle);
    for (const [j, r] of [high, low, outside].entries()) {
      if (
        p.match.healthChanges.some((h) => h.tick === p.tick && h.target === r.slot && h.amount < 0)
      )
        ticks[j].push((p.tick - started) / rate);
    }
    if (i === rate / 2) {
      assert.ok(feetHeight(low) > 1.2);
      const effects = combatAccentDraws({
        view: p.combatView,
        subtick: 0,
        positions: p.match.runners,
        reducedMotion: true,
        groundAt: map.groundAt,
      });
      assert.ok(
        effects.some(
          (d) =>
            d.kind === 'polyline' &&
            d.points.some((v) => v.y > 3.5) &&
            d.points.some((v) => v.y < 0.1),
        ),
      );
    }
  }
  assert.deepEqual(ticks, [
    [0.5, 1, 1.5, 2],
    [0.5, 1, 1.5, 2],
    [1.5, 2],
  ]);
});
