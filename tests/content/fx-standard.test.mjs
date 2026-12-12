import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { fxLifeTicks } from '#content/combat/hero-fx/types.ts';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import { HERO_IDS, KIT_IDS } from '../../src/game/heroes/hero-id.ts';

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

/** Checks every style under `root` against the lifetime of its element; returns how many it checked. */
function checkLifetimes(root, prefix, rootName = '') {
  let checked = 0;
  for (const { name, path, value } of fields(root, rootName)) {
    const where = prefix + '.' + path;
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
  return checked;
}

test('every hero style keeps to the lifetime of its element', () => {
  let checked = 0;
  for (const hero of KIT_IDS) checked += checkLifetimes(heroFx(hero), hero);
  // The check found the styles it is about.
  assert.ok(checked > 30, `checked ${checked}`);
  for (const style of [burstStrays, whirlStrays]) assert.ok(style.lifeTicks <= fxLifeTicks.brief);
});

/** The mode names of tests/unit/architecture/mode-boundary.test.mjs. */
function modeNames() {
  const boundary = readFileSync(
    new URL('../unit/architecture/mode-boundary.test.mjs', import.meta.url),
    'utf8',
  );
  const list = boundary.match(/const modes = \[([^\]]*)\]/)?.[1];
  assert.ok(list, 'mode-boundary.test.mjs lists its modes as `const modes = [...]`');
  return [...list.matchAll(/'([^']+)'/g)].map(([, name]) => name);
}

/** The words of a camelCase or kebab-case name, in lower case. */
const words = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// The shared style tables a skill picks a shape from (docs/architecture/FX.md), with the field of
// a skill's style each entry stands in.
const sharedTables = [
  ['slash-arc.ts', 'slashArcs', 'slashArc'],
  ['shockwave.ts', 'shockwaves', 'shockwave'],
  ['body-burst.ts', 'bodyBursts', 'flash'],
  ['weapon-trail.ts', 'weaponTrails', 'weaponTrail'],
  ['phase-aura.ts', 'phaseAuras', 'phaseAura'],
  ['hit-burst.ts', 'hitBursts', 'hitBurst'],
];
// Every module of shared styles, whether a table or single shapes.
const sharedModules = [
  ...sharedTables.map(([file]) => file),
  'stray-strokes.ts',
  'dash-wake.ts',
  'blade-wave.ts',
  'barrier-styles.ts',
  'guard-mark.ts',
  'dash-ribbon.ts',
];

test('the shared style tables keep to their elements', async () => {
  let checked = 0;
  for (const [file, table, field] of sharedTables) {
    const kinds = (await import(`#content/combat/${file}`))[table];
    assert.ok(Object.keys(kinds).length > 0, table);
    for (const [kind, style] of Object.entries(kinds)) {
      // Each entry stands where a skill's own style would, so the same element rules hold.
      checked += checkLifetimes({ [field]: style }, `${table}.${kind}`);
    }
  }
  assert.ok(checked > 10, `checked ${checked}`);
  const { shockwaves } = await import('#content/combat/shockwave.ts');
  for (const [kind, wave] of Object.entries(shockwaves)) {
    // A shockwave leaves part of the way out and stops at the edge of the hit.
    assert.ok(wave.startScale >= 0.3 && wave.startScale <= 0.8, `${kind}: starts`);
    assert.ok(wave.expandTicks <= wave.lifeTicks, `${kind}: spreads within its life`);
    assert.ok(wave.lifeTicks <= fxLifeTicks.linger, `${kind}: lasts`);
    for (const ring of wave.rings) assert.ok(ring.radiusScale <= 1, `${kind}: past the edge`);
  }
  const { slashArcs } = await import('#content/combat/slash-arc.ts');
  for (const [kind, arc] of Object.entries(slashArcs))
    assert.ok(arc.reachInRadii >= 0.85 && arc.reachInRadii <= 1, `${kind}: reach`);
  const { bodyBursts } = await import('#content/combat/body-burst.ts');
  // A body burst is not a hit: it leans no way.
  for (const [kind, burst] of Object.entries(bodyBursts))
    assert.equal(burst.spray.spread, Math.PI, `${kind}: leans`);
});

test('shared styles are named by shape, and a hero binding picks from them, not from another hero', async () => {
  const forbidden = new Set([...HERO_IDS, ...modeNames()]);
  assert.ok(forbidden.has('raid') && forbidden.has('kaiken'));
  for (const file of sharedModules) {
    const module = await import(`#content/combat/${file}`);
    const names = [file, ...Object.keys(module)];
    for (const [, table] of sharedTables.filter(([own]) => own === file))
      names.push(...Object.keys(module[table]));
    for (const name of names)
      for (const word of words(name)) assert.ok(!forbidden.has(word), `${file}: ${name}`);
  }
  // The hero folder holds a module per hero and nothing shared: shared shapes live a level up.
  const folder = new URL('../../src/content/combat/hero-fx/', import.meta.url);
  for (const file of readdirSync(folder)) {
    if (file === 'catalog.ts' || file === 'types.ts') continue;
    assert.ok(HERO_IDS.includes(file.replace(/\.ts$/, '')), `hero-fx/${file} is not a hero`);
    const source = readFileSync(new URL(file, folder), 'utf8');
    for (const [, imported] of source.matchAll(/from '\.\/([^']+)\.ts'/g))
      assert.equal(imported, 'types', `hero-fx/${file} borrows from ${imported}`);
  }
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

test("a field's ground light is its body: as bright as any body, out to the edge of the field", async () => {
  const { defaultFieldLight } = await import('#content/combat/field-light.ts');
  const body = (value) => value >= 0.6 && value <= 0.9;
  assert.ok(defaultFieldLight.opacity.every(body));
  assert.ok(defaultFieldLight.widthInRadii.every((value) => value > 0 && value <= 2));
  for (const hero of KIT_IDS)
    for (const { path, value } of fields(heroFx(hero)))
      if (path.endsWith('.fieldLight')) {
        assert.ok(body(value.opacity), `${hero}.${path}: opacity ${value.opacity}`);
        assert.ok(value.widthInRadii <= 2, `${hero}.${path}: past its edge`);
      }
});

test('every kind of hit bursts within a short element, leaning away from the hit but never all one way', async () => {
  const { hitBursts, hitBurstWeights } = await import('#content/combat/hit-burst.ts');
  const { hitBurstTicks } = await import('#presentation/combat/effects/hit-burst.ts');
  const heaviest = hitBurstWeights.attack.ultimate * hitBurstWeights.impact.heavy;
  // Weight: a basic attack's burst is the smallest, an ultimate's the biggest.
  const { basic, skill, ultimate } = hitBurstWeights.attack;
  assert.ok(basic < skill && skill < ultimate);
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
