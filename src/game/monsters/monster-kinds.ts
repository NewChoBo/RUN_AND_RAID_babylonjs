import type { NpcBasicAttack } from '../combat/combat-match.ts';
import { slime } from './slime.ts';

/** A monster's body and attack. The mode chooses where it appears and what it chases. */
export interface MonsterKind extends NpcBasicAttack {
  readonly hp: number;
  readonly damage: number;
  /** Metres per second. */
  readonly speed: number;
  /** Seconds between attacks. */
  readonly cycleSeconds: number;
  /** Experience its fall is worth. */
  readonly experience: number;
  /** How wide it stands, in metres: other monsters keep this far from its centre. */
  readonly bodyRadius: number;
  readonly bodyHeight: number;
}

export const monsterKinds = {
  /** The practice field's slime, lighter: a horde is many of them. */
  slime: {
    ...slime,
    hp: 20,
    damage: 3,
    speed: 3,
    cycleSeconds: 1.6,
    experience: 1,
    bodyHeight: 1.5,
    bodyRadius: 0.55,
  },
  /** Fast and frail: it closes in before the slow ones and dies to one blow. */
  bee: {
    hp: 10,
    damage: 2,
    speed: 4.8,
    reach: 1.3,
    windupSeconds: 0.3,
    cycleSeconds: 1.1,
    targetHeight: 1.6,
    experience: 1,
    bodyHeight: 1.9,
    bodyRadius: 0.45,
  },
  /** Slow and heavy: it soaks skills and bites hard. */
  mushroom: {
    hp: 70,
    damage: 6,
    speed: 2.2,
    reach: 1.8,
    windupSeconds: 0.6,
    cycleSeconds: 1.7,
    targetHeight: 0.75,
    experience: 4,
    bodyHeight: 1.8,
    bodyRadius: 0.7,
  },
  /** A small mushroom that keeps its distance and spits a slow spore. */
  spitter: {
    hp: 16,
    damage: 4,
    speed: 2.6,
    reach: 8,
    projectile: { speed: 5, halfWidth: 0.4 },
    windupSeconds: 0.65,
    cycleSeconds: 2.8,
    targetHeight: 1.2,
    experience: 2,
    bodyHeight: 1.2,
    bodyRadius: 0.45,
  },
  /** The boss of a raid round: a slime grown huge, with a slow and wide bite. */
  kingSlime: {
    hp: 800,
    damage: 14,
    speed: 2.7,
    reach: 3.2,
    windupSeconds: 0.85,
    cycleSeconds: 2.2,
    targetHeight: 1.5,
    experience: 30,
    bodyHeight: 3.6,
    bodyRadius: 1.5,
  },
} as const satisfies Record<string, MonsterKind>;

export type MonsterKindId = keyof typeof monsterKinds;
export const isMonsterKind = (value: unknown): value is MonsterKindId =>
  typeof value === 'string' && Object.hasOwn(monsterKinds, value);
