import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { createLightMaskPixels } from '@run-and-raid/engine-core/runtime/light-mask.ts';
import { sampleBurstLight } from '#presentation/combat/effects/burst-light.ts';
import { hitDraws } from '#presentation/combat/effects/hit-draws.ts';
import { impactShape } from '#presentation/combat/effects/impact-shape.ts';
import { HeroPractice } from '#game/session/hero-practice.ts';

test('the FX lab samples the game burst envelope', () => {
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
  assert.equal(sampleBurstLight(style, 4, true).width, 1);
});

test('roughness bakes a shared irregular mask for heavy physical hits', () => {
  const smooth = createLightMaskPixels('glint', 0);
  const rough = createLightMaskPixels('glint', 0.75);
  assert.deepEqual(createLightMaskPixels('glint', 0.8), rough);
  assert.notDeepEqual(smooth.pixels, rough.pixels);
  assert.equal(rough.pixels[3], 0);
  const center = Math.floor(rough.size / 2) * (rough.size + 1) * 4;
  assert.ok(rough.pixels[center + 3] > 230);
});

test('real Q contacts in practice land with the impact of their weapon or element', () => {
  const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };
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
    assert.equal(impactShape(contact(), hero), kind, hero);
    const draws = hitDraws({
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
    });
    assert.ok(draws.length > 0, hero);
  }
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
