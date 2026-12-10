import { spreadFrom } from '@run-and-raid/engine-core/runtime/envelope.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { SpinFieldStyle } from '#content/combat/hero-fx/types.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { sampleSlashArc, type SlashArcLayer } from '../motion/slash-arc.ts';
import { scattered } from '../scatter.ts';

/** The spin a field lies under: its ticks, the ticks between its hits and how far it cuts. */
export interface FieldSpin {
  readonly duration: number;
  readonly remaining: number;
  readonly interval: number;
  readonly radius: number;
}

/** One cut scribbled round the caster. Its crescents stand about the caster's feet. */
export interface SpinSlash {
  /** The beat the cut belongs to, named by the ticks at 30 Hz left in the spin when it struck. */
  readonly beat: number;
  /** The way the cut faces, in radians from +Z towards +X. */
  readonly facing: number;
  readonly layers: readonly SlashArcLayer[];
}

export interface SpinFieldSample {
  /** The light on the ground: its diameter in metres and its strength. */
  readonly ground: { readonly diameter: number; readonly opacity: number };
  readonly slashes: readonly SpinSlash[];
}

/** When a field is sampled, and what makes its cuts its own. */
export interface SpinFieldClock {
  readonly subtick: number;
  readonly tickRate: number;
  /** The same seed scribbles the same cuts. */
  readonly seed: number;
  readonly reducedMotion?: boolean;
}

/**
 * What a spin lays round its caster at this moment, or nothing once it has ended. The light on
 * the ground grows to the radius of the spin within its first ticks, stays while the spin turns
 * and fades over its last ticks. On each beat of the spin's hits, cuts start one after another,
 * each facing, leaning and standing its own way; the cuts of the beat before may still be
 * wearing away. With reduced motion the light stands at the radius from the start and there are
 * no cuts.
 */
export function sampleSpinField(
  style: SpinFieldStyle,
  spin: FieldSpin,
  { subtick, tickRate, seed, reducedMotion = false }: SpinFieldClock,
): SpinFieldSample | undefined {
  const toAuthored = authoredCombatHz / tickRate;
  const left = (spin.remaining - subtick) * toAuthored;
  if (left <= 0 || spin.radius <= 0) return;
  const turned = Math.max(0, (spin.duration - spin.remaining + subtick) * toAuthored);
  const { ground } = style;
  const scale = reducedMotion ? 1 : spreadFrom(ground.startScale, turned / ground.growTicks);
  const opacity = ground.opacity * Math.min(1, left / ground.fadeTicks);
  const slashes: SpinSlash[] = [];
  const cuts = style.slashes;
  if (cuts && !reducedMotion) {
    // A hit lands whenever the ticks left are a whole number of beats; so does a beat of cuts.
    const sinceBeat = (spin.interval - (spin.remaining % spin.interval)) % spin.interval;
    const beatTicks = spin.interval * toAuthored;
    for (const back of [0, 1]) {
      // Beats are named by the ticks left when they struck, which never change.
      const left = spin.remaining + sinceBeat + back * spin.interval;
      if (left > spin.duration) continue;
      const beat = Math.round(left * toAuthored);
      const age = (sinceBeat + subtick + back * spin.interval) * toAuthored;
      for (let index = 0; index < cuts.perBeat; index++) {
        const cut = scattered(seed + beat * 13, index, cuts.perBeat);
        // The first cut lands with the hit; the others follow at their own moments.
        const start = index ? cuts.spread * beatTicks * (cut.delay / 0.3) : 0;
        const lean = cuts.tilt * (2 * cut.spare(0) - 1);
        const lift = cuts.height[0] + (cuts.height[1] - cuts.height[0]) * cut.spare(1);
        const [nearest, farthest] = cuts.reachInRadii;
        const reach = spin.radius * (farthest - (farthest - nearest) * cut.smallness);
        const sweep = cuts.sweep[0] + (cuts.sweep[1] - cuts.sweep[0]) * cut.spare(2);
        const layers = sampleSlashArc(
          { ...cuts.slashArc, tilt: lean, height: lift },
          seed + beat * 7 + index,
          age - start,
          reach,
          sweep,
          index % 2 ? -1 : 1,
        );
        if (layers.length) slashes.push({ beat, facing: cut.angle, layers });
      }
    }
  }
  return { ground: { diameter: 2 * spin.radius * scale, opacity }, slashes };
}

/** What a spinning combatant shows of itself to its field. */
interface Spinner {
  readonly slot: number;
  readonly hero: HeroId;
  readonly tickRate: number;
  readonly spin: (FieldSpin & { readonly skill: Skill }) | null;
}

/**
 * The field of a combatant's spin at `tick` and `subtick`, with its style, if the spinning skill
 * lays one. Every renderer samples it here.
 */
export function spinFieldOf(
  combatant: Spinner,
  tick: number,
  subtick: number,
  reducedMotion: boolean,
) {
  const { spin } = combatant;
  const style = spin && skillFx(`${combatant.hero}:${skillKeys[spin.skill]}`)?.spinField;
  if (!style) return;
  // The spin began on this tick and keeps it until it ends: it names the spin's cuts.
  const began = tick - (spin.duration - spin.remaining);
  const sample = sampleSpinField(style, spin, {
    subtick,
    tickRate: combatant.tickRate,
    seed: combatant.slot * 131 + spin.skill * 17 + began * 7,
    reducedMotion,
  });
  return (
    sample && {
      ...sample,
      style,
      echoColor: style.slashes?.slashArc.echoColor ?? heroFx(combatant.hero)?.tint ?? '#ffffff',
    }
  );
}
