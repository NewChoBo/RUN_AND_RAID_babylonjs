import type { EffectDraw, PlainDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';
import type { AuthoredEffect } from '#content/combat/authored-effects.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

/** Authored effects keep time in 60ths of a second, as their editor does. */
const effectFps = 60;

export interface AuthoredEffectPlay {
  readonly effect: AuthoredEffect;
  /** Names this playing across frames, such as an event id and its target. */
  readonly instance: string;
  /** Ticks since it began, with the part of a tick between two ticks. */
  readonly age: number;
  readonly position: Vec3;
  readonly yaw: number;
  readonly scale?: number;
  readonly tint?: EffectDraw['tint'];
  /** Another look of the same effect: a different seed. */
  readonly variant?: number;
  /** The code-drawn look where the effect cannot play. */
  readonly fallback: readonly PlainDraw[];
}

/** A repeatable seed for a playing, the same in every replay and on every client. */
function seedOf(instance: string, variant: number) {
  let code = 0;
  for (let index = 0; index < instance.length; index++)
    code = (code * 31 + instance.charCodeAt(index)) | 0;
  return Math.floor(hash01(code, variant) * 0x7fffffff);
}

/**
 * An authored effect at its moment, or nothing once it has run its length. The seed comes from the
 * instance, so the same moment looks the same in a replay and when reached by seeking.
 */
export function authoredEffectDraw(play: AuthoredEffectPlay): EffectDraw | undefined {
  const frame = (play.age * effectFps) / authoredCombatHz;
  if (frame < 0 || frame > play.effect.frames) return;
  return {
    kind: 'effect',
    effect: play.effect.id,
    instance: play.instance,
    frame,
    seed: seedOf(play.instance, play.variant ?? 0),
    position: play.position,
    yaw: play.yaw,
    ...(play.scale !== undefined && { scale: play.scale }),
    ...(play.tint && { tint: play.tint }),
    fallback: play.fallback,
  };
}
