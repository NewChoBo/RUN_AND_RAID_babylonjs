import assert from 'node:assert/strict';
import test from 'node:test';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { monsterKinds } from '#game/monsters/monster-kinds.ts';
import { steerMonster } from '#game/monsters/monster-steering.ts';
import { FIELD_MOVE_SPEED } from '#game/session/field-movement.ts';
import { HeroPractice } from '#game/session/hero-practice.ts';
import { survivalRunField } from '#game/survivors/survival-practice.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { SurvivalRun } from '#game/survivors/run/survival-run.ts';
import { SeededRandom } from '#game/session/random.ts';
import { placementNear } from '#game/terrain/placement.ts';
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
  const enemy = game.match.combatants[1];
  Object.assign(game.combatant, { x: 0, z: 25 });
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
    const game = survivalRunField('hammer', 3, map);
    const { match, run } = game;
    const active = () =>
      match.combatants.filter((r) => r.slot && !r.respawn && run.enemyKind(r.slot));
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
        steerMonster(match, enemy.slot, 0, FIELD_MOVE_SPEED, kind);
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

test('blocked targets lead to the nearest safe centre at a wall, pit or outer edge', () => {
  const nav = createFlowField(map, { radius: 0.5 });
  for (const [start, goal] of [
    [
      { x: 0, z: 15 },
      { x: 0, z: 20 },
    ],
    [
      { x: 15, z: 12 },
      { x: 21, z: 12 },
    ],
    [
      { x: 24, z: 25 },
      { x: 30, z: 25 },
    ],
  ]) {
    nav.retarget(goal);
    let point = start;
    for (let i = 0; i < 240; i++) {
      const dir = nav.directionAt(point.x, point.z);
      assert.ok(dir);
      if (nav.distanceAt(point.x, point.z) === 0) break;
      point = map.move(point, dir.dx * 0.1, dir.dz * 0.1, map.groundAt(point.x, point.z), 0.5);
    }
    assert.equal(nav.distanceAt(point.x, point.z), 0);
    assert.notEqual(map.hazardAt(point.x, point.z), 'pit');
    assert.ok(Math.hypot(point.x - goal.x, point.z - goal.z) < 2.8);
  }
  const solid = buildTerrain({
    ...provingGround,
    sizeX: 2,
    sizeZ: 2,
    shapes: [{ kind: 'wall', x: 0, z: 0, halfX: 1, halfZ: 1, top: 2 }],
  });
  const empty = createFlowField(solid);
  empty.retarget({ x: 0, z: 0 });
  assert.equal(empty.directionAt(0, 0), null);
});

for (const [id, playerZ, enemyZ] of [
  ['spitter', 18, 24],
  ['spitter', 22.5, 18],
  ['spitter', 22.5, 19.5],
  ['kingSlime', 22.1, 19.9],
]) {
  test(`${id} reaches an attack position from z=${enemyZ} behind the wall`, () => {
    const { match, run } = survivalRunField('hammer', 3, map);
    const enemy = match.combatants.find((r) => run.reserveKind(r.slot) === id);
    match.summon(enemy.slot);
    match.step(-1);
    match.relocate(0, { x: 0, z: playerZ });
    match.relocate(enemy.slot, { x: 0, z: enemyZ });
    assert.equal(match.canSeeTarget(enemy.slot, 0), false);
    const nav = createFlowField(map, { radius: 0.5 });
    nav.retarget(match.combatants[0]);
    for (let tick = 0; tick < 300; tick++) {
      steerMonster(match, enemy.slot, 0, FIELD_MOVE_SPEED, monsterKinds[id], [], nav);
      match.step(-1);
      if (
        match.canSeeTarget(enemy.slot, 0) &&
        Math.hypot(enemy.x, enemy.z - playerZ) <= monsterKinds[id].reach
      )
        return;
    }
    assert.fail(JSON.stringify({ x: enemy.x, z: enemy.z }));
  });
}

test('a melee monster follows the field at full speed when its prey is on a higher floor', () => {
  const { match } = new HeroPractice('hammer', 'slime', 3, map);
  const [player, enemy] = match.combatants;
  Object.assign(player, { x: -8.75, z: 6, floor: 2.6 });
  Object.assign(enemy, { x: -9.75, z: 6, floor: 0 });
  const nav = createFlowField(map, { radius: 0.5 });
  nav.retarget(player);
  // An unobstructed sight line alone does not put the prey within vertical reach.
  match.canSeeTarget = () => true;
  steerMonster(match, 1, 0, FIELD_MOVE_SPEED, monsterKinds.slime, [], nav);
  assert.equal(enemy.steeringStrength, monsterKinds.slime.speed / FIELD_MOVE_SPEED);
});

