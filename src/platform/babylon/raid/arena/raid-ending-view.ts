import { daggerSpeed } from '../../../../features/raid/characters/swift/tuning.ts';
import { advanceRaidAir } from '../../../../game/raid/movement/air-movement.ts';
import {
  advanceRaidDisplacement,
  raidDisplacedPosition,
} from '../../../../game/raid/combat/displacement.ts';
import type { HeroView } from '../../../../game/raid/heroes/hero-definition.ts';
import { activeSlow, advanceSlows } from '../../../../game/raid/combat/raid-control.ts';
import { RAID_COUNTERS } from '../../../../game/raid/arena/raid-boss.ts';
import { RAID_HZ, RAID_LEAP_TICKS } from '../../../../game/raid/raid-rules.ts';
import type { RaidRunner, RaidTarget, RaidView, Runner } from '../../../../game/raid/raid-view.ts';
import {
  raidRunnerHeight,
  raidRunnerPositionAfter,
} from '../../../../game/raid/movement/runner-motion.ts';
import { wagonContact } from '../../../../game/raid/arena/wagon.ts';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type EndingRunner = Omit<Runner, 'heroView'> & { heroView: Mutable<HeroView> };

/** Sample ongoing skill travel. Grounded actors stand on their final tile once the road stops. */
export function raidVisualRunnerPosition(r: RaidRunner, subtick: number, roadStopped: boolean) {
  const point = roadStopped && !r.dash && !r.leap ? r : raidRunnerPositionAfter(r, subtick);
  return raidDisplacedPosition(point, r, subtick);
}

function copyRunner(r: RaidRunner, tick: number): EndingRunner {
  const hero = r.heroView;
  return {
    ...r,
    side: 0,
    cooldowns: [...r.cooldowns],
    slows: r.slows.map((slow) => ({ ...slow })),
    get slowed() {
      return activeSlow(this)?.ticks ?? 0;
    },
    get spinTicks() {
      return this.spin?.remaining ?? 0;
    },
    air: r.air && { ...r.air, thrust: false },
    dash: r.dash && { ...r.dash },
    spin: r.spin && { ...r.spin },
    heroView: {
      ...hero,
      turrets: hero.turrets?.map((t) => ({ ...t })),
      // A dagger still in the hand at the bell has not been released.
      trackingDagger:
        hero.trackingDagger && hero.trackingDagger.releaseTick <= tick
          ? { ...hero.trackingDagger }
          : null,
    },
  };
}

function advanceRunner(r: EndingRunner, tick: number) {
  advanceRaidDisplacement(r);
  if (r.respawn) return;
  if (r.dash || r.leap) {
    const position = raidRunnerPositionAfter(r, 1);
    r.x = position.x;
    r.z = position.z;
  }
  if (r.dash && ++r.dash.elapsed >= r.dash.ticks) r.dash = null;
  if (r.leap) {
    const elapsed = r.leap.elapsed + 1;
    r.leap = elapsed < RAID_LEAP_TICKS ? { ...r.leap, elapsed } : null;
  }
  if (r.launchDuration) {
    if (--r.jumping <= 0) r.jumping = r.launchDuration = 0;
  } else if (r.air || r.jumping) advanceRaidAir(r);
  if (r.spin && --r.spin.remaining <= 0) r.spin = null;
  if (r.heroView.rootedTicks) r.heroView.rootedTicks--;
  if (r.heroView.orbTicks) r.heroView.orbTicks--;
  if (r.heroView.escapeTicks) r.heroView.escapeTicks--;
  if (r.shield) r.shield--;
  if (r.stunned) r.stunned--;
  if (r.staggered) r.staggered--;
  if (r.silenced) r.silenced--;
  if (r.hasteTicks) r.hasteTicks--;
  if (r.barrier && r.barrier.until <= tick) r.barrier = null;
  if (r.taunt && r.taunt.until <= tick) r.taunt = null;
  advanceSlows(r);
}

