import { raidSkillGeometry } from './skills/skill-targeting.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { enemySlots, raidSpawn } from '#content/raid/session/match-format.ts';
import { CombatMatch, type CombatMatchOptions } from '../combat/combat-match.ts';
import type { HeroStats } from '../heroes/hero-definition.ts';
import { RaidBoss } from './arena/raid-boss.ts';
import { RaidWagonContest } from './arena/wagon-contest.ts';
import { wagonCenter, wagonTarget } from './arena/wagon.ts';
import { WAGON_BODY } from '../structures/wagon.ts';
import { raidHitRules } from './combat/hit-resolution.ts';
import { stun } from './combat/raid-control.ts';
import type { RaidHero } from './heroes/hero-id.ts';
import { raidMovementFacing } from './movement/raid-facing.ts';
import { raidSight, standardAspect } from './movement/raid-sight.ts';
import { RAID_FRONT_Z, raidRoad, raidRunnerHeight } from './movement/runner-motion.ts';
import {
  RAID_HZ,
  RAID_PING_VISIBLE_TICKS,
  RAID_TARGETS,
  isSupportedRaidTickRate,
  raidRespawnProtectionTicks,
  raidRoundTicks,
  raidTicksAtRate,
} from './raid-rules.ts';
import { RAID_RULES_VERSION } from './raid-version.ts';
import { heroRegeneration } from '#content/combat/regeneration.ts';
import type { RaidPing, RaidTarget, RaidView } from './raid-view.ts';
import { createRaidRunnerRoster } from './session/raid-runner-roster.ts';

export { standardAspect } from './movement/raid-sight.ts';
export { raidBossBonusPercent } from './arena/wagon-contest.ts';
export type { RaidHero } from './heroes/hero-id.ts';
export { HERO_IDS } from './heroes/hero-id.ts';
export {
  HEROES,
  raidAimKind,
  raidBasicReach,
  raidRunnerAimKind,
  canUseRaidSkill,
  isRaidLeap,
} from './heroes/hero-catalog.ts';
export {
  RAID_HZ,
  RAID_LEAP_TICKS,
  raidRespawnTicks,
  ROUND_TICKS,
  SKILL_COOLDOWNS,
  WAGON,
  WAGON_HP,
} from './raid-rules.ts';
export * from './movement/runner-motion.ts';
export type {
  RaidAction,
  RaidAim,
  RaidPoint,
  RaidRunner,
  RaidTarget,
  RaidView,
  Skill,
} from './raid-view.ts';

export type RaidMatchOptions = Partial<Pick<CombatMatchOptions, 'tickRate' | 'training'>>;

