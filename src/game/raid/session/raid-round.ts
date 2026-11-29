import { readRaidCommand, type RaidCommand } from './raid-command.ts';
import { RaidSimulation } from './raid-simulation.ts';
import type { RaidReplayRecorder } from '../replay/raid-replay.ts';
import type { Skill } from '../raid-view.ts';
import { ORIGINAL_HERO_IDS } from '../heroes/hero-id.ts';
import { RaidMatch } from '../raid-match.ts';
import { isRaidRoster, type RaidSeat } from './raid-draft.ts';
import { RAID_ROOM_CAPACITY, seatOrder } from '../../../content/raid/session/match-format.ts';
import { raidMovementInput } from '../movement/raid-movement-input.ts';

export { seatOrder };
type Order = RaidCommand & { slot: number };
type PendingOrder = Order & {
  aimId?: number;
  castInterruptions?: number;
};
type AcceptedCast = (slot: number, skill: Skill, repeat: boolean) => void;
function record(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function integerAtLeast(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}
export interface RaidFrames {
  tick: number;
  frames: Order[][];
}
export const RAID_FRAME_BATCH_LIMIT = 6;
const perSeatLimit = 12;
export class RaidRound {
  readonly match: RaidMatch;
  readonly #slots = new Map<number, number>();
  readonly #human: Set<number>;
  readonly #simulation: RaidSimulation;
  readonly #onCast?: AcceptedCast;
  readonly #seq = new Map<number, number>();
  readonly #acceptedAim = new Map<number, number>();
  readonly #pending: PendingOrder[] = [];
  readonly #pendingCounts = new Uint8Array(RAID_ROOM_CAPACITY);
  constructor(roster: RaidSeat[], recorder?: RaidReplayRecorder, onCast?: AcceptedCast) {
    if (!isRaidRoster(roster)) throw new Error('Invalid raid roster');
    const vacant = ORIGINAL_HERO_IDS.filter((hero) => !roster.some((p) => p.hero === hero));
    const seats = Array.from(
      { length: RAID_ROOM_CAPACITY },
      (_, slot) => roster[seatOrder.findIndex((s) => s === slot)],
    );
    const heroes = seats.map((seat, slot) => {
      if (!seat) return vacant.shift()!;
      this.#slots.set(seat.actor, slot);
      return seat.hero;
    });
    const loadouts = seats.map((seat) => seat?.rageLoadout ?? {});
    this.match = new RaidMatch(heroes, undefined, loadouts);
    this.#human = new Set(this.#slots.values());
    this.#simulation = new RaidSimulation(this.match, this.#human, recorder);
    this.#onCast = onCast;
  }
  slot(actor: number) {
    return this.#slots.get(actor);
  }
  releaseControls(actors?: readonly number[]) {
    const slots = actors ? new Set(actors.map((actor) => this.slot(actor))) : this.#human;
    for (let i = this.#pending.length - 1; i >= 0; i--)
      if (slots.has(this.#pending[i]!.slot)) this.#pending.splice(i, 1);
    for (const slot of slots) {
      if (slot === undefined) continue;
      // Process releases in a shared frame so peers and replays see them.
      this.#pending.push(
        { slot, action: 'move', payload: raidMovementInput(0, 0, true) },
        { slot, action: 'jump', payload: false },
      );
      this.#pendingCounts[slot] = 2;
    }
  }
  #dispatch({ slot, action, payload }: Order) {
    const accepted = this.#simulation.dispatch(slot, action, payload);
    if (accepted && action === 'cast') this.#onCast?.(slot, payload.skill, 'repeat' in payload);
    return accepted;
  }
  // Only the transport's authenticated sender identifies the player.
  enqueue(actor: number, input: unknown, beforeStart = false) {
    const slot = this.slot(actor);
    if (
      slot === undefined ||
      !record(input) ||
      !integerAtLeast(input.seq, 1) ||
      input.seq <= (this.#seq.get(actor) ?? 0) ||
      this.#pendingCounts[slot]! >= perSeatLimit
    )
      return false;
    const command = readRaidCommand(input.action, input.payload, this.match.runners.length);
    if (!command || (beforeStart && command.action !== 'move')) return false;
    const { aimId, castInterruptions } = input;
    if (
      (aimId !== undefined && (command.action !== 'cast' || !integerAtLeast(aimId, 1))) ||
      (castInterruptions !== undefined &&
        (command.action !== 'cast' || !integerAtLeast(castInterruptions, 0)))
    )
      return false;
    this.#seq.set(actor, input.seq);
    // The countdown can receive many stick samples before the first simulation tick.
    if (beforeStart) {
      const previous = this.#pending.findIndex((order) => order.slot === slot);
      if (previous !== -1) {
        this.#pending[previous] = { slot, ...command };
        return true;
      }
    }
    this.#pendingCounts[slot] = this.#pendingCounts[slot]! + 1;
    this.#pending.push({
      slot,
      ...command,
      aimId,
      castInterruptions,
    });
    return true;
  }
  advance(ticks: number): RaidFrames {
    const batch: RaidFrames = { tick: this.match.tick, frames: [] };
    for (let i = 0; i < ticks && !this.match.result; i++) {
      const accepted: Order[] = [];
      if (this.#pending.length) {
        for (const { aimId, castInterruptions, ...order } of this.#pending) {
          const { slot } = order;
          if (
            castInterruptions !== undefined &&
            castInterruptions !== this.match.runners[slot]!.castInterruptions
          )
            continue;
          // Retries of the same aim can arrive even after the skill is ready again.
          if (aimId !== undefined && aimId <= (this.#acceptedAim.get(slot) ?? 0)) continue;
          if (this.#dispatch(order)) {
            if (aimId !== undefined) this.#acceptedAim.set(slot, aimId);
            accepted.push(order);
          }
        }
        this.#pending.length = 0;
        this.#pendingCounts.fill(0);
      }
      batch.frames.push(accepted);
      this.#simulation.step();
    }
    return batch;
  }
  replay(batch: unknown): boolean {
    if (
      !record(batch) ||
      batch.tick !== this.match.tick ||
      !Array.isArray(batch.frames) ||
      batch.frames.length < 1 ||
      batch.frames.length > RAID_FRAME_BATCH_LIMIT
    )
      return false;
    const frames: Order[][] = [];
    for (const frame of batch.frames) {
      if (!Array.isArray(frame) || frame.length > perSeatLimit * RAID_ROOM_CAPACITY) return false;
      const orders: Order[] = [];
      for (const o of frame) {
        if (!record(o) || typeof o.slot !== 'number' || !this.#human.has(o.slot)) return false;
        const command = readRaidCommand(o.action, o.payload, this.match.runners.length);
        if (!command) return false;
        orders.push({ slot: o.slot, ...command });
      }
      frames.push(orders);
    }
    for (const frame of frames) {
      if (this.match.result) return false;
      for (const order of frame) if (!this.#dispatch(order)) return false;
      this.#simulation.step();
    }
    return true;
  }
}
