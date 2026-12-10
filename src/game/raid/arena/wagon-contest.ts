import { DamageType } from '../../combat/damage/damage.ts';
import { RAID_KNOCKOUT_RECOVERY, ROUND_TICKS, WAGON_HP } from '../raid-rules.ts';
import type { CombatantView, Team } from '../../combat/combat-state.ts';
import type { RaidView } from '../raid-view.ts';

export function raidBossBonusPercent(combatants: readonly CombatantView[], attackingTeam: number) {
  return (
    RAID_KNOCKOUT_RECOVERY.wagonDamageBonusPerEnemy *
    combatants.filter((runner) => runner.team !== attackingTeam && runner.respawn > 0).length
  );
}

/** Scoring and end conditions for the two teams pursuing the same wagon. */
export class RaidWagonContest {
  readonly damage: [number, number] = [0, 0];
  #lastLeader: Team | null = null;
  #leadChanges = 0;
  #result: RaidView['result'] = null;
  readonly #roundTicks: number;

  constructor(roundTicks = ROUND_TICKS) {
    this.#roundTicks = roundTicks;
  }

  get leadChanges() {
    return this.#leadChanges;
  }

  get result() {
    return this.#result;
  }

  strike(
    team: Team,
    base: number,
    bonusPercent: number,
    damageType: DamageType = DamageType.magic,
  ) {
    if (team !== 0 && team !== 1) throw new RangeError('Unknown wagon team');
    const defense = damageType === DamageType.physical ? 9.5 : 0;
    const boosted = Math.round((base * (100 - defense) * (100 + bonusPercent)) / 10_000);
    const damage = Math.min(boosted, WAGON_HP - this.damage[team]);
    this.damage[team] += damage;
    return damage;
  }

  settle(tick: number) {
    const [blue, red] = this.damage;
    // A tie preserves the last outright lead, including on the final tick.
    if (blue !== red) {
      const leader = blue > red ? 0 : 1;
      if (this.#lastLeader !== null && leader !== this.#lastLeader) this.#leadChanges++;
      this.#lastLeader = leader;
    }
    if (Math.max(blue, red) >= WAGON_HP || tick >= this.#roundTicks) {
      const destroyed = Math.max(blue, red) >= WAGON_HP;
      const draw = blue === red || (blue >= WAGON_HP && red >= WAGON_HP);
      this.#result = {
        reason: destroyed ? 'destruction' : 'time',
        winner: draw ? 'draw' : blue > red ? 0 : 1,
      };
    }
  }
}
