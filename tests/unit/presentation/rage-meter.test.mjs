import assert from 'node:assert/strict';
import test from 'node:test';
import { heroSkill } from '../../../src/game/heroes/hero-catalog.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { skillRageFill } from '../../../src/presentation/combat/hud/rage-meter.ts';
import { raidSkillIndicator } from '../../../src/features/raid/battle/raid-skill-indicator.ts';

test('only an ultimate that spends rage shows a rage bar', () => {
  const combatant = { rage: 42.5 };
  assert.equal(skillRageFill(combatant, 3, heroSkill('hammer', 3)), 42.5);
  for (const slot of [0, 1, 2]) assert.equal(skillRageFill(combatant, slot, {}), null);
  // A stance hero's ultimate switches the stance and spends nothing.
  assert.equal(heroSkill('magnus', 3).noRageCost, true);
  assert.equal(skillRageFill(combatant, 3, heroSkill('magnus', 3)), null);
});

test("the wagon chase indicator carries the ultimate's rage", () => {
  const runner = new RaidMatch('hammer').combatants[0];
  runner.rage = 30;
  const status = raidSkillIndicator(runner, 3);
  assert.equal(status.usesRage, true);
  assert.equal(status.rage, 30);
  assert.equal(raidSkillIndicator(runner, 0).rage, null);
});
