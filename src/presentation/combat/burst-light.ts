import {
  basicReleaseLightStyles,
  contactLightStyles,
  hammerImpactStyle,
  linkEndpointStyles,
  periodicContactLightStyles,
  releaseLightStyles,
  type BurstLightStyle,
} from '#content/combat/fx-palette.ts';
import type { CombatAction, HealthChange } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skill-rule.ts';
import type { HeroId, HeroKit } from '#game/heroes/hero-id.ts';

export function usesOnlyContactLight(skillId: CombatAction['skillId']) {
  return skillId !== undefined && contactLightStyles[skillId]?.contactOnly === true;
}

export function sampleBurstLight(style: BurstLightStyle, age: number, reducedMotion: boolean) {
  if (age < 0 || age >= style.ticks) return;
  const t = age / style.ticks;
  const [start, end] = style.width;
  return {
    color: style.color,
    pattern: style.pattern,
    roughness: style.roughness,
    rotation: style.rotation,
    width: reducedMotion ? start : start + (end - start) * t,
    opacity: style.opacity * (1 - t),
  };
}

export function contactLight(
  hit: HealthChange,
  source: HeroId | undefined,
  age: number,
  reducedMotion: boolean,
) {
  if (!source || typeof hit.skill !== 'number') return;
  const id = `${source}:${skillKeys[hit.skill]}` as const;
  if (hit.amount >= 0 && !(hit.absorbed && usesOnlyContactLight(id))) return;
  const styles = hit.impact === 'repeated' ? periodicContactLightStyles : contactLightStyles;
  const style = styles[id];
  return style && sampleBurstLight(style, age, reducedMotion);
}

export function linkEndpointLight(cue: CombatAction, age: number, reducedMotion: boolean) {
  const style = cue.skillId && linkEndpointStyles[cue.skillId];
  return style && sampleBurstLight(style, age, reducedMotion);
}

export function projectileReleaseLight(cue: CombatAction, now: number, reducedMotion: boolean) {
  if (!cue.skillId) return;
  const style = releaseLightStyles[cue.skillId];
  if (!style || (cue.cancelledAt !== undefined && cue.cancelledAt <= now)) return;
  const trace = cue.flightTrace;
  if (!trace && (cue.attackKind !== 'projectile' || cue.phase !== undefined)) return;
  const light = sampleBurstLight(
    style,
    now - (trace?.tick ?? cue.releaseTick ?? cue.tick),
    reducedMotion,
  );
  return light && { ...light, origin: trace?.from ?? cue.from, height: cue.fromY };
}

export function basicReleaseLight(kit: HeroKit, age: number, reducedMotion: boolean) {
  const style = basicReleaseLightStyles[kit];
  return style && sampleBurstLight(style, age, reducedMotion);
}

export function sampleHammerImpact(
  age: number,
  tickRate: number,
  radius: number,
  reducedMotion: boolean,
) {
  const style = hammerImpactStyle;
  const elapsed = age / tickRate;
  if (elapsed < 0 || elapsed >= style.groundSeconds) return;
  const shellPhase = Math.min(1, elapsed / style.shellSeconds);
  const groundPhase = elapsed / style.groundSeconds;
  const shellRadius =
    radius *
    (style.shellRadiusScale[0] +
      (style.shellRadiusScale[1] - style.shellRadiusScale[0]) * (1 - (1 - shellPhase) ** 3));
  const radiusScale = reducedMotion
    ? 1
    : style.groundRadiusScale[0] + (1 - style.groundRadiusScale[0]) * (1 - (1 - groundPhase) ** 2);
  return {
    shellRadius,
    shellOpacity: reducedMotion ? 0 : 0.58 * (1 - shellPhase) ** 1.45,
    flashOpacity: (reducedMotion ? 0.35 : 1) * Math.max(0, 1 - elapsed / style.flashSeconds),
    radius: radius * radiusScale,
    innerRadius: radius * radiusScale * 0.68,
    groundOpacity: (reducedMotion ? 0.45 : 0.94) * (1 - groundPhase) ** 1.6,
    turn: 3.8 * elapsed,
  };
}
