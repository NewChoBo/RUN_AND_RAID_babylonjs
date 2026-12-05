import assert from 'node:assert/strict';
import test from 'node:test';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { monsterKinds } from '#game/monsters/monster-kinds.ts';
import { steerMonster } from '#game/monsters/monster-steering.ts';
import { SURVIVAL_MOVE_SPEED } from '#game/survivors/field-movement.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { createFlowField } from '#game/terrain/flow-field.ts';
import { flatTerrain } from '#game/terrain/terrain.ts';

await loadHeroes(['hammer', 'rend']);
const map = buildTerrain(provingGround);
const field = createFlowField(map);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

function walk(field, start, goal, radius = 0) {
  field.retarget(goal);
  let point = start;
  const path = [point];
  while (Math.hypot(point.x - goal.x, point.z - goal.z) > 0.15 && path.length < 600) {
    const dir = field.directionAt(point.x, point.z);
    assert.ok(dir);
    point = map.move(point, dir.dx * 0.15, dir.dz * 0.15, map.groundAt(point.x, point.z), radius);
    path.push(point);
  }
  assert.ok(path.length < 600, JSON.stringify(point));
  return path;
}

test('open ground points straight at the exact goal and only rebuilds between cells', () => {
  const open = createFlowField(flatTerrain(60), { cell: 1 });
  assert.equal(open.retarget({ x: 4.1, z: 3.2 }), true);
  assert.equal(open.retarget({ x: 4.2, z: 3.2 }), false);
  const dir = open.directionAt(0.2, 0.2);
  assert.equal(dir.dx, 4 / 5);
  assert.equal(dir.dz, 3 / 5);
  assert.ok(Math.abs(open.distanceAt(0.2, 0.2) - (3 * Math.SQRT2 + 1)) < 1e-10);
  assert.equal(open.retarget({ x: 5.2, z: 3.2 }), true);
});

test('the path rounds the end of the wall and repeats with the same input', () => {
  const start = { x: 0, z: 16 },
    goal = { x: 0, z: 26 };
  const path = walk(field, start, goal);
  assert.ok(path.some((p) => Math.abs(p.x) > 4 && Math.abs(p.z - 21) < 0.5));
  assert.deepEqual(path, walk(createFlowField(map), start, goal));
});

test('a lone ledge is unreachable from below and the middle platform is reached by ramp', () => {
  field.retarget({ x: -18, z: 8 });
  assert.equal(field.directionAt(-18, 3), null);
  assert.equal(field.distanceAt(-18, 3), Infinity);
  const path = walk(createFlowField(map, { radius: 0.5 }), { x: -1, z: 9 }, { x: -6, z: 8 }, 0.5);
  assert.ok(path.some((p) => Math.abs(p.x + 6) < 1.5 && Math.abs(p.z) < 1));
});

test('a taller step allows the same ledge to be climbed', () => {
  const highStep = createFlowField(map, { step: 1.6 });
  highStep.retarget({ x: -18, z: 8 });
  assert.equal(highStep.distanceAt(-18, 2), 6);
});

test('slime practice uses its terrain field to approach the player', () => {
  const game = new HeroPractice('hammer', 'slime', 3, map);
  const enemy = game.match.runners[1];
  Object.assign(game.runner, { x: 0, z: 25 });
  Object.assign(enemy, { x: 0, z: 17 });
  for (let tick = 0; tick < 240 && Math.hypot(enemy.x, enemy.z - 25) > 1.65; tick++)
    game.step(idle);
  assert.ok(Math.hypot(enemy.x, enemy.z - 25) <= 1.65);
});

test('a directed drop leads off a ledge within the limit', () => {
  const goal = { x: -18, z: 2 };
  field.retarget(goal);
  assert.equal(field.distanceAt(-18, 8), 6);
  const limited = createFlowField(map, { drop: 1.5 });
  limited.retarget(goal);
  assert.equal(limited.distanceAt(-18, 8), Infinity);
});

test('two closed sides cannot be crossed at their shared corner', () => {
  const corner = buildTerrain({
    ...provingGround,
    sizeX: 2,
    sizeZ: 2,
    shapes: [
      { kind: 'wall', x: 0.5, z: -0.5, halfX: 0.4, halfZ: 0.4, top: 2 },
      { kind: 'wall', x: -0.5, z: 0.5, halfX: 0.4, halfZ: 0.4, top: 2 },
    ],
  });
  const nav = createFlowField(corner, { cell: 1 });
  nav.retarget({ x: 0.5, z: 0.5 });
  assert.equal(nav.distanceAt(-0.5, -0.5), Infinity);
});

test('a run monster reaches the player across the wall while direct steering stops at its face', () => {
  function chase(guided) {
    const game = new HeroPractice('hammer', 'run', 3, map);
    const { match, run } = game;
    const active = () => match.runners.filter((r) => r.slot && !r.respawn && run.enemyKind(r.slot));
    for (let tick = 0; tick < 180 && !active().length; tick++) game.step(idle);
    const [enemy, ...others] = active();
    assert.ok(enemy);
    for (const other of others) match.dismiss(other.slot);
    const kind = monsterKinds[run.enemyKind(enemy.slot)];
    match.relocate(0, { x: 0, z: 25 });
    match.relocate(enemy.slot, { x: 0, z: 17 });
    let rounded = false;
    for (let tick = 0; tick < 240; tick++) {
      if (guided) game.step(idle);
      else {
        steerMonster(match, enemy.slot, 0, SURVIVAL_MOVE_SPEED, kind);
        match.step(-1);
      }
      if (Math.abs(enemy.x) > 4 && Math.abs(enemy.z - 21) < 0.6) rounded = true;
      if (Math.hypot(enemy.x, enemy.z - 25) <= kind.reach) return { reached: true, rounded };
    }
    return { reached: false, rounded, x: enemy.x, z: enemy.z };
  }
  const blocked = chase(false);
  assert.ok(
    !blocked.reached && Math.abs(blocked.x) < 1e-8 && Math.abs(blocked.z - 20) < 1e-6,
    JSON.stringify(blocked),
  );
  assert.deepEqual(chase(true), { reached: true, rounded: true });
});
