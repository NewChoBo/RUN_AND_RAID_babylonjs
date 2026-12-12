import assert from 'node:assert/strict';
import test from 'node:test';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { fxLifeTicks } from '#content/combat/hero-fx/types.ts';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import { KIT_IDS } from '../../src/game/heroes/hero-id.ts';

// docs/architecture/FX.md: the element a style field belongs to decides how long it may stay.
const cores = new Set([
  'core',
  'flash',
  'contactLight',
  'periodicContactLight',
  'releaseLight',
  'linkEndpoint',
  'ignition',
  'slashArc',
]);
const secondary = new Set([
  'particles',
  'rimStreaks',
  'column',
  'debris',
  'strays',
  'castAura',
  'lines',
  'spray',
]);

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

test('an area effect takes its colours by role: the skill, then the hero, then the attack kind', async () => {
  const { areaEffectColors } = await import('#presentation/combat/effects/action-effects.ts');
  const { attackColors } = await import('#content/combat/effect-colors.ts');
  const { flareFx } = await import('#content/combat/hero-fx/flare.ts');
  const { frozeFx } = await import('#content/combat/hero-fx/froze.ts');
  // A skill with its own style: the body and the boundary each have their colour.
  const burst = flareFx.skills.w.groundPulse;
  assert.deepEqual(areaEffectColors('flare', 'flare:w', 'fire'), {
    body: burst.color,
    boundary: burst.impactColor,
  });
  // No style for the skill: the hero's cast colour for that kind of attack.
  assert.deepEqual(areaEffectColors('froze', 'froze:e', 'ice'), {
    body: frozeFx.castColors.ice,
    boundary: frozeFx.castColors.ice,
  });
  // Neither: the colour of the attack kind.
  assert.deepEqual(areaEffectColors('rend', 'rend:q', 'slash'), {
    body: attackColors.slash,
    boundary: attackColors.slash,
  });
});

test('every kind of hit bursts within a short element, leaning away from the hit but never all one way', async () => {
  const { hitBursts, hitBurstWeights } = await import('#content/combat/hit-burst.ts');
  const { hitBurstTicks } = await import('#presentation/combat/effects/hit-burst.ts');
  const heaviest = hitBurstWeights.attack.ultimate * hitBurstWeights.impact.heavy;
  for (const [kind, style] of Object.entries(hitBursts)) {
    assert.ok(hitBurstTicks(style, heaviest) <= fxLifeTicks.brief, kind);
    assert.ok(style.core.ticks <= fxLifeTicks.instant, `${kind}: the core is a flash`);
    const { spray } = style;
    // A leaning, not a shape: neither a flower all round nor a neat fan.
    assert.ok(spray.spread >= 0.35 && spray.spread < Math.PI / 2, `${kind}: spread`);
    assert.ok(spray.strays >= 0.15 && spray.strays <= 0.25, `${kind}: strays`);
    assert.ok(spray.length[1] > spray.length[0], `${kind}: one length`);
    for (const value of [style.core.opacity, spray.opacity, style.mark?.opacity ?? 1])
      assert.ok(value > 0 && value <= 1, kind);
  }
});
