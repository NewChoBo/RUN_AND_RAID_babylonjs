import { longshotPowers } from './powers.ts';
import { stats, rollingShot } from './tuning.ts';
import { longshotSkills } from './skills.ts';
import { defineHero, type AirArrow, type HeroCombat } from '../hero-definition.ts';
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
      if (age === rollingShot.arrowFlightTicks) {
        const center = c.groundPointAfter(arrow, age);
        c.recordAreaImpact(2, center, rollingShot.radius);
        for (const enemy of c.damageTargets(center, rollingShot.radius))
          c.strike(enemy, rollingShot.hit, 2);
      }
    }
    while (
      arrows.length &&
      c.tick() - arrows[0]!.tick >= rollingShot.arrowFlightTicks + rollingShot.plantedArrowTicks
    )
      arrows.shift();
  }
}
export const longshot = defineHero('longshot', {
  powers: longshotPowers,
  basicDelivery: { kind: 'homing', speed: 45 },
  stats,
  create: () => new RollingShot(),
  skills: longshotSkills,
  jump: { maxJumps: 2 },
});
