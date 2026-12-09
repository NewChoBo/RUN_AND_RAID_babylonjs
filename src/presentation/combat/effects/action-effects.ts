import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction, CombatPoint } from '#game/combat/combat-state.ts';
import { leapTravelTicks } from '#game/combat/movement/air-timing.ts';
import { attackTiming } from '#content/combat/attack-timing.ts';
import { fullMoon } from '#game/heroes/kaiken/tuning.ts';
import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';
import { attackColors } from '#content/combat/effect-colors.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { burstLeadTicks, type GroundPulseStyle } from '#content/combat/hero-fx/types.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { sampleBurstLight } from './burst-light.ts';
import {
  easeOut,
  fadeOut,
  flashOut,
  heldFade,
  spreadFrom,
  swell,
} from '@run-and-raid/engine-core/runtime/envelope.ts';
import { scattered } from './scatter.ts';
import { sampleShockwave } from './area/shockwave.ts';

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
  const combatant = view.combatants[cue.slot]!;
  if (
    combatant.respawn &&
    view.knockouts?.some(
      ({ victim, tick }) => victim === cue.slot && tick >= cue.tick && tick <= contact,
    )
  )
    return true;
  // Hammer's leap records its action on landing. Takeoff already replaced the previous swing.
  if (combatant.leap && view.tick - combatant.leap.elapsed <= contact) return true;
  return view.actions.some((next) => {
    if (next.slot !== cue.slot || next.id <= cue.id || next.skill === 'basic') return false;
    const takeoff = next.fx === 'hammerLeap' && next.phase === 'ground';
    return next.tick - (takeoff ? leapTravelTicks(combatant.tickRate) : 0) <= contact;
  });
}

export interface ActionEffectFrame {
  cue: CombatAction;
  age: number;
  duration: number;
  delay: number;
}

type GroundPointAfter = (point: CombatPoint, ticks: number, tickRate?: number) => CombatPoint;

/**
 * The colour a hero's attack of one kind is drawn in when the skill names none: the hero's own
 * cast colour for that kind, otherwise the colour of the kind.
 */
export function attackColor(hero: HeroId, visual: CombatAttackVisual) {
  return heroFx(hero)?.castColors?.[visual] ?? attackColors[visual];
}

/**
 * The colours of a skill's area effect, by the job each does. A skill's own style comes first;
 * without one it is the hero's cast colour for that kind of attack, then the colour of the kind.
 * Every renderer and every element takes its colour from here, so a ring, the light inside it
 * and the strokes thrown off it agree. `field` is true for a skill that leaves a field.
 */
export function areaEffectColors(
  hero: HeroId,
  skillId: CombatAction['skillId'],
  visual: CombatAttackVisual,
  field = false,
) {
  const style = skillFx(skillId);
  const fieldColor = field ? style?.fieldLight?.color : undefined;
  const fieldRim = field ? style?.fieldLight?.rimColor : undefined;
  const base = attackColor(hero, visual);
  return {
    /** The light or matter that fills the area. */
    body: style?.groundPulse?.color ?? fieldColor ?? base,
    /** Rings and rims, and the strokes and sparks thrown off them. */
    boundary: style?.groundPulse?.impactColor ?? fieldRim ?? fieldColor ?? base,
  };
}

/**
 * Whether an effect is a burst cast around its own caster. A place on the ground is not: a
 * landing, the spot a weapon struck, an aimed field.
 */
/** How fast a pulling field turns, in radians a second. */
const vortexTurnPerSecond = 0.9;

export function isSelfBurst(cue: CombatAction) {
  return (
    cue.aimKind === 'pulse' &&
    cue.attackKind !== 'field' &&
    cue.phase !== 'dash' &&
    // A burst with a windup is drawn where it struck, not ahead of its caster.
    cue.releaseTick === undefined &&
    !cue.motionImpact &&
    Math.hypot(cue.to.x - cue.from.x, cue.to.z - cue.from.z) < 0.01
  );
}

/**
 * How many ticks of road travel ahead of its caster a burst is laid. In the original a burst
 * stays on the ground and falls behind with it, but it begins a little ahead, so that it is
 * around its caster while it grows. A skill that marks the ground it was cast on has no lead.
 */
function burstLead(cue: CombatAction, tickRate: number) {
  if (!isSelfBurst(cue) || skillFx(cue.skillId)?.anchor === 'ground') return 0;
  return (burstLeadTicks * tickRate) / authoredCombatHz;
}

/**
 * The patch of road an area effect is drawn on: the landing point, the hammer's slam origin, the
 * aimed ground, or the road just ahead of a caster who bursts. Every layer of the effect is
 * placed relative to this point in both renderers.
 */
export function groundPulseCenter(
  { cue, delay }: ActionEffectFrame,
  groundTick: number,
  groundPointAfter: GroundPointAfter,
  tickRate: number,
) {
  const groundAge = Math.max(0, groundTick - cue.tick);
  const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
  if (arrival)
    return groundPointAfter(arrival.point, Math.max(0, groundTick - arrival.tick), tickRate);
  const afterContact = Math.max(0, groundAge - delay);
  if (cue.impactOrigin) return groundPointAfter(cue.impactOrigin, afterContact, tickRate);
  const groundAnchored = cue.aimKind === 'field' || cue.aimKind === 'leap' || cue.phase === 'dash';
  return groundPointAfter(
    cue.to,
    groundAnchored ? groundAge : afterContact - burstLead(cue, tickRate),
    tickRate,
  );
}

