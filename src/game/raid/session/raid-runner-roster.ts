import { normalizeRaidRageLoadout } from '../../../content/raid/balance/rage.ts';
import {
  draftModifiers,
  draftSkinOption,
  isSkillRanks,
  type RaidBattleLoadout,
  type SkillRanks,
} from '../../../content/raid/draft/draft-loadout.ts';
import { isGearPage } from '../../../content/raid/draft/equipment.ts';
import { createSkillCooldowns } from '../../combat/skill-cooldowns.ts';
import { activeSlow } from '../combat/raid-control.ts';
import { heroCatalog, raidBattleStats } from '../heroes/hero-catalog.ts';
import type { HeroStats, HeroView } from '../heroes/hero-definition.ts';
import type { RaidHero } from '../heroes/hero-id.ts';
import { JET_CAPACITY } from '../movement/air-movement.ts';
import { raidRunLimitX } from '../raid-rules.ts';
import { RAID_LOADOUT_VERSION } from '../raid-version.ts';
import type { Runner } from '../raid-view.ts';

const emptyView: HeroView = Object.freeze({});
const spawnX = [-1.6, -3.3, 1.6, 3.3];
export function raidRunnerSpawnX(slot: number) {
  return spawnX[slot]!;
}

function battleLoadout(
  hero: RaidHero,
  selected: RaidBattleLoadout | undefined,
  version: number,
): RaidBattleLoadout {
  if (!selected || version < RAID_LOADOUT_VERSION) return normalizeRaidRageLoadout(hero, selected);
  const ranks: SkillRanks | undefined = isSkillRanks(selected.ranks)
    ? [...selected.ranks]
    : undefined;
  const skin = draftSkinOption(hero, selected.skinOption);
  const gear = isGearPage(selected.gear) ? selected.gear : undefined;
  return {
    ...normalizeRaidRageLoadout(hero, {
      ...selected,
      ...(ranks && { counterRank: ranks[1], iceShieldRank: ranks[2] }),
      ...(skin && { swiftRageBonus: skin.effect === 'rage' }),
    }),
    ...(ranks && { ranks }),
    ...(gear && gear !== 'empty' && { gear }),
    ...(skin && { skinOption: skin.art }),
  };
}
const makeRunner = (
  hero: RaidHero,
  slot: number,
  view: () => HeroView,
  rageLoadout: RaidBattleLoadout,
  runLimitX: number,
  statOverrides?: Partial<HeroStats>,
): Runner => {
  const modifiers = draftModifiers(hero, rageLoadout);
  const stats = { ...raidBattleStats(hero, modifiers), ...statOverrides };
  return {
    spin: null,
    get spinTicks() {
      return this.spin?.remaining ?? 0;
    },
    dash: null,
    get heroView() {
      return view();
    },
    hero,
    slot,
    team: slot < 2 ? 0 : 1,
    runLimitX,
    x: raidRunnerSpawnX(slot),
    z: slot % 2 === 0 ? 0 : -2,
    hp: stats.hp,
    rage: 0,
    rageLoadout,
    modifiers,
    stats,
    lastStrike: null,
    lastWard: null,
    side: 0,
    brake: 0,
    retreat: false,
    walkBackward: false,
    appliedBrake: 0,
    jumping: 0,
    air: null,
    jetFuel: hero === 'hof' ? JET_CAPACITY : undefined,
    leap: null,
    respawn: 0,
    respawnInvulnerableUntil: 0,
    basic: 0,
    ...createSkillCooldowns(4),
    shield: 0,
    barrier: null,
    taunt: null,
    silenced: 0,
    slows: [],
    get slowed() {
      return activeSlow(this)?.ticks ?? 0;
    },
    stunned: 0,
    castInterruptions: 0,
    launchDuration: 0,
    staggered: 0,
    staggerGuard: 0,
    hasteTicks: 0,
    blindUntil: 0,
    controlGuardUntil: 0,
    kills: 0,
    wagonDamage: 0,
    deaths: 0,
    assists: 0,
  };
};

export function createRaidRunnerRoster(
  hero: RaidHero | readonly RaidHero[],
  loadouts: readonly RaidBattleLoadout[],
  rulesVersion: number,
  statOverrides?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
) {
  const heroes =
    typeof hero === 'string'
      ? [
          hero,
          ...(['hammer', 'abyss', 'longshot', 'jade'] as const)
            .filter((id) => id !== hero)
            .slice(0, 3),
        ]
      : hero;
  const runtimes = heroes.map((id) => heroCatalog[id].create());
  const runners = heroes.map((id, slot) =>
    makeRunner(
      id,
      slot,
      () => runtimes[slot]!.events.view ?? emptyView,
      battleLoadout(id, loadouts[slot], rulesVersion),
      raidRunLimitX(rulesVersion),
      statOverrides?.[slot],
    ),
  );
  return { runners, runtimes };
}
