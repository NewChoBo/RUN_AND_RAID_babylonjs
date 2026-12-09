import { slow } from '../../combat/crowd-control.ts';
import { field, projectile } from '../../combat/skills/skill-effects.ts';
import type {
  AerialVolleySkill,
  EnemyTargetSkill,
  GroundSkill,
  ProjectileSkill,
} from '../../combat/skills/skill-rule.ts';
import type { FieldAttack, LockedProjectileAttack } from '../../combat/attack-rule.ts';
import { arrowRain, ultimate, ultimateHit, rollingShot, scatter, scatterHit } from './tuning.ts';

const arrowRainHit = {
  powerScale: arrowRain.powerScale,
  objectiveDamageScale: arrowRain.objectiveDamageScale,
  control: [slow(arrowRain.slowTicks, arrowRain.slowPercent)],
};
const rain = field(arrowRainHit);

export const longshotSkills = {
  q: projectile(scatter, scatterHit),
  w: {
    ...rain,
    fx: 'arrowRain',
    range: arrowRain.range,
    attack: {
      kind: 'field',
      area: { kind: 'circle', radius: arrowRain.radius, reach: 'sky' },
      pulse: {
        intervalTicks: arrowRain.intervalTicks,
        firstTicks: arrowRain.firstPulseTicks,
        count: arrowRain.pulses,
        effect: { kind: 'damageEnemies', hit: arrowRainHit },
      },
    },
  },
  e: {
    kind: 'direction',
    range: 0,
    travelTicks: rollingShot.travelTicks,
    aerialApexMetres: rollingShot.apexMetres,
    aerialVolley: true,
    fx: 'custom',
    steeringCast: true,
    airSteering: true,
    attack: {
      kind: 'none',
      area: { kind: 'circle', radius: rollingShot.radius },
      areaCenter: 'volleyImpact',
    },
  },
  r: {
    kind: 'target',
    range: ultimate.reach,
    attack: {
      kind: 'lockedProjectile',
      flight: ultimate,
      hit: ultimateHit,
      windupSeconds: 1,
      basicRecoveryAfterReleaseSeconds: 2 / 3,
      trailSeconds: 0.3,
    },
  },
} as const satisfies {
  q: ProjectileSkill;
  w: GroundSkill<FieldAttack>;
  e: AerialVolleySkill;
  r: EnemyTargetSkill & { readonly attack: LockedProjectileAttack };
};
