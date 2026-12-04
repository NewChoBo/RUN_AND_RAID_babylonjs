import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  slimeHeadHeight,
  survivalHealthBars,
  survivalPracticeTarget,
} from '#content/survivors/field-assets.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type {
  CombatAction,
  CombatAim,
  CombatantView,
  CombatTarget,
} from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { PracticeEncounter } from '#game/survivors/practice-session.ts';
import { slime } from '#game/survivors/slime.ts';
import type { MotionClips, MotionPlayback } from '../actors/combat-motion.ts';
import { LayeredPoseResolver, type LayeredPose } from '../actors/layered-pose.ts';
import type { ActorBox } from '@run-and-raid/engine-core/contract/report.ts';
import { healthMeter, type CombatVitals } from '../combat/health-display.ts';
import { survivalSlimeFrame, survivalTargetHit } from './survival-actor-frame.ts';
import { survivalCameraPose } from './survival-camera.ts';
import { createSurvivalPlayerPresentation } from './survival-player-presentation.ts';

/** What the survival scene reads from the running practice session. */
export interface SurvivalSceneSource {
  readonly hero: HeroId;
  readonly playerSlot: number;
  readonly encounter: PracticeEncounter;
  readonly combatView: CombatView;
  readonly action: CombatAction | undefined;
  positionAfter(runner: CombatantView, ticks: number): SurvivalPosition;
  actionTargetPoint(slot: number, target: CombatTarget): Readonly<SurvivalPosition> | undefined;
}

/** What a renderer reports about the models it loaded. Lengths are in metres. */
export interface SurvivalModels {
  readonly hero: MotionClips;
  readonly heroHeight: number;
  readonly slime?: MotionClips;
  /** Aim boxes around each model's origin. The practice target's box is shared content. */
  readonly boxes: { readonly hero: ActorBox; readonly slime?: ActorBox };
}

export interface SurvivalFrameInput {
  /** The player's interpolated ground position and the last tick's movement. */
  readonly position: SurvivalPosition;
  readonly delta: SurvivalPosition;
  readonly height: number;
  /** Continuous presentation clock for looping clips. */
  readonly seconds: number;
  /** Seconds since the previous frame, for pose cross-fades. */
  readonly dt: number;
  /** Fraction of the next simulation tick, used to interpolate other actors. */
  readonly subtick: number;
  /** The skill aim being previewed. The hero turns to face it. */
  readonly aim?: CombatAim | null;
  readonly reducedMotion: boolean;
}

export interface SurvivalActorFrame {
  readonly slot: number;
  readonly kind: 'hero' | 'slime' | 'target';
  readonly visible: boolean;
  readonly position: Vec3;
  /** Absent while the actor keeps the facing it had. */
  readonly yaw?: number;
  /** Clip samples to apply to the model's bones this frame. */
  readonly pose?: LayeredPose;
  /** The take behind `pose`, for Babylon's own mixer until it applies pose layers. */
  readonly playback?: MotionPlayback;
  /** A stationary rig without an idle clip holds the first frame of its run. */
  readonly holdRunStart?: boolean;
  readonly vitals: CombatVitals;
  readonly hit: boolean;
  /** Whether the actor stands on the field and darkens the ground under it. */
  readonly shadow: boolean;
  /** Height of the health bar and damage numbers above `position`. */
  readonly barHeight: number;
  /** Size of the health bar. Practice targets have none. */
  readonly bar?: { readonly width: number; readonly thickness: number; readonly ally: boolean };
}

export interface SurvivalFrame {
  readonly camera: CameraPose;
  /** Indexed by combat slot. */
  readonly actors: readonly SurvivalActorFrame[];
  /** Ground ring warning of the slime's melee attack. */
  readonly tell?: { readonly position: Vec3; readonly radius: number; readonly opacity: number };
  readonly aim?: CombatAim;
  /** Weapon swing for blade trails. */
  readonly swing: ReturnType<ReturnType<typeof createSurvivalPlayerPresentation>>['swing'];
  /** The clock values the frame was built for, for effects that sample the combat view. */
  readonly seconds: number;
  readonly dt: number;
  readonly subtick: number;
  readonly reducedMotion: boolean;
}

