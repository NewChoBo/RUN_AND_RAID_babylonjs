import type { SkillInfo } from '../../combat/skill-rule.ts';
import { heroKit, type RaidHero } from '../heroes/hero-id.ts';
import type { Skill } from '../raid-view.ts';
import {
  LONGSHOT_FAST_ULTIMATE_VERSION,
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
    version >= LONGSHOT_FAST_ULTIMATE_VERSION ||
    heroKit(hero) !== 'longshot' ||
    slot !== 3 ||
    current.kind !== 'target' ||
    current.attack.kind !== 'projectile'
  )
    return current;
  const {
    trackTargetUntilRelease,
    basicRecoveryAfterReleaseSeconds: _recovery,
    trailSeconds: _trail,
    ...base
  } = current.attack;
  const attack = {
    ...base,
    flight: { ...base.flight, speed: 21 },
    ...(version >= TRACK_TARGET_UNTIL_RELEASE_VERSION && { trackTargetUntilRelease }),
  };
  if (version < LONGSHOT_TARGETED_SHOT_VERSION && hero === 'longshot')
    return { kind: 'direction', attack };
  return { ...current, attack };
}
