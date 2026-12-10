import { fieldSkills, type FieldInput, type FieldSkill } from '../session/field-session.ts';
import { idleFieldInput } from './arena-session.ts';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (n: unknown, limit: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit;
const heading = (n: unknown): n is number => finite(n, 1e6);
function point(v: unknown, limit: number) {
  if (record(v) && finite(v.x, limit) && finite(v.z, limit)) return { x: v.x, z: v.z };
}
/** An optional aimed point: absent is fine, anything else must be a finite point. */
function aimed(v: unknown, limit: number): { at?: { x: number; y: number; z: number } } | null {
  if (v === undefined) return {};
  const at = point(v, limit);
  return at && record(v) && finite(v.y, limit) ? { at: { ...at, y: v.y } } : null;
}

export interface ArenaInputLimits {
  readonly seats: number;
  readonly targetLimit: number;
}

/** Only player intentions cross the wire. Reconstruct the command from supported fields. */
export function readArenaInput(value: unknown, limits: ArenaInputLimits): FieldInput | undefined {
  if (!record(value)) return;
  const move = point(value.move, 1.42);
  if (
    !move ||
    !(
      value.jump === false ||
      value.jump === true ||
      value.jump === 'hold' ||
      value.jump === 'release'
    )
  )
    return;
  const input: FieldInput = { ...idleFieldInput(), move, jump: value.jump };
  if (value.facing !== undefined) {
    if (!heading(value.facing)) return;
    input.facing = value.facing;
  }
  if (value.directBasic !== undefined) {
    const shot = value.directBasic;
    if (
      !record(shot) ||
      !heading(shot.facing) ||
      (shot.slope !== undefined && !finite(shot.slope, 10000))
    )
      return;
    const aim = aimed(shot.at, limits.targetLimit);
    if (!aim) return;
    input.directBasic = { facing: shot.facing, slope: shot.slope, ...aim };
  }
  if (value.skill !== undefined) {
    if (!fieldSkills.includes(value.skill as FieldSkill)) return;
    input.skill = value.skill as FieldSkill;
    if (value.target !== undefined) {
      const target = point(value.target, limits.targetLimit);
      if (!target) return;
      input.target = target;
    }
    if (value.skillTarget !== undefined) {
      if (
        typeof value.skillTarget !== 'number' ||
        !Number.isSafeInteger(value.skillTarget) ||
        value.skillTarget < 0 ||
        value.skillTarget >= limits.seats
      )
        return;
      input.skillTarget = value.skillTarget;
    }
    if (value.skillDirection !== undefined) {
      const dir = value.skillDirection;
      if (
        !record(dir) ||
        !finite(dir.dx, 1) ||
        !finite(dir.dz, 1) ||
        (dir.slope !== undefined && !finite(dir.slope, 10000))
      )
        return;
      const aim = aimed(dir.at, limits.targetLimit);
      if (!aim) return;
      input.skillDirection = { dx: dir.dx, dz: dir.dz, slope: dir.slope, ...aim };
    }
  }
  return input;
}
export class ArenaInputQueue {
  readonly #limits: ArenaInputLimits;
  constructor(limits: ArenaInputLimits) {
    this.#limits = limits;
  }
  #seq = 0;
  #pending: FieldInput[] = [];
  #held = idleFieldInput();
  #last = 0;
  accept(seq: unknown, raw: unknown, tick: number) {
    if (
      typeof seq !== 'number' ||
      !Number.isSafeInteger(seq) ||
      seq <= this.#seq ||
      this.#pending.length >= 8
    )
      return false;
    const input = readArenaInput(raw, this.#limits);
    if (!input) return false;
    this.#seq = seq;
    this.#last = tick;
    this.#pending.push(input);
    return true;
  }
  take(tick: number) {
    if (tick - this.#last > 15) {
      this.#pending.length = 0;
      this.#held = idleFieldInput();
      return { ...this.#held, jump: 'release' as const };
    }
    const next = this.#pending.shift();
    if (!next) return this.#held;
    this.#held = { ...idleFieldInput(), move: next.move, facing: next.facing };
    return next;
  }
  release() {
    this.#pending.length = 0;
    this.#held = { ...idleFieldInput(), jump: 'release' };
  }
}
export type ArenaFrame = readonly FieldInput[];
/** Idle players usually send just a heading. Keep each batch independent across host migration. */
export function writeArenaBatch(first: number, frames: readonly ArenaFrame[]) {
  return {
    first,
    frames: frames.map((frame) =>
      frame.map((order) => {
        if (!order.move.x && !order.move.z && !order.jump && !order.skill && !order.directBasic)
          return order.facing ?? null;
        return order;
      }),
    ),
  };
}
export function readArenaBatch(
  raw: unknown,
  currentTick: number,
  limits: ArenaInputLimits,
): ArenaFrame[] | undefined {
  if (
    !record(raw) ||
    raw.first !== currentTick + 1 ||
    !Array.isArray(raw.frames) ||
    raw.frames.length === 0 ||
    raw.frames.length > 6
  )
    return;
  const result: ArenaFrame[] = [];
  for (const orders of raw.frames) {
    if (!Array.isArray(orders) || orders.length !== limits.seats) return;
    const frame: FieldInput[] = [];
    for (const order of orders) {
      const input =
        order === null
          ? idleFieldInput()
          : heading(order)
            ? { ...idleFieldInput(), facing: order }
            : readArenaInput(order, limits);
      if (!input) return;
      frame.push(input);
    }
    result.push(frame);
  }
  return result;
}
