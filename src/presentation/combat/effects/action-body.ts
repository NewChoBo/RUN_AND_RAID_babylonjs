import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { alliedHealPulse, isFullMoonSpin } from './action-effects.ts';
import { usesOnlyContactLight } from './burst-light.ts';
import { combatDecoyStyle } from './status/decoy.ts';

/**
 * Whether an action shows the body of its effect: the light, rims and particles of where it lands.
 * An action whose effect is drawn by something else does not: a shot in flight, a heal pulse on an
 * ally, a skill that only lights its contact, a decoy, a dash that only moves, a spin or dash a
 * hero's art draws its own way, and a hero's own effect.
 */
export function showsActionBody(view: Pick<CombatView, 'combatants'>, cue: CombatAction) {
  const combatant = view.combatants[cue.slot]!;
  const art = heroFx(heroKit(cue.hero));
  return (
    !(
      isFullMoonSpin(cue) &&
      (!combatant.heroView.rootedTicks ||
        (combatant.stunned && !combatant.jumping && !combatant.leap))
    ) &&
    !skillFx(cue.skillId)?.phaseAura &&
    !alliedHealPulse(view, cue) &&
    !usesOnlyContactLight(cue.skillId) &&
    combatDecoyStyle(cue.hero)?.skill !== cue.skill &&
    cue.fx !== 'custom' &&
    !(cue.fx === 'trackingDagger' && heroFx(cue.hero)?.ownTrackingDagger) &&
    !(cue.fx === 'hammerThrow' && !cue.motionImpact) &&
    !(cue.fx === 'hammerSlam' && cue.releaseTick !== undefined && !cue.impactOrigin) &&
    !cue.projectile &&
    !(cue.fx === 'dashOnly' && cue.phase === 'dash') &&
    !(cue.skill !== 'basic' && art.skills?.[skillKeys[cue.skill]]?.suppressDefaultSpin) &&
    !(cue.phase === 'dash' && art.suppressDefaultDash && !art.dashTrail) &&
    cue.attackKind !== 'projectile' &&
    cue.attackKind !== 'lockedProjectile'
  );
}
