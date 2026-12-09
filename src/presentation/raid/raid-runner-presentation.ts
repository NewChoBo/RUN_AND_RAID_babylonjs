import type { HeroId } from '#game/heroes/hero-id.ts';
import { activeCombatAction } from '#game/combat/combat-facing.ts';
import { raidMovementFacing } from '#game/raid/movement/raid-facing.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { brakeAfter } from '#game/combat/movement/movement-input.ts';
import { raidCorpsePose } from '#game/raid/movement/runner-motion.ts';
import type {
  CombatAction,
  CombatPoint,
  CombatantView,
  CombatTarget,
  Team,
} from '#game/combat/combat-state.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  type MotionClips,
  type MotionFrame,
  type CombatMotionPlayback,
} from '../actors/combat-motion.ts';
import { healthMeter } from '../combat/hud/health-display.ts';
import { raidGaitCycle } from './raid-gait.ts';

export const raidRunnerGroundRing = {
  outerDiameter: 0.9375,
  bandWidth: 0.0525,
  height: 0.055,
} as const;

export function raidRunnerBody(
  runner: CombatantView,
  point: CombatPoint,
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
    position: { x, y: corpse ? 0 : combatantHeight(runner, subtick), z },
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
  combat(playback: CombatMotionPlayback, dt: number): void;
}

interface MotionInput {
  runner: CombatantView;
  point: CombatPoint;
  actions: readonly CombatAction[];
  tick: number;
  subtick: number;
  dt: number;
  targetPoint(target: CombatTarget): CombatPoint | undefined;
  clips?: MotionClips;
  outfit?: string;
  corpseSeconds?: number;
  aimFacing?: number;
  waitingSeconds?: number;
  endingSeconds?: number;
}

export function createRaidRunnerMotion(hero: HeroId, animate: RaidRunnerAnimation) {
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
      const groundedStagger =
        !!runner.staggered && !runner.stunned && !runner.leap && !runner.jumping;
      if (runner.leap && clips)
        endingLeap = {
          clip: combat.skillClip(clips, runner.leap.skill),
          start: tick - runner.leap.elapsed,
        };
      else if (endingSeconds === undefined) endingLeap = undefined;
      const frame: MotionFrame = groundedStagger
        ? { groundedStun: false }
        : combat.resolve(clips, runner, actions, {
            tick,
            subtick,
            preferSkillPose: true,
            settlingLeap: endingSeconds === undefined ? undefined : endingLeap,
          });
      const now = tick + subtick;
      if (!groundedStagger) {
        const actionFacing = combatPoseFacing(
          runner,
          frame,
          point,
          targetPoint,
          activeCombatAction(actions, runner.slot, now),
        );
        const front = heading.update(runner, tick, raidMovementFacing(runner), actionFacing);
        const facing = actionFacing ?? (frame.groundedStun ? undefined : aimFacing);
        const previous = animate.yaw();
        const turn = front - previous;
        animate.face(
          facing ??
            previous + Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 20)),
        );
      }

      if (!clips) return groundedStagger ? undefined : { swing: frame.swing };
      // Raid actions own the whole skeleton, including the attack's original footwork.
      if (frame.pose) {
        animate.combat({ pose: frame.pose }, dt);
        return { swing: frame.swing };
      }
      const controlled = frame.groundedStun || groundedStagger;
      // Between actions the road advances even at a fixed position relative to the wagon.
      if (endingSeconds === undefined) {
        const brake = brakeAfter(runner, subtick);
        const run = combat.stanceClip(clips, runner, 'run', 'run');
        const walk = runner.slowed > 0 || brake >= 0.5;
        const clip = walk && run === 'run' && clips.has('walk') ? 'walk' : run;
        // Rildin's default run repeats in about 0.70 s in match footage.
        const runSeconds =
          run === 'run' && hero === 'rildin' && (!outfit || outfit === 'rildin/default')
            ? 0.7
            : clips.duration(run);
        const takeSeconds = clip === run ? runSeconds : clips.duration(clip);
        const gait = {
          clip,
          seconds: now / runner.tickRate + runner.slot * 0.13,
          cycleSeconds: raidGaitCycle(runSeconds, takeSeconds, brake, runner.side),
        };
        animate.combat(
          controlled && clips.has('idle') ? { pose: { clip: 'idle', seconds: 0 }, gait } : { gait },
          dt,
        );
      } else {
        animate.idle(controlled ? 0 : endingSeconds, controlled ? undefined : dt);
      }
      return groundedStagger ? undefined : { swing: frame.swing };
    },
  };
}
