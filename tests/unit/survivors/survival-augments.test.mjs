import assert from 'node:assert/strict';
import test from 'node:test';
import { drawChoices } from '#game/progression/choices.ts';
import { SeededRandom } from '#game/session/random.ts';
import { statEffectTotals } from '#game/combat/stat-effects.ts';
import { survivalAugments } from '#content/survivors/augments.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { survivalRunField } from '../../../src/game/survivors/survival-practice.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';

await loadHeroes(['hammer', 'rend']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

test('choices are different, drawn by weight, and leave out what is at its highest level', () => {
  const options = [
    { id: 'a', weight: 1, maxLevel: 2 },
    { id: 'b', weight: 1, maxLevel: 2 },
    { id: 'c', weight: 98, maxLevel: 2 },
  ];
  const random = new SeededRandom(5);
  const counts = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 200; i++) {
    const [first] = drawChoices(options, {}, 1, random);
    counts[first]++;
  }
  assert.ok(counts.c > 180, JSON.stringify(counts));
  const three = drawChoices(options, {}, 3, random);
  assert.equal(new Set(three).size, 3);
  assert.deepEqual(drawChoices(options, { c: 2 }, 3, random).sort(), ['a', 'b']);
  assert.deepEqual(drawChoices(options, { a: 2, b: 2, c: 2 }, 3, random), []);
});

function game(seed = 2) {
  const practice = survivalRunField('hammer', seed);
  return { practice, run: practice.run, match: practice.match };
}
/** Hand the run experience as if gems were gathered, so it levels up. */
function levelUp(practice) {
  const run = practice.run;
  const level = run.level;
  for (let guard = 0; run.level === level && guard < 50; guard++) {
    practice.match.combatants[0].hp = practice.match.combatants[0].stats.hp;
    // Drop a gem on the player: it is gathered on the next step.
    run.gems.push?.({
      id: 1e6 + guard,
      x: practice.combatant.x,
      z: practice.combatant.z,
      value: 5,
      drawn: true,
    });
    practice.step(idle);
  }
}

test('a level-up offers three augments and the run waits, untouched, until one is taken', () => {
  const { practice, run, match } = game();
  levelUp(practice);
  assert.equal(run.level, 2);
  assert.equal(run.choices.length, survivalStageOne.choiceCount);
  assert.equal(new Set(run.choices.map(({ id }) => id)).size, 3);
  const tick = match.tick;
  practice.step({ ...idle, move: { x: 1, z: 0 } });
  practice.step(idle);
  assert.equal(match.tick, tick, 'nothing moves while the player chooses');
  const picked = run.choices[1].id;
  practice.step({ ...idle, choose: 1 });
  assert.equal(run.choices, null);
  assert.equal(run.augmentLevels[picked], 1);
  assert.equal(match.tick, tick + 1, 'the run carries on in the same step');
});

/** Take `id` on the next augment pick, passing over power picks. */
function take(practice, id, times = 1) {
  const run = practice.run;
  for (let i = 0; i < times; i++) {
    for (let guard = 0; guard < 10; guard++) {
      levelUp(practice);
      if (run.choices?.[0]?.kind === 'augment') break;
      while (run.choices) practice.step({ ...idle, choose: 0 });
    }
    const index = run.choices.findIndex((choice) => choice.id === id);
    if (index >= 0) practice.step({ ...idle, choose: index });
    else {
      // Not drawn this time: offer it through the same path.
      const augment = survivalAugments.find((known) => known.id === id);
      run.choices.splice(0, 1, { kind: 'augment', id, augment });
      practice.step({ ...idle, choose: 0 });
    }
    while (run.choices) practice.step({ ...idle, choose: 0 });
  }
  return run.augmentLevels[id];
}

