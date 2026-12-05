import { slime } from './slime.ts';

/**
 * A monster's body and bite. It walks at its prey, winds up a bite in reach and lands it. Where it
 * appears, what it chases and when it comes back are the mode's.
 */
export interface MonsterKind {
  readonly hp: number;
  readonly damage: number;
  /** Metres per second. */
  readonly speed: number;
  /** How far the bite reaches, in metres. */
  readonly reach: number;
  readonly windupSeconds: number;
  /** Seconds from one bite to the next. */
  readonly cycleSeconds: number;
  /** Prey higher than this, in metres, is out of the bite. */
  readonly targetHeight: number;
  /** Experience its fall is worth. */
  readonly experience: number;
  /** How wide it stands, in metres: other monsters keep this far from its centre. */
  readonly bodyRadius: number;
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
    bodyRadius: 0.7,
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
    bodyRadius: 1.5,
  },
} as const satisfies Record<string, MonsterKind>;

export type MonsterKindId = keyof typeof monsterKinds;
export const isMonsterKind = (value: unknown): value is MonsterKindId =>
  typeof value === 'string' && Object.hasOwn(monsterKinds, value);
