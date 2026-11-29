import { chartStats } from '../../../../content/raid/balance/base-stats.ts';
import { silence, slow } from '../../../../game/raid/combat/raid-control.ts';
import { distance, RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import type { RaidPoint, RaidRunner, RaidTarget } from '../../../../game/raid/raid-view.ts';
import { noAttack } from '../../../../game/raid/skills/attack-rule.ts';
import {
  defineHero,
  type Hit,
  type HeroCombat,
  type HofTurret,
  type HofTurretEvent,
  type HofTurretShot,
  type TurretSlot,
} from '../../../../game/raid/heroes/hero-definition.ts';

const ranges = [20, 16, 14] as const;
const periods = [15, 30, RAID_HZ] as const;
const setupTicks = 36;
// GLB ice muzzles stand at about 0.65 m. The original flight speed is unconfirmed.
const frostMuzzleY = 0.65;
const frostMetresPerTick = 36 / RAID_HZ;
const hits = [
  { powerScale: 0.9, recurring: true },
  { powerScale: 1.3, recurring: true, control: [slow(RAID_HZ, 15)] },
  { powerScale: 0.8, recurring: true },
] as const;
interface Installation extends HofTurret {
  next: number;
}
type FrostRound = HofTurretShot & { x: number; z: number; toY: number };
class Workshop {
  readonly view = {
    turrets: [] as Installation[],
    turretShots: [] as HofTurretShot[],
    blasts: [] as HofTurretEvent[],
  };
  private sequence = 0;
  private frost: FrostRound[] = [];

  place(c: HeroCombat, slot: TurretSlot, point: RaidPoint) {
    this.view.turrets = this.view.turrets.filter((t) => t.slot !== slot);
    this.view.turrets.push({
      ...point,
      slot,
      id: ++this.sequence,
      placed: c.tick(),
      next: c.tick() + setupTicks,
    });
    c.record(slot, point, 'ground');
  }
  onBeforeHits(c: HeroCombat) {
    const tick = c.tick();
    for (const t of this.view.turrets) {
      if (tick - t.placed < setupTicks) continue;
      let target: RaidTarget | undefined;
      let to: RaidPoint | RaidRunner | undefined;
      let nearest = Infinity;
      for (const id of c.enemies(t, ranges[t.slot])) {
        const point = c.position(id, t)!;
        if ('heroView' in point && (point.heroView.concealedUntil ?? 0) > tick) continue;
        const gap = distance(t, point);
        if (gap < nearest) {
          nearest = gap;
          target = id;
          to = point;
        }
      }
      if (target !== t.target) {
        t.target = target;
        if (t.slot === 2) t.contactSince = target === undefined ? undefined : tick;
      }
      if (target === undefined || !to) continue;
      const pulse = tick >= t.next;
      const contactTicks = t.contactSince === undefined ? 0 : tick - t.contactSince;
      const overload = contactTicks > 0 && contactTicks % (3 * RAID_HZ) === 0;
      if (!pulse && !overload) continue;
      const toY = 'jumping' in to ? 1 + c.height(to) : 1.9;
      const flightTicks =
        t.slot === 1
          ? Math.max(1, Math.ceil(Math.hypot(nearest, toY - frostMuzzleY) / frostMetresPerTick))
          : 0;
      const shot = {
        tick,
        slot: t.slot,
        turretId: t.id,
        from: { x: t.x, z: t.z },
        target,
        x: to.x,
        z: to.z,
        toY,
        overload,
        impactTick: tick + flightTicks,
      };
      t.shot = shot;
      this.view.turretShots.push(shot);
      if (pulse) {
        t.next = tick + periods[t.slot];
        if (t.slot === 1) this.frost.push(shot);
        else c.strike(target, hits[t.slot], t.slot, false, shot);
      }
      if (overload)
        c.strike(
          target,
          { powerScale: 0.7, recurring: true, control: [silence(RAID_HZ)] },
          2,
          false,
          shot,
        );
    }
  }
  advanceProjectiles(c: HeroCombat) {
    if (!this.frost.length) return;
    this.frost = this.frost.filter((shot) => {
      const target = c.position(shot.target, shot.from);
      if (!target) return false;
      shot.x = target.x;
      shot.z = target.z;
      shot.toY = 'jumping' in target ? 1 + c.height(target) : 1.9;
      if (c.tick() < shot.impactTick) return true;
      c.strike(shot.target, hits[1], 1, false, shot);
      return false;
    });
  }
  onKnockout() {
    this.view.turrets = [];
  }
  onTickEnd(c: HeroCombat) {
    // A batch can replace or detonate the firing model before the next render.
    const { turretShots, blasts } = this.view;
    const tick = c.tick();
    while (turretShots.length && tick - turretShots[0]!.tick >= RAID_HZ) turretShots.shift();
    while (blasts.length && tick - blasts[0]!.tick >= 12) blasts.shift();
  }
  detonate(c: HeroCombat) {
    const hits = new Map<RaidTarget, { count: number; contact: RaidPoint; distance: number }>();
    for (const t of this.view.turrets) {
      const center = { x: t.x, z: t.z };
      this.view.blasts.push({ ...center, tick: c.tick(), turretId: t.id, slot: t.slot });
      for (const id of c.enemies(center, 6)) {
        const to = c.position(id, center)!;
        const gap = distance(center, to);
        const hit = hits.get(id);
        if (!hit) hits.set(id, { count: 1, contact: { x: to.x, z: to.z }, distance: gap });
        else {
          hit.count++;
          if (gap < hit.distance) {
            hit.contact = { x: to.x, z: to.z };
            hit.distance = gap;
          }
        }
      }
    }
    for (const [id, hit] of hits)
      c.strike(id, { powerScale: 6 * (1 + 0.35 * (hit.count - 1)) }, 3, false, hit.contact);
    this.view.turrets = [];
    for (const slot of [0, 1, 2] as const)
      c.self.cooldowns[slot] = Math.ceil(c.self.cooldowns[slot]! / 2);
    c.record(3, c.self);
  }
  onOutgoingHit(_c: HeroCombat, hit: Hit) {
    return hit.skill !== undefined && hit.target === 'wagon'
      ? Math.round(hit.amount / 2)
      : hit.amount;
  }
}
function turret(slot: TurretSlot) {
  return {
    kind: 'field' as const,
    range: 6,
    attack: { kind: 'none', area: { kind: 'circle', radius: ranges[slot] } } as const,
    apply: (c: HeroCombat, cast: { point: RaidPoint }, state: Workshop) =>
      state.place(c, slot, cast.point),
  };
}
export const hof = defineHero({ ...chartStats.hof, power: 10, radius: 4.2 }, () => new Workshop(), [
  turret(0),
  turret(1),
  turret(2),
  {
    kind: 'pulse',
    attack: noAttack,
    available: (r) => !!r.heroView.turrets?.length,
    apply: (c, _cast, state) => state.detonate(c),
  },
]);
