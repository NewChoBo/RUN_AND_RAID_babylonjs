import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';
import { hitDraws } from '#presentation/combat/effects/hit-draws.ts';
import { flareFx } from '#content/combat/hero-fx/flare.ts';
import { flyingShotDraws } from '#presentation/combat/effects/motion/flying-shot-draws.ts';
import { orbFlightLights } from '#presentation/combat/projectile-view.ts';
import { valletFx } from '#content/combat/hero-fx/vallet.ts';
import { abyssFx } from '#content/combat/hero-fx/abyss.ts';
import { createHofShotEffects } from '../../../src/platform/browser/babylon/effects/heroes/hof/hof-shots.ts';

const flareCharge = flareFx.skills.q.chargeWind;

const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };

/** The shots in flight of a raid frame, which every renderer draws. */
const flight = (match, subtick = 0, reducedMotion = false) =>
  flyingShotDraws({
    view: match,
    subtick,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion,
    homing: raidEffectSpace.homing,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
const inked = (draws, color) =>
  draws.filter(({ ink }) => ink?.color.toLowerCase() === color.toLowerCase());
const xyz = ({ x, y, z }) => [x, y, z];

/** The colours of the contact lights hits show this frame, which every renderer draws. */
const contactColors = (match, colors) =>
  hitDraws({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
    reducedMotion: false,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  }).filter(({ kind, ink }) => kind === 'sprite' && colors.includes(ink.color.toUpperCase()));

test('Vallet Q shows a dark round from a fixed muzzle flash and detonates only on contact', () => {
  const style = valletFx.skills.q;
  const match = new RaidMatch(['vallet', 'jade', 'flare', 'hammer']);
  const [caster, , target, nearby] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(caster, { x: 0, z: -15 });
  Object.assign(target, { x: -1.3, z: -8 });
  Object.assign(nearby, { x: -0.4, z: -8 });
  const round = () =>
    flight(match).filter(({ kind, ink }) => kind === 'shape' && ink.color === '#262126');
  const muzzle = () => inked(flight(match), style.releaseLight.color);
  assert.deepEqual(match.skillRange(0, 0), { range: 10, radius: 0 });
  assert.ok(match.cast(0, 0, 2));
  // The round leaves the muzzle only once the cast gauge has filled.
  const release = match.actions[0].releaseTick;
  assert.equal(release, 11);
  assert.equal(match.homingShots.length, 0);
  assert.equal(round().length, 0);
  while (match.tick < release) match.step();
  const [shot] = match.homingShots;
  const [flash] = muzzle();
  const [body] = round();
  assert.equal(body.surface, 'lit');
  assert.deepEqual(body.size, style.homingFlight.size);
  match.step();
  match.step();
  assert.deepEqual(xyz(muzzle()[0].center), xyz(flash.center));
  assert.notDeepEqual(xyz(round()[0].center), xyz(flash.center));
  // The round carries its halo with it.
  assert.deepEqual(
    inked(flight(match), style.homingFlight.halo.color).map(({ center }) => xyz(center)),
    [xyz(round()[0].center)],
  );
  const vallet = ['#FFF1C1', '#FF8127'];
  assert.equal(contactColors(match, vallet).length, 0);
  assert.equal(match.healthChanges.length, 0);

  while (shot.impactTick === null && match.tick < release + 35) match.step();
  assert.equal(shot.impactTick, match.tick);
  const colors = () => contactColors(match, vallet).map(({ ink }) => ink.color.toUpperCase());
  assert.equal(round().length, 0);
  assert.deepEqual(colors(), ['#FFF1C1']);
  assert.deepEqual(
    match.healthChanges.map((hit) => hit.target),
    [2],
  );
  while (match.tick < shot.impactTick + 7) match.step();
  assert.deepEqual(colors(), ['#FF8127']);
  while (match.tick < shot.impactTick + 10) match.step();
  assert.deepEqual(colors(), []);
});

test('Flare basic follows a single homing shot with a tapered wake and a brief contact flash', () => {
  const basic = flareFx.basic;
  const match = new RaidMatch(['flare', 'jade', 'abyss', 'hammer']);
  const [caster, ally, target, other] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(caster, { x: 4, z: -10, basic: 0 });
  Object.assign(ally, { x: -6, z: -15 });
  Object.assign(target, { x: 5.1, z: -3 });
  Object.assign(other, { x: 8, z: -2 });
  const hp = target.hp;
  for (let tick = 0; tick < 7; tick++) match.step(0);
  const [shot] = match.homingShots;
  assert.ok(shot && shot.impactTick === null);
  const draws = flight(match);
  const body = draws.find(({ kind }) => kind === 'shape');
  const halo = draws.find(
    ({ kind, width, ink }) =>
      kind === 'sprite' &&
      ink.color === basic.flightLight.color &&
      width === basic.flightLight.width,
  );
  const wake = draws.filter(
    (draw) => draw.kind === 'sprite' && draw !== halo && draw.ink.color === basic.flightWake.color,
  );
  assert.ok(body.size.z > 3 * body.size.x);
  assert.deepEqual(xyz(halo.center), xyz(body.center));
  assert.equal(wake.length, 5);
  assert.ok(wake[0].center.z > wake.at(-1).center.z);
  assert.ok(wake.at(-1).center.z >= shot.previous.z - 1e-9);
  assert.ok(wake[0].ink.opacity > wake.at(-1).ink.opacity);
  assert.equal(contactColors(match, ['#FFBB57']).length, 0);
  assert.equal(target.hp, hp);
  // Reduced motion keeps the light on the shot and drops its wake.
  const steady = flight(match, 0, true).filter(({ kind }) => kind === 'sprite');
  assert.ok(steady.length < draws.filter(({ kind }) => kind === 'sprite').length);
  assert.ok(steady.some(({ width }) => width === basic.flightLight.width));

  while (shot.impactTick === null && match.tick < 25) match.step(0);
  const [impact] = contactColors(match, ['#FFBB57']);
  assert.equal(shot.impactTick, match.tick);
  assert.ok(target.hp < hp);
  assert.equal(inked(flight(match), basic.flightWake.color).length, 0);
  const hit = match.healthChanges.find((change) => change.skill === 'basic');
  assert.ok(impact.center.z < hit.z);
  assert.ok(Math.hypot(impact.center.x - hit.x, impact.center.z - hit.z) < 0.55);
  while (match.tick < shot.impactTick + 6) match.step(0);
  assert.equal(contactColors(match, ['#FFBB57']).length, 0);
});

test('orb and wake track a rearward flight and keep just the steady core in reduced motion', () => {
  const orb = flareFx.skills.q.orbFlight;
  const match = new RaidMatch(['flare', 'jade', 'abyss', 'hammer']);
  const caster = match.combatants[0];
  caster.x = 2;
  caster.z = -10;
  assert.ok(match.cast(0, 0, { dx: 0, dz: -1 }));
  const release = match.actions.at(-1).releaseTick;
  const charge = () =>
    combatSharedDraws({
      view: match,
      subtick: 0,
      positions: match.combatants.map(({ x, z }) => ({ x, z })),
      height: () => 0,
      camera,
      reducedMotion: false,
    }).filter(({ kind, ink }) => kind === 'trail' || ink?.color === flareCharge.coreColor);
  const released = () => inked(flight(match), flareFx.skills.q.releaseLight.color);
  assert.equal(charge().length, 0);
  while (match.tick < release - 1) match.step();
  // Flare gathers a glint and no wind.
  assert.deepEqual(
    charge().map(({ kind }) => kind),
    ['sprite'],
  );
  assert.equal(released().length, 0);
  while (match.tick <= release) match.step();
  const glow = (subtick, reducedMotion = false) =>
    flight(match, subtick, reducedMotion).filter(
      ({ kind, ink }) =>
        kind === 'sprite' && (ink.color === orb.halo.color || ink.color === orb.wake?.color),
    );
  const draws = flight(match, 0.5);
  const [core, wake] = glow(0.5);
  const [ball] = inked(draws, orb.center);
  const [rim] = inked(draws, orb.rim);
  assert.equal(charge().length, 0);
  assert.equal(released().length, 1);
  assert.equal(glow(0.5).length, 5);
  assert.ok(glow(0.5).every((sprite, i, all) => i === 0 || sprite.center.z > all[i - 1].center.z));
  assert.deepEqual(xyz(core.center), xyz(ball.center));
  assert.ok(wake.center.z > core.center.z && wake.center.y >= core.center.y);
  // A dark centre inside a shell bright at its outline.
  assert.deepEqual([ball.ink.color, rim.ink.color, rim.surface], [orb.center, orb.rim, 'shell']);
  assert.notEqual(glow(0.9)[0].width, core.width);
  const [steady] = glow(0.4, true);
  assert.equal(glow(0.4, true).length, 1);
  assert.equal(glow(0.9, true)[0].width, steady.width);
  assert.deepEqual(
    xyz(glow(0.9, true)[0].center),
    xyz(inked(flight(match, 0.9, true), orb.center)[0].center),
  );
  assert.equal(flight(new RaidMatch(), 0).length, 0);
  const other = new RaidMatch(['abyss', 'hof', 'longshot', 'theresa']);
  assert.ok(other.cast(0, 0, { dx: 1, dz: 0 }));
  const orbRelease = other.actions.at(-1).releaseTick;
  while (other.tick < orbRelease) other.step();
  const abyss = abyssFx.skills.q.orbFlight;
  const lights = flight(other).filter(({ kind }) => kind === 'sprite');
  assert.equal(
    lights.length,
    orbFlightLights(abyss, other.projectiles[0], other.projectiles[0], 0, other.tick, false).length,
  );
  assert.ok(lights[0].ink.opacity < 0.5);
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
