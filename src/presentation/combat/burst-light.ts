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

function sample(style: BurstLightStyle, age: number, reducedMotion: boolean) {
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
  return style && sample(style, age, reducedMotion);
}

export function linkEndpointLight(cue: CombatAction, age: number, reducedMotion: boolean) {
  const style = cue.skillId && linkEndpointStyles[cue.skillId];
  return style && sample(style, age, reducedMotion);
}

export function projectileReleaseLight(cue: CombatAction, now: number, reducedMotion: boolean) {
  if (!cue.flightTrace || !cue.skillId) return;
  const style = releaseLightStyles[cue.skillId];
  return style && sample(style, now - cue.flightTrace.tick, reducedMotion);
}

export function basicReleaseLight(kit: HeroKit, age: number, reducedMotion: boolean) {
  const style = basicReleaseLightStyles[kit];
  return style && sample(style, age, reducedMotion);
}
