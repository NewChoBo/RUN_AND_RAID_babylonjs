import { grownPower } from '../../combat/combat-loadout.ts';
import type { CombatPoint, Skill } from '../../combat/combat-state.ts';
import { applyStatEffects } from '../../combat/stat-effects.ts';
import {
  isMonsterKind,
  monsterKinds,
  type MonsterKind,
  type MonsterKindId,
} from '../../monsters/monster-kinds.ts';
import { MonsterActs, type MonsterWarning } from '../../monsters/monster-acts.ts';
import { steerMonster } from '../../monsters/monster-steering.ts';
import type { FlowField } from '../../terrain/flow-field.ts';
import { gainExperience, experienceToLevel } from '../../progression/experience.ts';
import { SeededRandom } from '../../session/random.ts';
import { secondsToTicks } from '../../session/tick-time.ts';
import { waveSpawns } from '../../waves/wave-director.ts';
import { boundSurvivalPoint, SURVIVAL_MOVE_SPEED } from '../field-movement.ts';
import type { FieldMatch } from '../../session/field-match.ts';
import type { SurvivalRound, SurvivalStage } from './survival-round.ts';
import type { Augment, AugmentEffect } from './augment.ts';
import type { HeroPower } from '../../heroes/hero-power.ts';
import { drawChoices } from '../../progression/choices.ts';
import type { CombatModifiers } from '../../combat/combat-loadout.ts';
import { areaReaches } from '../../combat/area-reach.ts';
import type { PlacePoint } from '../../terrain/placement.ts';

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

/** A card a level-up offers: an augment every hero can take, or a power of this hero's. */
export type SurvivalChoice =
  | { readonly kind: 'augment'; readonly id: string; readonly augment: Augment }
  | { readonly kind: 'power'; readonly id: string; readonly power: HeroPower };

/** What an augment did this moment, for screens to show. */
export type SurvivalFlourish =
  | {
      readonly id: number;
      readonly kind: 'chain';
      readonly tick: number;
      readonly from: CombatPoint;
      readonly to: CombatPoint;
    }
  | {
      readonly id: number;
      readonly kind: 'blast' | 'aura';
      readonly tick: number;
      readonly x: number;
      readonly z: number;
      readonly radius: number;
    };

export interface SurvivalStrike {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** The tick the ring appeared and the tick it strikes. */
  readonly warnedTick: number;
  readonly strikeTick: number;
  /** What it does, fixed when it was thrown: a later round's lightning does not change it. */
  readonly damage: number;
  readonly stunSeconds: number;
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
  /** The cards offered for the player to pick from, while the run waits. Null otherwise. */
  readonly choices: readonly SurvivalChoice[] | null;
  /** Levels the player has taken in each augment. */
  readonly augmentLevels: Readonly<Record<string, number>>;
  /** Levels the player has taken in each of the hero's powers. */
  readonly powerLevels: Readonly<Record<string, number>>;
  /** The hero's powers the run can offer. */
  readonly powers: readonly HeroPower[];
  /** What augments did in the last moments: chains, bursts, pulses. */
  readonly flourishes: readonly SurvivalFlourish[];
  /** The marks monsters lay on the ground before a charge, a burst, a shell or a mending. */
  readonly telegraphs: readonly MonsterWarning[];
  /** The monsters a mending just gave health to, and when. */
  readonly mended: readonly { readonly slot: number; readonly tick: number }[];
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
/** How far from where a monster fell the ones it splits into appear, in metres. */
const splitScatter = 0.9;
/** Monsters further than this from the player are brought back near it. */
const strayDistance = 30;
/** Rage a kill gives toward the ultimate. */
const rageForKill = 3;
/** How long a strike's flash stays after it lands, in seconds. */
const strikeAfterglow = 0.45;
/** How long an augment's flourish stays on screen, in seconds. */
const flourishSeconds = 0.5;
/** The run's own numbers before any augment. */
const emptyTotals = {
  moveSpeedPercent: 0,
  pickupPercent: 0,
  experiencePercent: 0,
  rageOnKill: 0,
  regenPercentPerSecond: 0,
};

interface Reserve {
  readonly slot: number;
  readonly kind: MonsterKindId;
  /** Whether the run has it on the field (alive or falling) rather than in reserve. */
  out: boolean;
  /** The tick it fell, while its fall plays. */
  fell: number | null;
  /** How much harder it hits than its kind, from the round that brought it, in percent. */
  damagePercent: number;
  /** It came as a boss or a champion, on top of the wave: the wave does not count it. */
  apart: boolean;
}

/**
 * A survivors run: rounds of monsters, arena lightning and bosses, with experience, levels and
 * skill points. It steers the monsters and spends the match's reserved slots; the match does the
 * fighting. Everything random comes from `seed`, so the same seed and input replay the same run.
 */
export class SurvivalRun implements SurvivalRunView {
  readonly #match: FieldMatch;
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
  #choices: SurvivalChoice[] | null = null;
  /** The levels whose pick is still owed, oldest first. */
  #picksOwed: number[] = [];
  readonly #powers: readonly HeroPower[];
  #powerLevels: Record<string, number> = {};
  #augmentLevels: Record<string, number> = {};
  #flourishes: SurvivalFlourish[] = [];
  /** Monsters to bring in beside a fallen one, on the next step. */
  #splits: { kind: MonsterKindId; at: CombatPoint }[] = [];
  #runTotals = { ...emptyTotals };
  #baseModifiers: CombatModifiers;
  readonly #field?: FlowField;
  readonly #pickPoint: PlacePoint;
  readonly #acts: MonsterActs;

