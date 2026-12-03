import type { CameraPose } from '#engine-interface/camera.ts';
import type { Vec3 } from '#engine-interface/vec3.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction, CombatantView, CombatTarget } from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { PracticeEncounter } from '#game/survivors/practice-session.ts';
import type { MotionClips, MotionPlayback } from '../actors/combat-motion.ts';
import { healthMeter, type CombatVitals } from '../combat/health-display.ts';
import { survivalSlimeFrame, survivalTargetHit } from './survival-actor-frame.ts';
import { survivalCameraPose } from './survival-camera.ts';
import { createSurvivalPlayerPresentation } from './survival-player-presentation.ts';

/** What every survival renderer reads from the running practice session. */
export interface SurvivalSceneSource {
  readonly hero: HeroId;
  readonly playerSlot: number;
  readonly encounter: PracticeEncounter;
  readonly combatView: CombatView;
  readonly action: CombatAction | undefined;
  positionAfter(runner: CombatantView, ticks: number): SurvivalPosition;
  actionTargetPoint(slot: number, target: CombatTarget): Readonly<SurvivalPosition> | undefined;
}

export interface SurvivalSceneInput {
  /** The player's interpolated ground position and the last tick's movement. */
  readonly position: SurvivalPosition;
  readonly delta: SurvivalPosition;
  readonly height: number;
  /** Continuous presentation clock for looping clips. */
  readonly seconds: number;
  /** Fraction of the next simulation tick, used to interpolate other actors. */
  readonly subtick: number;
  readonly aimYaw?: number;
  readonly reducedMotion: boolean;
}

export interface SurvivalActorFrame {
  readonly slot: number;
  readonly kind: 'hero' | 'slime' | 'target';
  readonly visible: boolean;
  readonly position: Vec3;
  readonly yaw?: number;
  /** Hero and slime clips. A hero without a take stands in its idle loop. */
  readonly playback?: MotionPlayback;
  /** A stationary rig without an idle clip holds the first frame of its run. */
  readonly holdRunStart?: boolean;
  readonly vitals: CombatVitals;
  readonly hit: boolean;
}

export interface SurvivalSceneFrame {
  readonly actors: readonly SurvivalActorFrame[];
  readonly tell?: { readonly position: Vec3; readonly opacity: number };
  readonly camera: CameraPose;
  /** Weapon swing for blade trails. */
  readonly swing: ReturnType<ReturnType<typeof createSurvivalPlayerPresentation>>['swing'];
}

/**
 * Engine-neutral survival scene: positions, facing, clips, vitals and camera for one frame.
 * Babylon, Three, Unity and Unreal apply the result with their own SDK objects.
 */
export function createSurvivalSceneFrames(
  source: SurvivalSceneSource,
  models: { hero: MotionClips; heroHeight: number; slime?: MotionClips },
) {
  const present = createSurvivalPlayerPresentation(
    source.hero,
    source.playerSlot,
    models.hero,
    (slot, target) => source.actionTargetPoint(slot, target),
  );
  return (input: SurvivalSceneInput): SurvivalSceneFrame => {
    const view = source.combatView;
    const { tick, runners } = view;
    const { position, subtick } = input;
    let tell: SurvivalSceneFrame['tell'];
    let swing: SurvivalSceneFrame['swing'];
    const actors = runners.map((runner): SurvivalActorFrame => {
      const slot = runner.slot;
      if (slot === source.playerSlot) {
        const frame = present({ ...input, view, action: source.action });
        swing = frame.swing;
        const idle = models.hero.has('idle');
        return {
          slot,
          kind: 'hero',
          visible: !runner.respawn,
          position: { x: position.x, y: input.height, z: position.z },
          yaw: frame.yaw,
          ...(!frame.playback && !idle && { holdRunStart: true }),
          playback: frame.playback ?? {
            pose: {
              clip: idle ? 'idle' : frame.run,
              seconds: idle ? input.seconds : 0,
              loop: true,
            },
          },
          vitals: healthMeter(runner, tick),
          hit: survivalTargetHit(view, slot),
        };
      }
      const point = runner.respawn ? runner : source.positionAfter(runner, subtick);
      if (slot === 1 && source.encounter === 'slime' && models.slime) {
        const enemy = survivalSlimeFrame(
          view,
          runner,
          models.slime,
          point,
          subtick,
          input.reducedMotion,
        );
        if (enemy.tellOpacity !== undefined)
          tell = { position: { ...enemy.position, y: 0 }, opacity: enemy.tellOpacity };
        return {
          slot,
          kind: 'slime',
          visible: !!enemy.playback,
          position: enemy.position,
          ...(enemy.yaw !== undefined && { yaw: enemy.yaw }),
          ...(enemy.playback && {
            playback: {
              pose: enemy.playback.loop
                ? { ...enemy.playback, loop: true }
                : { clip: enemy.playback.clip, seconds: enemy.playback.seconds },
            },
          }),
          vitals: enemy.vitals,
          hit: survivalTargetHit(view, slot),
        };
      }
      return {
        slot,
        kind: 'target',
        visible: !runner.respawn,
        position: { x: point.x, y: combatantHeight(runner, subtick), z: point.z },
        vitals: healthMeter(runner, tick),
        hit: survivalTargetHit(view, slot),
      };
    });
    return {
      actors,
      ...(tell && { tell }),
      camera: survivalCameraPose(position, models.heroHeight),
      swing,
    };
  };
}
