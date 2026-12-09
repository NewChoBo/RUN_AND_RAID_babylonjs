import { skillRank } from '../../combat/skill-amount.ts';
import { hofPowers, hofPowerScale } from './powers.ts';
import { powerLevel } from '../hero-power.ts';
import { hofTuning } from './tuning.ts';
import { silence, slow } from '../../combat/crowd-control.ts';
import { Deployables, deployableActive } from '../../combat/deployables.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import type {
  CombatPoint,
  CombatantView,
  CombatTarget,
  DamageTarget,
} from '../../combat/combat-state.ts';
import { defineHero, type HeroCombat } from '../hero-definition.ts';
import {
  hofTurretView,
  type HofTurretDetails,
  type HofTurretBlast,
  type HofTurretShot,
  type HofTurretView,
  type TurretSlot,
} from './hof-turret-view.ts';

const { stats, placement, turrets, targetHeight, eventRetention, r: detonation } = hofTuning;
const [, frost, thunder] = turrets;
const shotSounds = ['shot', 'ice', 'spark'] as const;
const overloadTuning = thunder.overload;
const frostMetresPerTick = frost.projectileMetresPerSecond / authoredCombatHz;

function turretTargetHeight(combat: HeroCombat, target: CombatPoint | CombatantView) {
  return 'jumping' in target
    ? targetHeight.combatantOffsetMetres + combat.height(target)
    : targetHeight.objectiveMetres;
}

interface Installation extends HofTurretDetails {
  next: number;
}
type TurretRound = HofTurretShot & { x: number; z: number; toY: number; cancelledAt?: number };
class Workshop {
  readonly releaseSounds = { basic: 'shot', q: 'shot', w: 'ice', e: 'spark', r: 'shot' } as const;
  readonly deployment = new Deployables<Installation>();
  private readonly turretState = {
    kind: 'hof',
    turrets: this.deployment.items,
    turretShots: [] as HofTurretShot[],
    blasts: [] as HofTurretBlast[],
  } satisfies HofTurretView;
  readonly view = {
    characterState: this.turretState,
    get soundCues() {
      return this.characterState.turrets.flatMap((turret) => (turret.shot ? [turret.shot] : []));
    },
  };

