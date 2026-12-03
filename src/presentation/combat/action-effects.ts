import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import { leapTravelTicks } from '#game/combat/air-timing.ts';
import { attackTiming } from '#content/combat/attack-timing.ts';
import { fullMoon } from '#game/heroes/kaiken/tuning.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { GroundPulseStyle } from '#content/combat/hero-fx/types.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

export const isFullMoonSpin = (cue: CombatAction) => cue.fx === 'fullMoon' && cue.phase === 'spin';

function lifetime(cue: CombatAction, tickRate: number) {
  if (cue.fx === 'hammerThrow')
    return Math.ceil(hammerFx.skills.r.hammerImpact.groundSeconds * tickRate);
  const style = skillFx(cue.skillId);
  if (style?.firePillar)
    return (
      (cue.fieldImpactTick ?? cue.tick) - cue.tick + Math.ceil(style.firePillar.seconds * tickRate)
    );
  if (cue.fieldHitRadius !== undefined && cue.fieldTicks !== undefined) return cue.fieldTicks;
  if (cue.fx === 'arrowRain' && cue.fieldTicks !== undefined) {
    return cue.fieldTicks + Math.ceil(longshotFx.skills.w.arrowRain.lingerSeconds[1] * tickRate);
  }
  const castSeconds = style?.groundPulse?.castSeconds;
  if (castSeconds) return Math.ceil(castSeconds * tickRate);
  return cue.aimKind === 'field'
    ? Math.max(36, (cue.fieldTicks ?? 0) + 4)
    : isFullMoonSpin(cue)
      ? fullMoon.spinTicks
      : cue.skill === 3
        ? 28
        : cue.skill === 'basic'
          ? 10
          : 18;
}

// First forward strike / downswing in the four authored 30 FPS battle skins of each hero.
export function contactDelay(cue: CombatAction) {
  if (cue.motionImpact === 'pending') return Infinity;
  if (cue.motionImpact) return cue.motionImpact.tick - cue.tick;
  if (cue.releaseTick !== undefined) return cue.releaseTick - cue.tick;
  if (cue.fx === 'hammerSlam') return attackTiming.hammer.slamContact;
  if (cue.fx === 'hammerLeap' && cue.phase === 'ground')
    return attackTiming.hammer.leapContact - leapTravelTicks(30);
  return 0;
}

export function interruptedBeforeContact(view: CombatView, cue: CombatAction, contact: number) {
  const runner = view.runners[cue.slot]!;
  if (
    runner.respawn &&
    view.knockouts?.some(
      ({ victim, tick }) => victim === cue.slot && tick >= cue.tick && tick <= contact,
    )
  )
    return true;
  // Hammer's leap records its action on landing. Takeoff already replaced the previous swing.
  if (runner.leap && view.tick - runner.leap.elapsed <= contact) return true;
  return view.actions.some((next) => {
    if (next.slot !== cue.slot || next.id <= cue.id || next.skill === 'basic') return false;
    const takeoff = next.fx === 'hammerLeap' && next.phase === 'ground';
    return next.tick - (takeoff ? leapTravelTicks(runner.tickRate) : 0) <= contact;
  });
}

export interface ActionEffectFrame {
  cue: CombatAction;
  age: number;
  duration: number;
  delay: number;
}

const radialDirections = Array.from({ length: 12 }, (_, index) => {
  const angle = (index * Math.PI) / 6;
  return { x: Math.cos(angle), z: Math.sin(angle) };
});

export function groundPulseLight(
  { cue, age, duration }: ActionEffectFrame,
  reducedMotion: boolean,
  tickRate: number,
) {
  const radius = cue.footprint?.radius;
  const style = skillFx(cue.skillId)?.groundPulse;
  if (
    !style ||
    (cue.aimKind !== 'pulse' && cue.aimKind !== 'field') ||
    !radius ||
    cue.footprint?.halfAngle !== undefined
  )
    return;
  const timeScale = style.castSeconds ? authoredCombatHz / tickRate : 1;
  return sampleGroundPulse(
    style,
    cue.id,
    radius,
    age * timeScale,
    duration * timeScale,
    reducedMotion,
  );
}

