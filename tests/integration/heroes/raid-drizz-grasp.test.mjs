import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidVisualRunnerPosition } from '#presentation/raid/raid-ending-view.ts';
import { flyingShotDraws } from '#presentation/combat/effects/motion/flying-shot-draws.ts';
import { graspDraws } from '#presentation/combat/effects/motion/hand-draws.ts';

function lineup() {
  const match = new RaidMatch(['drizz', 'alice', 'froze', 'jade']);
  for (const runner of match.combatants)
    Object.assign(runner, { x: 0, z: -4, basic: 10000, brake: 0.4, appliedBrake: 0.4 });
  match.combatants[1].x = -5;
  match.combatants[2].z = 3;
  match.combatants[3].x = 5;
  return match;
}

/** The scene a raid frame draws its effects from, seen by `viewerTeam`. */
const sceneOf = (view, subtick, { reducedMotion = false, viewerTeam = 0 } = {}) => ({
  view,
  subtick,
  positions: view.combatants.map((runner) => raidVisualRunnerPosition(runner, subtick, false)),
  height: () => 0,
  camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
  reducedMotion,
  viewerTeam,
  homing: raidEffectSpace.homing,
});
const hands = (draws) => draws.filter(({ kind }) => kind === 'shape');
const mists = (draws) => draws.filter(({ ink }) => ink.pattern === 'mist');

test('an absorbed Drizz Q passes its hand to the moving victim and releases it at arrival', () => {
  const match = lineup(),
    victim = match.combatants[2];
  victim.barrier = { amount: 870, until: 100 };
  let grasp = [],
    flight = [];
  function drawAt(subtick, reducedMotion = false) {
    const scene = sceneOf(match, subtick, { reducedMotion });
    grasp = graspDraws(scene);
    flight = flyingShotDraws(scene);
  }
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  drawAt(0.5);
  assert.deepEqual([grasp, hands(flight)], [[], []]);
  while (match.tick < match.actions.at(-1).releaseTick) match.step();
  drawAt(0.5);
  assert.equal(hands(flight).length, 1);
  // Give the wake room to form behind the hand instead of drawing smoke in front.
  match.step();
  drawAt(0.5);
  const [flying] = hands(flight);
  assert.ok(mists(flight).length > 0);
  assert.ok(mists(flight).every(({ center }) => center.z < flying.center.z));
  while (!victim.displacement && match.tick < 30) match.step();
  assert.equal(victim.displacement?.from, 0);
  const contact = match.healthChanges.find((hit) => hit.target === victim.slot);
  assert.equal(contact?.amount, 0);
  assert.ok(contact.absorbed > 0);
  drawAt(0);
  // On the contact tick the hand is still the one in flight.
  assert.deepEqual(grasp, []);
  assert.equal(hands(flight).length, 1);
  match.step();
  drawAt(0.4);
  const [hand] = hands(grasp);
  assert.ok(hand);
  assert.equal(hands(flight).length, 0);
  assert.equal(mists(flight).length, 0);
  const moving = raidVisualRunnerPosition(victim, 0.4, false);
  assert.ok(Math.abs(hand.center.z - (moving.z - 0.2)) < 1e-6);
  const mist = mists(grasp);
  assert.equal(mist.length, 3);
  for (const puff of mist) {
    assert.ok(puff.center.z < hand.center.z && hand.center.z - puff.center.z <= 1.7);
    assert.ok(puff.ink.opacity < 0.38);
  }
  drawAt(0.4, true);
  assert.equal(hands(grasp).length, 1);
  assert.equal(mists(grasp).length, 0);
  while (victim.displacement) match.step();
  drawAt(0);
  assert.deepEqual(grasp, []);
});

test('miss, control immunity, wagon and hidden bodies do not receive a grasp', () => {
  for (const outcome of ['miss', 'immune', 'wagon', 'hidden victim', 'hidden caster']) {
    const match = lineup(),
      victim = match.combatants[2],
      caster = match.combatants[0];
    const team = outcome === 'hidden caster' ? 1 : 0;
    if (outcome === 'immune') victim.controlGuardUntil = 100;
    if (outcome === 'wagon') {
      victim.x = 6;
      caster.z = 5;
    }
    const hidden =
      outcome === 'hidden victim' ? victim : outcome === 'hidden caster' ? caster : null;
    let grips = 0;
    assert.ok(match.cast(0, 0, { dx: 0, dz: outcome === 'miss' ? -1 : 1 }));
    for (let tick = 0; tick < 25; tick++) {
      match.step();
      const view = {
        tick: match.tick,
        endedProjectiles: match.endedProjectiles,
        combatants: match.combatants.map((r) =>
          r === hidden ? { ...r, heroView: { ...r.heroView, concealedUntil: 100 } } : r,
        ),
      };
      assert.deepEqual(graspDraws(sceneOf(view, 0.5, { viewerTeam: team })), [], outcome);
      if (victim.displacement && hidden) {
        const seen = graspDraws(sceneOf(view, 0.5, { viewerTeam: 1 - team }));
        if (
          !match.endedProjectiles.some((shot) => shot.caster === caster.slot && shot.skill === 0)
        ) {
          assert.equal(hands(seen).length, 1, outcome);
          grips++;
        }
      }
    }
    if (hidden) assert.ok(grips > 0);
    if (outcome === 'immune')
      assert.ok(match.healthChanges.some((hit) => hit.target === victim.slot));
    if (outcome === 'wagon') assert.ok(match.healthChanges.some((hit) => hit.target === 'wagon'));
  }
});

test('Drizz R leaves mist behind his own rush and follows its bearing through a blink', () => {
  const match = lineup(),
    caster = match.combatants[0];
  caster.rage = 100;
  const mist = (subtick, reducedMotion = false) =>
    mists(graspDraws(sceneOf(match, subtick, { reducedMotion })));
  assert.ok(match.cast(0, 3, { dx: 0, dz: 1 }));
  assert.equal(mist(0.5).length, 0);
  while (!caster.dash && match.tick < 30) match.step();
  assert.equal(caster.dash?.target, 2);
  const before = mist(0.5).map(({ center }) => center);
  assert.ok(before.length > 0);
  assert.ok(match.cast(2, 1, 3));
  assert.deepEqual(
    mist(0.5).map(({ center }) => center),
    before,
  );
  assert.equal(mist(0.5, true).length, 0);
  while (caster.dash) match.step();
  assert.equal(mist(0).length, 0);
});
