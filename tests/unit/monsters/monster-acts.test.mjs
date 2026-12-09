import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { MonsterActs } from '#game/monsters/monster-acts.ts';
import { isMonsterKind, monsterBite, monsterKinds } from '#game/monsters/monster-kinds.ts';
import { steerMonster } from '#game/monsters/monster-steering.ts';
import { monsterModels } from '#content/monsters/monster-models.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { SURVIVAL_MOVE_SPEED } from '#game/survivors/field-movement.ts';

await loadHeroes(['hammer', 'rend']);
const ticksOf = (seconds) => Math.round(seconds * 30);

/**
 * A field with the player at the origin and one monster of `id` at `at`, stepped by its own
 * `MonsterActs` the way a mode steps it: the act first, ordinary steering when the act lets go.
 */
function field(id, at, others = []) {
  const game = new HeroPractice('hammer', 'run', 7);
  const { match, run } = game;
  const kind = monsterKinds[id];
  const free = match.combatants.filter((body) => body.slot);
  const take = (wanted) => {
    const index = free.findIndex((body) => run.reserveKind(body.slot) === wanted);
    return free.splice(index, 1)[0];
  };
  const place = (body, point) => {
    match.summon(body.slot);
    match.step(-1);
    match.relocate(body.slot, point);
    return body;
  };
  match.relocate(0, { x: 0, z: -40 });
  const monster = place(take(id), at);
  const pack = [monster, ...others.map(([other, point]) => place(take(other), point))];
  match.relocate(0, { x: 0, z: 0 });
  const player = match.combatants[0];
  const acts = new MonsterActs(match, SURVIVAL_MOVE_SPEED);
  const targets = { prey: 0, foes: [0], pack: pack.map((body) => body.slot) };
  /** One tick: the player walks `move`, the monster acts or steers. */
  const step = (move = { x: 0, z: 0 }, options = targets) => {
    acts.advance();
    if (!monster.respawn && !acts.step(monster.slot, kind, options))
      steerMonster(match, monster.slot, 0, SURVIVAL_MOVE_SPEED, kind);
    const strength = Math.hypot(move.x, move.z);
    match.applyMovement(0, {
      side: strength,
      brake: 0,
      yaw: strength ? Math.atan2(move.x, move.z) : player.yaw,
      steeringStrength: strength,
    });
    match.step(-1);
  };
  const hits = () =>
    match.healthChanges.filter((change) => change.target === 0 && change.amount < 0);
  return { game, match, monster, pack, player, acts, kind, step, hits, targets };
}

