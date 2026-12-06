import assert from 'node:assert/strict';
import test from 'node:test';
import { createCombatSounds } from '../../src/presentation/combat/combat-sounds.ts';

const runner = (slot, hero, team, x = 0) => ({
  slot,
  hero,
  team,
  x,
  z: 0,
  hp: 100,
  stats: { hp: 100 },
  heroView: {},
});

test('a hero with adopted takes is heard stage by stage, others keep the synthesized clip', () => {
  const sounds = createCombatSounds(30, () => 0.99);
  const view = {
    tick: 0,
    runners: [runner(0, 'hammer', 0), runner(1, 'rend', 1, 3)],
    healthChanges: [],
    actions: [
      {
        id: 1,
        tick: 0,
        slot: 0,
        hero: 'hammer',
        skill: 0,
        releaseTick: 10,
        sound: { clip: 'hammer', tick: 10 },
      },
      { id: 2, tick: 0, slot: 1, hero: 'rend', skill: 0, sound: { clip: 'blade', tick: 0 } },
    ],
  };
  assert.deepEqual(
    sounds.update(view, 0).map((r) => r.sound ?? r.clip),
    ['hammer-q-swing', 'blade'],
  );
  view.tick = 10;
  const release = sounds.update(view, 0);
  assert.deepEqual(
    release.map((r) => r.sound),
    ['hammer-q-impact'],
  );
  // The synthesized clip stands in while the take is still loading.
  assert.equal(release[0].clip, 'hammer');
  assert.deepEqual(sounds.update(view, 0), []);
});

test('the player shouts on a skill by chance, and a knockout cuts in on anyone at hand', () => {
  const sounds = createCombatSounds(30, () => 0);
  const view = {
    tick: 0,
    runners: [runner(0, 'hammer', 0), runner(1, 'vallet', 1, 6)],
    healthChanges: [],
    knockouts: [],
    actions: [
      { id: 1, tick: 0, slot: 0, hero: 'hammer', skill: 1, sound: { clip: 'hammer', tick: 0 } },
    ],
  };
  const voices = (requests) => requests.filter((r) => r.voice).map((r) => [r.sound, r.voice]);
  assert.deepEqual(voices(sounds.update(view, 0)), [
    ['hammer-voice-attack1', { owner: 0, interrupt: false }],
  ]);
  view.tick = 3;
  view.knockouts.push({ tick: 3, attacker: 0, victim: 1, assists: [] });
  const [ko] = voices(sounds.update(view, 0));
  assert.deepEqual(ko, ['vallet-voice-ko', { owner: 1, interrupt: true }]);
});

test('a hard hit draws a hurt voice, a scratch does not', () => {
  const sounds = createCombatSounds(30, () => 0);
  const view = {
    tick: 1,
    runners: [runner(0, 'flare', 0), runner(1, 'rend', 1)],
    actions: [],
    healthChanges: [],
  };
  view.healthChanges.push({ tick: 1, from: 1, target: 0, amount: -3, x: 0, z: 0 });
  assert.equal(sounds.update(view, 0).filter((r) => r.voice).length, 0);
  view.tick = 2;
  view.healthChanges.push({ tick: 2, from: 1, target: 0, amount: -9, x: 0, z: 0 });
  assert.deepEqual(
    sounds
      .update(view, 0)
      .filter((r) => r.voice)
      .map((r) => r.sound.replace(/\d$/, '')),
    ['flare-voice-hurt'],
  );
});
