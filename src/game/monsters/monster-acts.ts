import { areaReaches } from '../combat/area-reach.ts';
import { areaHeightReach } from '../combat/combat-ground.ts';
import type { CombatPoint } from '../combat/combat-state.ts';
import type { FieldMatch } from '../session/field-match.ts';
import { secondsToTicks } from '../session/tick-time.ts';
import type { MonsterAct, MonsterKind } from './monster-kinds.ts';

/** What the acts need of the match they play on. */
export type MonsterActField = Pick<
  FieldMatch,
  'tick' | 'tickRate' | 'combatants' | 'applyMovement' | 'strikeFromArena' | 'restore'
>;

interface WarningBase {
  readonly id: number;
  /** The monster that acts. */
  readonly slot: number;
  /** The tick the warning appeared and the tick the act lands. */
  readonly warnedTick: number;
  readonly strikeTick: number;
}

/**
 * A mark an act lays on the ground before it lands, kept a moment after for screens to show the
 * blow. A `line` is the lane a charge runs from `strikeTick` to `endTick`. A `ring` is the area
 * of a burst, a shell or a mending.
 */
export type MonsterWarning =
  | (WarningBase & {
      readonly act: 'charge';
      readonly shape: 'line';
      readonly from: CombatPoint;
      readonly to: CombatPoint;
      readonly halfWidth: number;
      /** The tick the run down the lane ends. */
      readonly endTick: number;
    })
  | (WarningBase & {
      readonly act: 'explode' | 'mend';
      readonly shape: 'ring';
      readonly x: number;
      readonly z: number;
      readonly radius: number;
    })
  | (WarningBase & {
      readonly act: 'lob';
      readonly shape: 'ring';
      readonly x: number;
      readonly z: number;
      readonly radius: number;
      /** The tick the shell leaves and where from. Before it, the thrower can still be stopped. */
      readonly launchTick: number;
      readonly from: CombatPoint;
    });

/** Whom an act meets this tick. */
export interface MonsterActTargets {
  /** The combatant it hunts. */
  readonly prey: number;
  /** Slots its blows hurt. */
  readonly foes: readonly number[];
  /** The monsters on its side on the field, itself among them. */
  readonly pack: readonly number[];
  /** How much harder it hits than its kind's `damage`, in percent. */
  readonly damagePercent?: number;
}

type Phase = 'windup' | 'dash' | 'recover';

interface ActState {
  phase: Phase | null;
  /** The tick the phase ends. */
  until: number;
  /** The tick it may act again. */
  readyAt: number;
  warning?: number;
  /** The heading it holds while it aims, runs and rests. */
  yaw: number;
  /** Where it stood on the last tick of a run, and whom the run has struck. */
  last?: CombatPoint;
  struck?: Set<number>;
  damage: number;
}

interface Shell {
  readonly warning: number;
  readonly slot: number;
  readonly launchTick: number;
  readonly strikeTick: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly damage: number;
  readonly foes: readonly number[];
}

/** How long a warning stays after its act lands, for screens to show the blow. */
const afterglowSeconds = 0.6;
/** A body is this wide against a lane or a ring. */
const bodyRadius = 0.5;
/** A monster stunned out of an act waits this long before it tries again. */
const interruptedSeconds = 0.8;

function segmentDistance(point: CombatPoint, from: CombatPoint, to: CombatPoint) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = dx * dx + dz * dz;
  const along = length
    ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / length))
    : 0;
  return Math.hypot(point.x - from.x - dx * along, point.z - from.z - dz * along);
}

/**
 * The acts of the monsters on one field: charges, bursts, lobbed shells and mendings
 * (`MonsterAct`). A mode steps each living monster that has an act before it steers it, and reads
 * the warnings to show. Nothing here is random: the same field replays the same acts.
 */
export class MonsterActs {
  readonly #field: MonsterActField;
  readonly #runSpeed: number;
  readonly #states = new Map<number, ActState>();
  readonly #spent = new Set<number>();
  #warnings: MonsterWarning[] = [];
  #shells: Shell[] = [];
  #mended: { slot: number; tick: number }[] = [];
  #nextId = 1;

  /** `runSpeed`: how far full steering carries a body on this ground, in metres per second. */
  constructor(field: MonsterActField, runSpeed: number) {
    this.#field = field;
    this.#runSpeed = runSpeed;
  }

  /** The marks on the ground now: acts winding up, and for a moment those that just landed. */
  get warnings(): readonly MonsterWarning[] {
    return this.#warnings;
  }
  /** The monsters a mending just gave health to, and when. */
  get mended(): readonly { readonly slot: number; readonly tick: number }[] {
    return this.#mended;
  }
  /** Whether the monster in `slot` fell to its own burst rather than to a foe. */
  spent(slot: number) {
    return this.#spent.has(slot);
  }
  /** Whether the monster in `slot` is in the middle of an act. */
  busy(slot: number) {
    return !!this.#states.get(slot)?.phase;
  }

