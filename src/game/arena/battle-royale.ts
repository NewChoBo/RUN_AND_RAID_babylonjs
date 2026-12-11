import type { CombatPoint } from '../combat/combat-state.ts';
import type { TerrainSpec } from '../terrain/terrain.ts';
import { ArenaMatch, type ArenaSeat } from './arena-match.ts';

export const battleRoyaleRoom = { mode: 'battle-royale', version: 8, tickRate: 30 } as const;

export interface SafeZone {
  readonly center: Readonly<CombatPoint>;
  readonly initialRadius: number;
  readonly finalRadius: number;
  readonly waitTicks: number;
  readonly shrinkTicks: number;
  readonly damagePerSecond: number;
}

/** A solo survivor or a surviving squad wins. All eliminations in a tick count together. */
export class BattleRoyale extends ArenaMatch {
  readonly #zone: SafeZone;
  constructor(seats: readonly ArenaSeat[], map: TerrainSpec, zone: SafeZone) {
    super(seats, map, battleRoyaleRoom, Infinity);
    const { center, initialRadius, finalRadius, waitTicks, shrinkTicks, damagePerSecond } = zone;
    if (
      !Number.isFinite(center.x) ||
      !Number.isFinite(center.z) ||
      !Number.isFinite(initialRadius) ||
      !Number.isFinite(finalRadius) ||
      finalRadius < 0 ||
      initialRadius < finalRadius ||
      !Number.isSafeInteger(waitTicks) ||
      waitTicks < 0 ||
      !Number.isSafeInteger(shrinkTicks) ||
      shrinkTicks < 1 ||
      !Number.isFinite(damagePerSecond) ||
      damagePerSecond <= 0
    )
      throw new RangeError('Invalid battle royale safe zone');
    this.#zone = { ...zone, center: { ...center } };
  }
  safeRadius(tick = this.match.tick) {
    const { waitTicks, shrinkTicks, initialRadius, finalRadius } = this.#zone;
    const progress = Math.max(0, Math.min(1, (tick - waitTicks) / shrinkTicks));
    return initialRadius + (finalRadius - initialRadius) * progress;
  }
  protected override beforeStep(tick: number) {
    if (tick % this.match.tickRate !== 0) return;
    const { center, damagePerSecond } = this.#zone;
    const radius = this.safeRadius(tick);
    for (const player of this.match.combatants) {
      if (!player.respawn && Math.hypot(player.x - center.x, player.z - center.z) > radius)
        this.match.strikeFromArena(player.slot, damagePerSecond);
    }
  }
  protected settle() {
    const alive = new Set(
      this.match.combatants.filter((r) => !r.respawn && r.hp > 0).map((r) => r.team),
    );
    if (alive.size <= 1) this.match.end('last-standing', alive.values().next().value ?? 'draw');
  }
}
