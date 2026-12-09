import { clipStrikeSeconds } from '#content/combat/attack-timing.ts';
import { heroMotionProfile } from '#content/combat/hero-motion.ts';
import {
  activeJumpTicks,
  isAirborne,
  leapTravelTicks,
  standardJumpTicks,
} from '#game/combat/movement/air-timing.ts';
import { combatActionFacing, pointFacing } from '#game/combat/combat-facing.ts';
import type {
  CombatAction,
  CombatantView,
  CombatPoint,
  CombatTarget,
  Skill,
} from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { AirMovement } from '#game/pawn/movement/air-movement.ts';
import { CombatActionPlayback, combatTakeSeconds } from './combat-action-playback.ts';

const skills = ['pulse', 'bolt', 'field', 'fury'] as const;

export interface MotionClips {
  duration(name: string): number;
  has(name: string): boolean;
}
type StanceClip = 'basic' | 'run' | 'jump' | 'dash';
type MotionPose = { clip: string; seconds: number; loop?: true };
type LeapTake = { clip: string; start: number };
export interface MotionFrame {
  pose?: MotionPose;
  cue?: CombatAction;
  lookTarget?: CombatTarget;
  swing?: CombatAction | NonNullable<CombatantView['spin']>;
  stride?: true;
  groundedStun: boolean;
}
export interface MotionGait {
  clip: string;
  seconds: number;
  cycleSeconds?: number;
}

export interface CombatMotionPlayback {
  pose?: MotionPose;
  gait?: MotionGait;
  plantFeet?: never;
}

export type MotionPlayback =
  CombatMotionPlayback | { pose: MotionPose; gait?: never; plantFeet: true };

export class GaitPlayback<Clip> {
  private clip?: Clip;
  private seconds = 0;
  private phase = 0;
  layered = false;

  reset() {
    this.clip = undefined;
    this.layered = false;
  }

  advance(clip: Clip, seconds: number, cycle: number, playing: Clip | undefined, layered: boolean) {
    // Keep the supporting foot in phase when braking changes the cycle or the take.
    this.phase =
      this.clip !== undefined &&
      (playing === this.clip || this.layered || layered) &&
      seconds >= this.seconds
        ? (this.phase + (seconds - this.seconds) / cycle) % 1
        : (seconds % cycle) / cycle;
    this.clip = clip;
    this.seconds = seconds;
    this.layered = layered;
    return this.phase;
  }
}

export function selectMotionPlayback(
  frame: MotionFrame,
  gait?: MotionGait,
): CombatMotionPlayback | undefined {
  const { pose, stride } = frame;
  const movement = !pose || stride ? gait : undefined;
  if (!pose && !movement) return;
  return { pose, gait: movement };
}

interface MotionClock {
  tick: number;
  subtick: number;
  settlingLeap?: LeapTake;
  preferSkillPose?: boolean;
}

export function airJumpTime(
  motion: Pick<MotionClips, 'has'> | undefined,
  air: Readonly<AirMovement> | null,
  tickRate: number,
  subtick: number,
) {
  if (air?.second && motion?.has('airJump')) return (air.elapsed + subtick) / tickRate;
}

/** Each rendered combatant follows its own action history and equipped animation clips. */
export class CombatMotion {
  private readonly hero: HeroId;
  private readonly profile: ReturnType<typeof heroMotionProfile>;
  private readonly playback = new CombatActionPlayback();

  constructor(hero: HeroId) {
    this.hero = hero;
    this.profile = heroMotionProfile(hero);
  }

  private usable(motion: MotionClips, name: string) {
    return motion.has(name) ? name : motion.has('basic') ? 'basic' : 'run';
  }

  skillClip(motion: MotionClips, skill: Skill) {
    return this.usable(motion, skills[skill]);
  }

  stanceClip(
    motion: MotionClips | undefined,
    combatant: CombatantView,
    kind: StanceClip,
    fallback: string,
  ) {
    const alternate = this.profile.shield?.[kind];
    return combatant.heroView.shieldMode && alternate && motion?.has(alternate)
      ? alternate
      : fallback;
  }

