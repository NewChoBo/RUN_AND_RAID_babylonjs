import { RAID_TUTORIAL_DUEL } from '../../../content/raid/battle/tutorial-duel.ts';
import type { RaidProjectile } from '../../../game/raid/combat/projectiles/raid-projectiles.ts';
import type { RaidPoint, RaidView, Skill } from '../../../game/raid/raid-view.ts';
import type { RaidSimulation } from '../../../game/raid/session/raid-simulation.ts';

export const raidTutorialSteps = [
  'move',
  'walk',
  'basic',
  'aim',
  'skill',
  'ultimate',
  'dodge',
  'duel',
] as const;
export type RaidTutorialStep =
  (typeof raidTutorialSteps)[number] | 'dodgeJump' | 'dodgeAir' | 'complete' | 'defeat';

export function raidTutorialInputMode(step?: RaidTutorialStep) {
  if (step === 'dodgeJump') return 'jump';
  if (step === 'dodge' || step === 'dodgeAir' || step === 'complete' || step === 'defeat')
    return 'blocked';
  return 'normal';
}

export class RaidTutorial {
  #step: RaidTutorialStep = 'move';
  readonly #initialX: number;
  #shot?: RaidProjectile;
  #nextShotAt: number = RAID_TUTORIAL_DUEL.firstShotTick;
  #knockoutAt?: number;

  constructor(start: RaidPoint) {
    this.#initialX = start.x;
  }

  get current() {
    return this.#step;
  }

  get frozen() {
    return this.#step === 'dodgeJump' || this.#step === 'complete' || this.#step === 'defeat';
  }

  get locksCombat() {
    return raidTutorialInputMode(this.#step) !== 'normal';
  }

  #go(step: RaidTutorialStep) {
    this.#step = step;
    return step;
  }

  resumeWithJump(jump: () => boolean) {
    if (this.#step !== 'dodgeJump' || !jump()) return;
    return this.#go('dodgeAir');
  }

  retry() {
    if (this.#step !== 'defeat') return false;
    this.#knockoutAt = undefined;
    this.#nextShotAt = RAID_TUTORIAL_DUEL.firstShotTick;
    this.#go('duel');
    return true;
  }

  beforeTick(solo: RaidSimulation, slot: number) {
    if (this.#step !== 'dodge' && this.#step !== 'duel') return;
    const { match } = solo;
    const { opponentSlot, shotIntervalTicks } = RAID_TUTORIAL_DUEL;
    const runner = match.runners[slot]!;
    const opponent = match.runners[opponentSlot]!;
    if (match.tick < this.#nextShotAt || runner.respawn || opponent.respawn) return;
    const dx = runner.x - opponent.x;
    const dz = runner.z - opponent.z;
    if (solo.dispatch(opponentSlot, 'cast', { skill: 0, dx, dz: dx === 0 && dz === 0 ? -1 : dz }))
      this.#nextShotAt = match.tick + shotIntervalTicks;
  }

  advance(view: RaidView, slot: number): RaidTutorialStep | undefined {
    if (this.frozen || !view.training?.tutorial) return;
    const runner = view.runners[slot]!;
    const hitDummy = (skill: Skill | 'basic') =>
      view.healthChanges.some(
        (change) =>
          change.tick === view.tick &&
          change.from === slot &&
          change.target === view.training!.dummySlot &&
          change.skill === skill &&
          change.amount < 0,
      );
    switch (this.#step) {
      case 'move':
        if (Math.abs(runner.x - this.#initialX) >= 1.2) return this.#go('walk');
        break;
      case 'walk':
        if (runner.brake >= 0.5 && runner.appliedBrake >= 0.5 && !runner.leap && !runner.dash)
          return this.#go('basic');
        break;
      case 'basic':
        if (hitDummy('basic')) return this.#go('aim');
        break;
      case 'aim':
        if (hitDummy(1)) return this.#go('skill');
        break;
      case 'skill':
        if (hitDummy(0)) return this.#go('ultimate');
        break;
      case 'ultimate':
        if (hitDummy(3)) return this.#go('dodge');
        break;
      case 'dodge': {
        const shot = view.projectiles.find(
          (p) => p.caster === RAID_TUTORIAL_DUEL.opponentSlot && p.skill === 0,
        );
        if (shot && distanceAlongShot(shot, runner) <= RAID_TUTORIAL_DUEL.jumpDistanceMetres) {
          this.#shot = shot;
          return this.#go('dodgeJump');
        }
        break;
      }
      case 'dodgeAir': {
        const shot = this.#shot!;
        const hit = view.healthChanges.some(
          (change) =>
            change.tick === view.tick &&
            change.from === shot.caster &&
            change.skill === shot.skill &&
            change.target === slot &&
            change.amount < 0,
        );
        if (hit) {
          this.#shot = undefined;
          this.#nextShotAt = RAID_TUTORIAL_DUEL.firstShotTick;
          return this.#go('dodge');
        }
        if (
          !runner.jumping &&
          distanceAlongShot(shot, runner) < -shot.attack.flight.contact.halfDepth
        ) {
          this.#shot = undefined;
          return this.#go('duel');
        }
        break;
      }
      case 'duel': {
        const rival = view.runners[RAID_TUTORIAL_DUEL.opponentSlot]!;
        if (!runner.respawn && !rival.respawn) break;
        this.#knockoutAt ??= view.tick;
        if (view.tick - this.#knockoutAt >= RAID_TUTORIAL_DUEL.resultDelayTicks)
          return this.#go(runner.respawn ? 'defeat' : 'complete');
        break;
      }
    }
  }
}

function distanceAlongShot(shot: RaidProjectile, runner: RaidPoint) {
  return (runner.x - shot.x) * shot.dx + (runner.z - shot.z) * shot.dz;
}
