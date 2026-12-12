import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { hitBursts } from '#content/combat/hit-burst.ts';
import { hitDraws } from '#presentation/combat/effects/hit-draws.ts';
import { hitBurstTicks } from '#presentation/combat/effects/hit-burst.ts';

// Looking along +Z from behind and above: +X is the right of the picture.
const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };

function hits(
  healthChanges,
  { tick = 1, subtick = 0, reducedMotion = false, viewerTeam, attackerX } = {},
) {
  const { combatants } = new RaidMatch();
  const positions =
    attackerX === undefined
      ? combatants
      : combatants.map((combatant, index) =>
          index === 0 ? { ...combatant, x: attackerX, z: 2 } : combatant,
        );
  return hitDraws({
    view: { combatants, tick, healthChanges, result: null },
    subtick,
    positions,
    height: () => 0,
    camera,
    reducedMotion,
    ...(viewerTeam !== undefined && { viewerTeam }),
  });
}

const hit = (fields = {}) => ({
  visual: 'physical',
  tick: 1,
  from: 0,
  target: 2,
  amount: -28,
  x: 0,
  z: 2,
  elevation: 0,
  ...fields,
});

const isCore = (kind) => (draw) =>
  draw.kind === 'sprite' &&
  draw.ink.pattern === hitBursts[kind].core.pattern &&
  draw.ink.color === hitBursts[kind].core.color;

test('a hit shows one core on its target, the strongest, in front of the body', () => {
  const draws = hits([hit({ impact: 'heavy' }), hit({ impact: 'light', amount: -3 })], {
    attackerX: -3,
  });
  const cores = draws.filter(isCore('physical'));
  assert.equal(cores.length, 1);
  assert.equal(cores[0].ink.roughness, hitBursts.physical.core.roughness);
  // Drawn out along the way the hit went: to the right, a little up.
  assert.ok(cores[0].height < cores[0].width);
  assert.ok(cores[0].rotation > 0 && cores[0].rotation < 0.5);
  const { center } = cores[0];
  assert.ok(center.y > 0.5 && center.y < 1.6);
  assert.ok(center.z < 2);
});

test('the pieces of a hit fly mostly away from whoever struck it', () => {
  for (const [attackerX, side] of [
    [-3, 1],
    [3, -1],
  ]) {
    let sum = 0;
    let count = 0;
    for (let tick = 1; tick <= 8; tick++) {
      const draws = hits([hit({ tick, impact: 'heavy' })], { tick: tick + 2, attackerX });
      for (const { kind, to } of draws)
        if (kind === 'beam') {
          sum += to.x;
          count++;
        }
    }
    assert.ok(count > 8);
    assert.ok((side * sum) / count > 0.05, `${attackerX}: ${sum / count}`);
  }
});

test('each kind reads in its own shape, and reduced motion keeps only the core', () => {
  const fire = hits([hit({ visual: 'fire' })], { tick: 3 });
  const tongue = fire.find(({ kind, ink }) => kind === 'sprite' && ink.pattern === 'flame');
  assert.ok(tongue.height > tongue.width);
  const poison = hits([hit({ visual: 'poison', impact: 'heavy' })], { tick: 4 });
  assert.ok(poison.some(({ kind, shape }) => kind === 'shape' && shape === 'sphere'));
  const ice = hits([hit({ visual: 'ice', impact: 'heavy' })], { tick: 4 });
  const shards = ice.filter(({ kind, shape }) => kind === 'shape' && shape === 'octahedron');
  assert.ok(shards.length > 0);
  // A shard is long and thin, never a round chip.
  assert.ok(shards.every(({ size }) => size.y > size.x));
  const lightning = hits([hit({ visual: 'lightning' })], { tick: 2 });
  assert.ok(lightning.some(({ kind, ink }) => kind === 'beam' && ink.color === '#ffffff'));
  // No hit lays a ring or a disc on the ground: those are an area's edge.
  for (const draws of [fire, poison, ice, lightning])
    assert.ok(!draws.some(({ kind }) => kind === 'ring' || kind === 'disc'));

  for (const visual of ['physical', 'magic', 'fire', 'ice', 'lightning', 'poison']) {
    const still = hits([hit({ visual })], { tick: 2, reducedMotion: true });
    assert.ok(still.some(isCore(visual)), visual);
    assert.ok(!still.some(({ kind }) => kind === 'shape' || kind === 'beam'), visual);
  }
});

test('a burst is over within a short element, and none shows for heals, bosses, results or hidden targets', () => {
  // A basic attack's light hit.
  const end = hitBurstTicks(hitBursts.physical, 0.8 * 0.9);
  assert.ok(end <= 10);
  assert.ok(hits([hit()], { tick: 1 + Math.floor(end) - 1 }).length > 0);
  assert.deepEqual(hits([hit()], { tick: 1 + Math.ceil(end) }), []);
  assert.deepEqual(hits([hit({ amount: 12, visual: 'heal' })]), []);
  assert.deepEqual(hits([hit({ from: null })]), []);
  const { combatants } = new RaidMatch();
  const ended = hitDraws({
    view: { combatants, tick: 1, healthChanges: [hit()], result: { winner: 0 } },
    subtick: 0,
    positions: combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
  });
  assert.deepEqual(ended, []);
  combatants[2].heroView.concealedUntil = 10;
  const concealed = hitDraws({
    view: { combatants, tick: 1, healthChanges: [hit()], result: null },
    subtick: 0,
    positions: combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    viewerTeam: combatants[0].team,
  });
  assert.deepEqual(concealed, []);
});