export function groundPulseLight(
  { cue, age, duration }: ActionEffectFrame,
  reducedMotion: boolean,
  tickRate: number,
) {
  const radius = cue.footprint?.radius;
  const style = skillFx(cue.skillId)?.groundPulse;
  if (
    !style ||
    (cue.aimKind !== 'pulse' && cue.aimKind !== 'field' && cue.aimKind !== 'leap') ||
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
  const fade = heldFade(age, style.lightTicks ?? duration, style.holdTicks);
  const cracks = style.cracks;
  const growth = style.expandTicks > 0 ? Math.min(1, age / style.expandTicks) : 1;
  const spread =
    reducedMotion || style.expandTicks <= 0
      ? 1
      : spreadFrom(style.startWidth, growth, style.easeOut ? 2 : 1);
  const particle = style.particles;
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
          opacity: style.dome.opacity * heldFade(age, style.dome.lifeTicks),
        }
      : undefined;
  const particles =
    reducedMotion || age >= particle.lifeTicks
      ? []
      : Array.from({ length: particle.count }, (_, index) => {
          // Thrown together by the burst, unevenly around the centre and in three sizes. Each
          // flies out fast and slows, and each is gone at its own time.
          const { angle, smallness, end } = scattered(seed, index, particle.count);
          const progress = age / Math.max(1, particle.lifeTicks * end);
          const weight = 1 - particle.variation * smallness;
          const distance = radius * (near + (far - near) * easeOut(progress)) * weight;
          // A rising spark keeps climbing; any other is lobbed up and comes back down.
          const lift = particle.rising ? Math.min(1, progress) : swell(progress);
          return {
            x: Math.sin(angle) * distance,
            y: particle.baseHeight + particle.lift * lift * weight,
            z: Math.cos(angle) * distance,
            width: particle.width * (1 - (1 - particle.endWidth) * Math.min(1, progress)),
            opacity: particle.opacity * fadeOut(progress) * weight,
          };
        }).filter(({ opacity }) => opacity > 0);
  const flash = style.flash && sampleBurstLight(style.flash, age, reducedMotion);
  const streak = style.rimStreaks;
  const streaks =
    reducedMotion || !streak || age >= streak.lifeTicks
      ? []
      : Array.from({ length: streak.count }, (_, index) => {
          // Uneven spacing and lengths so the rim does not read as a fence.
          const angle = ((index + 0.37 * ((seed + index * 7) % 3)) * Math.PI * 2) / streak.count;
          const own = 0.55 + 0.45 * (((seed + index * 5) % 4) / 3);
          const life = Math.min(1, age / (streak.lifeTicks * (0.7 + 0.3 * own)));
          const distance = radius * spread * streak.radiusScale;
          const height = streak.height * own * (1 - life) ** 0.8;
          return {
            x: Math.cos(angle) * distance,
            z: Math.sin(angle) * distance,
            y: height / 2,
            width: streak.width,
            height,
            opacity: streak.opacity * flashOut(life, 1.4),
          };
        }).filter(({ height, opacity }) => height > 0.02 && opacity > 0.01);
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
    // The rings are a shockwave on the pulse's own clock.
    rings:
      style.rings &&
      sampleShockwave(
        {
          startScale: style.startWidth,
          expandTicks: style.expandTicks,
          drag: style.easeOut ? 2 : 1,
          lifeTicks: style.lightTicks ?? duration,
          holdTicks: style.holdTicks,
          rings: style.rings,
        },
        radius,
        age,
        reducedMotion,
      ),
    flash: flash && { ...flash, height: style.flash!.height },
    streaks,
    streakColor: streak?.color,
    streakPattern: streak?.pattern,
    streakRoughness: streak?.roughness,
    column,
    dome,
    particles,
    particleColor: particle.color,
    particlePattern: particle.pattern,
    particleRoughness: particle.roughness,
  };
}

export function alliedHealPulse(view: Pick<CombatView, 'combatants'>, cue: CombatAction) {
  const style = skillFx(cue.skillId)?.alliedHealPulse;
  const target =
    typeof cue.trackedTarget === 'number' ? view.combatants[cue.trackedTarget] : undefined;
  if (style && target && target.team === view.combatants[cue.slot]?.team) return { style, target };
}

export function sampleAlliedHealPulse(
  view: Pick<CombatView, 'combatants'>,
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
        // Clockwise as they are drawn in, the way the field under them turns.
        const angle = (Math.PI * 2 * index) / style.wispCount + phase * 2.5;
        const radius = outer - (outer - inner * 0.76) * phase;
        return {
          x: Math.sin(angle) * radius,
          z: Math.cos(angle) * radius,
          y: 0.22 + 0.8 * phase ** 2,
          width: 0.9 + 0.35 * phase,
          opacity: 0.51 * swell(phase) * fade,
        };
      });
  // The field turns clockwise with the clock, never with how often it is drawn.
  const turn = reducedMotion ? 0 : (vortexTurnPerSecond * age) / tickRate;
  return { style, outer, inner, fade, wisps, turn };
}

export function visibleActionEffect(
  view: CombatView,
  cue: CombatAction,
  now: number,
): ActionEffectFrame | undefined {
  const delay = contactDelay(cue);
  const contact = cue.tick + delay;
  const age = now - contact;
  const duration = lifetime(cue, view.combatants[cue.slot]!.tickRate);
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
