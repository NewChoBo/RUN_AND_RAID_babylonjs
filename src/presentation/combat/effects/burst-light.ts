import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { BurstLightStyle } from '#content/combat/hero-fx/types.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import type { CombatAction, CombatPoint, HealthChange } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { heroKit, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';
import { easeOut, fadeOut, flashOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { sampleShockwave } from './area/shockwave.ts';

export function usesOnlyContactLight(skillId: CombatAction['skillId']) {
  return skillFx(skillId)?.contactLight?.contactOnly === true;
}

export function sampleBurstLight(style: BurstLightStyle, age: number, reducedMotion: boolean) {
  if (age < 0 || age >= style.ticks) return;
  const t = age / style.ticks;
  const [start, end] = style.width;
  return {
    color: style.color,
    pattern: style.pattern,
    roughness: style.roughness,
    texture: style.texture,
    rotation: style.rotation,
    width: reducedMotion ? start : start + (end - start) * t,
    opacity: style.opacity * fadeOut(t),
  };
}

export function contactLight(
  hit: HealthChange,
  source: HeroId | undefined,
  age: number,
  reducedMotion: boolean,
) {
  if (!source || hit.skill === undefined) return;
  const basic = hit.skill === 'basic' ? heroFx(heroKit(source)).basic?.contactLight : undefined;
  const fx =
    typeof hit.skill === 'number' ? skillFx(`${source}:${skillKeys[hit.skill]}`) : undefined;
  const contact = basic ?? fx?.contactLight;
  const only = contact?.contactOnly === true;
  if (hit.amount >= 0 && !(hit.absorbed && only)) return;
  const style = hit.impact === 'repeated' ? fx?.periodicContactLight : contact;
  if (!style && !only) return;
  const afterglow = hit.impact === 'repeated' ? undefined : contact?.afterglow;
  return {
    only,
    light: style && sampleBurstLight(style, age, reducedMotion),
    afterglow: afterglow && sampleBurstLight(afterglow, age - afterglow.delayTicks, reducedMotion),
    offsetTowardSource: contact?.offsetTowardSource ?? 0,
  };
}

/**
 * Where a hit's skill contact lights stand, in game space. Contact-only lights sit on the hit,
 * pulled toward the attacker; other lights sit just in front of the weapon burst.
 * Both renderers draw exactly these lights.
 */
export function contactBurstLights(
  hit: Pick<HealthChange, 'elevation'>,
  point: CombatPoint,
  source: CombatPoint | undefined,
  onCombatant: boolean,
  contact: NonNullable<ReturnType<typeof contactLight>>,
  drift = 0,
) {
  const y = hit.elevation + (onCombatant ? 1.05 : 1.8);
  const focus = contact.only
    ? source
      ? offsetContactPoint(point, source, contact.offsetTowardSource)
      : point
    : { x: point.x, z: point.z - (onCombatant ? 0.55 : 0.15) - 0.08 };
  return [contact.afterglow, contact.light].flatMap((sample) =>
    sample ? [{ ...sample, x: focus.x, y: contact.only ? y : y + drift, z: focus.z }] : [],
  );
}

export function offsetContactPoint(point: CombatPoint, source: CombatPoint, offset: number) {
  if (!offset) return point;
  const x = source.x - point.x;
  const z = source.z - point.z;
  const distance = Math.hypot(x, z);
  if (!distance) return point;
  const fraction = Math.min(1, offset / distance);
  return { x: point.x + x * fraction, z: point.z + z * fraction };
}

export function linkEndpointLight(cue: CombatAction, age: number, reducedMotion: boolean) {
  const style = skillFx(cue.skillId)?.linkEndpoint;
  return style && sampleBurstLight(style, age, reducedMotion);
}

export function projectileReleaseLight(cue: CombatAction, now: number, reducedMotion: boolean) {
  if (!cue.skillId) return;
  const style = skillFx(cue.skillId)?.releaseLight;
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
  const style = heroFx(kit).basic?.releaseLight;
  return style && sampleBurstLight(style, age, reducedMotion);
}

export function sampleHammerImpact(
  age: number,
  tickRate: number,
  radius: number,
  reducedMotion: boolean,
) {
  const style = hammerFx.skills.r.hammerImpact;
  const elapsed = age / tickRate;
  if (elapsed < 0 || elapsed >= style.groundSeconds) return;
  const shellPhase = Math.min(1, elapsed / style.shellSeconds);
  const shellRadius =
    radius *
    (style.shellRadiusScale[0] +
      (style.shellRadiusScale[1] - style.shellRadiusScale[0]) * easeOut(shellPhase, 3));
  const [outer, inner] = sampleShockwave(
    style.ground,
    radius,
    elapsed * authoredCombatHz,
    reducedMotion,
  );
  // Without motion the wave stands at the radius, at half strength.
  const strength = reducedMotion ? 0.48 : 1;
  return {
    shellRadius,
    shellOpacity: reducedMotion ? 0 : 0.58 * flashOut(shellPhase, 1.45),
    flashOpacity: (reducedMotion ? 0.35 : 1) * Math.max(0, 1 - elapsed / style.flashSeconds),
    radius: outer!.radius,
    innerRadius: inner!.radius,
    groundOpacity: outer!.opacity * strength,
    innerOpacity: inner!.opacity * strength,
    turn: 3.8 * elapsed,
  };
}
