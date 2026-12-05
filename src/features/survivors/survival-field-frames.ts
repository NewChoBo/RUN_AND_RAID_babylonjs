import type { HeroPractice } from '#game/survivors/hero-practice.ts';
import { FrameTickClock } from '#game/session/frame-tick-clock.ts';
import type { SurvivalStage } from '../../platform/browser/rendering/survivors/survival-view.ts';
import type { createCombatNumbers } from '../../ui/combat-numbers.ts';
import type { SurvivalFieldInput } from './survival-field-input.ts';
import type { SurvivalLook } from '#presentation/survivors/survival-camera.ts';

interface FrameHooks {
  /** Whether the practice runs now. It stands still under settings and while hidden. */
  active(): boolean;
  /** The practice reached a new tick. */
  ticked(): void;
  /** Runs before each frame is presented. */
  refreshAim(): void;
  drawCombatNumbers: ReturnType<typeof createCombatNumbers>;
  /** Lay the fog of war over the presented frame. */
  drawFog(field: SurvivalStage): void;
  /** Where a third-person camera looks now; undefined for the quarter view. */
  look(): SurvivalLook | undefined;
}

/**
 * The frame loop of the survival field. It steps the practice in whole ticks with the commands
 * of `input` and presents the hero between the last two ticks.
 */
export function createSurvivalFieldFrames(
  practice: HeroPractice,
  input: SurvivalFieldInput,
  { active, ticked, refreshAim, drawCombatNumbers, drawFog, look }: FrameHooks,
) {
  const clock = new FrameTickClock();
  let seconds = 0;
  let seenTick = -1;
  let previous = practice.position;
  let previousHeight = 0;

  function step() {
    previous = practice.position;
    previousHeight = practice.height;
    practice.step(input.take());
  }

  return {
    /** Leave out the time until the next frame. Call when the practice stops or resumes. */
    rest: () => clock.restart(),
    /** Advance the practice by the time since the last frame and present it. */
    render(field: SurvivalStage) {
      const elapsed = clock.frame(performance.now());
      if (!active()) return;
      const dt = Math.min(0.1, elapsed / 1000);
      seconds += dt;
      const blend = clock.advance(dt, practice.tickRate, active, step);
      const position = practice.position;
      const delta = { x: position.x - previous.x, z: position.z - previous.z };
      if (seenTick !== practice.tick) {
        seenTick = practice.tick;
        ticked();
      }
      refreshAim();
      field.present({
        position: { x: previous.x + delta.x * blend, z: previous.z + delta.z * blend },
        delta,
        height: previousHeight + (practice.height - previousHeight) * blend,
        seconds,
        dt,
        subtick: blend,
        look: look(),
      });
      drawFog(field);
      drawCombatNumbers(
        practice.combatView.healthChanges,
        practice.tick + blend,
        practice.playerSlot,
        practice.tickRate,
        field.projectHealthChange,
      );
    },
    /** Present the practice as it stands, without advancing it. */
    still(field: SurvivalStage) {
      field.present({
        position: practice.position,
        delta: { x: 0, z: 0 },
        height: practice.height,
        seconds,
        dt: 0,
        subtick: 0,
        look: look(),
      });
      drawFog(field);
    },
  };
}
