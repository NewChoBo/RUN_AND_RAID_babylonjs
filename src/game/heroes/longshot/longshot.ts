import { fireArrowSeconds, longshotPowers } from './powers.ts';
import { burnDown, ignite, type BurnMark } from '../burn.ts';
import { powerLevel } from '../hero-power.ts';
import type { Hit } from '../hero-definition.ts';
import { stats, rollingShot } from './tuning.ts';
import { longshotSkills } from './skills.ts';
import { defineHero, type AirArrow, type HeroCombat } from '../hero-definition.ts';
const volleyFrames: readonly number[] = rollingShot.volleyFrames;
/** A fire arrow's burn: a light hit a second, counted to the scatter shot. */
const fireArrowBurn = { powerScale: 0.6, recurring: true } as const;

class RollingShot {
  readonly releaseSounds = { basic: 'bow', q: 'bow', w: 'bow', e: 'bow', r: 'bow' } as const;
  readonly view = {
    airArrows: [] as AirArrow[],
    burns: [] as BurnMark[],
    get soundCues() {
      return this.airArrows;
    },
  };
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    // With fire arrows, every arrow that lands sets its mark alight. The burn's own hits do not.
    const level = powerLevel(c.self.rageLoadout, 'longshot:fire-arrows');
    if (level && !hit.rule?.recurring && typeof hit.target === 'number')
      this.view.burns = ignite(this.view.burns, hit.target, c.tick(), fireArrowSeconds * level);
    return hit.amount;
  }
  onTimersAdvanced(c: HeroCombat) {
    if (this.view.burns.length) this.view.burns = burnDown(c, this.view.burns, fireArrowBurn, 0);
  }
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
