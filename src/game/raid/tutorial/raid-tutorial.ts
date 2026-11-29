import { RAID_TUTORIAL_MATCH } from '../../../content/raid/battle/tutorial-match.ts';
import type { RaidProjectile } from '../combat/projectiles/raid-projectiles.ts';
import { isRaidMovementInput, raidMovementInput } from '../movement/raid-movement-input.ts';
import { RaidMatch } from '../raid-match.ts';
import { RAID_RUN_LIMIT_X } from '../raid-rules.ts';
import type { RaidPoint, Skill } from '../raid-view.ts';
import type { RaidCommandName } from '../session/raid-feature.ts';
import { RaidSimulation } from '../session/raid-simulation.ts';

export const raidTutorialSteps = ['move', 'walk', 'dodge', 'basic', 'aim', 'skill'] as const;
export type RaidTutorialStep =
  (typeof raidTutorialSteps)[number] | 'dodgeJump' | 'dodgeAir' | 'match' | 'complete' | 'defeat';

type TutorialControls = Readonly<{
  move: boolean;
  jump: boolean;
  skill: Skill | 'all' | null;
  pause: boolean;
}>;
const unlocked = { move: true, jump: true, skill: 'all', pause: true } satisfies TutorialControls;
const locked = { move: false, jump: false, skill: null, pause: false } satisfies TutorialControls;
const movement = { ...locked, move: true, pause: true };
const controls: Record<RaidTutorialStep, TutorialControls> = {
  move: movement,
  walk: movement,
  dodge: locked,
  dodgeJump: { ...locked, jump: true },
  dodgeAir: locked,
  basic: movement,
  aim: { ...movement, skill: 1 },
  skill: { ...movement, skill: 0 },
  match: unlocked,
  complete: locked,
  defeat: locked,
};
export function raidTutorialControls(step?: RaidTutorialStep): TutorialControls {
  return step ? controls[step] : unlocked;
}

const playerSlot = 0;
const humans: ReadonlySet<number> = new Set([playerSlot]);
const clampSide = (x: number) => Math.max(-1, Math.min(1, x));

export class RaidTutorial {
  readonly #playerAspect?: () => number;
  #simulation: RaidSimulation;
  #step: RaidTutorialStep = 'move';
  readonly #initialX: number;
  #shot?: RaidProjectile;

  constructor(playerAspect?: () => number) {
    this.#playerAspect = playerAspect;
    this.#simulation = this.#newMatch();
    this.#initialX = this.match.runners[playerSlot]!.x;
  }

