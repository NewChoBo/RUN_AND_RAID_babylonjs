import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrainingGallery } from '#presentation/raid/training/training-gallery.ts';
import {
  trainingEffectLabel,
  trainingEffectTiming,
  trainingExhibits,
} from '../../../src/content/raid/training/training-effects.ts';
import { HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { ROUND_TICKS } from '../../../src/game/raid/raid-rules.ts';
import { RaidSimulation } from '../../../src/game/raid/session/raid-simulation.ts';

function enter(hero) {
  const match = RaidMatch.trainingGround(hero);
  const simulation = new RaidSimulation(match, new Set([0]));
  return { match, simulation, dummy: match.combatants[match.training.dummySlot] };
}

test('the training exhibits stay in place across the viewing distance and name themselves nearby', () => {
  const gallery = createTrainingGallery();
  const { match, simulation } = enter('hammer');
  for (let tick = 0; tick < trainingEffectTiming.activeTicks; tick++) simulation.step();
  const camera = { eye: { x: 0, y: 4, z: -6 }, look: { x: 0, y: 1, z: 2 } };
  const frame = (z) =>
    gallery({ view: match, viewer: { x: 0, z }, subtick: 0, camera, reducedMotion: false });
  /** The round foot of each dummy, which stays put while the dummy rocks. */
  const feet = (draws) =>
    draws
      .filter((draw) => draw.shape === 'cylinder' && draw.size.y === 0.18)
      .map(({ center }) => center);
  const names = (draws) =>
    draws.filter((draw) => draw.kind === 'label').map(({ lines }) => lines[0][0].text);
  const near = frame(1);
  assert.equal(feet(near).length, trainingExhibits.length);
  const first = trainingEffectLabel(trainingExhibits[0].effect);
  assert.ok(names(near).includes(first));
  const far = frame(-46);
  assert.deepEqual(feet(far), feet(near));
  assert.ok(!names(far).includes(first));
  assert.ok(names(far).length < names(near).length);
  // Every exhibit is lit by the effect it shows.
  assert.ok(near.some((draw) => draw.kind === 'sprite' && draw.ink.pattern === 'mist'));
  // No view of a match without a training ground shows one.
  assert.deepEqual(
    gallery({
      view: new RaidMatch('hammer'),
      viewer: { x: 0, z: 0 },
      subtick: 0,
      camera,
      reducedMotion: false,
    }),
    [],
  );
});

test('every selectable runner enters alone with an enemy dummy, a full ultimate and a clean session', () => {
  for (const hero of HERO_IDS) {
    const { match, dummy, simulation } = enter(hero);
    assert.equal(match.combatants.length, 2);
    assert.equal(match.combatants[0].hero, hero);
    assert.equal(match.combatants[0].rage, 100);
    assert.notEqual(dummy.team, match.combatants[0].team);
    assert.deepEqual(match.training, { dummySlot: 1, lastDamage: 0, totalDamage: 0 });
    assert.equal(match.canTarget(0, dummy.slot), true, hero);
    assert.equal(match.canTarget(0, 'wagon'), false);
    assert.equal(simulation.dispatch(dummy.slot, 'move', { side: 1, brake: 0 }), false);
    assert.equal(simulation.dispatch(dummy.slot, 'cast', { skill: 0 }), false);
    assert.equal(match.actions.length + match.healthChanges.length + match.projectiles.length, 0);
  }
  const regular = new RaidMatch('hammer');
  assert.equal(regular.training, undefined);
  assert.equal(regular.combatants[0].rage, 0);
  assert.equal(regular.combatants.length, 4);
});

test('real targeted skills, crowd control, cooldowns and basic attacks use the indestructible target', () => {
  const { match, simulation, dummy } = enter('hammer');
  const startingHealth = match.combatants[0].hp;
  assert.equal(simulation.dispatch(0, 'cast', { skill: 3, target: 'wagon' }), false);
  assert.equal(simulation.dispatch(0, 'cast', { skill: 3, target: dummy.slot }), true);
  assert.equal(simulation.dispatch(0, 'cast', { skill: 3, target: dummy.slot }), false);
  // A nearly depleted target must credit the full strike and cannot trigger a knockout.
  dummy.hp = 1;
  for (let i = 0; i < 50 && !dummy.stunned; i++) simulation.step();
  assert.ok(dummy.stunned);
  assert.ok(match.training.totalDamage > 1);
  assert.equal(dummy.respawn, 0);
  assert.equal(match.combatants[0].rage, 100);
  const initial = { x: dummy.x, z: dummy.z };
  while (match.combatants[0].cooldowns[3]) simulation.step();
  assert.equal(simulation.dispatch(0, 'cast', { skill: 3, repeat: true }), true);
  assert.equal(simulation.dispatch(0, 'cast', { skill: 0 }), true);
  assert.equal(simulation.dispatch(0, 'cast', { skill: 0 }), false);
  for (let i = 0; i < ROUND_TICKS + 30; i++) simulation.step();
  assert.ok(match.tick > ROUND_TICKS);
  assert.equal(match.result, null);
  assert.equal(match.hazard, null);
  assert.deepEqual(match.damage, [0, 0]);
  assert.deepEqual({ x: dummy.x, z: dummy.z }, initial);
  assert.equal(match.combatants[0].hp, startingHealth);
  assert.equal(match.combatants[0].kills, 0);
  assert.equal(dummy.deaths, 0);
  assert.ok(match.training.totalDamage > 1000);
  assert.ok(match.actions.some((a) => a.skill === 'basic' && a.slot === 0));
  assert.ok(match.actions.every((a) => a.slot === 0));
});

test('directional projectiles, ground placement and support use normal commands and clear on hero change', () => {
  const { match, dummy, simulation } = enter('longshot');
  const runner = match.combatants[0];
  assert.equal(
    simulation.dispatch(0, 'cast', { skill: 0, dx: dummy.x - runner.x, dz: dummy.z - runner.z }),
    true,
  );
  assert.ok(match.projectiles.length);
  assert.equal(simulation.dispatch(0, 'cast', { skill: 1, x: dummy.x, z: dummy.z }), true);
  for (let i = 0; i < 15; i++) simulation.step();
  assert.ok(match.training.totalDamage > 0);
  const fresh = enter('jade');
  assert.equal(fresh.match.tick, 0);
  assert.equal(fresh.match.projectiles.length, 0);
  assert.equal(fresh.match.actions.length, 0);
  assert.equal(fresh.match.healthChanges.length, 0);
  assert.equal(fresh.match.training.totalDamage, 0);
  assert.equal(fresh.simulation.dispatch(0, 'cast', { skill: 0, ally: 0 }), true);
  assert.ok(fresh.match.combatants[0].barrier);
});
