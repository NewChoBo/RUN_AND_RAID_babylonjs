import { heroMotionProfile } from '#content/combat/hero-motion.ts';
import {
  activeJumpTicks,
  isAirborne,
  leapTravelTicks,
  standardJumpTicks,
} from '#game/combat/air-timing.ts';
import { combatActionFacing, pointFacing } from '#game/combat/combat-facing.ts';
import type {
  CombatAction,
  CombatantView,
  CombatPoint,
  CombatTarget,
  Skill,
} from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { CombatActionPlayback, combatTakeSeconds } from './combat-action-playback.ts';
import { airJumpTime, type ModelMotion } from './model-motion.ts';

const skills = ['pulse', 'bolt', 'field', 'fury'] as const;

type Clips = Pick<ModelMotion, 'duration' | 'has'>;
type StanceClip = 'basic' | 'run' | 'jump' | 'dash';
type MotionPose = { clip: string; seconds: number; loop?: true };
type LeapTake = { clip: string; start: number };
interface MotionFrame {
  pose?: MotionPose;
  cue?: CombatAction;
  lookTarget?: CombatTarget;
  swing?: CombatAction | NonNullable<CombatantView['spin']>;
  stride?: true;
  groundedStun: boolean;
}
interface MotionClock {
  tick: number;
  subtick: number;
  settlingLeap?: LeapTake;
}

/** Each rendered combatant follows its own action history and equipped animation clips. */
export class CombatMotion {
  private readonly profile: ReturnType<typeof heroMotionProfile>;
  private readonly playback = new CombatActionPlayback();

  constructor(hero: HeroId) {
    this.profile = heroMotionProfile(hero);
  }

  private usable(motion: Clips, name: string) {
    return motion.has(name) ? name : motion.has('basic') ? 'basic' : 'run';
  }

  skillClip(motion: Clips, skill: Skill) {
    return this.usable(motion, skills[skill]);
  }

  stanceClip(motion: Clips | undefined, runner: CombatantView, kind: StanceClip, fallback: string) {
    const alternate = this.profile.shield?.[kind];
    return runner.heroView.shieldMode && alternate && motion?.has(alternate) ? alternate : fallback;
  }