  place(c: HeroCombat, slot: TurretSlot, point: CombatPoint) {
    const tick = c.tick();
    const loadout = c.self.rageLoadout;
    const gear = c.self.modifiers;
    const gearShare = slot === 0 ? placement.gunDefenseGearShare : 0;
    const hp =
      (placement.baseHp +
        placement.hpPerRank * skillRank(loadout, slot) +
        (gear.hp ?? 0) * gearShare) *
      (1 + hofPowerScale.armorPerLevel * powerLevel(loadout, 'hof:turret-armor'));
    const previous = this.deployment.items.find((item) => item.slot === slot);
    if (previous) this.deployment.remove(previous);
    const { contactRadius } = placement;
    const lifetimeTicks = Math.round(
      placement.lifetimeTicks *
        (1 + hofPowerScale.lifePerLevel * powerLevel(loadout, 'hof:turret-life')),
    );
    this.deployment.place(
      point,
      tick,
      c.self,
      {
        maxHp: Math.round(hp),
        lifetimeTicks,
        contactRadius,
        ...(gearShare && {
          defense: {
            armor: (gear.armor ?? 0) * gearShare,
            magicResistance: (gear.magicResistance ?? 0) * gearShare,
          },
        }),
      },
      { slot, next: tick + placement.setupTicks },
    );
    c.record(slot, point, 'ground');
  }
  onBeforeHits(c: HeroCombat) {
    const tick = c.tick();
    for (const t of this.turretState.turrets) {
      if (!deployableActive(t, tick) || tick - t.placed < placement.setupTicks) continue;
      const turret = turrets[t.slot];
      let target: CombatTarget | undefined;
      let to: CombatPoint | CombatantView | undefined;
      let nearest = Infinity;
      for (const id of c.enemies(t, turret.rangeMetres)) {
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
      const overload = contactTicks > 0 && contactTicks % overloadTuning.contactIntervalTicks === 0;
      if (!pulse && !overload) continue;
      const toY = turretTargetHeight(c, to);
      const flightTicks =
        t.slot === 1
          ? Math.max(
              1,
              Math.ceil(Math.hypot(nearest, toY - frost.muzzleHeightMetres) / frostMetresPerTick),
            )
          : t.slot === 0
            ? Math.ceil(Math.max(2, Math.min(5, nearest / 2.8)) * (c.tickRate / authoredCombatHz))
            : 0;
      const shot: TurretRound = {
        tick,
        clip: shotSounds[t.slot],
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
      this.turretState.turretShots.push(shot);
      if (pulse) {
        // The gun and frost turrets' rate powers shorten their interval.
        const rate =
          t.slot === 0
            ? powerLevel(c.self.rageLoadout, 'hof:gun-rate')
            : t.slot === 1
              ? powerLevel(c.self.rageLoadout, 'hof:frost-rate')
              : 0;
        t.next =
          tick +
          Math.max(1, Math.round(turret.intervalTicks / (1 + hofPowerScale.ratePerLevel * rate)));
        c.deliverAt({
          target,
          skill: t.slot,
          hit: {
            ...turret.hit,
            recurring: true,
            ...(t.slot === 1 && {
              control: [
                slow(frost.slowTicks, frost.slowPercent[skillRank(c.self.rageLoadout, 1) - 1]!),
              ],
            }),
          },
          delivery: flightTicks
            ? { kind: 'timed', ticks: flightTicks, origin: shot.from }
            : { kind: 'instant', contact: shot },
          ...(flightTicks && {
            track(point, tick) {
              if (!point) {
                shot.cancelledAt = tick;
                return;
              }
              shot.x = point.x;
              shot.z = point.z;
              shot.toY = turretTargetHeight(c, point);
            },
          }),
        });
      }
      if (overload)
        c.deliverAt({
          target,
          skill: 2,
          hit: {
            ...overloadTuning.hit,
            recurring: true,
            control: [silence(overloadTuning.silenceTicks)],
          },
          delivery: { kind: 'instant', contact: shot },
        });
    }
  }
  onKnockout() {
    this.deployment.clear();
  }
  onTickEnd(c: HeroCombat) {
    // A batch can replace or detonate the firing model before the next render.
    const { turretShots, blasts } = this.turretState;
    const tick = c.tick();
    while (turretShots.length && tick - turretShots[0]!.tick >= eventRetention.shotTicks)
      turretShots.shift();
    while (blasts.length && tick - blasts[0]!.tick >= eventRetention.blastTicks) blasts.shift();
  }
  detonate(c: HeroCombat, radius: number) {
    const hits = new Map<DamageTarget, { count: number; contact: CombatPoint; distance: number }>();
    for (const t of this.turretState.turrets) {
      if (!deployableActive(t, c.tick())) continue;
      const center = { x: t.x, z: t.z };
      this.turretState.blasts.push({
        ...center,
        radius,
        tick: c.tick(),
        turretId: t.id,
        slot: t.slot,
      });
      for (const id of c.damageTargets(center, radius)) {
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
    for (const [id, hit] of hits) {
      const powerScale = 1 + detonation.overlapBonusScale * (hit.count - 1);
      c.strike(id, { ...detonation.hit, powerScale }, 3, false, hit.contact);
    }
    this.deployment.clear();
    for (const slot of [0, 1, 2] as const)
      c.self.cooldowns[slot] = Math.ceil(
        c.self.cooldowns[slot]! * detonation.remainingCooldownScale,
      );
    c.record(3, c.self);
  }
  // The workshop's skills are made for combatants: the wagon takes a share of them.
  readonly targetDamage = [
    {
      percent: (hofTuning.objectiveSkillDamageScale - 1) * 100,
      hits: 'skills',
      target: 'objective',
    },
  ] as const;
}
function turret(slot: TurretSlot) {
  return {
    kind: 'field' as const,
    placement: 'walkable' as const,
    fx: 'custom' as const,
    range: placement.rangeMetres,
    attack: { kind: 'none', area: { kind: 'circle', radius: turrets[slot].rangeMetres } } as const,
    apply: (c: HeroCombat, cast: { point: CombatPoint }, state: Workshop) =>
      state.place(c, slot, cast.point),
  };
}
export const hof = defineHero('hof', {
  powers: hofPowers,
  basicDelivery: { kind: 'homing', speed: 84 },
  stats,
  create: () => new Workshop(),
  jump: { jet: hofTuning.jet },
  skills: [
    turret(0),
    turret(1),
    turret(2),
    {
      kind: 'pulse',
      fx: 'custom',
      attack: {
        kind: 'none',
        area: { kind: 'circle', radius: detonation.radiusMetres },
        areaCenter: 'deployment',
      },
      available: (r) => !!hofTurretView(r.heroView)?.turrets.length,
      apply: (c, cast, state) => state.detonate(c, cast.radius),
    },
  ],
});
