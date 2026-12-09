import assert from 'node:assert/strict';
import test from 'node:test';
import { combatStatusEntries } from '#presentation/combat/hud/combat-status.ts';
import { applyStatEffects, defenseBreak, vulnerability } from '#game/combat/stat-effects.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { createHeroPractice } from '../../../src/game/survivors/hero-practice.ts';

const labels = (view, runner) => combatStatusEntries(view, runner).map(({ label }) => label);

test('the status list shows crowd control, stat debuffs and protections with the ticks left', () => {
  const match = new RaidMatch(['hammer', 'jade', 'flare', 'longshot']);
  const [hammer, , flare] = match.combatants;
  hammer.respawnInvulnerableUntil = 0;
  flare.respawnInvulnerableUntil = 0;
  assert.deepEqual(labels(match, flare), []);
  flare.stunned = 20;
  applyStatEffects(
    flare,
    [defenseBreak({ key: 'web', ticks: 90, armor: 10, magicResistance: 10 })],
    match.tick,
    0,
    30,
  );
  applyStatEffects(flare, [vulnerability({ ticks: 60, percent: 15 })], match.tick, 0, 30);
  const entries = combatStatusEntries(match, flare);
  assert.deepEqual(
    entries.map(({ tone, label, params, ticks }) => [tone, label, params, ticks]),
    [
      ['debuff', 'stun', undefined, 20],
      ['debuff', 'defenseBroken', { points: 10 }, 90],
      ['debuff', 'vulnerable', { percent: 15 }, 60],
    ],
  );
  // A knocked-out runner is under nothing.
  flare.respawn = 30;
  assert.deepEqual(labels(match, flare), []);
});

test('a spinning hammer resists control by its own rules, and the list says so', () => {
  const match = new RaidMatch(['hammer', 'jade', 'flare', 'longshot']);
  const [hammer] = match.combatants;
  hammer.respawnInvulnerableUntil = 0;
  assert.ok(!labels(match, hammer).includes('controlImmune'));
  assert.ok(match.cast(0, 2));
  match.step();
  assert.equal(hammer.resistingControl, true);
  const immune = combatStatusEntries(match, hammer).find(({ label }) => label === 'controlImmune');
  assert.ok(immune && immune.ticks > 0);
});

test('the survival practice gives the same list for its player', async () => {
  const practice = await createHeroPractice('hammer', 'slime');
  const view = practice.combatView;
  const player = view.combatants[practice.playerSlot];
  player.stunned = 12;
  assert.ok(labels(view, player).includes('stun'));
});
