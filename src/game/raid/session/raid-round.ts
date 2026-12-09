import { readRaidCommand, type RaidCommand } from './raid-command.ts';
import { RaidSimulation } from './raid-simulation.ts';
import type { RaidReplayRecorder } from '../replay/raid-replay-recorder.ts';
import type { Skill } from '../../combat/combat-state.ts';
import { ORIGINAL_HERO_IDS } from '../../heroes/hero-id.ts';
import { RaidMatch, type RaidMatchOptions } from '../raid-match.ts';
import { isRaidRoster, type RaidSeat } from './raid-draft.ts';
import { RAID_ROOM_CAPACITY, seatOrder } from '#content/raid/session/match-format.ts';
import { movementInput } from '../../combat/movement/movement-input.ts';

export { seatOrder };
type Order = RaidCommand & { slot: number };
type PendingOrder = Order & {
  aimId?: number;
  castInterruptions?: number;
};
type AcceptedCast = (slot: number, skill: Skill, repeat: boolean) => void;
interface InputCursor {
  slot: number;
  seq: number;
  aimId?: number;
}
function record(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function integerAtLeast(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}
export interface RaidFrames {
  tick: number;
  frames: Order[][];
  inputCursors?: InputCursor[];
}
export const RAID_FRAME_BATCH_LIMIT = 6;
const perSeatLimit = 12;

function battleSeats(roster: readonly RaidSeat[]) {
  if (!isRaidRoster(roster)) throw new Error('Invalid raid roster');
  const vacant = ORIGINAL_HERO_IDS.filter((hero) => !roster.some((seat) => seat.hero === hero));
  return Array.from({ length: RAID_ROOM_CAPACITY }, (_, slot) => {
    const seat = roster[seatOrder.findIndex((candidate) => candidate === slot)];
    return { seat, hero: seat?.hero ?? vacant.shift()! };
  });
}

export const raidRoundHeroes = (roster: readonly RaidSeat[]) =>
  battleSeats(roster).map(({ hero }) => hero);

export class RaidRound {
  readonly match: RaidMatch;
  readonly #slots = new Map<number, number>();
  readonly #human: Set<number>;
  readonly #simulation: RaidSimulation;
  readonly #onCast?: AcceptedCast;
  readonly #seq = new Map<number, number>();
  readonly #acceptedAim = new Map<number, number>();
  readonly #updatedInputs = new Set<number>();
  readonly #pending: PendingOrder[] = [];
  readonly #history: RaidFrames[] = [];
  readonly #pendingCounts = new Uint8Array(RAID_ROOM_CAPACITY);
  #replayFailed = false;
  constructor(
    roster: RaidSeat[],
    recorder?: RaidReplayRecorder,
    onCast?: AcceptedCast,
    matchOptions?: RaidMatchOptions,
  ) {
    const seats = battleSeats(roster);
    seats.forEach(({ seat }, slot) => {
      if (seat) this.#slots.set(seat.actor, slot);
    });
    const heroes = seats.map(({ hero }) => hero);
    const loadouts = seats.map(({ seat }) => seat?.rageLoadout ?? {});
    this.match = new RaidMatch(heroes, undefined, loadouts, undefined, matchOptions);
    this.#human = new Set(this.#slots.values());
    this.#simulation = new RaidSimulation(this.match, this.#human, recorder);
    this.#onCast = onCast;
  }
  slot(actor: number) {
    return this.#slots.get(actor);
  }
  get history(): readonly RaidFrames[] {
    return this.#history;
  }
  inputCursor(actor: number) {
    const slot = this.slot(actor);
    return {
      seq: slot === undefined ? 0 : (this.#seq.get(slot) ?? 0),
      aimId: slot === undefined ? 0 : (this.#acceptedAim.get(slot) ?? 0),
    };
  }
  releaseControls(actors?: readonly number[]) {
    if (this.#replayFailed) return;
    const slots = actors ? new Set(actors.map((actor) => this.slot(actor))) : this.#human;
    for (let i = this.#pending.length - 1; i >= 0; i--)
      if (slots.has(this.#pending[i]!.slot)) this.#pending.splice(i, 1);
    for (const slot of slots) {
      if (slot === undefined) continue;
      // Process releases in a shared frame so peers and replays see them.
      this.#pending.push(
        { slot, action: 'move', payload: movementInput(0, 0, true) },
        { slot, action: 'jump', payload: false },
      );
      this.#pendingCounts[slot] = 2;
    }
  }
  #dispatch(order: Order) {
    const accepted = this.#simulation.dispatchCommand(order.slot, order);
    if (accepted && order.action === 'cast')
      this.#onCast?.(order.slot, order.payload.skill, 'repeat' in order.payload);
    return accepted;
  }
  #replaceableMoveIndex(slot: number, beforeStart: boolean): number {
    if (!this.#pendingCounts[slot]) return -1;
    // The countdown keeps one steering sample per seat.
    if (beforeStart) return this.#pending.findIndex((order) => order.slot === slot);
    const dash = this.match.combatants[slot]!.dash;
    if (dash?.airSteering || dash?.steeredRun) return -1;
    let previous = -1;
    for (let i = 0; i < this.#pending.length; i++) {
      const order = this.#pending[i]!;
      // An action can read the current direction or start a steerable dash.
      if (order.action !== 'move') return -1;
      if (order.slot === slot) previous = i;
    }
    return previous;
  }
  // Only the transport's authenticated sender identifies the player.
  enqueue(actor: number, input: unknown, beforeStart = false) {
    const slot = this.slot(actor);
    if (
      this.#replayFailed ||
      slot === undefined ||
      !record(input) ||
      !integerAtLeast(input.seq, 1) ||
      input.seq <= (this.#seq.get(slot) ?? 0) ||
      this.#pendingCounts[slot]! >= perSeatLimit
    )
      return false;
    const command = readRaidCommand(input.action, input.payload, this.match.combatants.length);
    if (!command || (beforeStart && command.action !== 'move')) return false;
    const { aimId, castInterruptions } = input;
    if (
      (aimId !== undefined && (command.action !== 'cast' || !integerAtLeast(aimId, 1))) ||
      (castInterruptions !== undefined &&
        (command.action !== 'cast' || !integerAtLeast(castInterruptions, 0)))
    )
      return false;
    this.#seq.set(slot, input.seq);
    this.#updatedInputs.add(slot);
    const previous = command.action === 'move' ? this.#replaceableMoveIndex(slot, beforeStart) : -1;
    if (previous !== -1 && beforeStart) {
      this.#pending[previous] = { slot, ...command };
      return true;
    }
    if (previous === -1) this.#pendingCounts[slot] = this.#pendingCounts[slot]! + 1;
    else this.#pending.splice(previous, 1);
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
    if (this.#replayFailed) return batch;
    for (let i = 0; i < ticks && !this.match.result; i++) {
      const accepted: Order[] = [];
      if (this.#pending.length) {
        for (const { aimId, castInterruptions, ...order } of this.#pending) {
          const { slot } = order;
          if (
            castInterruptions !== undefined &&
            castInterruptions !== this.match.combatants[slot]!.castInterruptions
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
    if (batch.frames.length && this.#updatedInputs.size) {
      // A successor inherits received sequences even for orders that produced no action.
      batch.inputCursors = [...this.#updatedInputs].map((slot) => ({
        slot,
        seq: this.#seq.get(slot)!,
        ...(this.#acceptedAim.has(slot) && { aimId: this.#acceptedAim.get(slot) }),
      }));
      this.#updatedInputs.clear();
    }
    if (batch.frames.length) this.#history.push(batch);
    return batch;
  }
  #readInputCursors(value: unknown): InputCursor[] | null {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > this.#human.size) return null;
    const slots = new Set<number>();
    const cursors: InputCursor[] = [];
    for (const cursor of value) {
      if (!record(cursor)) return null;
      const { slot, seq, aimId } = cursor;
      if (
        typeof slot !== 'number' ||
        !this.#human.has(slot) ||
        slots.has(slot) ||
        !integerAtLeast(seq, 1) ||
        (aimId !== undefined && !integerAtLeast(aimId, 1))
      )
        return null;
      slots.add(slot);
      cursors.push({ slot, seq, aimId });
    }
    return cursors;
  }
  replay(batch: unknown): boolean {
    if (
      this.#replayFailed ||
      !record(batch) ||
      batch.tick !== this.match.tick ||
      !Array.isArray(batch.frames) ||
      batch.frames.length < 1 ||
      batch.frames.length > RAID_FRAME_BATCH_LIMIT
    )
      return false;
    const cursors = this.#readInputCursors(batch.inputCursors);
    if (!cursors) return false;
    const frames: Order[][] = [];
    for (const frame of batch.frames) {
      if (!Array.isArray(frame) || frame.length > perSeatLimit * RAID_ROOM_CAPACITY) return false;
      const orders: Order[] = [];
      for (const o of frame) {
        if (!record(o) || typeof o.slot !== 'number' || !this.#human.has(o.slot)) return false;
        const command = readRaidCommand(o.action, o.payload, this.match.combatants.length);
        if (!command) return false;
        orders.push({ slot: o.slot, ...command });
      }
      frames.push(orders);
    }
    for (const frame of frames) {
      if (this.match.result || frame.some((order) => !this.#dispatch(order))) {
        // A semantic failure may have changed state. Only a fresh round may resume.
        this.#replayFailed = true;
        return false;
      }
      this.#simulation.step();
    }
    for (const { slot, seq, aimId } of cursors) {
      this.#seq.set(slot, Math.max(seq, this.#seq.get(slot) ?? 0));
      if (aimId !== undefined)
        this.#acceptedAim.set(slot, Math.max(aimId, this.#acceptedAim.get(slot) ?? 0));
    }
    this.#history.push({
      tick: batch.tick as number,
      frames,
      ...(cursors.length && { inputCursors: cursors }),
    });
    return true;
  }
}