test('even an off-centre pit thinner than a cell blocks the edge while walking can enter it', () => {
  for (const x of [0, 0.137]) {
    const pit = buildTerrain({
      ...provingGround,
      sizeX: 4,
      sizeZ: 4,
      shapes: [{ kind: 'hazard', effect: 'pit', x, z: 0, halfX: x ? 0.001 : 0.1, halfZ: 2 }],
    });
    const nav = createFlowField(pit, { cell: 1 });
    nav.retarget({ x: 1.5, z: 0.5 });
    assert.equal(nav.distanceAt(-1.5, 0.5), Infinity);
    assert.equal(nav.directionAt(-0.5, 0.5), null);
    assert.equal(pit.hazardAt(pit.move({ x: -0.5, z: 0.5 }, x + 0.5, 0, 0).x, 0.5), 'pit');
  }
});

test('terrain runs place every summon and straggler inside the arena with body clearance', () => {
  for (const [ground, player] of [
    [
      buildTerrain({
        ...provingGround,
        sizeX: 12,
        sizeZ: 12,
        shapes: [
          { kind: 'wall', x: 5, z: 0, halfX: 1, halfZ: 4, top: 3 },
          { kind: 'hazard', effect: 'pit', x: 0, z: 5, halfX: 3, halfZ: 1 },
        ],
      }),
      { x: 0, z: 0 },
    ],
    [map, { x: 25, z: 25 }],
  ]) {
    const game = survivalRunField('hammer', 3, ground);
    game.match.relocate(0, player);
    for (let i = 0; i < 150; i++) game.step(idle);
    const alive = game.match.combatants.filter((r) => game.run.enemyKind(r.slot) && !r.respawn);
    assert.ok(alive.length);
    const valid = (p) => {
      for (let i = 0; i < 16; i++) {
        const x = p.x + 0.5 * Math.cos((i * Math.PI) / 8),
          z = p.z + 0.5 * Math.sin((i * Math.PI) / 8);
        assert.ok(ground.standable(x, z, Infinity));
        assert.notEqual(ground.hazardAt(x, z), 'pit');
      }
    };
    for (const enemy of alive) {
      valid(game.run.spawnPoint(enemy.slot));
      game.match.relocate(enemy.slot, { x: player.x + 40, z: player.z });
    }
    game.run.beforeStep();
    for (const enemy of alive) valid(enemy);
  }
});

test('the proving ground bakes within budget and reuses only its read-only connectivity', (t) => {
  const source = buildTerrain(provingGround);
  let moves = 0;
  const counted = {
    ...source,
    move(...args) {
      moves++;
      return source.move(...args);
    },
  };
  const start = performance.now();
  const first = createFlowField(counted, { radius: 0.5 });
  t.diagnostic(`60m bake: ${(performance.now() - start).toFixed(1)} ms elapsed, ${moves} moves`);
  // The budget is the work done, not process CPU time: process time also counts the JIT and GC
  // threads and swings with machine load. The bake makes 3,272 terrain moves today.
  const calls = moves;
  assert.ok(calls > 0 && calls <= 3500);
  const second = createFlowField(counted, { radius: 0.5 });
  assert.equal(moves, calls);
  first.retarget({ x: 0, z: 0 });
  second.retarget({ x: 6, z: 0 });
  assert.equal(first.distanceAt(0, 0), 0);
  assert.equal(second.distanceAt(0, 0), 6);
  createFlowField(counted, { radius: 0.25 });
  assert.ok(moves > calls);
});

test('terrain placement respects the effective hazard when mire partly covers a pit', () => {
  const ground = buildTerrain({
    ...provingGround,
    sizeX: 4,
    sizeZ: 4,
    shapes: [
      { kind: 'hazard', effect: 'pit', x: 0, z: 0, halfX: 2, halfZ: 2 },
      { kind: 'hazard', effect: 'mire', x: 0, z: 0, halfX: 0.6, halfZ: 1 },
    ],
  });
  const pick = placementNear(ground, 0.5);
  assert.deepEqual(pick({ x: 0, z: 0 }, new SeededRandom(3)), { x: 0, z: 0 });
  const nearEdge = pick({ x: 0.51, z: 0 }, new SeededRandom(3));
  assert.ok(nearEdge && Math.abs(nearEdge.x) + 0.5 <= 0.6);
});

test('lightning uses terrain placement and skips a strike when the arena has no room', () => {
  const hazard = survivalStageOne.rounds.find((round) => round.kind === 'hazard');
  for (const halfX of [1, 6]) {
    const ground = buildTerrain({
      ...provingGround,
      sizeX: 12,
      sizeZ: 12,
      shapes: [{ kind: 'hazard', effect: 'pit', x: 0, z: 0, halfX, halfZ: 6 }],
    });
    const { match } = survivalRunField('hammer', 3, ground);
    const run = new SurvivalRun(
      match,
      0,
      { ...survivalStageOne, rounds: [hazard], introSeconds: 1 },
      [],
      3,
      [],
      undefined,
      placementNear(ground, 0.5),
    );
    for (let i = 0; i <= match.tickRate; i++) {
      run.beforeStep();
      match.step(-1);
    }
    assert.equal(run.strikes.length, halfX === 6 ? 0 : hazard.lightning.count);
    for (const strike of run.strikes) {
      assert.ok(Math.abs(strike.x) > 1.5);
      assert.ok(Math.abs(strike.x) <= 5.5 && Math.abs(strike.z) <= 5.5);
    }
  }
});