function sampleGroundPulse(
  style: GroundPulseStyle,
  seed: number,
  radius: number,
  age: number,
  duration: number,
  reducedMotion: boolean,
) {
  const fade = Math.max(0, 1 - age / (style.lightTicks ?? duration));
  const cracks = style.cracks;
  const spread =
    reducedMotion || style.expandTicks <= 0
      ? 1
      : style.startWidth + (1 - style.startWidth) * Math.min(1, age / style.expandTicks);
  const particle = style.particles;
  const progress = age / Math.max(1, particle.lifeTicks);
  const lift = particle.rising ? progress : Math.sin(Math.PI * progress);
  const [near, far] = particle.distance;
  const column =
    !reducedMotion && style.column && age < style.column.ticks
      ? { ...style.column, opacity: style.column.opacity * (1 - age / style.column.ticks) }
      : undefined;
  const dome =
    !reducedMotion && style.dome && age < style.dome.lifeTicks
      ? {
          color: style.dome.color,
          radius: radius * spread * style.dome.radiusScale,
          height: radius * spread * style.dome.heightScale,
          opacity: style.dome.opacity * (1 - age / style.dome.lifeTicks),
        }
      : undefined;
  const particles =
    reducedMotion || age >= particle.lifeTicks
      ? []
      : Array.from({ length: particle.count }, (_, index) => {
          const direction = radialDirections[(seed + index * 5) % radialDirections.length]!;
          const weight = 1 - particle.variation * (1 - (index % 3) / 2);
          const distance = radius * (near + (far - near) * progress) * weight;
          return {
            x: direction.x * distance,
            y: particle.baseHeight + particle.lift * lift * weight,
            z: direction.z * distance,
            width: particle.width * (1 - (1 - particle.endWidth) * progress),
            opacity: particle.opacity * (1 - progress) * weight,
          };
        });
  return {
    color: style.color,
    impactColor: style.impactColor,
    pattern: style.pattern,
    roughness: style.roughness,
    cracks:
      cracks && age >= cracks.delayTicks
        ? {
            color: cracks.color,
            radius: radius * cracks.radiusScale,
            opacity: cracks.opacity * Math.min(1, (duration - age) / cracks.fadeTicks),
          }
        : undefined,
    diameter: 2 * radius * spread,
    opacity: style.opacity * (reducedMotion ? style.reducedMotionOpacity : 1) * fade,
    rings: style.rings?.map((ring) => ({
      radius: radius * spread * ring.radiusScale,
      thickness: ring.thickness,
      height: ring.height + (reducedMotion ? 0 : ring.rise * (1 - fade)),
      opacity: fade * ring.opacity,
    })),
    column,
    dome,
    particles,
    particleColor: particle.color,
    particlePattern: particle.pattern,
    particleRoughness: particle.roughness,
  };
}

export function alliedHealPulse(view: Pick<CombatView, 'runners'>, cue: CombatAction) {
  const style = skillFx(cue.skillId)?.alliedHealPulse;
  const target =
    typeof cue.trackedTarget === 'number' ? view.runners[cue.trackedTarget] : undefined;
  if (style && target && target.team === view.runners[cue.slot]?.team) return { style, target };
}

export function sampleAlliedHealPulse(
  view: Pick<CombatView, 'runners'>,
  cue: CombatAction,
  now: number,
  reducedMotion: boolean,
) {
  const recipient = alliedHealPulse(view, cue);
  if (!recipient || now >= (cue.cancelledAt ?? Infinity)) return;
  const { style, target } = recipient;
  const age = ((now - cue.tick) / target.tickRate) * authoredCombatHz;
  if (age < 0 || age >= style.durationTicks) return;
  return {
    target,
    ...sampleGroundPulse(style, cue.id, style.radius, age, style.durationTicks, reducedMotion),
  };
}

export function sampleVortexField(
  { cue, age, duration }: ActionEffectFrame,
  tickRate: number,
  reducedMotion: boolean,
) {
  const style = skillFx(cue.skillId)?.vortex;
  const outer = cue.footprint?.radius;
  const inner = cue.fieldHitRadius;
  if (!style || !outer || !inner) return;
  const fade = Math.min(1, (duration - age) / (tickRate * 0.24));
  const wisps = reducedMotion
    ? []
    : Array.from({ length: style.wispCount }, (_, index) => {
        const phase = (age / (tickRate * style.cycleSeconds) + index / style.wispCount) % 1;
        const angle = (Math.PI * 2 * index) / style.wispCount + phase * 2.5;
        const radius = outer - (outer - inner * 0.76) * phase;
        return {
          x: Math.cos(angle) * radius,
          z: Math.sin(angle) * radius,
          y: 0.22 + 0.8 * phase ** 2,
          width: 0.9 + 0.35 * phase,
          opacity: 0.51 * Math.sin(Math.PI * phase) * fade,
        };
      });
  return { style, outer, inner, fade, wisps };
}

export function visibleActionEffect(
  view: CombatView,
  cue: CombatAction,
  now: number,
): ActionEffectFrame | undefined {
  const delay = contactDelay(cue);
  const contact = cue.tick + delay;
  const age = now - contact;
  const duration = lifetime(cue, view.runners[cue.slot]!.tickRate);
  if (
    age >= 0 &&
    age < duration &&
    now < (cue.cancelledAt ?? Infinity) &&
    !(
      delay &&
      cue.releaseTick === undefined &&
      !cue.motionImpact &&
      interruptedBeforeContact(view, cue, contact)
    )
  )
    return { cue, age, duration, delay };
}
