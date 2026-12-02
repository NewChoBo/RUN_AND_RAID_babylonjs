import { slow } from '../../raid/combat/raid-control.ts';
import { field, projectile } from '../../combat/skill-effects.ts';
import type {
  AerialVolleySkill,
  EnemyTargetSkill,
  GroundSkill,
  ProjectileSkill,
} from '../../combat/skill-rule.ts';
import type { FieldAttack, ProjectileAttack } from '../../combat/attack-rule.ts';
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
  r: {
    kind: 'target',
    range: piercing.reach,
    attack: {
      kind: 'projectile',
      trackTargetUntilRelease: true,
      flight: piercing,
      hit: piercingHit,
      windupSeconds: 1,
      basicRecoveryAfterReleaseSeconds: 2 / 3,
      trailSeconds: 0.3,
    },
  },
} as const satisfies {
  q: ProjectileSkill;
  w: GroundSkill<FieldAttack>;
  e: AerialVolleySkill;
  r: EnemyTargetSkill & { readonly attack: ProjectileAttack };
};
