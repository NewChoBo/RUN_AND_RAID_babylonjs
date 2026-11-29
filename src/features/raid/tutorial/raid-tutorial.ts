import { raidRunnerHeight } from '../../../game/raid/movement/runner-motion.ts';
import type { RaidPoint, RaidView, Skill } from '../../../game/raid/raid-view.ts';

export const raidTutorialSteps = [
  'move',
  'walk',
  'jump',
  'basic',
  'aim',
  'skill',
  'ultimate',
] as const;
export type RaidTutorialStep = (typeof raidTutorialSteps)[number] | 'complete';

export class RaidTutorial {
  #index = 0;
  readonly #initialX: number;
  #jumped = false;

  constructor(start: RaidPoint) {
    this.#initialX = start.x;
  }

  get current(): RaidTutorialStep {
    return raidTutorialSteps[this.#index] ?? 'complete';
  }

  advance(view: RaidView, slot: number): RaidTutorialStep | undefined {
    const goal = this.current;
    const training = view.training;
    if (goal === 'complete' || !training?.tutorial) return;
    const runner = view.runners[slot]!;
    const hit = (skill: Skill | 'basic') =>
      view.healthChanges.some(
        (change) =>
          change.tick === view.tick &&
          change.from === slot &&
          change.target === training.dummySlot &&
          change.skill === skill &&
          change.amount < 0,
      );
    let done: boolean;
    switch (goal) {
      case 'move':
        done = Math.abs(runner.x - this.#initialX) >= 1.2;
        break;
      case 'walk':
        done = runner.brake >= 0.5 && runner.appliedBrake >= 0.5 && !runner.leap && !runner.dash;
        break;
      case 'jump':
        this.#jumped ||= runner.jumping > 0 && raidRunnerHeight(runner) > 0;
        done = this.#jumped && runner.jumping === 0 && raidRunnerHeight(runner) === 0;
        break;
      case 'basic':
        done = hit('basic');
        break;
      case 'aim':
        done = hit(1);
        break;
      case 'skill':
        done = hit(0);
        break;
      case 'ultimate':
        done = hit(3);
        break;
    }
    if (done) {
      this.#index++;
      return this.current;
    }
  }
}
