import assert from 'node:assert/strict';
import test from 'node:test';
import { clipStrikeSeconds } from '../../../src/content/combat/attack-timing.ts';
import { clipSwingFrames } from '../../../src/content/combat/clip-swings.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { borrowedKits, ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { CombatMotion } from '../../../src/presentation/actors/combat-motion.ts';

/** The released heroes and the archive heroes that play borrowed kits with their own bodies. */
const heroes = [...ORIGINAL_HERO_IDS, ...Object.keys(borrowedKits)];
await loadHeroes([...heroes, 'rend']);
const stationary = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
const RAID_HZ = 30;

/** The pose the hero's motion shows now, with every clip a second and a half long. */
function motionOf(practice) {
  const motion = new CombatMotion(practice.hero);
  const clips = { has: () => true, duration: () => 1.5 };
  return () =>
    motion.resolve(clips, practice.combatant, practice.match.actions, {
      tick: practice.tick,
      subtick: 0,
    }).pose;
}

test('every basic attack strikes in its clip on the tick its blow or shot leaves', () => {
  for (const hero of heroes) {
    const strike = clipStrikeSeconds(hero, 'basic', 'basic');
    if (strike === undefined) continue;
    const practice = new HeroPractice(hero);
    const pose = motionOf(practice);
    practice.step({ ...stationary, auto: true });
    const action = practice.action;
    assert.equal(action?.skill, 'basic', hero);
    while (practice.tick < action.releaseTick) practice.step({ ...stationary, auto: true });
    const shown = pose();
    assert.equal(shown.clip, 'basic', hero);
    assert.ok(Math.abs(shown.seconds - strike) < 1e-9, `${hero}: ${shown.seconds} vs ${strike}`);
  }
});

test('a skill that lands at once starts its clip just before its strike', () => {
  // Rildin's Q cuts on its first tick; his clip's own strike is a third of a second in.
  const practice = new HeroPractice('rildin');
  const pose = motionOf(practice);
  practice.step({ ...stationary, skill: 'q', target: { x: 0, z: 2.25 } });
  const action = practice.action;
  assert.equal(action.releaseTick ?? action.tick, action.tick);
  const strike = clipStrikeSeconds('rildin', 'pulse', 0);
  assert.ok(strike > 0.3);
  const shown = pose();
  assert.equal(shown.clip, 'pulse');
  // Two frames of wind-up before the strike, then a frame for each tick since the cast.
  const since = (practice.tick - action.tick) / RAID_HZ;
  assert.ok(Math.abs(shown.seconds - (strike - 2 / 30 + since)) < 1e-9, `${shown.seconds}`);
});

test('hand-measured release frames win over the frames found in the models', () => {
  // Drizz's grasp leaves on frame 8 though his weapon moves fastest later in the clip.
  assert.equal(clipSwingFrames.drizz.pulse, 18);
  assert.equal(clipStrikeSeconds('drizz', 'pulse', 0), 8 / RAID_HZ);
  assert.equal(clipStrikeSeconds('hammer', 'basic', 'basic'), 7 / RAID_HZ);
  // A staff twirl has no single strike.
  assert.equal(clipStrikeSeconds('jade', 'basic', 'basic'), undefined);
});

test('every skill with a known strike shows it on the tick it lands or leaves', () => {
  const keys = ['q', 'w', 'e', 'r'];
  let checked = 0;
  for (const hero of heroes) {
    for (const [skill, key] of keys.entries()) {
      const practice = new HeroPractice(hero);
      practice.combatant.rage = 100;
      const pose = motionOf(practice);
      practice.step({ ...stationary, skill: key, target: { x: 0, z: 2.25 }, skillTarget: 1 });
      const action = practice.action;
      // Leaps, dashes, spins and channels pose themselves; only plain casts play a take.
      const shown = pose();
      if (!action || action.skill !== skill || action.phase || !shown || shown.loop) continue;
      const strike = clipStrikeSeconds(hero, shown.clip, skill);
      if (strike === undefined || strike > 1.5 * 0.85) continue;
      const lands = action.releaseTick ?? action.tick;
      while (practice.tick < lands) practice.step(stationary);
      const at = pose();
      const { dash, leap, spin } = practice.combatant;
      if (at?.clip !== shown.clip || dash || leap || spin) continue;
      const expected =
        lands > action.tick ? strike : strike - 2 / 30 + (practice.tick - action.tick) / RAID_HZ;
      assert.ok(
        Math.abs(at.seconds - Math.max(0, expected)) < 1e-6,
        `${hero} ${key}: ${at.seconds} vs ${expected}`,
      );
      checked++;
    }
  }
  assert.ok(checked >= 35, `${checked} skills checked`);
});