  resolve(
    motion: MotionClips | undefined,
    combatant: CombatantView,
    actions: readonly CombatAction[],
    clock: MotionClock,
  ): MotionFrame {
    const { tick, subtick, settlingLeap } = clock;
    const { tickRate, heroView, dash, leap, spin, air } = combatant;
    const now = tick + subtick;
    const groundedStun = combatant.stunned > 0 && !combatant.jumping && !leap;
    if (!motion) return { groundedStun };
    let take = this.playback.update(actions, combatant.slot, now, tickRate, (cue) => {
      const { skill } = cue;
      let clip =
        skill === 'basic'
          ? this.stanceClip(motion, combatant, 'basic', 'basic')
          : (this.profile.castClips ?? skills)[skill];
      const combo = this.profile.comboClipPrefix;
      const finisher = this.profile.finisher;
      if (combo && cue.comboStep && cue.comboStep > 1 && motion.has(combo + cue.comboStep))
        clip = combo + cue.comboStep;
      if (finisher && cue.phase === 'spin' && skill === finisher.skill && motion.has(finisher.clip))
        clip = finisher.clip;
      if (this.profile.dashCastClip && cue.phase === 'dash')
        clip = this.stanceClip(motion, combatant, 'dash', this.profile.dashCastClip);
      const start =
        skill === this.profile.continueLeapSkill && cue.phase === 'ground'
          ? cue.tick - leapTravelTicks(tickRate)
          : cue.tick;
      // A movement-only cast is posed by its dash. A missing take uses locomotion or a basic.
      const finishBeforeAutoBasic =
        clock.preferSkillPose &&
        skill !== 'basic' &&
        skill !== this.profile.dashOnlySkill &&
        motion.has(clip);
      clip = this.usable(motion, clip);
      const fitted = this.profile.fittedSpin;
      return {
        clip,
        duration: fitted?.skill === skill ? fitted.seconds : motion.duration(clip),
        start,
        finishBeforeAutoBasic,
        ...(fitted?.skill !== skill && { strike: clipStrikeSeconds(this.hero, clip, skill) }),
      };
    });
    if (isAirborne(combatant)) {
      this.playback.endBasicPose();
      if (take?.cue.skill === 'basic') take = undefined;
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
      const clip = this.usable(
        motion,
        this.stanceClip(motion, combatant, 'dash', skills[dash.skill]),
      );
      const seconds = (dash.elapsed + subtick) / tickRate;
      const entry = dash.sustainRun ? motion.duration(clip) : Infinity;
      frame.pose =
        seconds >= entry
          ? {
              clip: this.usable(motion, this.stanceClip(motion, combatant, 'run', 'run')),
              seconds: seconds - entry,
              loop: true,
            }
          : { clip, seconds };
    } else if (heroView.rootedTicks && heroView.rootDuration && this.profile.finisher) {
      const { clip, skill } = this.profile.finisher;
      frame.pose = {
        clip: motion.has(clip) ? clip : this.skillClip(motion, skill),
        seconds: (heroView.rootDuration - heroView.rootedTicks + subtick) / tickRate,
      };
      frame.swing = actions.find(
        (cue) => cue.slot === combatant.slot && cue.phase === 'spin' && cue.skill === skill,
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
      } else if (air && !take && combatant.jetFuel !== undefined && jet && motion.has(jet.rise)) {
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
          !combatant.jumping &&
          take.clip !== 'run' &&
          !this.profile.fullBodyAttacks?.includes(take.cue.skill) &&
          take.cue.phase !== 'dash' &&
          take.cue.phase !== 'spin' &&
          !(take.cue.phase === 'ground' && take.cue.skill === this.profile.continueLeapSkill)
        )
          frame.stride = true;
        if (take.clip !== 'run' && take.cue.phase !== 'spin') frame.swing = take.cue;
      } else if (combatant.jumping) {
        const elapsed = air
          ? Math.min(air.elapsed + subtick, standardJumpTicks(tickRate) - 1)
          : activeJumpTicks(combatant) - combatant.jumping + subtick;
        frame.pose = {
          clip: this.stanceClip(motion, combatant, 'jump', 'jump'),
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

/** A held movement direction does not turn the actor back when an action ends. */
export class CombatHeading {
  private tick = -1;
  private deaths = 0;
  private movementYaw?: number;
  private yaw = 0;

  update(
    combatant: CombatantView,
    tick: number,
    movementFacing: number,
    actionFacing: number | undefined,
  ) {
    if (tick < this.tick || combatant.deaths !== this.deaths) {
      this.yaw = 0;
      this.movementYaw = undefined;
    }
    this.tick = tick;
    this.deaths = combatant.deaths;
    const movementYaw = combatant.steeringStrength > 0 ? combatant.yaw : undefined;
    if (actionFacing !== undefined) this.yaw = actionFacing;
    else if (movementYaw !== undefined && movementYaw !== this.movementYaw)
      this.yaw = movementFacing;
    this.movementYaw = movementYaw;
    return this.yaw;
  }
}

export function combatPoseFacing(
  combatant: CombatantView,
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
      combatant,
      cue?.trackedTarget === undefined || target !== undefined ? cue : undefined,
    )
  );
}
