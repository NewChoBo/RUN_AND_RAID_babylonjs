import { stats, rollingShot } from './tuning.ts';
import { longshotSkills } from './skills.ts';
import { LONGSHOT_TARGETED_SHOT_VERSION } from '../../raid/raid-version.ts';
import { raidGroundPointAfter } from '../../raid/movement/runner-motion.ts';
import {
  defineHero,
  type AirArrow,
  type Hit,
  type HeroCombat,
} from '../../raid/heroes/hero-definition.ts';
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
export const longshot = defineHero(stats, () => new RollingShot(), longshotSkills, undefined, {
  before: LONGSHOT_TARGETED_SHOT_VERSION,
  skills: { 3: { kind: 'direction', attack: longshotSkills.r.attack } },
});
