import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_IDS, isOriginalHero } from '../../../src/game/heroes/hero-id.ts';
import { heroSoundIds } from '../../../src/content/combat/hero-sounds/catalog.ts';
import { createCombatSounds } from '../../../src/presentation/combat/audio/combat-sounds.ts';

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
    combatants: [runner(0, 'hammer', 0), runner(1, 'rend', 1, 3)],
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

test('only ultimate voices load and play, even when every grunt chance would succeed', () => {
  for (const hero of HERO_IDS) {
    const ultimate = isOriginalHero(hero) ? [hero + '-voice-ult'] : [];
    assert.deepEqual(
      heroSoundIds(hero).filter((id) => id.includes('-voice-')),
      ultimate,
      hero,
    );
    for (const skill of ['basic', 0, 1, 2, 3]) {
      for (const owner of [0, 1]) {
        const sounds = createCombatSounds(30, () => 0);
        const view = {
          tick: 0,
          combatants: [runner(0, hero, 0), runner(1, hero, 1, 3)],
          actions: [{ tick: 0, slot: owner, hero, skill, sound: { clip: 'hammer', tick: 0 } }],
          healthChanges: [{ tick: 0, from: 1, target: 0, amount: -9, x: 0, z: 0 }],
          knockouts: [{ tick: 0, attacker: 0, victim: 1, assists: [] }],
        };
        const requests = sounds.update(view, 0);
        const expected = skill === 3 ? ultimate : [];
        assert.deepEqual(
          requests.filter((r) => r.voice).map((r) => r.sound),
          expected,
          hero + '/' + skill + '/' + owner,
        );
        if (skill === 'basic') assert.ok(requests.some((r) => !r.voice && (r.clip || r.sound)));
        assert.deepEqual(sounds.update(view, 0), []);
      }
    }
  }
});
