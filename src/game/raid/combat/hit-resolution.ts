import { CombatHitResolution, type CombatHitRules } from '../../combat/damage/hit-resolution.ts';
import type { DeploymentTargetId, Deployable } from '../../combat/deployables.ts';
import type { HeroCombat, HeroEvents } from '../../heroes/hero-definition.ts';
import {
  RAID_HZ,
  RAID_KNOCKOUT_RECOVERY,
  raidKnockoutVisibleTicks,
  raidRecoveryFlightTicks,
  raidKnockoutHeal,
  raidRespawnTicks,
} from '../raid-rules.ts';
import { wagonContact } from '../arena/wagon.ts';
import { raidBossBonusPercent, RaidWagonContest } from '../arena/wagon-contest.ts';
import { combatantHeight } from '../../combat/combatant-height.ts';
import { applyRaidForcedMotion } from '../movement/runner-motion.ts';

export function raidHitRules(wagon: RaidWagonContest, tickRate: number): CombatHitRules {
  const bonuses = [0, 0];
  return {
    knockoutVisibleTicks: raidKnockoutVisibleTicks(tickRate),
    assistWindowTicks: RAID_KNOCKOUT_RECOVERY.assistWindowSeconds * tickRate,
    respawnTicks: (deaths) => raidRespawnTicks(deaths, tickRate),
    height: combatantHeight,
    forceMotion: applyRaidForcedMotion,
    recovery: { flightTicks: raidRecoveryFlightTicks(tickRate), heal: raidKnockoutHeal },
    objective: {
      beginHits(combatants) {
        bonuses[0] = raidBossBonusPercent(combatants, 0);
        bonuses[1] = raidBossBonusPercent(combatants, 1);
      },
      strike(attacker, amount, damageType) {
        const damage = wagon.strike(attacker.team, amount, bonuses[attacker.team]!, damageType);
        attacker.objectiveDamage += damage;
        return damage;
      },
      contact: wagonContact,
    },
  };
}

export class RaidHitResolution extends CombatHitResolution {
  readonly #wagon: RaidWagonContest;
  constructor(
    contexts: readonly HeroCombat[],
    events: (slot: number) => HeroEvents,
    resetHero: (slot: number) => void,
    wagon = new RaidWagonContest(),
    deploymentOf: (id: DeploymentTargetId) => Deployable | undefined = () => undefined,
  ) {
    super(
      contexts,
      events,
      resetHero,
      raidHitRules(wagon, contexts[0]?.tickRate ?? RAID_HZ),
      deploymentOf,
    );
    this.#wagon = wagon;
  }

  get damage() {
    return this.#wagon.damage;
  }
}