  constructor(
    match: FieldMatch,
    player: number,
    stage: SurvivalStage,
    reserve: readonly { slot: number; kind: MonsterKindId }[],
    seed: number,
    powers: readonly HeroPower[] = [],
    field?: FlowField,
    pickPoint: PlacePoint = boundSurvivalPoint,
  ) {
    this.#powers = powers;
    this.#field = field;
    this.#pickPoint = pickPoint;
    this.#match = match;
    this.#player = player;
    this.#stage = stage;
    this.#random = new SeededRandom(seed);
    this.#reserve = reserve.map((entry) => ({
      ...entry,
      out: false,
      fell: null,
      damagePercent: 0,
      apart: false,
    }));
    this.#acts = new MonsterActs(match, SURVIVAL_MOVE_SPEED);
    for (const { slot } of this.#reserve) match.dismiss(slot);
    this.#start = this.#phaseStart = match.tick;
    this.#baseModifiers = match.combatants[player]!.modifiers;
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
  get choices(): readonly SurvivalChoice[] | null {
    return this.#choices;
  }
  get powerLevels(): Readonly<Record<string, number>> {
    return this.#powerLevels;
  }
  get powers() {
    return this.#powers;
  }
  get augmentLevels(): Readonly<Record<string, number>> {
    return this.#augmentLevels;
  }
  get flourishes(): readonly SurvivalFlourish[] {
    return this.#flourishes;
  }
  get telegraphs() {
    return this.#acts.warnings;
  }
  get mended() {
    return this.#acts.mended;
  }
  /** How much faster the player moves, from augments, in percent. */
  get moveSpeedPercent() {
    return this.#runTotals.moveSpeedPercent;
  }

  /** Take the card at `index` among those offered. The run carries on once none are owed. */
  choose(index: number) {
    const choice = this.#choices?.[index];
    if (!choice) return false;
    if (choice.kind === 'augment') {
      this.#augmentLevels[choice.id] = (this.#augmentLevels[choice.id] ?? 0) + 1;
      this.#applyAugments();
    } else {
      this.#powerLevels[choice.id] = (this.#powerLevels[choice.id] ?? 0) + 1;
      this.#grow();
    }
    this.#picksOwed.shift();
    this.#choices = null;
    this.#offer();
    return true;
  }

  /**
   * The cards for the oldest owed pick. Every `powerEvery`-th level offers the hero's powers;
   * the rest, and a power level once every power is at its highest, offer augments.
   */
  #offer() {
    for (;;) {
      const level = this.#picksOwed[0];
      if (level === undefined) return;
      const count = this.#stage.choiceCount;
      if (level % this.#stage.powerEvery === 0) {
        const options = this.#powers.map((power) => ({ ...power, weight: 1 }));
        const ids = drawChoices(options, this.#powerLevels, count, this.#random);
        if (ids.length) {
          this.#choices = ids.map((id) => ({
            kind: 'power' as const,
            id,
            power: this.#powers.find((power) => power.id === id)!,
          }));
          return;
        }
      }
      const ids = drawChoices(this.#stage.augments, this.#augmentLevels, count, this.#random);
      if (ids.length) {
        this.#choices = ids.map((id) => ({
          kind: 'augment' as const,
          id,
          augment: this.#stage.augments.find((augment) => augment.id === id)!,
        }));
        return;
      }
      // Everything is at its highest level: nothing to offer for this level.
      this.#picksOwed.shift();
    }
  }

  /** The player's skills as their ranks and powers have grown this run. */
  #grow() {
    const [q, w, e] = this.#ranks;
    this.#match.growSkills(this.#player, {
      ...this.#match.combatants[this.#player]!.rageLoadout,
      ranks: [q, w, e],
      skillPowerPercent: this.#ranks.map(
        (rank, index) => (rank - 1) * rankPowerPercent[index]!,
      ) as unknown as readonly [number, number, number, number],
      powers: { ...this.#powerLevels },
    });
  }

  /** Each augment's effect at its level: the hero's numbers now, and the run's own totals. */
  #applyAugments() {
    const match = this.#match;
    const combatant = match.combatants[this.#player]!;
    const modifiers: Record<string, number> = { ...this.#baseModifiers };
    const totals = { ...emptyTotals };
    for (const augment of this.#stage.augments) {
      const level = this.#augmentLevels[augment.id] ?? 0;
      if (!level) continue;
      const effect = augment.effect;
      if (effect.kind === 'stats') {
        const stats = Object.fromEntries(
          Object.entries(effect.stats).map(([key, value]) => [key, (value ?? 0) * level]),
        );
        applyStatEffects(
          combatant,
          [{ key: 'augment:' + augment.id, stats, ticks: 1e9, maxStacks: 1 }],
          match.tick,
          this.#player,
          match.tickRate,
        );
      } else if (effect.kind === 'modifiers')
        for (const [key, value] of Object.entries(effect.modifiers))
          modifiers[key] = (modifiers[key] ?? 0) + (value ?? 0) * level;
      else if (effect.kind === 'run') totals[effect.field] += effect.amount * level;
    }
    match.setModifiers(this.#player, modifiers as CombatModifiers);
    this.#runTotals = totals;
  }

  /** The effect of the special augment of `kind` the player has, and its level. */
  #special<Kind extends AugmentEffect['kind']>(kind: Kind) {
    for (const augment of this.#stage.augments) {
      const level = this.#augmentLevels[augment.id] ?? 0;
      if (level && augment.effect.kind === kind)
        return { effect: augment.effect as Extract<AugmentEffect, { kind: Kind }>, level };
    }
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
    this.#grow();
    return true;
  }

  /** Before the match steps: phases, spawns, lightning and monster steering. */
  beforeStep() {
    if (this.#outcome) return;
    const tick = this.#match.tick;
    const length = this.#phaseLength(this.#phase);
    if (length && tick - this.#phaseStart >= length) this.#advancePhase();
    if (this.#outcome) return;
    for (const { kind, at } of this.#splits.splice(0)) this.#summon(kind, 'wave', at);
    if (this.#phase === 'fight') {
      this.#spawnWave();
      this.#throwLightning();
    }
    this.#strikeLightning();
    this.#pulseAura();
    this.#regenerate();
    this.#steer();
  }

  /** After the match steps: falls, gems, levels and the end of the run. */
  afterStep() {
    const match = this.#match;
    const player = match.combatants[this.#player]!;
    for (const entry of this.#reserve) {
      if (!entry.out) continue;
      const combatant = match.combatants[entry.slot]!;
      if (combatant.respawn && entry.fell === null) {
        entry.fell = match.tick;
        this.#fall(entry, combatant);
        this.#acts.forget(entry.slot);
      } else if (entry.fell !== null && match.tick - entry.fell > this.#ticks(2.5)) {
        // Its fall has played: back into reserve.
        entry.out = false;
        entry.fell = null;
        this.#spawnAt.delete(entry.slot);
      }
    }
    this.#collect(player);
    this.#chain();
    const fade = this.#ticks(flourishSeconds);
    this.#flourishes = this.#flourishes.filter((flourish) => match.tick - flourish.tick < fade);
    if (this.#phase === 'fight' && this.#current.kind === 'boss' && this.#bossSlot !== undefined) {
      const boss = this.#reserve.find((entry) => entry.slot === this.#bossSlot);
      if (boss && boss.fell !== null) {
        // The last boss down wins the run on that tick, even if the player falls with it: the
        // break after it would only give stray bites and lightning a chance to undo the win.
        if (this.#round + 1 >= this.#stage.rounds.length) {
          this.#win();
          return;
        }
        this.#advancePhase();
      }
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
      if (boss) {
        this.#bossSlot = this.#summon(boss, 'boss');
        // A stage with no slot for its boss cannot hold the fight open forever.
        if (this.#bossSlot === undefined) this.#advancePhase();
      }
      if (this.#phase === 'fight')
        for (const elite of this.#current.elites ?? []) this.#summon(elite, 'champion');
      return;
    }
    if (this.#phase === 'fight') {
      this.#phase = 'break';
      this.#bossSlot = undefined;
      // The break is a rest: lightning still warning when the fight ends does not fall.
      this.#strikes = this.#strikes.filter((strike) => strike.strikeTick <= match.tick);
      return;
    }
    if (this.#round + 1 >= this.#stage.rounds.length) {
      this.#win();
      return;
    }
    this.#round++;
    this.#phase = 'intro';
  }

  #win() {
    this.#outcome = 'victory';
    this.#strikes = this.#strikes.filter((strike) => strike.strikeTick <= this.#match.tick);
    this.#match.end('victory', 0);
  }

  #spawnWave() {
    const wave = this.#current.wave;
    if (!wave) return;
    const alive = this.#reserve.filter(
      (entry) => entry.out && entry.fell === null && !entry.apart,
    ).length;
    const elapsed = this.#match.tick - this.#phaseStart;
    for (const kind of waveSpawns(wave, elapsed, this.#match.tickRate, alive, this.#random))
      this.#summon(kind);
  }

  /**
   * Bring a monster of `kind` in on a ring around the player, or beside `at`. Its slot, if one
   * was free. A boss also takes a slot whose monster has fallen and is still playing its fall.
   * A boss and a champion come on top of the wave, which does not count them.
   */
  #summon(kind: MonsterKindId, role: 'wave' | 'boss' | 'champion' = 'wave', at?: CombatPoint) {
    const entry =
      this.#reserve.find((reserve) => reserve.kind === kind && !reserve.out) ??
      (role === 'boss'
        ? this.#reserve.find((reserve) => reserve.kind === kind && reserve.fell !== null)
        : undefined);
    if (!entry) return;
    const player = this.#match.combatants[this.#player]!;
    const angle = this.#random.range(0, 2 * Math.PI);
    const distance = at ? splitScatter : this.#random.range(spawnRing.near, spawnRing.far);
    const origin = at ?? player;
    const point = this.#pickPoint(
      {
        x: origin.x + Math.sin(angle) * distance,
        z: origin.z + Math.cos(angle) * distance,
      },
      this.#random,
    );
    if (!point) return;
    this.#spawnAt.set(entry.slot, point);
    entry.out = true;
    entry.fell = null;
    entry.damagePercent = this.#current.enemyDamagePercent ?? 0;
    entry.apart = role !== 'wave';
    this.#acts.enter(entry.slot);
    this.#match.summon(entry.slot);
    const combatant = this.#match.combatants[entry.slot]!;
    const { enemyDamagePercent = 0, enemyToughnessPercent = 0 } = this.#current;
    if (enemyDamagePercent || enemyToughnessPercent)
      applyStatEffects(
        combatant,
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
    const player = this.#match.combatants[this.#player]!;
    for (let index = 0; index < lightning.count; index++) {
      const angle = this.#random.range(0, 2 * Math.PI);
      const away = index === 0 ? 0 : this.#random.range(1.5, lightning.spread);
      const point = this.#pickPoint(
        {
          x: player.x + Math.sin(angle) * away,
          z: player.z + Math.cos(angle) * away,
        },
        this.#random,
      );
      if (!point) continue;
      this.#strikes.push({
        id: this.#nextId++,
        ...point,
        radius: lightning.radius,
        warnedTick: tick,
        strikeTick: tick + this.#ticks(lightning.telegraphSeconds),
        damage: lightning.damage,
        stunSeconds: lightning.stunSeconds,
      });
    }
  }

  #strikeLightning() {
    const match = this.#match;
    const tick = match.tick;
    for (const strike of this.#strikes) {
      if (strike.strikeTick !== tick) continue;
      // Lightning falls from the sky: everything in its column is struck, the player and monsters
      // lured into it, on any ground and however high they jump.
      const warded = !!this.#special('lightningWard');
      for (const combatant of match.combatants) {
        if (combatant.respawn || (warded && combatant.slot === this.#player)) continue;
        if (
          Math.hypot(combatant.x - strike.x, combatant.z - strike.z) <= strike.radius &&
          areaReaches('sky', combatant, undefined)
        )
          match.strikeFromArena(combatant.slot, strike.damage, strike.stunSeconds);
      }
    }
    const fade = this.#ticks(strikeAfterglow);
    this.#strikes = this.#strikes.filter((strike) => tick - strike.strikeTick < fade);
  }

  #steer() {
    const match = this.#match;
    const player = match.combatants[this.#player]!;
    this.#field?.retarget(player);
    const crowd = this.#reserve
      .filter((entry) => entry.out && entry.fell === null)
      .map((entry) => {
        const { slot, x, z, respawn } = match.combatants[entry.slot]!;
        return { slot, x, z, respawn, bodyRadius: monsterKinds[entry.kind].bodyRadius };
      });
    const acts = this.#acts;
    const foes = [this.#player];
    const pack = crowd.map(({ slot }) => slot);
    acts.advance();
    for (const entry of this.#reserve) {
      if (!entry.out || entry.fell !== null) continue;
      const combatant = match.combatants[entry.slot]!;
      if (combatant.respawn) continue;
      const kind: MonsterKind = monsterKinds[entry.kind];
      // A monster left far behind comes back on the ring around the player, unless it is busy.
      if (
        !acts.busy(entry.slot) &&
        Math.hypot(combatant.x - player.x, combatant.z - player.z) > strayDistance
      ) {
        const angle = this.#random.range(0, 2 * Math.PI);
        const point = this.#pickPoint(
          {
            x: player.x + Math.sin(angle) * spawnRing.near,
            z: player.z + Math.cos(angle) * spawnRing.near,
          },
          this.#random,
        );
        if (point) match.relocate(entry.slot, point);
      }
      // A monster in the middle of its act is moved by the act; the rest close on the player.
      const acting = acts.step(entry.slot, kind, {
        prey: this.#player,
        foes,
        pack,
        damagePercent: entry.damagePercent,
      });
      if (!acting)
        steerMonster(
          match,
          entry.slot,
          this.#player,
          SURVIVAL_MOVE_SPEED,
          kind,
          crowd,
          this.#field,
        );
    }
  }

  #fall(entry: Reserve, combatant: { x: number; z: number }) {
    const kind: MonsterKind = monsterKinds[entry.kind];
    // One that burst by itself was not felled: it leaves no kill, no gem and nothing behind.
    if (this.#acts.spent(entry.slot)) return;
    const into = kind.split?.into;
    // They come in on the next step, once this tick's falls are counted.
    if (kind.split && isMonsterKind(into))
      for (let index = 0; index < kind.split.count; index++)
        this.#splits.push({ kind: into, at: { x: combatant.x, z: combatant.z } });
    this.#kills++;
    this.#match.addRage(this.#player, rageForKill + this.#runTotals.rageOnKill);
    const blast = this.#special('deathBlast');
    if (blast) {
      const { radius, powerScale } = blast.effect;
      const power = grownPower(this.#match.combatants[this.#player]!, undefined);
      this.#hurtAround(combatant, radius, power * powerScale * blast.level, entry.slot);
      this.#flourish({ kind: 'blast', x: combatant.x, z: combatant.z, radius });
    }
    if (this.#gems.length >= pickup.max) {
      // Too many on the ground: the oldest one grows instead of a new one appearing.
      const [oldest] = this.#gems;
      if (oldest) this.#gems[0] = { ...oldest, value: oldest.value + kind.experience };
      return;
    }
    this.#gems.push({
      id: this.#nextId++,
      x: combatant.x,
      z: combatant.z,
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
      if (distance <= pickup.reach * (1 + this.#runTotals.pickupPercent / 100)) gem.drawn = true;
      if (gem.drawn) {
        const move = Math.min(distance, step);
        gem.x += (dx / distance) * move;
        gem.z += (dz / distance) * move;
      }
      return true;
    });
    if (!gained) return;
    const levels = gainExperience(
      this.#progress,
      gained * (1 + this.#runTotals.experiencePercent / 100),
      this.#stage.experienceScale,
    );
    if (!levels) return;
    this.#skillPoints += levels;
    const level = this.#progress.level;
    for (let at = level - levels + 1; at <= level; at++) this.#picksOwed.push(at);
    if (!this.#choices) this.#offer();
    const match = this.#match;
    const combatant = match.combatants[this.#player]!;
    applyStatEffects(
      combatant,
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
    match.restore(this.#player, combatant.stats.hp * growth.healShare * levels);
  }

  #flourish(flourish: Omit<SurvivalFlourish, 'id' | 'tick'> & Partial<SurvivalFlourish>) {
    this.#flourishes.push({
      ...flourish,
      id: this.#nextId++,
      tick: this.#match.tick,
    } as SurvivalFlourish);
  }

  /** The monsters on the field within `radius` of `point`, nearest first. */
  #monstersNear(point: CombatPoint, radius: number, except?: number) {
    const match = this.#match;
    return this.#reserve
      .filter((entry) => entry.out && entry.fell === null && entry.slot !== except)
      .map((entry) => match.combatants[entry.slot]!)
      .filter((combatant) => !combatant.respawn)
      .map((combatant) => ({
        combatant,
        away: Math.hypot(combatant.x - point.x, combatant.z - point.z),
      }))
      .filter(({ away }) => away <= radius)
      .sort((a, b) => a.away - b.away || a.combatant.slot - b.combatant.slot)
      .map(({ combatant }) => combatant);
  }

  #hurtAround(point: CombatPoint, radius: number, amount: number, except?: number) {
    for (const monster of this.#monstersNear(point, radius, except))
      this.#match.strikeFromArena(monster.slot, Math.round(amount));
  }

  /** Basic hits that landed on monsters this tick jump on as lightning. */
  #chain() {
    const chain = this.#special('chain');
    if (!chain) return;
    const match = this.#match;
    const { targets, share, reach } = chain.effect;
    for (const hit of match.healthChanges) {
      if (hit.tick !== match.tick || hit.from !== this.#player || hit.skill !== 'basic') continue;
      // A burn's tick is no basic attack, even when a basic attack left the burn.
      if (hit.lingering) continue;
      if (typeof hit.target !== 'number' || hit.amount >= 0) continue;
      const struck = match.combatants[hit.target];
      if (!struck || !this.enemyKind(hit.target)) continue;
      const next = this.#monstersNear(struck, reach, hit.target).slice(0, targets * chain.level);
      for (const monster of next) {
        match.strikeFromArena(monster.slot, Math.max(1, Math.round(-hit.amount * share)));
        this.#flourish({
          kind: 'chain',
          from: { x: struck.x, z: struck.z },
          to: { x: monster.x, z: monster.z },
        });
      }
    }
  }

  /** The aura's pulse around the player. */
  #pulseAura() {
    const aura = this.#special('aura');
    if (!aura || this.#phase === 'intro') return;
    const { radius, everySeconds, powerScale } = aura.effect;
    const match = this.#match;
    if ((match.tick - this.#start) % this.#ticks(everySeconds) !== 0) return;
    const player = match.combatants[this.#player]!;
    if (player.respawn) return;
    const reach = radius + 0.4 * (aura.level - 1);
    this.#hurtAround(player, reach, grownPower(player, undefined) * powerScale * aura.level);
    this.#flourish({ kind: 'aura', x: player.x, z: player.z, radius: reach });
  }

  /** Mending gives back a share of the player's health every second. */
  #regenerate() {
    const share = this.#runTotals.regenPercentPerSecond;
    const match = this.#match;
    if (!share || (match.tick - this.#start) % match.tickRate !== 0) return;
    const player = match.combatants[this.#player]!;
    match.restore(this.#player, (player.stats.hp * share) / 100);
  }
}
