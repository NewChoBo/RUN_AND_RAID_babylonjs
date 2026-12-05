import type { CombatPoint, Skill } from '../../combat/combat-state.ts';
import { applyStatEffects } from '../../combat/stat-effects.ts';
import { monsterKinds, type MonsterKindId } from '../../monsters/monster-kinds.ts';
import { steerMonster } from '../../monsters/monster-steering.ts';
import { gainExperience, experienceToLevel } from '../../progression/experience.ts';
import { SeededRandom } from '../../session/random.ts';
import { secondsToTicks } from '../../session/tick-time.ts';
import { waveSpawns } from '../../waves/wave-director.ts';
import { boundSurvivalPoint, SURVIVAL_MOVE_SPEED } from '../field-movement.ts';
import type { SurvivalMatch } from './survival-match.ts';
import type { SurvivalRound, SurvivalStage } from './survival-round.ts';

/** Where a run is between rounds. */
export type SurvivalPhase = 'intro' | 'fight' | 'break';
export type SurvivalOutcome = 'victory' | 'defeat';

export interface SurvivalGem {
  readonly id: number;
  x: number;
  z: number;
  readonly value: number;
  /** Once in reach it flies to the player and never stops. */
  drawn: boolean;
}

export interface SurvivalStrike {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** The tick the ring appeared and the tick it strikes. */
  readonly warnedTick: number;
  readonly strikeTick: number;
}

/** What screens read of a run. */
export interface SurvivalRunView {
  readonly round: number;
  readonly rounds: number;
  readonly roundKind: SurvivalRound['kind'];
  readonly phase: SurvivalPhase;
  /** Ticks left in this phase. Zero in a boss fight, which lasts until the boss falls. */
  readonly phaseTicksLeft: number;
  readonly bossSlot: number | undefined;
  readonly level: number;
  readonly experience: number;
  readonly experienceToNext: number;
  readonly skillPoints: number;
  /** Q, W, E and R, from 1. */
  readonly skillRanks: readonly [number, number, number, number];
  readonly kills: number;
  readonly elapsedTicks: number;
  readonly outcome: SurvivalOutcome | null;
  readonly gems: readonly Readonly<SurvivalGem>[];
  readonly strikes: readonly SurvivalStrike[];
  /** The kind of the monster in `slot`, while it is on the field or falling. */
  enemyKind(slot: number): MonsterKindId | undefined;
  /** The kind `slot` is reserved for, on the field or not. */
  reserveKind(slot: number): MonsterKindId | undefined;
}

/** Highest rank of Q, W, E (as the pick screen allows) and of R. */
export const survivalMaxRanks = [4, 4, 4, 3] as const;
/** Extra damage each rank above the first gives that skill, in percent. */
const rankPowerPercent = [20, 20, 20, 30] as const;
/** What each level gives the hero on top of a skill point. */
const growth = { damagePercent: 4, toughnessPercent: 1.5, maxToughness: 30, healShare: 0.25 };
const pickup = { reach: 2.6, collect: 0.7, speed: 15, max: 160 };
const spawnRing = { near: 13, far: 17 };
/** Monsters further than this from the player are brought back near it. */
const strayDistance = 30;
/** Rage a kill gives toward the ultimate. */
const rageForKill = 3;
/** How long a strike's flash stays after it lands, in seconds. */
const strikeAfterglow = 0.45;

interface Reserve {
  readonly slot: number;
  readonly kind: MonsterKindId;
  /** Whether the run has it on the field (alive or falling) rather than in reserve. */
  out: boolean;
  /** The tick it fell, while its fall plays. */
  fell: number | null;
}

/**
 * A survivors run: rounds of monsters, arena lightning and bosses, with experience, levels and
 * skill points. It steers the monsters and spends the match's reserved slots; the match does the
 * fighting. Everything random comes from `seed`, so the same seed and input replay the same run.
 */
export class SurvivalRun implements SurvivalRunView {
  readonly #match: SurvivalMatch;
  readonly #player: number;
  readonly #stage: SurvivalStage;
  readonly #random: SeededRandom;
  readonly #reserve: Reserve[];
  readonly #spawnAt = new Map<number, CombatPoint>();
  #round = 0;
  #phase: SurvivalPhase = 'intro';
  #phaseStart = 0;
  #bossSlot: number | undefined;
  #lightningStart = 0;
  #nextId = 1;
  #gems: SurvivalGem[] = [];
  #strikes: SurvivalStrike[] = [];
  #progress = { level: 1, experience: 0 };
  #skillPoints = 0;
  #ranks: [number, number, number, number] = [1, 1, 1, 1];
  #kills = 0;
  #outcome: SurvivalOutcome | null = null;
  #start: number;

