import type { SkillInfo } from '../../combat/skill-rule.ts';
import type { RaidHero } from '../heroes/hero-id.ts';
import type { Skill } from '../raid-view.ts';
import {
  LONGSHOT_TARGETED_SHOT_VERSION,
  TRACK_TARGET_UNTIL_RELEASE_VERSION,
} from '../raid-version.ts';

export function raidReplaySkill(
  hero: RaidHero,
  slot: Skill,
  version: number,
  current: SkillInfo,
): SkillInfo {
  if (
    version >= TRACK_TARGET_UNTIL_RELEASE_VERSION ||
    current.kind !== 'target' ||
    current.attack.kind !== 'projectile'
  )
    return current;
  const { trackTargetUntilRelease, ...attack } = current.attack;
  if (version < LONGSHOT_TARGETED_SHOT_VERSION && hero === 'longshot' && slot === 3)
    return { kind: 'direction', attack };
  return trackTargetUntilRelease ? { ...current, attack } : current;
}
