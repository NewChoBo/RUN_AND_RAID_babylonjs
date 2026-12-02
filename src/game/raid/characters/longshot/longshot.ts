import {
  stats,
  scatter,
  piercing,
  arrowRain,
  rollingShot,
  scatterHit,
  piercingHit,
} from './tuning.ts';
import { raidGroundPointAfter } from '../../movement/runner-motion.ts';
import {
  defineHero,
  type AirArrow,
  type Hit,
  type HeroCombat,
} from '../../heroes/hero-definition.ts';
import { field, projectile } from '../../skills/skill-effects.ts';
import type { AerialVolleySkill } from '../../skills/skill-rule.ts';
import { slow } from '../../combat/raid-control.ts';
import { RAID_HZ } from '../../raid-rules.ts';

const arrowRainHit = {
  powerScale: arrowRain.powerScale,
  control: [slow(arrowRain.slowTicks, arrowRain.slowPercent)],
};
const volleyFrames: readonly number[] = rollingShot.volleyFrames;

class RollingShot {
  readonly releaseSounds = { basic: 'bow', q: 'bow', w: 'bow', e: 'bow', r: 'bow' } as const;
  readonly view = {
    airArrows: [] as AirArrow[],
    get soundCues() {
      return this.airArrows;
    },
  };
  onBeforeHits(c: HeroCombat) {
    const arrows = this.view.airArrows;
    const r = c.self;
    if (r.dash?.aerialVolley && volleyFrames.includes(r.dash.elapsed))
      arrows.push({ x: r.x, z: r.z, height: 1 + c.height(r), tick: c.tick(), clip: 'bow' });
    for (const arrow of arrows) {
      const age = c.tick() - arrow.tick;
      if (age === rollingShot.arrowFlightTicks)
        for (const enemy of c.damageTargets(raidGroundPointAfter(arrow, age), rollingShot.radius))
          c.strike(enemy, rollingShot.hit, 2);
    }
    while (
      arrows.length &&
      c.tick() - arrows[0]!.tick >= rollingShot.arrowFlightTicks + rollingShot.plantedArrowTicks
    )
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
    aerialApexMetres: rollingShot.apexMetres,
    aerialVolley: true,
    steeringCast: true,
    airSteering: true,
    attack: { kind: 'none', area: { kind: 'circle', radius: rollingShot.radius } },
  } satisfies AerialVolleySkill,
  projectile(piercing, piercingHit, RAID_HZ),
]);
