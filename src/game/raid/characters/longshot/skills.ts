import { slow } from '../../combat/raid-control.ts';
import { RAID_HZ } from '../../raid-rules.ts';
import { field, projectile } from '../../skills/skill-effects.ts';
import type { AerialVolleySkill, GroundSkill, ProjectileSkill } from '../../skills/skill-rule.ts';
import type { FieldAttack } from '../../skills/attack-rule.ts';
import { arrowRain, piercing, piercingHit, rollingShot, scatter, scatterHit } from './tuning.ts';

const arrowRainHit = {
  powerScale: arrowRain.powerScale,
  control: [slow(arrowRain.slowTicks, arrowRain.slowPercent)],
};
const rain = field(arrowRainHit);

export const longshotSkills = {
  q: projectile(scatter, scatterHit),
  w: {
    ...rain,
    range: arrowRain.range,
    attack: {
      ...rain.attack,
      area: { kind: 'circle', radius: arrowRain.radius },
      pulse: {
        intervalTicks: arrowRain.intervalTicks,
        count: arrowRain.pulses,
        effect: { kind: 'damageEnemies', hit: arrowRainHit },
      },
    },
  },
  e: {
    kind: 'direction',
    range: rollingShot.range,
    travelTicks: rollingShot.travelTicks,
    aerialApexMetres: rollingShot.apexMetres,
    aerialVolley: true,
    steeringCast: true,
    airSteering: true,
    attack: { kind: 'none', area: { kind: 'circle', radius: rollingShot.radius } },
  },
  r: projectile(piercing, piercingHit, RAID_HZ),
} as const satisfies {
  q: ProjectileSkill;
  w: GroundSkill<FieldAttack>;
  e: AerialVolleySkill;
  r: ProjectileSkill;
};