test('every kind has a look, and only kinds without an act bite', () => {
  for (const [id, kind] of Object.entries(monsterKinds)) {
    assert.ok(monsterModels[id], `${id} has a model`);
    assert.equal(!!monsterBite(kind), !kind.act, id);
    if (kind.split) assert.ok(isMonsterKind(kind.split.into), `${id} splits into a kind`);
  }
  // The new kinds reuse the three models and differ by size and tint.
  const urls = new Set(Object.values(monsterModels).map((look) => look.url));
  assert.equal(urls.size, 3);
  for (const id of ['charger', 'exploder', 'splitter', 'splitling', 'brute', 'mortar', 'healer'])
    assert.match(monsterModels[id].tint, /^#[0-9a-f]{6}$/);
});

test('a charger warns along a lane, runs it straight and rests after', () => {
  const { monster, player, acts, kind, step, hits } = field('charger', { x: 0, z: 6 });
  const act = kind.act;
  step();
  const [lane] = acts.warnings;
  assert.equal(lane.shape, 'line');
  assert.deepEqual(lane.from, { x: 0, z: 6 });
  assert.ok(Math.abs(lane.to.x) < 1e-9 && Math.abs(lane.to.z - (6 - act.distance)) < 1e-9);
  assert.equal(lane.strikeTick - lane.warnedTick, ticksOf(act.windupSeconds));
  // It stands still for the whole warning, and the player is not hurt yet.
  for (let tick = 1; tick < ticksOf(act.windupSeconds); tick++) step();
  assert.deepEqual([monster.x, monster.z], [0, 6]);
  assert.equal(hits().length, 0);
  // The run: straight down the lane, through the player, who is struck once.
  const run = ticksOf(act.distance / act.speed);
  for (let tick = 0; tick <= run + 1; tick++) step();
  assert.ok(Math.abs(monster.x) < 1e-6, 'it keeps to the lane');
  assert.ok(Math.abs(monster.z - (6 - act.distance)) < 0.6, `ran to ${monster.z}`);
  assert.equal(hits().length, 1);
  assert.equal(hits()[0].amount, -kind.damage);
  assert.equal(hits()[0].from, null);
  // Spent, it stands where it stopped until it has rested.
  const rested = { x: monster.x, z: monster.z };
  for (let tick = 0; tick < ticksOf(act.recoverSeconds) - 3; tick++) step();
  assert.deepEqual({ x: monster.x, z: monster.z }, rested);
  assert.equal(player.respawn, 0);
});

test('stepping out of the lane dodges a charge, and the same input replays the same', () => {
  const play = () => {
    const { monster, player, kind, step, hits } = field('charger', { x: 0, z: 6 });
    const frames = [];
    for (let tick = 0; tick < ticksOf(kind.act.windupSeconds + 1.5); tick++) {
      step({ x: 1, z: 0 });
      frames.push([monster.x, monster.z, player.x, player.hp]);
    }
    assert.equal(hits().length, 0);
    return frames;
  };
  assert.deepEqual(play(), play());
});

test('a stun breaks a charge before it runs and takes its lane away', () => {
  const { match, monster, acts, kind, step, hits } = field('charger', { x: 0, z: 6 });
  step();
  assert.equal(acts.warnings.length, 1);
  // The field's own blow with a stun, as lightning lands it.
  match.strikeFromArena(monster.slot, 1, 1);
  step();
  step();
  assert.equal(acts.warnings.length, 0);
  for (let tick = 0; tick < ticksOf(kind.act.windupSeconds); tick++) step({ x: 1, z: 0 });
  assert.equal(hits().length, 0);
  assert.ok(Math.abs(monster.z - 6) < 1.5, 'it did not run');
});

test('an exploder stops beside its prey, warns with a ring and falls with its own burst', () => {
  const { monster, acts, kind, step, hits } = field('exploder', { x: 0, z: 4 });
  const act = kind.act;
  let guard = 0;
  while (!acts.warnings.length && guard++ < 90) step();
  const [ring] = acts.warnings;
  assert.equal(ring.shape, 'ring');
  assert.equal(ring.radius, act.radius);
  assert.ok(Math.hypot(monster.x, monster.z) <= act.triggerRange + 1e-9);
  assert.equal(ring.strikeTick - ring.warnedTick, ticksOf(act.fuseSeconds));
  const stood = [monster.x, monster.z];
  for (let tick = 1; tick < ticksOf(act.fuseSeconds); tick++) step();
  assert.deepEqual([monster.x, monster.z], stood, 'it stands while its fuse burns');
  assert.equal(hits().length, 0);
  step();
  step();
  assert.equal(hits().length, 1);
  assert.equal(hits()[0].amount, -kind.damage);
  assert.ok(monster.respawn, 'it fell');
  assert.ok(acts.spent(monster.slot));
});

test('walking out of the ring escapes the burst, and felling it first prevents it', () => {
  const away = field('exploder', { x: 0, z: 1.5 });
  away.step();
  assert.equal(away.acts.warnings.length, 1);
  for (let tick = 0; tick < ticksOf(away.kind.act.fuseSeconds) + 2; tick++)
    away.step({ x: 0, z: -1 });
  assert.ok(away.monster.respawn);
  assert.equal(away.hits().length, 0);

  const felled = field('exploder', { x: 0, z: 1.5 });
  felled.step();
  felled.match.strikeFromArena(felled.monster.slot, 999);
  felled.step();
  felled.acts.forget(felled.monster.slot);
  for (let tick = 0; tick < ticksOf(felled.kind.act.fuseSeconds) + 2; tick++) felled.step();
  assert.equal(felled.hits().length, 0);
  assert.ok(!felled.acts.spent(felled.monster.slot));
  assert.equal(
    felled.acts.warnings.filter((warning) => warning.strikeTick > felled.match.tick).length,
    0,
  );
});

test('a burst also hurts the monsters around it', () => {
  const { pack, acts, kind, step } = field('exploder', { x: 0, z: 1.5 }, [
    ['mushroom', { x: 1.2, z: 2 }],
  ]);
  const [, mushroom] = pack;
  for (let tick = 0; tick < ticksOf(kind.act.fuseSeconds) + 3; tick++) step();
  assert.equal(acts.warnings.length, 1);
  assert.equal(mushroom.hp, monsterKinds.mushroom.hp - kind.damage);
});

test('a mortar keeps its distance and lobs a shell at where its prey stood', () => {
  const { monster, player, acts, kind, step, hits } = field('mortar', { x: 0, z: 10 });
  const act = kind.act;
  step();
  const [mark] = acts.warnings;
  assert.equal(mark.act, 'lob');
  assert.deepEqual([mark.x, mark.z], [0, 0]);
  assert.equal(mark.radius, act.radius);
  assert.equal(mark.launchTick - mark.warnedTick, ticksOf(act.windupSeconds));
  assert.equal(mark.strikeTick - mark.launchTick, ticksOf(act.flightSeconds));
  // It does not close in: the shell is all it does.
  for (let tick = 1; tick <= ticksOf(act.windupSeconds + act.flightSeconds) + 1; tick++) step();
  assert.ok(Math.hypot(monster.x, monster.z) > kind.reach * 0.45);
  assert.equal(hits().length, 1);
  assert.equal(hits()[0].amount, -kind.damage);
  assert.equal(player.respawn, 0);
});

test('leaving the mark dodges the shell; a shell already thrown lands without its thrower', () => {
  const dodge = field('mortar', { x: 0, z: 10 });
  for (let tick = 0; tick < ticksOf(2.2); tick++) dodge.step({ x: 1, z: 0 });
  assert.ok(dodge.match.tick > dodge.acts.warnings[0].strikeTick);
  assert.equal(dodge.hits().length, 0);

  // Felled while it still aims, it throws nothing.
  const stopped = field('mortar', { x: 0, z: 10 });
  stopped.step();
  stopped.match.strikeFromArena(stopped.monster.slot, 999);
  stopped.step();
  stopped.acts.forget(stopped.monster.slot);
  assert.equal(stopped.acts.warnings.length, 0);
  for (let tick = 0; tick < ticksOf(2.2); tick++) stopped.step();
  assert.equal(stopped.hits().length, 0);

  // Felled after the shell left, the shell still comes down.
  const thrown = field('mortar', { x: 0, z: 10 });
  for (let tick = 0; tick <= ticksOf(thrown.kind.act.windupSeconds) + 1; tick++) thrown.step();
  thrown.match.strikeFromArena(thrown.monster.slot, 999);
  thrown.step();
  thrown.acts.forget(thrown.monster.slot);
  assert.equal(thrown.acts.warnings.length, 1);
  for (let tick = 0; tick < ticksOf(thrown.kind.act.flightSeconds) + 2; tick++) thrown.step();
  assert.equal(thrown.hits().length, 1);
});

test('a healer chants and mends the hurt monsters around it, never itself', () => {
  const { match, monster, pack, acts, kind, step } = field('healer', { x: 0, z: 9 }, [
    ['mushroom', { x: 1.5, z: 9 }],
    ['mushroom', { x: 0, z: 9 + 20 }],
  ]);
  const act = kind.act;
  const [, near, far] = pack;
  step();
  assert.equal(acts.warnings.length, 0, 'nobody is hurt: nothing to mend');
  const missingHp = act.amount + 1;
  for (const body of [monster, near, far]) match.strikeFromArena(body.slot, missingHp);
  step();
  step();
  const [chant] = acts.warnings;
  assert.equal(chant.act, 'mend');
  assert.equal(chant.radius, act.radius);
  for (let tick = 0; tick <= ticksOf(act.windupSeconds) + 1; tick++) step();
  assert.equal(near.hp, monsterKinds.mushroom.hp - missingHp + act.amount);
  assert.equal(far.hp, monsterKinds.mushroom.hp - missingHp, 'out of its reach');
  assert.equal(monster.hp, kind.hp - missingHp, 'it does not mend itself');
  assert.deepEqual(
    acts.mended.map(({ slot }) => slot),
    [near.slot],
  );
  assert.equal(match.healthChanges.filter((change) => change.target === 0).length, 0);
});

test('a round that hits harder makes acts hit harder too', () => {
  const { kind, step, hits, targets } = field('exploder', { x: 0, z: 1.5 });
  for (let tick = 0; tick < ticksOf(kind.act.fuseSeconds) + 3; tick++)
    step(undefined, { ...targets, damagePercent: 50 });
  assert.equal(hits()[0].amount, -Math.round(kind.damage * 1.5));
});

test('a health bar hangs clear of the top of each kind’s model', () => {
  // The models' heights at scale 1: the mushroom's cap rises well above its body.
  const tall = { 'green-blob': 1.84, armabee: 3.08, mushnub: 3.24 };
  for (const [id, look] of Object.entries(monsterModels)) {
    const model = look.url.split('/').at(-1).replace('.glb', '');
    assert.ok(look.headHeight >= tall[model] * look.scale, `${id}: ${look.headHeight}`);
  }
});
