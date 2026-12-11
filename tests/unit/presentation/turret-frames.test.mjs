import assert from 'node:assert/strict';
import test from 'node:test';
import { heroTurrets } from '#content/combat/hero-fx/catalog.ts';
import {
  createTurretFrames,
  turretModelId,
  turretModelSpecs,
} from '#presentation/combat/effects/deployed/turrets.ts';

const style = heroTurrets('hof').style;
const [, iceMuzzle, currentMuzzle] = heroTurrets('hof').muzzles;
const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };
const close = (actual, expected, message) =>
  assert.ok(
    Math.hypot(actual.x - expected.x, actual.y - expected.y, actual.z - expected.z) < 1e-9,
    message ?? JSON.stringify({ actual, expected }),
  );
const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/** A view of Hof's workshop in slot 0 and a rival in slot 1. */
function workshop({ turrets = [], turretShots = [], blasts = [] } = {}) {
  return {
    tick: 0,
    combatants: [
      {
        slot: 0,
        team: 0,
        hero: 'hof',
        tickRate: 30,
        x: 0,
        z: 0,
        heroView: { characterState: { kind: 'hof', turrets, turretShots, blasts } },
      },
      { slot: 1, team: 1, hero: 'jade', tickRate: 30, x: -3, z: 8, heroView: {} },
    ],
  };
}

function frame(view, now, { model, reducedMotion = false } = {}) {
  view.tick = Math.floor(now);
  return {
    view,
    subtick: now - view.tick,
    positions: view.combatants.map(({ x, z }) => ({ x, z })),
    height: () => 0,
    camera,
    reducedMotion,
    outfits: [],
    model: model ?? (() => undefined),
  };
}

/** Where a gun at `at` fires from at `target`, by the content's height and reach. */
function muzzleAt([height, reach], at, target) {
  const base = { x: at.x, y: height, z: at.z };
  const d = { x: target.x - base.x, y: target.y - base.y, z: target.z - base.z };
  const length = Math.hypot(d.x, d.y, d.z);
  return {
    x: base.x + (d.x / length) * reach,
    y: base.y + (d.y / length) * reach,
    z: base.z + (d.z / length) * reach,
  };
}

const shardOf = (draws) => draws.find((draw) => draw.shape === 'octahedron');
const tracerOf = (draws) => draws.find((draw) => draw.ink.color === style.tracer.color);
const frostOf = (draws) => draws.filter((draw) => draw.ink.color === style.shard.dust);
const flashesOf = (draws) =>
  draws.filter((draw) => draw.shape === 'sphere' && style.flash.colors.includes(draw.ink.color));

test('Hof turret rounds keep their own clocks, leave one latched muzzle and no stale flash', () => {
  const from = { x: 1, z: -4 };
  const gun = { slot: 0, tick: 60, impactTick: 60, from, x: 1, z: 5, toY: 1 };
  const ice = { ...gun, slot: 1, impactTick: 69 };
  const view = workshop({ turretShots: [gun, ice] });
  const draw = createTurretFrames();
  let { draws } = draw(frame(view, 61));
  assert.ok(tracerOf(draws) && shardOf(draws));
  assert.equal(flashesOf(draws).length, 2);
  const origin = muzzleAt(iceMuzzle, from, { x: 1, y: 1, z: 5 });
  close(shardOf(draws).center, lerp(origin, { x: 1, y: 1, z: 5 }, 1 / 9));
  // The runner moves and rises: the shard follows its new target from the muzzle it left.
  ice.x = 3;
  ice.toY = 2.5;
  ({ draws } = draw(frame(view, 64.5)));
  close(shardOf(draws).center, lerp(origin, { x: 3, y: 2.5, z: 5 }, 0.5));
  assert.equal(frostOf(draws).length, 4);
  assert.equal(tracerOf(draws), undefined, 'the gun round is gone');
  assert.deepEqual(flashesOf(draws), []);
  ({ draws } = draw(frame(view, 69)));
  assert.equal(shardOf(draws), undefined);
  assert.deepEqual(frostOf(draws), []);
});