  resolve(
    motion: Clips | undefined,
    runner: CombatantView,
    actions: readonly CombatAction[],
    clock: MotionClock,
  ): MotionFrame {
    const { tick, subtick, settlingLeap } = clock;
    const { tickRate, heroView, dash, leap, spin, air } = runner;
    const now = tick + subtick;
    const groundedStun = runner.stunned > 0 && !runner.jumping && !leap;
    if (!motion) return { groundedStun };
    let take = this.playback.update(actions, runner.slot, now, tickRate, (cue) => {
      const { skill } = cue;
      let clip =
        skill === 'basic'
          ? this.stanceClip(motion, runner, 'basic', 'basic')
          : (this.profile.castClips ?? skills)[skill];
      const combo = this.profile.comboClipPrefix;
      const finisher = this.profile.finisher;
      if (combo && cue.comboStep && cue.comboStep > 1 && motion.has(combo + cue.comboStep))
        clip = combo + cue.comboStep;
      if (finisher && cue.phase === 'spin' && skill === finisher.skill && motion.has(finisher.clip))
        clip = finisher.clip;
      if (this.profile.dashCastClip && cue.phase === 'dash')
        clip = this.stanceClip(motion, runner, 'dash', this.profile.dashCastClip);
      const start =
        skill === this.profile.continueLeapSkill && cue.phase === 'ground'
          ? cue.tick - leapTravelTicks(tickRate)
          : cue.tick;
      clip = this.usable(motion, clip);
      const fitted = this.profile.fittedSpin;
      return {
        clip,
        duration: fitted?.skill === skill ? fitted.seconds : motion.duration(clip),
        start,
      };
    });
    if (take?.cue.skill === 'basic' && isAirborne(runner)) {
      this.playback.endBasicPose();
      take = undefined;
    }
    const frame: MotionFrame = { groundedStun, cue: take?.cue };
    if (groundedStun) return frame;
    if (leap) {
      if (take?.cue.skill === leap.skill) frame.lookTarget = take.cue.trackedTarget;
      frame.pose = {
        clip: this.skillClip(motion, leap.skill),
        seconds: (leap.elapsed + subtick) / tickRate,
      };
    } else if (
      settlingLeap &&
      (now - settlingLeap.start) / tickRate < motion.duration(settlingLeap.clip)
    ) {
      frame.pose = { clip: settlingLeap.clip, seconds: (now - settlingLeap.start) / tickRate };
    } else if (dash && !(take?.cue.skill === dash.skill && take.cue.comboStep)) {
      frame.lookTarget =
        dash.target ?? (take?.cue.skill === dash.skill ? take.cue.trackedTarget : undefined);
      const clip = this.stanceClip(motion, runner, 'dash', skills[dash.skill]);
      frame.pose = {
        clip: this.usable(motion, clip),
        seconds: (dash.elapsed + subtick) / tickRate,
      };
    } else if (heroView.rootedTicks && heroView.rootDuration && this.profile.finisher) {
      const { clip, skill } = this.profile.finisher;
      frame.pose = {
        clip: motion.has(clip) ? clip : this.skillClip(motion, skill),
        seconds: (heroView.rootDuration - heroView.rootedTicks + subtick) / tickRate,
      };
      frame.swing = actions.find(
        (cue) => cue.slot === runner.slot && cue.phase === 'spin' && cue.skill === skill,
      );
    } else if (spin) {
      const clip = this.skillClip(motion, spin.skill);
      const elapsed = spin.duration - spin.remaining + subtick;
      frame.pose = {
        clip,
        seconds:
          this.profile.fittedSpin?.skill === spin.skill
            ? (elapsed / spin.duration) * motion.duration(clip)
            : elapsed / tickRate,
        loop: true,
      };
      frame.swing = spin;
    } else {
      const airJump = airJumpTime(motion, air, tickRate, subtick);
      const jet = this.profile.jet;
      const sustained = this.profile.sustained;
      if (airJump !== undefined && !take) {
        frame.pose = { clip: 'airJump', seconds: airJump };
      } else if (air && !take && runner.jetFuel !== undefined && jet && motion.has(jet.rise)) {
        frame.pose = {
          clip: air.speed >= 0 ? jet.rise : jet.fall,
          seconds: (air.elapsed + subtick) / tickRate,
          loop: true,
        };
      } else if (take && take.cue.skill !== this.profile.dashOnlySkill) {
        frame.lookTarget = take.cue.trackedTarget;
        frame.pose = {
          clip: take.clip,
          seconds: combatTakeSeconds(take, now, tickRate),
        };
        if (
          !dash &&
          !air &&
          !runner.jumping &&
          take.clip !== 'run' &&
          take.cue.phase !== 'dash' &&
          take.cue.phase !== 'spin' &&
          !(take.cue.phase === 'ground' && take.cue.skill === this.profile.continueLeapSkill)
        )
          frame.stride = true;
        if (take.clip !== 'run' && take.cue.phase !== 'spin') frame.swing = take.cue;
      } else if (runner.jumping) {
        const elapsed = air
          ? Math.min(air.elapsed + subtick, standardJumpTicks(tickRate) - 1)
          : activeJumpTicks(runner) - runner.jumping + subtick;
        frame.pose = {
          clip: this.stanceClip(motion, runner, 'jump', 'jump'),
          seconds: elapsed / tickRate,
        };
      } else if (heroView.orbTicks && sustained && motion.has(sustained.clip)) {
        const elapsed = sustained.seconds - (heroView.orbTicks - subtick) / tickRate;
        frame.pose = {
          clip: sustained.clip,
          seconds: Math.max(0, elapsed - motion.duration(sustained.intro)),
          loop: true,
        };
      }
    }
    return frame;
  }
}

type GaitPose = { clip: string; seconds: number; cycleSeconds?: number };

/** A held movement direction does not turn the actor back when an action ends. */
export class CombatHeading {
  private tick = -1;
  private deaths = 0;
  private movementYaw?: number;
  private yaw = 0;

  update(
    runner: CombatantView,
    tick: number,
    movementFacing: number,
    actionFacing: number | undefined,
  ) {
    if (tick < this.tick || runner.deaths !== this.deaths) {
      this.yaw = 0;
      this.movementYaw = undefined;
    }
    this.tick = tick;
    this.deaths = runner.deaths;
    const movementYaw = runner.steeringStrength > 0 ? runner.yaw : undefined;
    if (actionFacing !== undefined) this.yaw = actionFacing;
    else if (movementYaw !== undefined && movementYaw !== this.movementYaw)
      this.yaw = movementFacing;
    this.movementYaw = movementYaw;
    return this.yaw;
  }
}

export function combatPoseFacing(
  runner: CombatantView,
  frame: MotionFrame,
  from: CombatPoint,
  targetPoint: (target: CombatTarget) => CombatPoint | undefined,
  fallback?: CombatAction,
) {
  if (frame.groundedStun) return;
  const target = frame.lookTarget;
  const point = target === undefined ? undefined : targetPoint(target);
  const cue = frame.cue ?? fallback;
  return (
    (point && pointFacing(from, point)) ??
    combatActionFacing(
      runner,
      cue?.trackedTarget === undefined || target !== undefined ? cue : undefined,
    )
  );
}

export function sampleCombatPose(
  motion: ModelMotion,
  frame: MotionFrame,
  dt: number,
  gait?: GaitPose,
) {
  const { pose } = frame;
  if (pose?.loop) motion.loop(pose.clip, pose.seconds, dt);
  else if (pose) motion.once(pose.clip, pose.seconds, dt);
  if (gait && (!pose || frame.stride)) {
    motion.gait(gait.clip, gait.seconds, dt, gait.cycleSeconds, !!pose);
  } else if (pose && frame.stride) motion.plantFeet();
  return !!(pose || gait);
}
