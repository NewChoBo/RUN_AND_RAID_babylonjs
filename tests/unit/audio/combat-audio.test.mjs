import assert from 'node:assert/strict';
import test from 'node:test';
import { createCombatAudio } from '../../../src/platform/browser/audio/combat-audio.ts';

test('shared audio plays releases and displayed contacts once, at their own ticks', () => {
  const played = [];
  const audio = createCombatAudio((...cue) => played.push(cue), 30);
  const view = {
    tick: 2,
    actions: [
      { slot: 0, skill: 0, sound: { clip: 'bow', tick: 3 } },
      { slot: 0, skill: 1, sound: { clip: 'ice', tick: 3 }, cancelledAt: 2 },
    ],
    combatants: [{ slot: 0, heroView: { soundCues: [{ clip: 'shot', tick: 4 }] } }],
    healthChanges: [
      { tick: 4, from: 0, target: 1, amount: -5, impact: 'light' },
      { tick: 4, from: 0, target: 2, amount: -28, impact: 'heavy' },
      { tick: 4, from: 0, target: 0, amount: 8, displayTick: 6 },
      { tick: 5, from: 1, target: 2, amount: -8 },
    ],
  };
  audio.update(view, 0);
  assert.deepEqual(played, []);
  for (const tick of [3, 4, 4, 5, 6, 6]) {
    view.tick = tick;
    audio.update(view, 0);
  }
  assert.deepEqual(played, [
    ['bow', 0.55, 1],
    ['shot', 0.28],
    ['impact', 0.58, 0.83, 10],
    ['ward', 0.32, 1.24],
  ]);
});

test('a replay seek discards historical sounds and retains pending release and heal cues', () => {
  const played = [];
  const audio = createCombatAudio((clip) => played.push(clip), 60);
  const view = {
    tick: 12,
    actions: [
      { slot: 0, skill: 'basic', sound: { clip: 'bow', tick: 10 } },
      { slot: 0, skill: 0, sound: { clip: 'blade', tick: 13 } },
    ],
    combatants: [],
    healthChanges: [
      { tick: 10, from: 0, target: 1, amount: -16 },
      { tick: 11, from: 0, target: 0, amount: 8, displayTick: 14 },
    ],
  };
  audio.skipPast(view);
  view.tick = 14;
  audio.update(view, 0);
  assert.deepEqual(played, ['blade', 'ward']);
});