test('the current holds its live target, its running light leaves with motion or the target', () => {
  const turret = {
    id: 7,
    slot: 2,
    x: 2,
    z: 0,
    placed: 0,
    target: 1,
    vitals: { hp: 50, maxHp: 100, expiresAt: 600 },
  };
  const view = workshop({ turrets: [turret] });
  const draw = createTurretFrames();
  const target = { x: -3, y: 1, z: 8 };
  const from = muzzleAt(currentMuzzle, turret, target);
  const lights = (draws) => draws.filter((draw) => draw.ink?.color === style.current.light);
  const beams = (draws) => draws.filter((draw) => draw.kind === 'beam');
  let { draws } = draw(frame(view, 4));
  assert.equal(beams(draws).length, 2);
  for (const beam of beams(draws)) {
    close(beam.from, from);
    close(beam.to, target);
  }
  close(lights(draws)[0].center, lerp(from, target, 0.25));
  ({ draws } = draw(frame(view, 8, { reducedMotion: true })));
  assert.equal(beams(draws).length, 2);
  assert.deepEqual(lights(draws), []);
  turret.target = undefined;
  ({ draws } = draw(frame(view, 9)));
  assert.deepEqual(beams(draws), []);
  assert.deepEqual(lights(draws), []);
  // Its ring, health and time stay with it.
  assert.ok(draws.some((d) => d.kind === 'ring' && d.ink?.color === style.rings[2]));
  assert.ok(draws.some((d) => d.kind === 'bar' && d.hp === 50 && d.max === 100 && d.ally));
});

test('a loaded turret rises, recoils and idles, and its gun holds the last target it aimed at', () => {
  const turret = {
    id: 3,
    slot: 0,
    x: 2,
    z: 1,
    placed: 0,
    target: 1,
    vitals: { hp: 100, maxHp: 100, expiresAt: 600 },
  };
  const view = workshop({ turrets: [turret] });
  const url = heroTurrets('hof').models[0];
  const clips = [
    { name: 'spawn', seconds: 1 },
    { name: 'attack', seconds: 0.5 },
    { name: 'run', seconds: 2 },
  ];
  const model = (id) => (id === turretModelId(url) ? { clips } : undefined);
  const draw = createTurretFrames();
  const nodeOf = (now) => draw(frame(view, now, { model })).nodes[0];
  const node = nodeOf(15);
  assert.equal(node.model, turretModelId(url));
  assert.deepEqual(node.position, { x: 2, y: 0, z: 1 });
  assert.equal(node.pose[0].clip, 'spawn');
  assert.deepEqual(node.aims, [{ part: 'gun', target: { x: -3, y: 1, z: 8 } }]);
  turret.shot = { tick: 40 };
  assert.equal(nodeOf(45).pose[0].clip, 'attack');
  assert.equal(nodeOf(60).pose[0].clip, 'run');
  assert.equal(nodeOf(60).pose[0].loop, true);
  turret.target = undefined;
  view.combatants[1].x = 6;
  assert.deepEqual(nodeOf(61).aims, [{ part: 'gun', target: { x: -3, y: 1, z: 8 } }]);
  // Without a model it shows only its ring and meters.
  assert.deepEqual(draw(frame(view, 62)).nodes, []);
});

test('each player who can set a turret down gets an instance of its model', () => {
  const specs = turretModelSpecs([{ hero: 'hof' }, { hero: 'hof' }, { hero: 'jade' }]);
  assert.equal(specs.length, 3);
  for (const spec of specs) {
    assert.equal(spec.instances, 2);
    assert.equal(spec.keepOrigin, true);
    assert.deepEqual(spec.aims, { gun: style.gun });
  }
  assert.deepEqual(turretModelSpecs([{ hero: 'jade' }]), []);
});
