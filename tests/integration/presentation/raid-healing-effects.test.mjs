import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { healingDraws } from '#presentation/combat/effects/status/healing.ts';
import { feetHeight } from '../../../src/game/combat/combat-floor.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RAID_HZ, raidRecoveryFlightTicks } from '../../../src/game/raid/raid-rules.ts';

const camera = { eye: { x: 0, y: 10, z: -12 }, look: { x: 0, y: 0, z: 0 } };
const crossColor = '#fff6bf';

function setup(_t, heroes = ['hammer', 'theresa', 'swift', 'freesia']) {
  const match = new RaidMatch(heroes);
  for (const r of match.combatants) r.basic = 999;
  let draws = [];
  const render = (reduced = false) =>
    (draws = healingDraws({
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: (slot) => feetHeight(match.combatants[slot], 0),
      barHeight: () => 2,
      camera,
      reducedMotion: reduced,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    }));
  const sprites = (color) =>
    draws.filter((draw) => draw.kind === 'sprite' && draw.ink.color === color);
  const kinds = {
    mote: () => sprites('#abff74'),
    glow: () => sprites('#ffda72'),
    trail: () => draws.filter((draw) => draw.kind === 'polyline' && draw.ink.color !== crossColor),
    crosses: () =>
      draws.filter((draw) => draw.kind === 'polyline' && draw.ink.color === crossColor),
    rings: () => draws.filter((draw) => draw.kind === 'ring'),
    stars: () =>
      draws.filter(
        (draw) => draw.kind === 'sprite' && !['#abff74', '#ffda72'].includes(draw.ink.color),
      ),
  };
  return { match, render, ...kinds };
}

/** The middle of the crosses one heal shows. */
const middle = (crosses) => {
  const points = crosses.flatMap((draw) => draw.points);
  const mean = (axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length;
  return { x: mean('x'), y: mean('y'), z: mean('z') };
};

test('knockout light arcs from the fallen runner and gives way to a single pulse on the moving recipient', (t) => {
  const { match, render, mote: motes, trail, crosses, glow } = setup(t);
  const [killer, , victim, other] = match.combatants;
  killer.hp -= 4;
  Object.assign(killer, { x: -2, z: 0 });
  Object.assign(victim, { x: 0.5, z: 0, hp: 1 });
  other.x = 6;
  assert.ok(match.cast(killer.slot, 0));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  render();
  const [flight] = match.healingFlights;
  let [mote] = motes();
  assert.deepEqual(mote.center, { x: flight.x, y: flight.elevation + 1, z: flight.z });
  assert.ok(mote.ink.texture.endsWith('spark_05.png'));
  assert.equal(crosses().length, 0);
  assert.equal(trail().length, 5);
  // The ribbon brightens toward its head.
  assert.ok(trail()[0].ink.opacity < trail()[4].ink.opacity);
  render(true);
  assert.equal(motes().length, 0);
  while (match.tick < flight.started + raidRecoveryFlightTicks(RAID_HZ) / 2) match.step();
  render();
  [mote] = motes();
  assert.ok(mote.center.y > 2);
  render();
  assert.deepEqual(motes()[0].center, mote.center, 'a paused tick does not advance the flight');
  killer.x = -5;
  while (match.tick < flight.arrives - 1) match.step();
  render();
  assert.ok(Math.abs(motes()[0].center.x - killer.x) < 0.5);
  match.step();
  render();
  assert.equal(motes().length, 0);
  assert.equal(trail().length, 0);
  // Three crosses of two bars each face the camera round the recipient's torso.
  assert.equal(crosses().length, 6);
  const centre = middle(crosses());
  assert.ok(Math.abs(centre.x - killer.x) < 0.2 && Math.abs(centre.z - killer.z) < 0.2);
  assert.equal(glow().length, 1);
  render(true);
  assert.equal(crosses().length, 6);
  assert.equal(glow().length, 0);
  for (let i = 0; i < 16; i++) match.step();
  render();
  assert.equal(crosses().length, 0);
});

test('Alice W casts an allied healing seal at full HP and keeps it on a moving recipient', (t) => {
  const { match, render, rings, stars, crosses } = setup(t, ['alice', 'jade', 'flare', 'swift']);
  const [caster, ally, enemy] = match.combatants;
  Object.assign(caster, { x: 0, z: -9 });
  Object.assign(ally, { x: 2, z: -8 });
  Object.assign(enemy, { x: 0, z: -5 });
  assert.ok(match.cast(caster.slot, 1, caster.slot));
  render();
  let [seal] = rings();
  const [star] = stars();
  assert.ok(seal && star);
  assert.equal(rings().length, 2);
  assert.equal(match.healthChanges.length, 0);
  assert.equal(seal.center.x, caster.x);
  assert.equal(seal.ink.color.toLowerCase(), '#cbdfff');
  const radius = seal.radius;
  const starHeight = star.center.y;
  for (let i = 0; i < 10; i++) match.step(3);
  caster.x = -1;
  render();
  [seal] = rings();
  assert.equal(seal.center.x, -1);
  assert.ok(
    seal.radius > radius && Math.max(...stars().map(({ center }) => center.y)) > starHeight,
  );
  render(true);
  assert.equal(stars().length, 0);
  assert.equal(rings().length, 2);

  while (match.tick < 27) match.step(3);
  render();
  assert.equal(rings().length, 0);
  caster.cooldowns[1] = 0;
  ally.hp -= 12;
  assert.ok(match.cast(caster.slot, 1, ally.slot));
  render();
  assert.equal(rings()[0].center.x, ally.x);
  assert.equal(match.healthChanges.at(-1).skill, 1);
  assert.equal(match.healthChanges.at(-1).amount, 12);
  assert.equal(crosses().length, 0);

  while (match.tick < 54) match.step(3);
  caster.cooldowns[1] = 0;
  assert.ok(match.cast(caster.slot, 1, enemy.slot));
  match.step(3);
  render();
  assert.equal(rings().length, 0);
  assert.ok(match.healthChanges.some((hit) => hit.target === enemy.slot && hit.amount < 0));
  assert.ok(enemy.silenced > 0);
});

test('Theresa heals herself and her injured ally immediately, with no KO flight or effect for overheal', (t) => {
  for (const missing of [0, 6]) {
    const { match, render, mote, crosses } = setup(t);
    const [ally, caster] = match.combatants;
    caster.x = ally.x;
    caster.z = ally.z;
    caster.hp -= missing;
    ally.hp -= missing;
    assert.ok(match.cast(caster.slot, 0));
    render();
    assert.equal(mote().length, 0);
    assert.equal(crosses().length, missing ? 12 : 0);
    caster.respawn = 50;
    render();
    assert.equal(crosses().length, missing ? 6 : 0);
  }
});
