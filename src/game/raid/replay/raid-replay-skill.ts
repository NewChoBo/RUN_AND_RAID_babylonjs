import type { SkillInfo } from '../../combat/skill-rule.ts';
import type { RaidHero } from '../heroes/hero-id.ts';
import type { Skill } from '../raid-view.ts';
import { LONGSHOT_TARGETED_SHOT_VERSION } from '../raid-version.ts';

export function raidReplaySkill(
  hero: RaidHero,
  slot: Skill,
  version: number,
  current: SkillInfo,
): SkillInfo {
  if (
    version < LONGSHOT_TARGETED_SHOT_VERSION &&
    hero === 'longshot' &&
    slot === 3 &&
    current.kind === 'target' &&
    current.attack.kind === 'projectile'
  )
    return { kind: 'direction', attack: current.attack };
  return current;
}