test('stat augments change the hero at once and stack with their levels', () => {
  const { practice } = game();
  assert.equal(take(practice, 'edge', 2), 2);
  assert.equal(statEffectTotals(practice.combatant, practice.tick).damageDealtPercent >= 20, true);
  take(practice, 'haste');
  assert.equal(statEffectTotals(practice.combatant, practice.tick).attackSpeedPercent, 12);
  take(practice, 'focus');
  assert.equal(practice.combatant.modifiers.cooldownReductionPercent, 7);
  take(practice, 'stride');
  assert.equal(practice.run.moveSpeedPercent, 7);
  // Stride carries the player further on the same input.
  const before = practice.combatant.x;
  for (let i = 0; i < 30; i++) practice.step({ ...idle, move: { x: 1, z: 0 } });
  const strideMetres = Math.abs(practice.combatant.x - before);
  assert.ok(strideMetres > 7 * 1.05, `moved ${strideMetres}`);
});

test('the lightning rod keeps the arena lightning off the player', () => {
  const { practice, run } = game();
  take(practice, 'ward');
  const hazard = survivalStageOne.rounds.findIndex((round) => round.kind === 'hazard');
  for (let guard = 0; run.round - 1 < hazard && guard < 40000; guard++) {
    for (const monster of practice.match.combatants)
      if (monster.slot && !monster.respawn && run.enemyKind(monster.slot))
        practice.match.strikeFromArena(monster.slot, 999);
    practice.match.combatants[0].hp = practice.match.combatants[0].stats.hp;
    if (run.choices) practice.step({ ...idle, choose: 0 });
    else practice.step(idle);
  }
  for (let i = 0; i < 300; i++) {
    if (run.choices) practice.step({ ...idle, choose: 0 });
    else practice.step(idle);
  }
  const struck = practice.match.healthChanges.some(
    (hit) => hit.target === 0 && hit.from === null && hit.amount < 0,
  );
  assert.equal(struck, false);
});

test('a burst on a fall hurts the monsters next to it, and an aura pulses around the hero', () => {
  const { practice, run, match } = game(4);
  take(practice, 'burst');
  take(practice, 'aura');
  for (let guard = 0; run.phase !== 'fight' && guard < 400; guard++) practice.step(idle);
  // Let the wave close in, then fell one monster next to others.
  let pulsed = false;
  for (let i = 0; i < 150; i++) {
    practice.match.combatants[0].hp = practice.match.combatants[0].stats.hp;
    if (run.choices) practice.step({ ...idle, choose: 0 });
    else practice.step(idle);
    pulsed ||= run.flourishes.some(({ kind }) => kind === 'aura');
  }
  assert.ok(pulsed, 'the aura pulsed');
  const pack = match.combatants.filter((r) => r.slot && !r.respawn && run.enemyKind(r.slot));
  assert.ok(pack.length > 1);
  match.strikeFromArena(pack[0].slot, 999);
  practice.step(idle);
  assert.ok(run.flourishes.some(({ kind }) => kind === 'blast'));
});

test('chain lightning leaps from basic hits, not from the burn a basic hit left', () => {
  const { practice, run, match } = game(4);
  take(practice, 'chain');
  for (let guard = 0; run.phase !== 'fight' && guard < 400; guard++) practice.step(idle);
  // Fire over the basic attacks: each hit leaves a long burn.
  const player = match.combatants[0];
  player.rageLoadout = {
    ...player.rageLoadout,
    infusions: [
      {
        id: 'test:fire',
        element: 'fire',
        attacks: 'basic',
        onHit: { kind: 'burn', seconds: 4, powerScale: 0.2 },
      },
    ],
  };
  const auto = { ...idle, auto: true };
  for (let i = 0; i < 600 && !player.afflictions.length; i++) {
    for (const monster of match.combatants.slice(1))
      if (!monster.respawn && monster.hp > 0) monster.hp = 1000;
    player.hp = player.stats.hp;
    practice.step(run.choices ? { ...idle, choose: 0 } : auto);
  }
  assert.ok(player.afflictions.length, 'a basic hit set a monster alight');
  // Stop attacking: from here on only the burn hurts, and it must not chain.
  const stopped = match.tick + 1;
  let burns = 0;
  for (let i = 0; i < 3 * 30; i++) {
    player.hp = player.stats.hp;
    practice.step(run.choices ? { ...idle, choose: 0 } : idle);
    burns += match.healthChanges.filter((h) => h.tick === match.tick && h.lingering).length;
  }
  assert.ok(burns > 0, 'the burn ticked');
  assert.ok(!run.flourishes.some(({ kind, tick }) => kind === 'chain' && tick > stopped));
});
