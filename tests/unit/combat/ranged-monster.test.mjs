import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { monsterKinds } from '#game/monsters/monster-kinds.ts';
import { steerMonster } from '#game/monsters/monster-steering.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { SURVIVAL_MOVE_SPEED } from '#game/survivors/field-movement.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';

await loadHeroes(['hammer', 'rend']);
const kind = monsterKinds.spitter;
const idle = { move: { x: 0, z: 0 }, auto: false, shoot: false, jump: false };
const sidestep = { ...idle, move: { x: 1, z: 0 } };

// Bring one reserved shooter out before the first wave, with the player due south.
function field(map) {
  const game = new HeroPractice('hammer', 'run', 11, map);
  const { match, run } = game;
  const enemy = match.combatants.find((r) => run.reserveKind(r.slot) === 'spitter');
  match.relocate(0, { x: 0, z: -10 });
  match.summon(enemy.slot);
  game.step(idle);
  match.relocate(enemy.slot, { x: 0, z: 6 });
  match.relocate(0, { x: 0, z: 0 });
  return { game, enemy };
}

function stepUntilShot(game, input = idle) {
  for (let i = 0; i < game.tickRate && !game.match.basicProjectiles.length; i++) game.step(input);
  assert.equal(game.match.basicProjectiles.length, 1);
  return game.match.basicProjectiles[0];
}

test('a spitter approaches, stands at firing distance and retreats when crowded by its prey', () => {
  const { game, enemy } = field();
  for (const [gap, sign] of [
    [10, -1],
    [5, 0],
    [2, 1],
  ]) {
    game.match.relocate(enemy.slot, { x: 0, z: gap });
    steerMonster(game.match, enemy.slot, 0, SURVIVAL_MOVE_SPEED, kind);
    const next = game.match.positionAfter(enemy, 1);
    assert.equal(Math.sign(next.z - gap), sign);
  }
});

test('a spore aims at release, flies straight and deals basic damage on contact', () => {
  const { game, enemy } = field();
  game.step(idle);
  assert.ok(game.match.actions.some((a) => a.slot === enemy.slot && a.releaseTick > game.tick));
  game.match.relocate(0, { x: 0, z: 3.5 });
  for (let i = 0; i < 6; i++) {
    steerMonster(game.match, enemy.slot, 0, SURVIVAL_MOVE_SPEED, kind);
    game.step(sidestep);
    assert.equal(enemy.z, 6);
    assert.equal(enemy.x, 0);
  }
  const shot = stepUntilShot(game);
  const yaw = Math.atan2(game.combatant.x - enemy.x, game.combatant.z - enemy.z);
  assert.ok(Math.abs(shot.dx - Math.sin(yaw)) < 1e-10);
  const initial = game.combatant.hp;
  for (let i = 0; i < game.tickRate * 2 && game.match.basicProjectiles.length; i++) game.step(idle);
  const hit = game.match.healthChanges.find((h) => h.from === enemy.slot && h.target === 0);
  assert.equal(hit.skill, 'basic');
  assert.equal(hit.beforeDefense, kind.damage);
  assert.ok(initial > game.combatant.hp);
  assert.equal(initial - game.combatant.hp, hit.afterDefense);
});

test('stepping sideways after release dodges the spore and replays identically', () => {
  const replay = () => {
    const { game } = field();
    stepUntilShot(game);
    const hp = game.combatant.hp;
    const frames = [];
    for (let i = 0; i < 50; i++) {
      game.step(sidestep);
      frames.push([
        game.combatant.x,
        game.combatant.hp,
        ...game.match.basicProjectiles.map((p) => [p.x, p.z]),
      ]);
    }
    assert.equal(game.match.basicProjectiles.length, 0);
    assert.equal(game.combatant.hp, hp);
    return frames;
  };
  assert.deepEqual(replay(), replay());
});

function wall(top) {
  return buildTerrain({
    id: 'lane',
    sizeX: 30,
    sizeZ: 30,
    cell: 0.5,
    base: 0,
    spawn: { x: 0, z: 0 },
    shapes: [{ kind: 'wall', x: 0, z: 3, halfX: 2, halfZ: 0.5, top }],
  });
}

test('a high wall hides prey and prevents a windup', () => {
  const { game, enemy } = field(wall(3));
  for (let i = 0; i < 60; i++) {
    game.step(idle);
    assert.equal(game.match.basicProjectiles.length, 0);
    assert.ok(!game.match.actions.some((a) => a.slot === enemy.slot));
  }
});

test('a wall below the sight line stops the spore in flight', () => {
  const { game } = field(wall(1.05));
  stepUntilShot(game);
  const initial = game.combatant.hp;
  for (let i = 0; i < game.tickRate; i++) game.step(idle);
  assert.equal(game.match.basicProjectiles.length, 0);
  assert.equal(game.combatant.hp, initial);
});
