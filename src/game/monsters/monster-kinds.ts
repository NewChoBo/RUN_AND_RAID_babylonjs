import { fromLegacyHealth } from '../combat/health-units.ts';
import type { NpcBasicAttack } from '../combat/combat-match.ts';
import { slime } from './slime.ts';

/**
 * What a monster does in place of a bite. Each warns on the ground before it lands and deals the
 * kind's `damage`. Lengths are metres, speeds metres per second.
 */
export type MonsterAct =
  /** Stands and aims down a lane, runs it in a straight line, then catches its breath. */
  | {
      readonly kind: 'charge';
      /** It starts aiming once its prey is this near. */
      readonly triggerRange: number;
      readonly windupSeconds: number;
      readonly speed: number;
      readonly distance: number;
      /** Half the width of the lane it runs: a body this near its path is struck. */
      readonly halfWidth: number;
      readonly stunSeconds: number;
      readonly recoverSeconds: number;
      /** From the end of its rest to the next aim. */
      readonly cooldownSeconds: number;
    }
  /** Stops beside its prey, swells for the fuse and bursts, falling with its own blast. */
  | {
      readonly kind: 'explode';
      readonly triggerRange: number;
      readonly fuseSeconds: number;
      readonly radius: number;
    }
  /** Marks the ground where its prey stands and lobs a slow shell that bursts there. */
  | {
      readonly kind: 'lob';
      /** From the mark appearing to the shell leaving: a fallen or stunned thrower throws none. */
      readonly windupSeconds: number;
      readonly flightSeconds: number;
      readonly radius: number;
      readonly cooldownSeconds: number;
    }
  /** Chants, then gives health back to the other monsters around it. */
  | {
      readonly kind: 'mend';
      readonly windupSeconds: number;
      readonly radius: number;
      readonly amount: number;
      readonly cooldownSeconds: number;
    };

/** A monster's body and attack. The mode chooses where it appears and what it chases. */
export interface MonsterKind extends NpcBasicAttack {
  readonly hp: number;
  /** What its bite deals, or its act for a kind with one. */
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
  /**
   * What it does instead of biting. A kind with an act never bites: its `reach` is how near it
   * comes to its prey, and for a `lob` how far it throws.
   */
  readonly act?: MonsterAct;
  /** It keeps to the far end of its reach and backs away from prey that closes in. */
  readonly standsOff?: true;
  /** When it falls, this many of the kind `into` appear where it stood. */
  readonly split?: { readonly into: string; readonly count: number };
  /** A champion: a mode brings it as a small boss and screens always show its health. */
  readonly elite?: true;
}

export const monsterKinds = {
  /** The practice field's slime, lighter: a horde is many of them. */
  slime: {
    ...slime,
    hp: fromLegacyHealth(20),
    damage: fromLegacyHealth(3),
    speed: 3,
    cycleSeconds: 1.6,
    experience: 1,
    bodyHeight: 1.5,
    bodyRadius: 0.55,
  },
  /** Fast and frail: it closes in before the slow ones and dies to one blow. */
  bee: {
    hp: fromLegacyHealth(10),
    damage: fromLegacyHealth(2),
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
    hp: fromLegacyHealth(70),
    damage: fromLegacyHealth(6),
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
    hp: fromLegacyHealth(16),
    damage: fromLegacyHealth(4),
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
  /** A hornet that aims down a lane and runs it. It is spent after, and frail. */
  charger: {
    hp: fromLegacyHealth(34),
    damage: fromLegacyHealth(10),
    speed: 3.6,
    reach: 1.2,
    windupSeconds: 0,
    cycleSeconds: 0,
    targetHeight: 1.6,
    experience: 3,
    bodyHeight: 2.2,
    bodyRadius: 0.55,
    act: {
      kind: 'charge',
      triggerRange: 7.5,
      windupSeconds: 0.9,
      speed: 16,
      distance: 11,
      halfWidth: 0.8,
      stunSeconds: 0.3,
      recoverSeconds: 1.3,
      cooldownSeconds: 1.6,
    },
  },
  /** A swollen slime that runs in and bursts. Felled before its fuse ends, it only falls. */
  exploder: {
    hp: fromLegacyHealth(14),
    damage: fromLegacyHealth(16),
    speed: 4.4,
    reach: 0.9,
    windupSeconds: 0,
    cycleSeconds: 0,
    targetHeight: 0.75,
    experience: 2,
    bodyHeight: 1.3,
    bodyRadius: 0.5,
    act: { kind: 'explode', triggerRange: 1.9, fuseSeconds: 0.9, radius: 2.6 },
  },
  /** A big slime that falls apart into small ones. */
  splitter: {
    ...slime,
    hp: fromLegacyHealth(46),
    damage: fromLegacyHealth(5),
    speed: 2.7,
    reach: 1.9,
    cycleSeconds: 1.7,
    experience: 2,
    bodyHeight: 2.1,
    bodyRadius: 0.8,
    split: { into: 'splitling', count: 3 },
  },
  /** What a splitter leaves: small, quick, and down in one blow. */
  splitling: {
    hp: fromLegacyHealth(8),
    damage: fromLegacyHealth(2),
    speed: 5.2,
    reach: 1.2,
    windupSeconds: 0.35,
    cycleSeconds: 1.2,
    targetHeight: 0.75,
    experience: 1,
    bodyHeight: 0.9,
    bodyRadius: 0.35,
  },
  /** A champion mushroom: a small boss with a wide, slow bite. */
  brute: {
    hp: fromLegacyHealth(380),
    damage: fromLegacyHealth(11),
    speed: 2.5,
    reach: 2.6,
    windupSeconds: 0.8,
    cycleSeconds: 2,
    targetHeight: 0.75,
    experience: 16,
    bodyHeight: 3.6,
    bodyRadius: 1.15,
    elite: true,
  },
  /** A mushroom that stays far off and lobs a slow spore shell at where its prey stands. */
  mortar: {
    hp: fromLegacyHealth(22),
    damage: fromLegacyHealth(13),
    speed: 2.4,
    reach: 13,
    windupSeconds: 0,
    cycleSeconds: 0,
    targetHeight: 1.2,
    experience: 3,
    bodyHeight: 2.2,
    bodyRadius: 0.55,
    standsOff: true,
    act: { kind: 'lob', windupSeconds: 0.5, flightSeconds: 1.3, radius: 2.3, cooldownSeconds: 2.6 },
  },
  /** A pale hornet that hangs back and mends the monsters around it. */
  healer: {
    hp: fromLegacyHealth(26),
    damage: 0,
    speed: 3.4,
    reach: 7,
    windupSeconds: 0,
    cycleSeconds: 0,
    targetHeight: 1.6,
    experience: 3,
    bodyHeight: 1.7,
    bodyRadius: 0.45,
    standsOff: true,
    act: {
      kind: 'mend',
      windupSeconds: 0.8,
      radius: 5,
      amount: fromLegacyHealth(14),
      cooldownSeconds: 3,
    },
  },
  /** The boss of a raid round: a slime grown huge, with a slow and wide bite. */
  kingSlime: {
    hp: fromLegacyHealth(800),
    damage: fromLegacyHealth(14),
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

/** The bite the combat gives a monster of `kind`: none for one that acts instead. */
export const monsterBite = (kind: MonsterKind): NpcBasicAttack | undefined =>
  kind.act ? undefined : kind;
export const isMonsterKind = (value: unknown): value is MonsterKindId =>
  typeof value === 'string' && Object.hasOwn(monsterKinds, value);
