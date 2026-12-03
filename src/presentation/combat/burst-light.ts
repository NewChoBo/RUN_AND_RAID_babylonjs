import {
  basicReleaseLightStyles,
  contactLightStyles,
  linkEndpointStyles,
  periodicContactLightStyles,
  releaseLightStyles,
  type BurstLightStyle,
} from '#content/combat/fx-palette.ts';
import type { CombatAction, HealthChange } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skill-rule.ts';
import type { HeroId, HeroKit } from '#game/heroes/hero-id.ts';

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
  if (!source || typeof hit.skill !== 'number' || hit.amount >= 0) return;
  const styles = hit.impact === 'repeated' ? periodicContactLightStyles : contactLightStyles;
  const style = styles[`${source}:${skillKeys[hit.skill]}`];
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
