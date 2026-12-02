import { normalizeRaidRageLoadout } from '#content/raid/balance/rage.ts';
import {
  draftModifiers,
  draftSkinOption,
  isSkillRanks,
  type RaidBattleLoadout,
  type SkillRanks,
} from '#content/raid/draft/draft-loadout.ts';
import { isGearPage } from '#content/raid/draft/equipment.ts';
import { raidSpawn, raidTeamOfSlot } from '#content/raid/session/match-format.ts';
import { createSkillCooldowns } from '../../combat/skill-cooldowns.ts';
import { activeSlow } from '../combat/raid-control.ts';
import { raidHeroDefinition, raidBattleStats } from '../heroes/hero-catalog.ts';
import type { HeroStats, HeroView } from '../../heroes/hero-definition.ts';
import type { RaidHero } from '../heroes/hero-id.ts';
import { RAID_JUMP_BEHAVIOR, resolveRaidJump } from '../movement/air-movement.ts';
import { RAID_HZ, raidTicksAtRate, RAID_RUN_LIMIT_X } from '../raid-rules.ts';
import type { Runner } from '../raid-view.ts';

const emptyView: HeroView = Object.freeze({});

function battleLoadout(hero: RaidHero, selected: RaidBattleLoadout | undefined): RaidBattleLoadout {
  if (!selected) return normalizeRaidRageLoadout(hero, selected);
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
  tickRate: number,
  statOverrides?: Partial<HeroStats>,
): Runner => {
  const modifiers = draftModifiers(hero, rageLoadout);
  const stats = { ...raidBattleStats(hero, modifiers), ...statOverrides };
  stats.cooldown = raidTicksAtRate(stats.cooldown, tickRate);
  const profile = raidHeroDefinition(hero).jump;
  const jumpBehavior = profile && resolveRaidJump(profile, tickRate);
  const runner: Runner = {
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
    tickRate,
    team: raidTeamOfSlot(slot),
    runLimitX: RAID_RUN_LIMIT_X,
    ...(jumpBehavior && { [RAID_JUMP_BEHAVIOR]: jumpBehavior }),
    ...raidSpawn(slot),
    hp: stats.hp,
    rage: 0,
    rageLoadout,
    modifiers,
    stats,
    lastStrike: null,
    lastWard: null,
    side: 0,
    brake: 0,
    yaw: 0,
    appliedBrake: 0,
    jumping: 0,
    air: null,
    jetFuel: undefined,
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
  jumpBehavior?.reset?.(runner);
  return runner;
};

export function createRaidRunnerRoster(
  hero: RaidHero | readonly RaidHero[],
  loadouts: readonly RaidBattleLoadout[],
  statOverrides?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
  tickRate = RAID_HZ,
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
  const runtimes = heroes.map((id) => raidHeroDefinition(id).create());
  const runners = heroes.map((id, slot) =>
    makeRunner(
      id,
      slot,
      () => runtimes[slot]!.events.view ?? emptyView,
      battleLoadout(id, loadouts[slot]),
      tickRate,
      statOverrides?.[slot],
    ),
  );
  return { runners, runtimes };
}
