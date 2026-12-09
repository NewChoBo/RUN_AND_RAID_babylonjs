import assert from 'node:assert/strict';
import test from 'node:test';
import {
  raidDisplaySkillCooldown,
  raidDisplaySkillRange,
  raidDisplayStats,
} from '../../src/content/raid/balance/hero-display.ts';
import { heroBattleStats, heroSkill } from '../../src/game/heroes/hero-catalog.ts';
import { raidSkillCooldown } from '../../src/game/raid/heroes/hero-catalog.ts';
import { HERO_IDS, ORIGINAL_HERO_IDS } from '../../src/game/heroes/hero-id.ts';

test('public stats and skill numbers agree with the combat rules', () => {
  const modifiers = { hp: 40, basicAttack: 3.76, basicSpeedPercent: 12 };
  for (const hero of HERO_IDS) {
    const { hp, basicAttack, cooldown, reach } = heroBattleStats(hero, modifiers);
    assert.deepEqual(raidDisplayStats(hero, modifiers), { hp, basicAttack, cooldown, reach }, hero);
    for (const slot of [0, 1, 2, 3])
      for (const rank of [1, 2, 3, 4]) {
        const loadout = { ranks: [rank, rank, rank] };
        assert.equal(
          raidDisplaySkillCooldown(hero, slot, loadout),
          raidSkillCooldown(hero, slot, loadout),
          hero + '/' + slot,
        );
      }
  }
  for (const hero of ORIGINAL_HERO_IDS)
    for (const slot of [0, 1, 2, 3]) {
      const { attack, range } = heroSkill(hero, slot);
      assert.equal(
        raidDisplaySkillRange(hero, slot),
        attack.kind === 'projectile' ? attack.flight.reach : (range ?? 0),
        hero + '/' + slot,
      );
    }
});
