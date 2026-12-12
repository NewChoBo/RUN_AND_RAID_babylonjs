import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { HitKind } from '#content/combat/hero-fx/types.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';

/**
 * The kind of burst a hit lands with: the weapon its hero struck with, or the element it carries.
 * A heal or a support lands with none.
 */
export function hitKind(
  hit: Pick<HealthChange, 'visual' | 'impact' | 'skill'>,
  source?: HeroId,
): HitKind | undefined {
  const { visual, skill } = hit;
  if (visual === 'heal' || visual === 'support') return;
  if (source && skill !== undefined && (visual === 'physical' || visual === 'magic')) {
    const profile = heroFx(heroKit(source));
    if (skill === 'basic') return profile.basic?.weaponImpact ?? visual;
    const fx = profile.skills?.[skillKeys[skill]];
    if (hit.impact === 'repeated' && fx?.usesDefaultPeriodicImpact) return visual;
    return fx?.weaponImpact ?? visual;
  }
  return visual;
}
