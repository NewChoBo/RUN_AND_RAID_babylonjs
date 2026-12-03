import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import { raidActiveAction, raidMovementFacing } from '#game/raid/movement/raid-facing.ts';
import {
  raidBrakeAfter,
  raidCorpsePose,
  raidRunnerHeight,
} from '#game/raid/movement/runner-motion.ts';
import type { RaidAction, RaidPoint, RaidRunner, RaidTarget, Team } from '#game/raid/raid-view.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  selectMotionPlayback,
  type MotionClips,
  type MotionGait,
  type MotionPlayback,
} from '../actors/combat-motion.ts';
import { healthMeter } from '../combat/health-display.ts';
import { raidGaitCycle, raidGaitMovement } from './raid-gait.ts';

export function raidRunnerBody(
  runner: RaidRunner,
  point: RaidPoint,
  tick: number,
  subtick: number,
  team: Team,
  endingSeconds?: number,
  clips?: MotionClips,
) {
  const ally = runner.team === team;
  if (!ally && (runner.heroView.concealedUntil ?? 0) > tick) return null;
  const corpse = raidCorpsePose(runner, endingSeconds === undefined ? subtick : 0);
  const corpseSeconds = corpse ? corpse.seconds + (endingSeconds ?? 0) : undefined;
  const { x, z } = corpse ?? point;
  return {
    ally,
    position: { x, y: corpse ? 0 : raidRunnerHeight(runner, subtick), z },
    corpseSeconds,
    pitch:
      corpseSeconds !== undefined && !clips?.has('death')
        ? (-Math.PI / 2) * Math.min(1, corpseSeconds / 0.6)
        : 0,
    vitals: healthMeter(runner, tick),
  };
}

/** The renderer implements clip playback and yaw in its own coordinate space. */
export interface RaidRunnerAnimation {
  yaw(): number;
  face(yaw: number): void;
  idle(seconds: number, blendSeconds?: number): void;
  death(seconds: number, dt: number, settled: boolean): void;
  combat(playback: MotionPlayback, dt: number): void;
}

interface MotionInput {
  runner: RaidRunner;
  point: RaidPoint;
  actions: readonly RaidAction[];
  tick: number;
  subtick: number;
  dt: number;
  targetPoint(target: RaidTarget): RaidPoint | undefined;
  clips?: MotionClips;
  outfit?: string;
  corpseSeconds?: number;
  aimFacing?: number;
  waitingSeconds?: number;
  endingSeconds?: number;
}

export function createRaidRunnerMotion(hero: RaidHero, animate: RaidRunnerAnimation) {
  let combat = new CombatMotion(hero);
  let heading = new CombatHeading();
  let settledDeath: MotionClips | undefined;
  let endingLeap: { clip: string; start: number } | undefined;
  function resetPlayback() {
    combat = new CombatMotion(hero);
    endingLeap = undefined;
    settledDeath = undefined;
  }

  return {
    resetPlayback,
    reset() {
      resetPlayback();
      heading = new CombatHeading();
    },
    draw({
      runner,
      point,
      actions,
      tick,
      subtick,
      dt,
      targetPoint,
      clips,
      outfit,
      corpseSeconds,
      aimFacing,
      waitingSeconds,
      endingSeconds,
    }: MotionInput) {
      if (corpseSeconds === undefined) settledDeath = undefined;
      if (waitingSeconds !== undefined) {
        endingLeap = undefined;
        animate.face(0);
        if (clips) animate.idle(waitingSeconds);
        return;
      }
      if (corpseSeconds !== undefined) {
        if (!clips) return;
        if (corpseSeconds < clips.duration('death')) {
          settledDeath = undefined;
          animate.death(corpseSeconds, dt, false);
        } else if (clips !== settledDeath) {
          animate.death(corpseSeconds, dt, true);
          settledDeath = clips;
        }
        return;
      }
      if (runner.staggered && !runner.stunned && !runner.leap && !runner.jumping) {
        if (clips) animate.idle(0);
        return;
      }
      if (runner.leap && clips)
        endingLeap = {
          clip: combat.skillClip(clips, runner.leap.skill),
          start: tick - runner.leap.elapsed,
        };
      else if (endingSeconds === undefined) endingLeap = undefined;
      const frame = combat.resolve(clips, runner, actions, {
        tick,
        subtick,
        settlingLeap: endingSeconds === undefined ? undefined : endingLeap,
      });
      const now = tick + subtick;
      const actionFacing = combatPoseFacing(
        runner,
        frame,
        point,
        targetPoint,
        raidActiveAction(actions, runner.slot, now),
      );
      const front = heading.update(runner, tick, raidMovementFacing(runner), actionFacing);
      const facing = actionFacing ?? (frame.groundedStun ? undefined : aimFacing);
      const previous = animate.yaw();
      const turn = front - previous;
      animate.face(
        facing ?? previous + Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 20)),
      );

      if (!clips) return { swing: frame.swing };
      let gait: MotionGait | undefined;
      if (
        endingSeconds === undefined &&
        !frame.groundedStun &&
        (!frame.pose || frame.stride) &&
        raidGaitMovement(runner, !!frame.pose)
      ) {
        const brake = raidBrakeAfter(runner, subtick);
        const run = combat.stanceClip(clips, runner, 'run', 'run');
        const walk = runner.slowed > 0 || brake >= 0.5;
        const clip = walk && run === 'run' && clips.has('walk') ? 'walk' : run;
        // Rildin's default run repeats in about 0.70 s in match footage.
        const runSeconds =
          run === 'run' && hero === 'rildin' && (!outfit || outfit === 'rildin/default')
            ? 0.7
            : clips.duration(run);
        const takeSeconds = clip === run ? runSeconds : clips.duration(clip);
        gait = {
          clip,
          seconds: now / runner.tickRate + runner.slot * 0.13,
          cycleSeconds: raidGaitCycle(runSeconds, takeSeconds, brake, runner.side),
        };
      }
      const playback = selectMotionPlayback(frame, gait);
      if (playback) animate.combat(playback, dt);
      else
        animate.idle(
          endingSeconds ?? 0,
          !frame.groundedStun && endingSeconds !== undefined ? dt : undefined,
        );
      return { swing: frame.swing };
    },
  };
}
