import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import { attackArea } from '#game/combat/attack-rule.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { heroDefinition } from '#game/heroes/hero-catalog.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { currentActorPosition, type FxActorPosition } from '../effect-space.ts';

/** The mist under a phased combatant, as wide as the area its skill hits. */
export function phaseAura(combatant: CombatantView, now: number, reducedMotion: boolean) {
  if ((combatant.heroView.phasedUntil ?? 0) <= now) return;
  const phaseAuraStyle = skillFx(`${combatant.hero}:e`)?.phaseAura;
  if (!phaseAuraStyle) return;
  const area = attackArea(heroDefinition(combatant.hero).skills[2].attack);
  const radius = typeof area?.radius === 'number' ? area.radius : 0;
  return {
    ...phaseAuraStyle,
    diameter: phaseAuraStyle.diameterInRadii * radius,
    rotation: reducedMotion ? 0 : now * phaseAuraStyle.rotationPerTick,
  };
}

/**
 * The healing mist around a hero regenerating five times faster at rest: soft green puffs that
 * rise around the body, and a few motes inside them. It fades in as the rest begins and out
 * when a hit ends it or health fills.
 */
export const restMistLook = {
  mist: { color: '#7ff0a0', pattern: 'mist' },
  mote: { color: '#d8ffd9', pattern: 'glint' },
} as const;

const puffs = 8;
const motes = 6;
const cycleSeconds = 2.2;
const fadeSeconds = 0.45;

/** Spread puffs by the golden angle so neighbours never rise in step. */
const spread = (index: number) => (index * 0.618034) % 1;

/**
 * `ageSeconds` since the rest began, and `endedSeconds` since it ended when it has. Offsets are
 * from the hero's feet in metres.
 */
export function sampleRestMist(
  ageSeconds: number,
  endedSeconds: number | undefined,
  reducedMotion: boolean,
) {
  const fadeIn = Math.min(1, Math.max(0, ageSeconds / fadeSeconds));
  const fadeOut = endedSeconds === undefined ? 1 : 1 - endedSeconds / fadeSeconds;
  const strength = Math.min(fadeIn, fadeOut);
  if (strength <= 0) return;
  const rise = (index: number, count: number, seconds: number) => {
    const offset = spread(index);
    const phase = reducedMotion ? 0.5 : (ageSeconds / seconds + offset) % 1;
    const angle = 2 * Math.PI * (index / count + (reducedMotion ? 0 : 0.08 * ageSeconds));
    return { phase, angle, swell: Math.sin(Math.PI * phase) };
  };
  return {
    puffs: Array.from({ length: reducedMotion ? 2 : puffs }, (_, index) => {
      const { phase, angle, swell } = rise(index, puffs, cycleSeconds);
      const radius = 0.55 + 0.15 * spread(index + 3);
      return {
        x: radius * Math.cos(angle),
        y: 0.2 + 1.5 * phase,
        z: radius * Math.sin(angle),
        diameter: 0.7 + 0.6 * phase,
        opacity: strength * 0.6 * swell,
      };
    }),
    motes: Array.from({ length: reducedMotion ? 0 : motes }, (_, index) => {
      const { phase, angle, swell } = rise(index + 0.5, motes, cycleSeconds * 0.8);
      return {
        x: 0.45 * Math.cos(angle),
        y: 0.4 + 1.3 * phase,
        z: 0.45 * Math.sin(angle),
        diameter: 0.16 + 0.08 * swell,
        opacity: strength * swell,
      };
    }),
  };
}

/** One sprite of the mist in world space. */
export interface RestMistSprite {
  readonly kind: 'mist' | 'mote';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly diameter: number;
  readonly opacity: number;
}

/**
 * The mist around every hero resting this frame, placed in the world. It remembers when each
 * slot's rest began and ended to fade it in and out.
 */
export function createRestMistSampler(actorPosition: FxActorPosition = currentActorPosition) {
  const began: (number | undefined)[] = [];
  const ended: (number | undefined)[] = [];
  let last = -Infinity;
  return (
    view: Pick<CombatView, 'combatants' | 'tick'>,
    subtick: number,
    groundTick = view.tick + subtick,
    reducedMotion = false,
    // A combatant the viewer cannot see now, such as a concealed rival, shows no mist.
    hidden: (combatant: CombatantView) => boolean = () => false,
  ): RestMistSprite[] => {
    const now = view.tick + subtick;
    // A replay seeking backwards starts over.
    if (now < last) began.length = ended.length = 0;
    last = now;
    const sprites: RestMistSprite[] = [];
    for (const combatant of view.combatants) {
      const slot = combatant.slot;
      if (combatant.resting && !combatant.respawn && !hidden(combatant)) {
        if (began[slot] === undefined || ended[slot] !== undefined) began[slot] = view.tick;
        ended[slot] = undefined;
      } else if (began[slot] !== undefined && ended[slot] === undefined) {
        ended[slot] = combatant.respawn ? -Infinity : view.tick;
      }
      const start = began[slot];
      if (start === undefined || combatant.respawn || hidden(combatant)) continue;
      const end = ended[slot];
      const sample = sampleRestMist(
        (now - start) / combatant.tickRate,
        end === undefined ? undefined : (now - end) / combatant.tickRate,
        reducedMotion,
      );
      if (!sample) {
        // Faded out; nothing to draw until the next rest.
        if (end !== undefined) began[slot] = ended[slot] = undefined;
        continue;
      }
      const center = actorPosition(combatant, subtick, groundTick < now);
      const floor = feetHeight(combatant, subtick);
      const place = (kind: RestMistSprite['kind']) => (p: (typeof sample.puffs)[number]) =>
        sprites.push({ kind, ...p, x: center.x + p.x, y: floor + p.y, z: center.z + p.z });
      sample.puffs.forEach(place('mist'));
      sample.motes.forEach(place('mote'));
    }
    return sprites;
  };
}
