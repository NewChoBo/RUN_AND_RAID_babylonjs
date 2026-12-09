import assert from 'node:assert/strict';
import test from 'node:test';
import { experienceToLevel, gainExperience } from '#game/progression/experience.ts';
import { SeededRandom } from '#game/session/random.ts';
import { waveSpawns } from '#game/waves/wave-director.ts';
import { monsterKinds } from '#game/monsters/monster-kinds.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';

await loadHeroes(['hammer', 'longshot', 'rend']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
const ticksOf = (seconds) => Math.round(seconds * 30);

test('experience follows the genre curve and levels up as often as it allows', () => {
  assert.equal(experienceToLevel(1), 5);
  assert.equal(experienceToLevel(2), 15);
  assert.equal(experienceToLevel(19), 185);
  assert.equal(experienceToLevel(20), 795);
  assert.equal(experienceToLevel(21), 208);
  assert.equal(experienceToLevel(1, 0.6), 3);
  const state = { level: 1, experience: 0 };
  assert.equal(gainExperience(state, 4), 0);
  assert.equal(gainExperience(state, 17), 2);
  assert.deepEqual(state, { level: 3, experience: 1 });
});

test('the seeded random repeats from its seed', () => {
  const a = new SeededRandom(42);
  const b = new SeededRandom(42);
  const first = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(
    Array.from({ length: 5 }, () => b.next()),
    first,
  );
  assert.ok(first.every((value) => value >= 0 && value < 1));
  const other = new SeededRandom(43);
  assert.notDeepEqual(
    Array.from({ length: 5 }, () => other.next()),
    first,
  );
});

test('a wave fills to its minimum, then adds one of each kind, never past its maximum', () => {
  const rule = { monsters: ['slime', 'bee'], minimum: 5, maximum: 7, intervalSeconds: 1 };
  const random = new SeededRandom(1);
  assert.equal(waveSpawns(rule, 15, 30, 0, random).length, 0, 'between intervals');
  assert.equal(waveSpawns(rule, 30, 30, 1, random).length, 4, 'fills up to the minimum');
  assert.deepEqual(waveSpawns(rule, 60, 30, 5, random), ['slime', 'bee']);
  assert.deepEqual(waveSpawns(rule, 60, 30, 6, random), ['slime']);
  assert.deepEqual(waveSpawns(rule, 60, 30, 7, random), []);
});

function run(seed = 3, hero = 'hammer') {
  const practice = new HeroPractice(hero, 'run', seed);
  return { practice, run: practice.run, match: practice.match };
}
const advance = (practice, ticks, input = idle) => {
  for (let i = 0; i < ticks && !practice.run.outcome; i++) practice.step(input);
};
const onField = ({ run, match }) =>
  match.combatants.filter((runner) => runner.slot && !runner.respawn && run.enemyKind(runner.slot));

test('a run reserves its monsters, opens with a banner and brings a wave around the player', () => {
  const game = run();
  const { practice, run: state, match } = game;
  const reserved = Object.values(survivalStageOne.pool).reduce((sum, n) => sum + n, 0);
  assert.equal(match.combatants.length, 1 + reserved);
  assert.equal(onField(game).length, 0);
  assert.equal(state.phase, 'intro');
  assert.equal(state.round, 1);
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  assert.equal(state.phase, 'fight');
  const wave = onField(game);
  assert.equal(wave.length, survivalStageOne.rounds[0].wave.minimum);
  for (const monster of wave) {
    const away = Math.hypot(monster.x - practice.combatant.x, monster.z - practice.combatant.z);
    assert.ok(away > 10 && away < 18, `spawned ${away} m away`);
    assert.equal(monster.hp, monsterKinds.slime.hp);
  }
});

test('the same seed and input replay the same run', () => {
  const play = (seed) => {
    const game = run(seed);
    const input = { ...idle, auto: true };
    advance(game.practice, 900, input);
    return game.match.combatants.map(({ x, z, hp }) => [x.toFixed(4), z.toFixed(4), hp]);
  };
  assert.deepEqual(play(9), play(9));
  assert.notDeepEqual(play(9), play(10));
});

test('fallen monsters drop gems; gathering them levels up and gives skill points to spend', () => {
  const game = run();
  const { practice, run: state, match } = game;
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  for (const monster of onField(game)) match.strikeFromArena(monster.slot, 999, 0);
  practice.step(idle);
  assert.equal(state.kills, survivalStageOne.rounds[0].wave.minimum);
  assert.equal(state.gems.length, state.kills);
  // Walk over each gem to gather it.
  for (let guard = 0; state.gems.length && guard < 2000; guard++) {
    const gem = state.gems[0];
    const dx = gem.x - practice.combatant.x;
    const dz = gem.z - practice.combatant.z;
    const d = Math.hypot(dx, dz) || 1;
    // A level-up waits for an augment to be taken.
    practice.step({ ...idle, move: { x: dx / d, z: dz / d }, ...(state.choices && { choose: 0 }) });
  }
  if (state.choices) practice.step({ ...idle, choose: 0 });
  assert.ok(state.level >= 2, `level ${state.level}`);
  assert.equal(state.skillPoints, state.level - 1);
  const points = state.skillPoints;
  practice.step({ ...idle, upgrade: 'q' });
  assert.equal(state.skillRanks[0], 2);
  assert.equal(state.skillPoints, points - 1);
  assert.deepEqual(practice.combatant.rageLoadout.ranks, [2, 1, 1]);
  assert.equal(practice.combatant.rageLoadout.skillPowerPercent[0], 20);
  // Growth from levels raises the hero's damage.
  assert.ok(practice.combatant.statEffects.some(({ key }) => key === 'survival:growth'));
});

test('arena lightning warns, then strikes whoever stands in its ring', () => {
  const game = run();
  const { practice, run: state, match } = game;
  // Skip to the first hazard round.
  const hazard = survivalStageOne.rounds.findIndex((round) => round.kind === 'hazard');
  for (let guard = 0; state.round - 1 < hazard && guard < 40000; guard++) {
    for (const monster of onField(game)) match.strikeFromArena(monster.slot, 999, 0);
    practice.combatant.hp = practice.combatant.stats.hp;
    practice.step(idle);
  }
  assert.equal(state.roundKind, 'hazard');
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  for (let guard = 0; !state.strikes.length && guard < 200; guard++) practice.step(idle);
  const [ring] = state.strikes;
  assert.ok(ring, 'a ring warns');
  assert.ok(Math.hypot(ring.x - practice.combatant.x, ring.z - practice.combatant.z) < 0.01);
  const hp = practice.combatant.hp;
  while (match.tick <= ring.strikeTick) practice.step(idle);
  const struck = match.healthChanges.find(
    (hit) => hit.target === practice.playerSlot && hit.tick === ring.strikeTick + 1,
  );
  assert.ok(struck || practice.combatant.hp < hp, 'the strike landed on the player');
});

test('a boss round lasts until its boss falls, and a fallen player ends the run', () => {
  const game = run();
  const { practice, run: state, match } = game;
  const bossRound = survivalStageOne.rounds.findIndex((round) => round.kind === 'boss');
  for (let guard = 0; state.round - 1 < bossRound && guard < 40000; guard++) {
    for (const monster of onField(game)) match.strikeFromArena(monster.slot, 999, 0);
    practice.combatant.hp = practice.combatant.stats.hp;
    practice.step(idle);
  }
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  assert.equal(state.phase, 'fight');
  const boss = state.bossSlot;
  assert.equal(state.enemyKind(boss), 'kingSlime');
  assert.equal(state.phaseTicksLeft, 0);
  practice.combatant.hp = practice.combatant.stats.hp;
  match.strikeFromArena(boss, 1e6, 0);
  practice.step(idle);
  assert.equal(state.phase, 'break');

  match.strikeFromArena(practice.playerSlot, 1e6, 0);
  practice.step(idle);
  assert.equal(state.outcome, 'defeat');
  assert.deepEqual(match.result, { reason: 'defeat', winner: 1 });
  const tick = match.tick;
  practice.step(idle);
  assert.equal(match.tick, tick, 'nothing moves after the end');
});

test('a crowd biting at once hurts the player as one bite every 0.27 s', () => {
  const game = run(5);
  const { practice, match } = game;
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  const bites = [];
  for (let i = 0; i < ticksOf(12); i++) {
    practice.combatant.hp = practice.combatant.stats.hp;
    practice.step(idle);
    for (const hit of match.healthChanges)
      if (hit.target === 0 && hit.amount < 0 && hit.tick === match.tick && hit.from !== null)
        bites.push(hit.tick);
  }
  assert.ok(bites.length > 1, 'monsters reached and bit');
  for (let i = 1; i < bites.length; i++) assert.ok(bites[i] - bites[i - 1] >= 8);
});

/** Clear rounds until round `index` (from 0) is up. */
function reachRound(game, index) {
  const { practice, run: state, match } = game;
  for (let guard = 0; state.round - 1 < index && guard < 60000; guard++) {
    for (const monster of onField(game)) match.strikeFromArena(monster.slot, 999, 0);
    practice.combatant.hp = practice.combatant.stats.hp;
    practice.step(state.choices ? { ...idle, choose: 0 } : idle);
  }
  assert.equal(state.round - 1, index);
}

test('the last boss falling wins the run on that tick, even if the player falls with it', () => {
  const game = run();
  const { practice, run: state, match } = game;
  const last = survivalStageOne.rounds.length - 1;
  assert.equal(survivalStageOne.rounds[last].kind, 'boss');
  reachRound(game, last);
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  assert.equal(state.phase, 'fight');
  practice.combatant.hp = practice.combatant.stats.hp;
  match.strikeFromArena(state.bossSlot, 1e6, 0);
  match.strikeFromArena(practice.playerSlot, 1e6, 0);
  practice.step(idle);
  assert.equal(state.outcome, 'victory');
  assert.deepEqual(match.result, { reason: 'victory', winner: 0 });
  assert.equal(state.strikes.filter((strike) => strike.strikeTick > match.tick).length, 0);
});

test('lightning still warning when a fight ends does not fall in the break', () => {
  const game = run();
  const { practice, run: state, match } = game;
  const hazard = survivalStageOne.rounds.findIndex((round) => round.kind === 'hazard');
  reachRound(game, hazard);
  let pending = 0;
  for (let guard = 0; state.phase !== 'break' && guard < 4000; guard++) {
    practice.combatant.hp = practice.combatant.stats.hp;
    pending = state.strikes.filter((strike) => strike.strikeTick > match.tick + 1).length;
    practice.step(state.choices ? { ...idle, choose: 0 } : idle);
  }
  assert.equal(state.phase, 'break');
  assert.ok(pending > 0, 'rings were still warning as the fight ended');
  assert.equal(state.strikes.filter((strike) => strike.strikeTick > match.tick).length, 0);
  const breakStart = match.tick;
  advance(practice, ticksOf(survivalStageOne.breakSeconds) - 2);
  const zapped = match.healthChanges.filter(
    (hit) => hit.tick > breakStart && hit.target === practice.playerSlot && hit.from === null,
  );
  assert.equal(zapped.length, 0);
});

test('a finished run counts nothing more however often it is stepped', () => {
  const game = run();
  const { practice, run: state, match } = game;
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  for (let guard = 0; !onField(game).length && guard < 300; guard++) practice.step(idle);
  // A monster is hurt on the very tick the player falls.
  match.strikeFromArena(onField(game)[0].slot, 10, 0);
  match.strikeFromArena(practice.playerSlot, 1e6, 0);
  practice.step(idle);
  assert.equal(state.outcome, 'defeat');
  // The arena's strikes are nobody's damage: the player's side has dealt none.
  assert.equal(practice.readSnapshot().damage, 0);
  const snapshot = JSON.stringify(practice.readSnapshot());
  practice.step(idle);
  practice.step(idle);
  assert.equal(JSON.stringify(practice.readSnapshot()), snapshot);
});

test("the player's damage counts only the player's side striking others, and an ended match stands still", () => {
  const game = run();
  const { practice, match } = game;
  advance(practice, ticksOf(survivalStageOne.introSeconds) + 2);
  for (let guard = 0; !onField(game).length && guard < 300; guard++) practice.step(idle);
  const [monster] = onField(game);
  Object.assign(monster, { x: practice.combatant.x + 1, z: practice.combatant.z });
  for (let i = 0; i < 30 && !practice.damage; i++) practice.step({ ...idle, auto: true });
  assert.ok(practice.damage > 0, 'the player struck the monster');
  const dealt = practice.damage;
  match.strikeFromArena(monster.slot, 10, 0);
  practice.step(idle);
  assert.equal(practice.damage, dealt, 'the arena strike is not counted');
  // A match a mode ends by itself stops stepping, whatever the mode holds.
  match.end('test', 1);
  const tick = practice.tick;
  practice.step({ ...idle, auto: true });
  assert.equal(practice.tick, tick);
  assert.equal(practice.damage, dealt);
});
