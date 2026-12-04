import assert from 'node:assert/strict';
import test from 'node:test';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { fxLifeTicks } from '#content/combat/hero-fx/types.ts';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import { KIT_IDS } from '../../src/game/heroes/hero-id.ts';

// docs/architecture/FX.md: the element a style field belongs to decides how long it may stay.
const cores = new Set([
  'flash',
  'contactLight',
  'periodicContactLight',
  'releaseLight',
  'linkEndpoint',
  'ignition',
]);
const secondary = new Set(['particles', 'rimStreaks', 'column', 'debris', 'strays']);

/** Every object in a hero's FX profile, with the name of the field that holds it. */
function* fields(value, name = '', path = '') {
  if (!value || typeof value !== 'object') return;
  yield { name, path, value };
  for (const [key, child] of Object.entries(value))
    yield* fields(child, Array.isArray(value) ? name : key, path ? path + '.' + key : key);
}

test('every hero style keeps to the lifetime of its element', () => {
  let checked = 0;
  for (const hero of KIT_IDS) {
    for (const { name, path, value } of fields(heroFx(hero))) {
      const where = hero + '.' + path;
      if (cores.has(name) && typeof value.ticks === 'number') {
        assert.ok(value.ticks <= fxLifeTicks.brief, `${where}: a core lasts ${value.ticks} ticks`);
        checked++;
      }
      if (secondary.has(name)) {
        const life = value.lifeTicks ?? value.ticks;
        if (typeof life === 'number') {
          assert.ok(life <= fxLifeTicks.linger, `${where}: lasts ${life} ticks`);
          checked++;
        }
      }
      if (typeof value.lightTicks === 'number') {
        assert.ok(value.lightTicks <= fxLifeTicks.action, `${where}: outlives its action`);
        if (typeof value.holdTicks === 'number')
          assert.ok(value.holdTicks < value.lightTicks, `${where}: holds for its whole life`);
        checked++;
      }
      if (typeof value.opacity === 'number')
        assert.ok(value.opacity > 0 && value.opacity <= 1, `${where}: opacity ${value.opacity}`);
      if (typeof value.roughness === 'number')
        assert.ok(value.roughness >= 0 && value.roughness <= 1, `${where}: roughness`);
    }
  }
  // The check found the styles it is about.
  assert.ok(checked > 30, `checked ${checked}`);
  for (const style of [burstStrays, whirlStrays]) assert.ok(style.lifeTicks <= fxLifeTicks.brief);
});