  #newMatch() {
    const { roster, opponentSlot, opponentStats } = RAID_TUTORIAL_MATCH;
    const match = new RaidMatch(roster, this.#playerAspect, [], undefined, {
      [opponentSlot]: opponentStats,
    });
    return new RaidSimulation(match, humans);
  }

  get match() {
    return this.#simulation.match;
  }

  get current() {
    return this.#step;
  }

  get controls() {
    return raidTutorialControls(this.#step);
  }

  get frozen() {
    return this.#step === 'dodgeJump' || this.#step === 'complete' || this.#step === 'defeat';
  }

  dispatch(slot: number, action: RaidCommandName, payload?: unknown) {
    if (slot !== playerSlot) return false;
    if (this.#step === 'match') return this.#simulation.dispatch(slot, action, payload);
    if (action === 'jump' && this.controls.jump && payload !== false) {
      if (!this.#simulation.dispatch(slot, action, payload)) return false;
      this.#step = 'dodgeAir';
      return true;
    }
    if (action === 'move' && this.controls.move && isRaidMovementInput(payload)) {
      const { side, brake, retreat } = payload;
      const input = raidMovementInput(
        this.#step === 'walk' ? 0 : side,
        this.#step === 'move' ? 0 : brake,
        retreat === true,
      );
      return this.#simulation.dispatch(slot, action, input);
    }
    return (
      action === 'cast' &&
      payload !== null &&
      typeof payload === 'object' &&
      'skill' in payload &&
      payload.skill === this.controls.skill &&
      this.#simulation.dispatch(slot, action, payload)
    );
  }

  step() {
    if (this.frozen) return;
    if (this.#step === 'match') this.#simulation.step();
    else {
      this.#guideKaiken();
      this.#simulation.step(playerSlot);
    }
    if (this.match.result) {
      this.#step = this.match.result.winner === 1 ? 'defeat' : 'complete';
      return;
    }
    this.#advance();
  }

  retry() {
    if (this.#step !== 'defeat') return false;
    this.#simulation = this.#newMatch();
    this.#step = 'match';
    return true;
  }

  #guideKaiken() {
    const { runners, projectiles } = this.match;
    const { opponentSlot, opponentSideOffsetMetres, opponentSteerDistanceMetres } =
      RAID_TUTORIAL_MATCH;
    const runner = runners[playerSlot]!;
    const opponent = runners[opponentSlot]!;
    const offset =
      runner.x > RAID_RUN_LIMIT_X - opponentSideOffsetMetres
        ? -opponentSideOffsetMetres
        : opponentSideOffsetMetres;
    const side = clampSide((runner.x + offset - opponent.x) / opponentSteerDistanceMetres);
    this.#simulation.dispatch(opponentSlot, 'move', { side, brake: 0 });
    if (this.#step !== 'dodge' || runner.jumping || runner.respawn || opponent.cooldowns[0]) return;
    if (projectiles.some((p) => p.caster === opponentSlot && p.skill === 0)) return;
    const dx = runner.x - opponent.x;
    const dz = runner.z - opponent.z;
    if (dz < -2 && Math.abs(dx) < 2)
      this.#simulation.dispatch(opponentSlot, 'cast', { skill: 0, dx, dz });
  }

  #hit(skill: Skill | 'basic') {
    const { tick, healthChanges } = this.match;
    return healthChanges.some(
      (change) =>
        change.tick === tick &&
        change.from === playerSlot &&
        change.skill === skill &&
        change.amount < 0,
    );
  }

  #walk(brake: number) {
    this.#simulation.dispatch(playerSlot, 'move', { side: 0, brake });
  }

  #advance() {
    const view = this.match;
    const runner = view.runners[playerSlot]!;
    const opponent = view.runners[RAID_TUTORIAL_MATCH.opponentSlot]!;
    switch (this.#step) {
      case 'move':
        if (Math.abs(runner.x - this.#initialX) >= RAID_TUTORIAL_MATCH.steerDistanceMetres) {
          this.#walk(0);
          this.#step = 'walk';
        }
        break;
      case 'walk':
        if (runner.brake >= 0.5 && opponent.z - runner.z >= RAID_TUTORIAL_MATCH.walkingGapMetres) {
          this.#walk(1);
          this.#step = 'dodge';
        }
        break;
      case 'dodge': {
        const shot = view.projectiles.find(
          (p) => p.caster === RAID_TUTORIAL_MATCH.opponentSlot && p.skill === 0,
        );
        if (shot) {
          const gap = distanceAlongShot(shot, runner);
          if (
            gap > shot.attack.flight.contact.halfDepth &&
            gap <= RAID_TUTORIAL_MATCH.jumpDistanceMetres
          ) {
            this.#shot = shot;
            this.#step = 'dodgeJump';
          }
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
            change.target === playerSlot &&
            change.amount < 0,
        );
        if (hit) {
          this.#shot = undefined;
          this.#step = 'dodge';
        } else if (
          !runner.jumping &&
          distanceAlongShot(shot, runner) < -shot.attack.flight.contact.halfDepth
        ) {
          this.#shot = undefined;
          this.#walk(0);
          this.#step = 'basic';
        }
        break;
      }
      case 'basic':
        if (this.#hit('basic')) this.#step = 'aim';
        break;
      case 'aim':
        if (this.#hit(1)) this.#step = 'skill';
        break;
      case 'skill':
        if (this.#hit(0)) this.#step = 'match';
        break;
    }
  }
}

function distanceAlongShot(shot: RaidProjectile, runner: RaidPoint) {
  return (runner.x - shot.x) * shot.dx + (runner.z - shot.z) * shot.dz;
}