/** Cross-fade length when an actor's body take changes. */
export const SURVIVAL_POSE_TRANSITION = 0.1;

/**
 * The survival scene for one rendered frame: camera, actors with resolved poses, vitals, bars and
 * the aim preview. Every renderer applies the same frame with its own SDK objects.
 */
export function createSurvivalFrames(
  source: SurvivalSceneSource,
  models: Pick<SurvivalModels, 'hero' | 'heroHeight' | 'slime'>,
) {
  const present = createSurvivalPlayerPresentation(
    source.hero,
    source.playerSlot,
    models.hero,
    (slot, target) => source.actionTargetPoint(slot, target),
  );
  const resolvers = new Map<number, LayeredPoseResolver>();
  function pose(slot: number, clips: MotionClips, playback: MotionPlayback, dt: number) {
    let resolver = resolvers.get(slot);
    if (!resolver)
      resolvers.set(slot, (resolver = new LayeredPoseResolver(clips, SURVIVAL_POSE_TRANSITION)));
    const layers = resolver.resolve(playback, dt);
    return layers && { pose: layers };
  }
  const bars = survivalHealthBars;

  return (input: SurvivalFrameInput): SurvivalFrame => {
    const view = source.combatView;
    const { tick, runners } = view;
    const { position, subtick, dt } = input;
    const aimYaw = input.aim ? combatAimFacing(input.aim) : undefined;
    let tell: SurvivalFrame['tell'];
    let swing: SurvivalFrame['swing'];
    const actors = runners.map((runner): SurvivalActorFrame => {
      const slot = runner.slot;
      if (slot === source.playerSlot) {
        const frame = present({ ...input, aimYaw, view, action: source.action });
        swing = frame.swing;
        const idle = models.hero.has('idle');
        const playback: MotionPlayback = frame.playback ?? {
          pose: {
            clip: idle ? 'idle' : frame.run,
            seconds: idle ? input.seconds : 0,
            loop: true,
          },
        };
        return {
          slot,
          kind: 'hero',
          visible: !runner.respawn,
          position: { x: position.x, y: input.height, z: position.z },
          yaw: frame.yaw,
          ...pose(slot, models.hero, playback, dt),
          playback,
          ...(!frame.playback && !idle && { holdRunStart: true }),
          vitals: healthMeter(runner, tick),
          hit: survivalTargetHit(view, slot),
          shadow: !runner.respawn,
          barHeight: models.heroHeight + bars.hero.lift,
          bar: { width: bars.hero.width, thickness: bars.hero.thickness, ally: true },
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
          tell = {
            position: { ...enemy.position, y: 0 },
            radius: slime.reach,
            opacity: enemy.tellOpacity,
          };
        const playback: MotionPlayback | undefined = enemy.playback && {
          pose: enemy.playback.loop
            ? { ...enemy.playback, loop: true }
            : { clip: enemy.playback.clip, seconds: enemy.playback.seconds },
        };
        return {
          slot,
          kind: 'slime',
          visible: !!playback,
          position: enemy.position,
          ...(enemy.yaw !== undefined && { yaw: enemy.yaw }),
          ...(playback && { ...pose(slot, models.slime, playback, dt), playback }),
          vitals: enemy.vitals,
          hit: survivalTargetHit(view, slot),
          shadow: !runner.respawn,
          barHeight: slimeHeadHeight,
          bar: { width: bars.enemy.width, thickness: bars.enemy.thickness, ally: false },
        };
      }
      return {
        slot,
        kind: 'target',
        visible: !runner.respawn,
        position: { x: point.x, y: combatantHeight(runner, subtick), z: point.z },
        vitals: healthMeter(runner, tick),
        hit: survivalTargetHit(view, slot),
        shadow: !runner.respawn,
        barHeight: survivalPracticeTarget.box.head,
      };
    });
    return {
      camera: survivalCameraPose(position, models.heroHeight),
      actors,
      ...(tell && { tell }),
      ...(input.aim && { aim: input.aim }),
      swing,
      seconds: input.seconds,
      dt,
      subtick,
      reducedMotion: input.reducedMotion,
    };
  };
}