export class RaidMatch extends CombatMatch implements RaidView {
  readonly #contest: RaidWagonContest;
  readonly #boss = new RaidBoss();
  readonly #bossHit = (slot: number, amount: number, stunTicks: number) => {
    this.enqueueHit({
      from: null,
      bossLightning: true,
      target: slot,
      amount,
      rule: { control: [stun(stunTicks)] },
    });
  };
  readonly #calls: Array<RaidView['calls'][number]> = [null, null];
  readonly #aspect: () => number;

  static trainingRoster(hero: RaidHero) {
    // Rend has equal physical and magical defense and no passive response to an incoming hit.
    return [hero, 'rend'] as const;
  }
  static trainingGround(hero: RaidHero, playerAspect?: () => number) {
    const training = { dummySlot: 1, lastDamage: 0, totalDamage: 0 };
    const match = new RaidMatch(RaidMatch.trainingRoster(hero), playerAspect, [], undefined, {
      training,
    });
    const player = match.combatantAt(0)!;
    const dummy = match.combatantAt(1)!;
    player.x = 0;
    player.z = RAID_FRONT_Z;
    // In the chase view the player must not hide the target. Keep it inside the melee cone.
    dummy.x = 1.35;
    dummy.z = RAID_FRONT_Z + 1.7;
    player.rage = 100;
    dummy.team = 1;
    dummy.trainingDummy = true;
    return match;
  }

  constructor(
    hero: RaidHero | readonly RaidHero[] = 'hammer',
    playerAspect?: () => number,
    loadouts: readonly RaidBattleLoadout[] = [],
    statOverrides?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
    { tickRate = RAID_HZ, training }: RaidMatchOptions = {},
  ) {
    if (!isSupportedRaidTickRate(tickRate)) throw new RangeError('Unsupported raid tick rate');
    const contest = new RaidWagonContest(raidRoundTicks(tickRate));
    const aspect = () => {
      const value = playerAspect?.() ?? standardAspect;
      return Number.isFinite(value) && value > 0 ? value : standardAspect;
    };
    const sight = raidSight(aspect);
    super({
      roster: createRaidRunnerRoster(hero, loadouts, statOverrides, tickRate),
      ground: raidRoad,
      sight,
      tickRate,
      rulesVersion: RAID_RULES_VERSION,
      skillGeometry: raidSkillGeometry,
      hitRules: raidHitRules(contest, tickRate),
      respawn: {
        position: (slot) => raidSpawn(slot, true),
        protectionTicks: () => raidRespawnProtectionTicks(tickRate),
      },
      idleFacing: raidMovementFacing,
      // Every runner's front is the road ahead; turning back is a retreat.
      forward: () => 0,
      objective: training
        ? undefined
        : {
            ...wagonTarget,
            visiblePoint: (runner, near, tick, aim) =>
              sight.wagonSide(runner, near, wagonCenter(tick).z + WAGON_BODY.halfDepth, aim),
          },
      targets: RAID_TARGETS,
      training,
      // Every runner is a hero; the training dummy keeps its wounds.
      regeneration: (runner) => heroRegeneration(runner.hero),
    });
    this.#contest = contest;
    this.#aspect = aspect;
  }

  /** The local player's screen ratio, which decides what its runner can see and target. */
  get playerAspect() {
    return this.#aspect();
  }

  get damage(): readonly number[] {
    return this.#contest.damage;
  }
  get leadChanges() {
    return this.#contest.leadChanges;
  }
  override get result(): RaidView['result'] {
    return this.#contest.result;
  }
  get hazard() {
    return this.#boss.counter;
  }
  get calls(): RaidView['calls'] {
    return this.#calls;
  }
  protected override beforeContacts() {
    if (!this.training)
      this.#boss.step(this.tick, this.combatants, raidRunnerHeight, this.#bossHit);
  }

  callTarget(slot: number, intent: RaidTarget | RaidPing) {
    const r = this.combatantAt(slot);
    if (!r || this.result || this.training) return false;
    const until = this.tick + raidTicksAtRate(RAID_PING_VISIBLE_TICKS, this.tickRate);
    if (intent === 'advance' || intent === 'retreat') {
      this.#calls[r.team] = { from: slot, movement: intent, until };
    } else {
      const portrait = intent === 'enemy1' || intent === 'enemy2';
      const target = portrait ? enemySlots[r.team]?.[intent === 'enemy1' ? 0 : 1] : intent;
      if (typeof target !== 'number' && target !== 'wagon') return false;
      if (!(portrait ? this.position(r, target) : this.visibleTarget(r, target))) return false;
      this.#calls[r.team] = { from: slot, target, until };
    }
    return true;
  }

  override step(guidedSlot?: number, aimYaw?: number) {
    if (this.result) return;
    super.step(guidedSlot, aimYaw);
    for (const team of [0, 1] as const) {
      const call = this.#calls[team];
      if (
        call &&
        (call.until <= this.tick ||
          ('target' in call &&
            typeof call.target === 'number' &&
            this.combatants[call.target]!.respawn))
      )
        this.#calls[team] = null;
    }
    if (!this.training) this.#contest.settle(this.tick);
  }
}