/** Advance a released homing effect to its last recipient without delivering a combat hit. */
function finishFlight(
  shot: { x: number; z: number; height: number; target: RaidTarget },
  runners: readonly RaidRunner[],
  wagonTick: number,
  speed: number,
) {
  const target = shot.target === 'wagon' ? wagonContact(shot, wagonTick) : runners[shot.target];
  if (!target || ('respawn' in target && target.respawn)) return true;
  const y = 'jumping' in target ? 1 + raidRunnerHeight(target) : 1.8;
  const dx = target.x - shot.x,
    dz = target.z - shot.z,
    dy = y - shot.height;
  const distance = Math.hypot(dx, dz, dy);
  const fraction = distance > speed ? speed / distance : 1;
  shot.x += dx * fraction;
  shot.z += dz * fraction;
  shot.height += dy * fraction;
  return fraction === 1;
}

function snapshot(final: RaidView) {
  return {
    tick: final.tick,
    runners: final.runners.map((r) => copyRunner(r, final.tick)),
    actions: final.actions,
    healthChanges: final.healthChanges,
    knockouts: final.knockouts,
    healingFlights: final.healingFlights,
    damage: final.damage,
    leadChanges: final.leadChanges,
    calls: [null, null],
    result: null,
    projectiles: final.projectiles.map((shot) => ({ ...shot })),
    endedProjectiles: final.endedProjectiles.map((shot) => ({ ...shot })),
    homingShots: final.homingShots.map((shot) => ({ ...shot, previous: { ...shot.previous } })),
    hazard: final.hazard && {
      ...final.hazard,
      cells: final.hazard.cells.map((cell) => ({ ...cell })),
    },
  } satisfies RaidView;
}

/** The same presentation view survives frame skips and seeks. The final match never advances. */
export function createRaidEndingView(final: RaidView): (elapsedTicks: number) => RaidView {
  const view = snapshot(final);
  return (elapsedTicks) => {
    const end =
      final.tick + (Number.isFinite(elapsedTicks) ? Math.max(0, Math.floor(elapsedTicks)) : 0);
    if (end < view.tick) Object.assign(view, snapshot(final));
    while (view.tick < end) {
      view.tick++;
      for (const r of view.runners) {
        advanceRunner(r, view.tick);
        if (r.heroView.burns?.length)
          r.heroView.burns = r.heroView.burns.filter((burn) => burn.next > view.tick);
        if (view.tick - final.tick === 3)
          for (const turret of r.heroView.turrets ?? []) turret.target = undefined;
      }
      for (const r of view.runners) {
        const dagger = r.heroView.trackingDagger;
        if (dagger && finishFlight(dagger, view.runners, final.tick, daggerSpeed / RAID_HZ))
          r.heroView.trackingDagger = null;
      }
      view.endedProjectiles = [];
      view.projectiles = view.projectiles.filter((shot) => {
        const distance = Math.min(shot.metersPerTick, shot.remaining);
        shot.x += shot.dx * distance;
        shot.z += shot.dz * distance;
        shot.remaining -= distance;
        if (shot.remaining > 0) return true;
        view.endedProjectiles.push(shot);
        return false;
      });
      view.homingShots = view.homingShots.filter((shot) => {
        if (shot.impactTick !== null) return false;
        shot.previous = { x: shot.x, z: shot.z, height: shot.height };
        if (finishFlight(shot, view.runners, final.tick, shot.metersPerTick))
          shot.impactTick = view.tick;
        return true;
      });
      view.healingFlights = view.healingFlights.filter((f) => f.arrives > view.tick);
      if (view.hazard) {
        const activeTicks = view.hazard.activeTicks ?? RAID_COUNTERS[view.hazard.kind].active;
        // Only cells of the discharge already in progress at the verdict can light up.
        view.hazard.cells = view.hazard.cells.filter((cell) => {
          if (--cell.ticks > 0) return true;
          if (cell.phase === 'impact') return false;
          cell.phase = 'impact';
          cell.ticks = activeTicks;
          return true;
        });
        if (!view.hazard.cells.length) view.hazard = null;
      }
    }
    return view;
  };
}