  #ticks(seconds: number) {
    return secondsToTicks(seconds, this.#field.tickRate);
  }

  /** Once a tick, before the monsters are stepped: shells in flight land, old marks go. */
  advance() {
    const field = this.#field;
    const tick = field.tick;
    this.#shells = this.#shells.filter((shell) => {
      if (shell.strikeTick > tick) return true;
      this.#burst(shell, shell.radius, shell.damage, shell.foes);
      return false;
    });
    const glow = this.#ticks(afterglowSeconds);
    this.#warnings = this.#warnings.filter(
      (warning) => tick - ('endTick' in warning ? warning.endTick : warning.strikeTick) < glow,
    );
    this.#mended = this.#mended.filter((entry) => tick - entry.tick < glow);
  }

  /**
   * The monster in `slot` has left the field. An act it was winding up is called off with its
   * mark; a shell already thrown still lands.
   */
  forget(slot: number) {
    const state = this.#states.get(slot);
    if (state?.phase === 'windup') this.#cancel(state);
    this.#states.delete(slot);
  }
  /** A monster brought onto the field starts fresh, whatever its slot did before. */
  enter(slot: number) {
    this.#states.delete(slot);
    this.#spent.delete(slot);
  }

  #cancel(state: ActState) {
    const tick = this.#field.tick;
    this.#warnings = this.#warnings.filter(
      (warning) => warning.id !== state.warning || warning.strikeTick <= tick,
    );
    this.#shells = this.#shells.filter(
      (shell) => shell.warning !== state.warning || shell.launchTick <= tick,
    );
    state.warning = undefined;
  }

  #hold(slot: number, yaw: number, speed = 0) {
    const strength = speed / this.#runSpeed;
    this.#field.applyMovement(slot, { side: strength, brake: 0, yaw, steeringStrength: strength });
  }

  /** Whether a blow from ground at `floor` meets `body`: not one on a ledge or in a high jump. */
  #meets(body: MonsterActField['combatants'][number], floor?: number) {
    if (floor !== undefined && Math.abs(body.floor - floor) > areaHeightReach) return false;
    return areaReaches('rise', body, undefined);
  }

  /**
   * Hurt every living one of `slots` within `radius` of `center` that the burst reaches. A burst
   * from a body stays on that body's `floor`; a shell from the sky bursts on any ground.
   */
  #burst(
    center: CombatPoint,
    radius: number,
    damage: number,
    slots: readonly number[],
    floor?: number,
  ) {
    for (const slot of slots) {
      const body = this.#field.combatants[slot];
      if (!body || body.respawn) continue;
      if (Math.hypot(body.x - center.x, body.z - center.z) > radius + bodyRadius) continue;
      if (this.#meets(body, floor)) this.#field.strikeFromArena(slot, damage);
    }
  }

  /**
   * Step the act of the living monster in `slot`. True while the act holds the monster (it aims,
   * runs, rests or chants) and has moved it; false when the mode should steer it as usual.
   */
  step(slot: number, kind: MonsterKind, targets: MonsterActTargets) {
    const act = kind.act;
    const field = this.#field;
    const self = field.combatants[slot];
    const prey = field.combatants[targets.prey];
    if (!act || !self || self.respawn || !prey) return false;
    const tick = field.tick;
    let state = this.#states.get(slot);
    if (!state) {
      state = { phase: null, until: 0, readyAt: 0, yaw: self.yaw, damage: 0 };
      this.#states.set(slot, state);
    }
    // A stun or a launch breaks an act that has not landed yet.
    if (state.phase && (self.stunned || self.confused || self.launchDuration)) {
      if (state.phase === 'windup') this.#cancel(state);
      state.phase = null;
      state.readyAt = tick + this.#ticks(interruptedSeconds);
      return false;
    }
    if (!state.phase) {
      if (tick < state.readyAt || prey.respawn) return false;
      if (!this.#begin(state, self, prey, kind, act, targets)) return false;
    }
    return this.#carry(state, self, kind, act, targets);
  }

  /** Start winding up if the prey is where the act wants it. */
  #begin(
    state: ActState,
    self: MonsterActField['combatants'][number],
    prey: MonsterActField['combatants'][number],
    kind: MonsterKind,
    act: MonsterAct,
    targets: MonsterActTargets,
  ) {
    const tick = this.#field.tick;
    const dx = prey.x - self.x;
    const dz = prey.z - self.z;
    const gap = Math.hypot(dx, dz);
    const id = this.#nextId;
    const base = { id, slot: self.slot, warnedTick: tick };
    state.damage = Math.round(kind.damage * (1 + (targets.damagePercent ?? 0) / 100));
    state.yaw = gap ? Math.atan2(dx, dz) : self.yaw;
    if (act.kind === 'charge') {
      if (gap > act.triggerRange) return false;
      const run = this.#ticks(act.distance / act.speed);
      const strikeTick = tick + this.#ticks(act.windupSeconds);
      this.#warnings.push({
        ...base,
        act: 'charge',
        shape: 'line',
        from: { x: self.x, z: self.z },
        to: {
          x: self.x + Math.sin(state.yaw) * act.distance,
          z: self.z + Math.cos(state.yaw) * act.distance,
        },
        halfWidth: act.halfWidth,
        strikeTick,
        endTick: strikeTick + run,
      });
      state.until = strikeTick;
    } else if (act.kind === 'explode') {
      if (gap > act.triggerRange) return false;
      const strikeTick = tick + this.#ticks(act.fuseSeconds);
      this.#warnings.push({
        ...base,
        act: 'explode',
        shape: 'ring',
        x: self.x,
        z: self.z,
        radius: act.radius,
        strikeTick,
      });
      state.until = strikeTick;
    } else if (act.kind === 'lob') {
      if (gap > kind.reach) return false;
      const launchTick = tick + this.#ticks(act.windupSeconds);
      const strikeTick = launchTick + this.#ticks(act.flightSeconds);
      const shell = { x: prey.x, z: prey.z, radius: act.radius, strikeTick, launchTick };
      this.#warnings.push({
        ...base,
        ...shell,
        act: 'lob',
        shape: 'ring',
        from: { x: self.x, z: self.z },
      });
      this.#shells.push({
        ...shell,
        warning: id,
        slot: self.slot,
        damage: state.damage,
        foes: targets.foes,
      });
      state.until = launchTick;
    } else {
      // Mending waits for someone near to be hurt.
      const hurt = targets.pack.some((slot) => {
        const other = this.#field.combatants[slot];
        return (
          !!other &&
          slot !== self.slot &&
          !other.respawn &&
          other.hp < other.stats.hp &&
          Math.hypot(other.x - self.x, other.z - self.z) <= act.radius
        );
      });
      if (!hurt) return false;
      const strikeTick = tick + this.#ticks(act.windupSeconds);
      this.#warnings.push({
        ...base,
        act: 'mend',
        shape: 'ring',
        x: self.x,
        z: self.z,
        radius: act.radius,
        strikeTick,
      });
      state.until = strikeTick;
    }
    this.#nextId++;
    state.warning = id;
    state.phase = 'windup';
    return true;
  }

  /** Carry the act through this tick: hold still while it winds up, land it, run, rest. */
  #carry(
    state: ActState,
    self: MonsterActField['combatants'][number],
    kind: MonsterKind,
    act: MonsterAct,
    targets: MonsterActTargets,
  ) {
    const field = this.#field;
    const tick = field.tick;
    const slot = self.slot;
    if (state.phase === 'windup' && tick < state.until) {
      this.#hold(slot, state.yaw);
      return true;
    }
    if (state.phase === 'windup') {
      state.warning = undefined;
      if (act.kind === 'explode') {
        this.#burst(
          self,
          act.radius,
          state.damage,
          [...targets.foes, ...targets.pack].filter((other) => other !== slot),
          self.floor,
        );
        // It falls with its own burst, whatever toughness the round gave it.
        this.#spent.add(slot);
        field.strikeFromArena(slot, self.stats.hp * 1000);
        this.#states.delete(slot);
        this.#hold(slot, state.yaw);
        return true;
      }
      if (act.kind === 'mend') {
        for (const other of targets.pack) {
          const body = field.combatants[other];
          if (!body || other === slot || body.respawn || body.hp >= body.stats.hp) continue;
          if (Math.hypot(body.x - self.x, body.z - self.z) > act.radius) continue;
          field.restore(other, act.amount);
          this.#mended.push({ slot: other, tick });
        }
      }
      if (act.kind === 'charge') {
        state.phase = 'dash';
        state.until = tick + this.#ticks(act.distance / act.speed);
        state.last = { x: self.x, z: self.z };
        state.struck = new Set();
      } else {
        // The shell is in the air, or the mending is done: back to steering until the next.
        state.phase = null;
        state.readyAt = tick + this.#ticks(act.cooldownSeconds);
        return false;
      }
    }
    if (act.kind !== 'charge') return false;
    if (state.phase === 'dash') {
      // Whoever stands within the lane's width of the stretch just run is struck, once a run.
      const here = { x: self.x, z: self.z };
      for (const foe of targets.foes) {
        const body = field.combatants[foe];
        if (!body || body.respawn || state.struck!.has(foe)) continue;
        if (segmentDistance(body, state.last!, here) > act.halfWidth + bodyRadius) continue;
        if (!this.#meets(body, self.floor)) continue;
        state.struck!.add(foe);
        field.strikeFromArena(foe, state.damage, act.stunSeconds);
      }
      state.last = here;
      if (tick < state.until) {
        this.#hold(slot, state.yaw, act.speed);
        return true;
      }
      state.phase = 'recover';
      state.until = tick + this.#ticks(act.recoverSeconds);
    }
    if (tick < state.until) {
      this.#hold(slot, state.yaw);
      return true;
    }
    state.phase = null;
    state.readyAt = tick + this.#ticks(act.cooldownSeconds);
    return false;
  }
}
