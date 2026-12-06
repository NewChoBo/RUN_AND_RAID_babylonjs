import assert from 'node:assert/strict';
import test from 'node:test';
import { combatAttackEffect } from '../../../src/content/combat/attack-effects.ts';
import {
  borrowedKits,
  ORIGINAL_HERO_IDS,
  PRACTICE_HERO_IDS,
} from '../../../src/game/raid/heroes/hero-id.ts';

const skills = [0, 1, 2, 3];
const stages = ['cast', 'hit', 'periodic'];
const effect = (visual, damage) => ({ visual, damage });

test('each original skill has its own guide-based hit effect; basic damage types stay unconfirmed', () => {
  const hits = {
    hammer: ['physical', 'magic', 'physical', 'magic'],
    longshot: ['physical', 'physical', 'magic', 'physical'],
    flare: ['fire', 'fire', 'fire', 'fire'],
    alice: ['magic', 'magic', 'magic', 'magic'],
    hof: ['physical', 'ice', 'lightning', 'magic'],
    kali: ['physical', 'poison', 'magic', 'physical'],
    kaiken: ['magic', 'magic', 'magic', 'magic'],
    abyss: ['magic', 'magic', 'magic', 'magic'],
    froze: ['ice', 'ice', 'ice', 'ice'],
    magnus: ['physical', 'magic', 'support', 'support'],
    swift: ['magic', 'physical', 'physical', 'magic'],
    rildin: ['physical', 'physical', 'support', 'support'],
    jade: ['support', 'lightning', 'lightning', 'lightning'],
    theresa: ['heal', 'physical', 'magic', 'magic'],
    drizz: ['magic', 'physical', 'physical', 'physical'],
    vallet: ['physical', 'physical', 'magic', 'physical'],
    freesia: ['poison', 'magic', 'magic', 'magic'],
  };
  assert.deepEqual(Object.keys(hits).sort(), [...ORIGINAL_HERO_IDS].sort());
  for (const hero of ORIGINAL_HERO_IDS) {
    assert.deepEqual(
      skills.map((skill) => combatAttackEffect(hero, skill).visual),
      hits[hero],
      hero,
    );
    assert.equal(combatAttackEffect(hero, 'basic').damage, 'unconfirmed', hero);
  }
});

test('element visuals and original damage types are independent, including mixed scaling and bleed', () => {
  assert.deepEqual(combatAttackEffect('flare', 'basic'), effect('fire', 'unconfirmed'));
  assert.deepEqual(combatAttackEffect('flare', 0), effect('fire', 'magic'));
  assert.deepEqual(combatAttackEffect('hof', 1), effect('ice', 'magic'));
  assert.deepEqual(combatAttackEffect('hof', 2), effect('lightning', 'magic'));
  assert.deepEqual(combatAttackEffect('kali', 1, { stage: 'periodic' }), effect('poison', 'magic'));
  assert.deepEqual(combatAttackEffect('vallet', 1), effect('physical', 'physical'));
  assert.deepEqual(combatAttackEffect('swift', 3), effect('magic', 'magic'));
  assert.deepEqual(combatAttackEffect('vallet', 3), effect('physical', 'physical'));
  assert.deepEqual(
    combatAttackEffect('vallet', 3, { stage: 'periodic' }),
    effect('physical', 'magic'),
  );
});

test('conditional hits wait for the actual counter, trap, landing, orb or turret attack', () => {
  for (const [hero, slot] of [
    ['kali', 1],
    ['froze', 1],
    ['froze', 2],
    ['rildin', 1],
    ['vallet', 2],
    ['freesia', 2],
    ['freesia', 3],
    ...skills.map((slot) => ['hof', slot]),
  ]) {
    assert.deepEqual(combatAttackEffect(hero, slot, { stage: 'cast' }), effect('support', 'none'));
    assert.notEqual(combatAttackEffect(hero, slot, { stage: 'hit' }).damage, 'none');
  }
  assert.deepEqual(
    combatAttackEffect('freesia', 0, { stage: 'periodic' }),
    effect('poison', 'magic'),
  );
  assert.deepEqual(combatAttackEffect('freesia', 1), effect('magic', 'magic'));
});

test('allied recipients receive the appropriate heal, shield or movement instead of hostile damage', () => {
  for (const [hero, slot, visual] of [
    ['alice', 1, 'heal'],
    ['alice', 2, 'support'],
    ['alice', 3, 'heal'],
    ['freesia', 0, 'heal'],
    ['freesia', 1, 'support'],
    ['theresa', 3, 'heal'],
    ['jade', 1, 'support'],
    ['jade', 2, 'support'],
    ['kali', 2, 'support'],
    ['froze', 1, 'support'],
  ]) {
    assert.deepEqual(combatAttackEffect(hero, slot, { allied: true }), effect(visual, 'none'));
    assert.equal(combatAttackEffect(hero, slot, { allied: false }).damage, 'magic');
  }
});

test('Magnus shield taunt and a surviving magnetic field can resolve on the same tick', () => {
  assert.deepEqual(
    combatAttackEffect('magnus', 1, { shieldMode: true, stage: 'cast' }),
    effect('support', 'none'),
  );
  assert.deepEqual(
    combatAttackEffect('magnus', 1, { shieldMode: true }),
    effect('physical', 'unconfirmed'),
  );
  for (const shieldMode of [false, true]) {
    assert.deepEqual(
      combatAttackEffect('magnus', 1, { shieldMode, stage: 'periodic' }),
      effect('magic', 'magic'),
    );
  }
  assert.deepEqual(combatAttackEffect('magnus', 2, { shieldMode: true }), effect('heal', 'none'));
  assert.deepEqual(
    combatAttackEffect('magnus', 2, { shieldMode: false }),
    effect('support', 'none'),
  );
});

test('borrowed bodies follow their playable kit in each phase; practice damage is not attributed to the original', () => {
  for (const [body, kit] of Object.entries(borrowedKits)) {
    for (const slot of ['basic', ...skills]) {
      for (const stage of stages) {
        for (const allied of [false, true]) {
          assert.deepEqual(
            combatAttackEffect(body, slot, { stage, allied }),
            combatAttackEffect(kit, slot, { stage, allied }),
          );
        }
      }
    }
  }
  for (const hero of PRACTICE_HERO_IDS) {
    for (const slot of ['basic', ...skills])
      assert.equal(combatAttackEffect(hero, slot).damage, 'unconfirmed');
  }
});
