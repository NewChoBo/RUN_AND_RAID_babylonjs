import {
  stats,
  scatter,
  piercing,
  arrowRain,
  rollingShot,
  scatterHit,
  piercingHit,
} from './tuning.ts';
import { raidGroundPointAfter } from '../../../../game/raid/movement/runner-motion.ts';
import {
  defineHero,
  type AirArrow,
  type Hit,
  type HeroCombat,
} from '../../../../game/raid/heroes/hero-definition.ts';
import { field, projectile } from '../../../../game/raid/skills/skill-effects.ts';
import { slow } from '../../../../game/raid/combat/raid-control.ts';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import {
  RAID_LONGSHOT_AIR_STEERING_VERSION,
  RAID_REVERSE_MOVEMENT_VERSION,
} from '../../../../game/raid/raid-version.ts';

const arrowRainHit = {
  powerScale: arrowRain.powerScale,
  control: [slow(arrowRain.slowTicks, arrowRain.slowPercent)],
};
const volleyFrames: readonly number[] = rollingShot.volleyFrames;

class RollingShot {
  readonly view = { airArrows: [] as AirArrow[] };
  onBeforeHits(c: HeroCombat) {
    const arrows = this.view.airArrows;
    const r = c.self;
    if (r.dash?.aerialVolley && volleyFrames.includes(r.dash.elapsed))
      arrows.push({ x: r.x, z: r.z, height: 1 + c.height(r), tick: c.tick() });
    for (const arrow of arrows) {
      const age = c.tick() - arrow.tick;
      if (age === rollingShot.arrowFlightTicks)
        for (const enemy of c.enemies(raidGroundPointAfter(arrow, age), rollingShot.radius))
          c.strike(enemy, rollingShot.hit, 2);
    }
    while (arrows.length && c.tick() - arrows[0]!.tick > rollingShot.arrowFlightTicks)
      arrows.shift();
  }
  onOutgoingHit(_combat: HeroCombat, hit: Hit) {
    return hit.skill === 1 && hit.target === 'wagon' ? Math.round(hit.amount / 2) : hit.amount;
  }
}
export const longshot = defineHero(stats, () => new RollingShot(), [
  projectile(scatter, scatterHit),
  {
    ...field(
      arrowRainHit,
      {
        intervalTicks: arrowRain.intervalTicks,
        count: arrowRain.pulses,
        effect: { kind: 'damageEnemies', hit: arrowRainHit },
      },
      { kind: 'circle', radius: arrowRain.radius },
    ),
    range: arrowRain.range,
  },
  {
    kind: 'direction',
    range: rollingShot.range,
    travelTicks: rollingShot.travelTicks,
    aerialVolley: true,
    steeringSince: RAID_REVERSE_MOVEMENT_VERSION,
    airSteeringSince: RAID_LONGSHOT_AIR_STEERING_VERSION,
    attack: { kind: 'none', area: { kind: 'circle', radius: rollingShot.radius } },
  },
  projectile(piercing, piercingHit, RAID_HZ),
]);
