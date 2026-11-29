import type { RaidBattleLoadout } from '../../../../content/raid/draft/draft-loadout.ts';
import type { RaidHero } from '../../heroes/hero-id.ts';
import type { RaidView, RaidViewMotion } from '../../raid-view.ts';
import type { RaidCommandName } from '../../session/raid-command.ts';

export const RaidMatch: new (
  heroes: readonly RaidHero[],
  aspect: () => number,
  loadouts: readonly RaidBattleLoadout[],
  version: number,
) => RaidView;

export class RaidSimulation {
  constructor(match: RaidView, humans: ReadonlySet<number>);
  readonly match: RaidView;
  dispatch(slot: number, action: RaidCommandName, payload?: unknown): boolean;
  step(): void;
}

export const raidRunnerHeight: RaidViewMotion['raidRunnerHeight'];
export const raidRunnerPositionAfter: RaidViewMotion['raidRunnerPositionAfter'];
export const raidMovementFacing: RaidViewMotion['raidMovementFacing'];
