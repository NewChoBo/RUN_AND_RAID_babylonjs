import type { FieldInput } from '../session/field-session.ts';
import type { FieldMatch } from '../session/field-match.ts';

/** A room must agree on these before its first command. */
export interface ArenaRoomRules {
  readonly mode: string;
  readonly version: number;
  readonly tickRate: number;
}

/** The network clock drives accepted input. Each scenario owns scoring, objectives and victory. */
export interface ArenaSession {
  readonly match: Pick<FieldMatch, 'tick' | 'result'>;
  step(orders: readonly FieldInput[]): void;
}

export function idleFieldInput(): FieldInput {
  return { move: { x: 0, z: 0 }, auto: false, shoot: false, jump: false };
}