  constructor(
    match: SurvivalMatch,
    player: number,
    stage: SurvivalStage,
    reserve: readonly { slot: number; kind: MonsterKindId }[],
    seed: number,
  ) {
    this.#match = match;
    this.#player = player;
    this.#stage = stage;
    this.#random = new SeededRandom(seed);
    this.#reserve = reserve.map((entry) => ({ ...entry, out: false, fell: null }));
    for (const { slot } of this.#reserve) match.dismiss(slot);
    this.#start = this.#phaseStart = match.tick;
  }

  /** Where the match should bring a summoned monster in. */
  spawnPoint(slot: number) {
    return this.#spawnAt.get(slot);
  }

  get round() {
    return this.#round + 1;
  }
  get rounds() {
    return this.#stage.rounds.length;
  }
  get roundKind() {
    return this.#current.kind;
  }
  get phase() {
    return this.#phase;
  }
  get phaseTicksLeft() {
    const length = this.#phaseLength(this.#phase);
    return length ? Math.max(0, this.#phaseStart + length - this.#match.tick) : 0;
  }
  get bossSlot() {
    return this.#bossSlot;
  }
  get level() {
    return this.#progress.level;
  }
  get experience() {
    return this.#progress.experience;
  }
  get experienceToNext() {
    return experienceToLevel(this.#progress.level, this.#stage.experienceScale);
  }
  get skillPoints() {
    return this.#skillPoints;
  }
  get skillRanks(): readonly [number, number, number, number] {
    return this.#ranks;
  }
  get kills() {
    return this.#kills;
  }
  get elapsedTicks() {
    return this.#match.tick - this.#start;
  }
  get outcome() {
    return this.#outcome;
  }
  get gems(): readonly Readonly<SurvivalGem>[] {
    return this.#gems;
  }
  get strikes(): readonly SurvivalStrike[] {
    return this.#strikes;
  }
  enemyKind(slot: number) {
    const entry = this.#reserve.find((reserve) => reserve.slot === slot);
    return entry?.out ? entry.kind : undefined;
  }
  reserveKind(slot: number) {
    return this.#reserve.find((reserve) => reserve.slot === slot)?.kind;
  }

  get #current(): SurvivalRound {
    return this.#stage.rounds[this.#round]!;
  }
  #ticks(seconds: number) {
    return secondsToTicks(seconds, this.#match.tickRate);
  }
  #phaseLength(phase: SurvivalPhase) {
    if (phase === 'intro') return this.#ticks(this.#stage.introSeconds);
    if (phase === 'break') return this.#ticks(this.#stage.breakSeconds);
    return this.#current.kind === 'boss' ? 0 : this.#ticks(this.#current.seconds);
  }

  /**
   * Spend a skill point on `skill`: its rank goes up, which shortens Q, W and E as on the pick
   * screen and raises the skill's damage. False when there is no point or the skill is maxed.
   */
  upgrade(skill: Skill) {
    if (this.#outcome || !this.#skillPoints || this.#ranks[skill] >= survivalMaxRanks[skill])
      return false;
    this.#skillPoints--;
    this.#ranks[skill]++;
    const [q, w, e] = this.#ranks;
    this.#match.growSkills(this.#player, {
      ...this.#match.runners[this.#player]!.rageLoadout,
      ranks: [q, w, e],
      skillPowerPercent: this.#ranks.map(
        (rank, index) => (rank - 1) * rankPowerPercent[index]!,
      ) as unknown as readonly [number, number, number, number],
    });
    return true;
  }

  /** Before the match steps: phases, spawns, lightning and monster steering. */
  beforeStep() {
    if (this.#outcome) return;
    const tick = this.#match.tick;
    const length = this.#phaseLength(this.#phase);
    if (length && tick - this.#phaseStart >= length) this.#advancePhase();
    if (this.#outcome) return;
    if (this.#phase === 'fight') {
      this.#spawnWave();
      this.#throwLightning();
    }
    this.#strikeLightning();
    this.#steer();
  }

  /** After the match steps: falls, gems, levels and the end of the run. */
  afterStep() {
    const match = this.#match;
    const player = match.runners[this.#player]!;
    for (const entry of this.#reserve) {
      if (!entry.out) continue;
      const runner = match.runners[entry.slot]!;
      if (runner.respawn && entry.fell === null) {
        entry.fell = match.tick;
        this.#fall(entry, runner);
      } else if (entry.fell !== null && match.tick - entry.fell > this.#ticks(2.5)) {
        // Its fall has played: back into reserve.
        entry.out = false;
        entry.fell = null;
        this.#spawnAt.delete(entry.slot);
      }
    }
    this.#collect(player);
    if (this.#phase === 'fight' && this.#current.kind === 'boss' && this.#bossSlot !== undefined) {
      const boss = this.#reserve.find((entry) => entry.slot === this.#bossSlot);
      if (boss && boss.fell !== null) this.#advancePhase();
    }
    if (player.respawn && !this.#outcome) {
      this.#outcome = 'defeat';
      match.end('defeat', 1);
    }
  }

  #advancePhase() {
    const match = this.#match;
    this.#phaseStart = match.tick;
    if (this.#phase === 'intro') {
      this.#phase = 'fight';
      this.#lightningStart = match.tick;
      const boss = this.#current.boss;
      if (boss) this.#bossSlot = this.#summon(boss);
      return;
    }
    if (this.#phase === 'fight') {
      this.#phase = 'break';
      this.#bossSlot = undefined;
      return;
    }
    if (this.#round + 1 >= this.#stage.rounds.length) {
      this.#outcome = 'victory';
      match.end('victory', 0);
      return;
    }
    this.#round++;
    this.#phase = 'intro';
  }

  #spawnWave() {
    const wave = this.#current.wave;
    if (!wave) return;
    const alive = this.#reserve.filter(
      (entry) => entry.out && entry.fell === null && entry.slot !== this.#bossSlot,
    ).length;
    const elapsed = this.#match.tick - this.#phaseStart;
    for (const kind of waveSpawns(wave, elapsed, this.#match.tickRate, alive, this.#random))
      this.#summon(kind);
  }

  /** Bring a monster of `kind` in on a ring around the player. Its slot, if one was free. */
  #summon(kind: MonsterKindId) {
    const entry = this.#reserve.find((reserve) => reserve.kind === kind && !reserve.out);
    if (!entry) return;
    const player = this.#match.runners[this.#player]!;
    const angle = this.#random.range(0, 2 * Math.PI);
    const distance = this.#random.range(spawnRing.near, spawnRing.far);
    this.#spawnAt.set(
      entry.slot,
      boundSurvivalPoint({
        x: player.x + Math.sin(angle) * distance,
        z: player.z + Math.cos(angle) * distance,
      }),
    );
    entry.out = true;
    entry.fell = null;
    this.#match.summon(entry.slot);
    const runner = this.#match.runners[entry.slot]!;
    const { enemyDamagePercent = 0, enemyToughnessPercent = 0 } = this.#current;
    if (enemyDamagePercent || enemyToughnessPercent)
      applyStatEffects(
        runner,
        [
          {
            key: 'survival:round',
            stats: {
              damageDealtPercent: enemyDamagePercent,
              damageTakenPercent: -enemyToughnessPercent,
            },
            ticks: 1e9,
            maxStacks: 1,
          },
        ],
        this.#match.tick,
        null,
        this.#match.tickRate,
      );
    return entry.slot;
  }

  #throwLightning() {
    const lightning = this.#current.lightning;
    if (!lightning) return;
    const tick = this.#match.tick;
    const every = this.#ticks(lightning.everySeconds);
    if ((tick - this.#lightningStart) % every !== 0) return;
    const player = this.#match.runners[this.#player]!;
    for (let index = 0; index < lightning.count; index++) {
      const angle = this.#random.range(0, 2 * Math.PI);
      const away = index === 0 ? 0 : this.#random.range(1.5, lightning.spread);
      const point = boundSurvivalPoint({
        x: player.x + Math.sin(angle) * away,
        z: player.z + Math.cos(angle) * away,
      });
      this.#strikes.push({
        id: this.#nextId++,
        ...point,
        radius: lightning.radius,
        warnedTick: tick,
        strikeTick: tick + this.#ticks(lightning.telegraphSeconds),
      });
    }
  }

  #strikeLightning() {
    const match = this.#match;
    const tick = match.tick;
    const lightning = this.#stage.rounds[this.#round]?.lightning;
    for (const strike of this.#strikes) {
      if (strike.strikeTick !== tick || !lightning) continue;
      // Everything in the ring is struck: the player, and monsters lured into it.
      for (const runner of match.runners) {
        if (runner.respawn) continue;
        if (Math.hypot(runner.x - strike.x, runner.z - strike.z) <= strike.radius)
          match.strikeFromArena(runner.slot, lightning.damage, lightning.stunSeconds);
      }
    }
    const fade = this.#ticks(strikeAfterglow);
    this.#strikes = this.#strikes.filter((strike) => tick - strike.strikeTick < fade);
  }

  #steer() {
    const match = this.#match;
    const player = match.runners[this.#player]!;
    const crowd = this.#reserve
      .filter((entry) => entry.out && entry.fell === null)
      .map((entry) => {
        const { slot, x, z, respawn } = match.runners[entry.slot]!;
        return { slot, x, z, respawn, bodyRadius: monsterKinds[entry.kind].bodyRadius };
      });
    for (const entry of this.#reserve) {
      if (!entry.out || entry.fell !== null) continue;
      const runner = match.runners[entry.slot]!;
      if (runner.respawn) continue;
      // A monster left far behind comes back on the ring around the player.
      if (Math.hypot(runner.x - player.x, runner.z - player.z) > strayDistance) {
        const angle = this.#random.range(0, 2 * Math.PI);
        match.relocate(
          entry.slot,
          boundSurvivalPoint({
            x: player.x + Math.sin(angle) * spawnRing.near,
            z: player.z + Math.cos(angle) * spawnRing.near,
          }),
        );
      }
      steerMonster(
        match,
        entry.slot,
        this.#player,
        SURVIVAL_MOVE_SPEED,
        monsterKinds[entry.kind],
        crowd,
      );
    }
  }

  #fall(entry: Reserve, runner: { x: number; z: number }) {
    const kind = monsterKinds[entry.kind];
    this.#kills++;
    this.#match.addRage(this.#player, rageForKill);
    if (this.#gems.length >= pickup.max) {
      // Too many on the ground: the oldest one grows instead of a new one appearing.
      const [oldest] = this.#gems;
      if (oldest) this.#gems[0] = { ...oldest, value: oldest.value + kind.experience };
      return;
    }
    this.#gems.push({
      id: this.#nextId++,
      x: runner.x,
      z: runner.z,
      value: kind.experience,
      drawn: false,
    });
  }

  #collect(player: { x: number; z: number; respawn: number }) {
    if (player.respawn) return;
    const step = pickup.speed / this.#match.tickRate;
    let gained = 0;
    this.#gems = this.#gems.filter((gem) => {
      const dx = player.x - gem.x;
      const dz = player.z - gem.z;
      const distance = Math.hypot(dx, dz);
      if (distance <= pickup.collect) {
        gained += gem.value;
        return false;
      }
      if (distance <= pickup.reach) gem.drawn = true;
      if (gem.drawn) {
        const move = Math.min(distance, step);
        gem.x += (dx / distance) * move;
        gem.z += (dz / distance) * move;
      }
      return true;
    });
    if (!gained) return;
    const levels = gainExperience(this.#progress, gained, this.#stage.experienceScale);
    if (!levels) return;
    this.#skillPoints += levels;
    const level = this.#progress.level;
    const match = this.#match;
    const runner = match.runners[this.#player]!;
    applyStatEffects(
      runner,
      [
        {
          key: 'survival:growth',
          stats: {
            damageDealtPercent: growth.damagePercent * (level - 1),
            damageTakenPercent: -Math.min(
              growth.maxToughness,
              growth.toughnessPercent * (level - 1),
            ),
          },
          ticks: 1e9,
          maxStacks: 1,
        },
      ],
      match.tick,
      this.#player,
      match.tickRate,
    );
    match.restore(this.#player, runner.stats.hp * growth.healShare * levels);
  }
}
