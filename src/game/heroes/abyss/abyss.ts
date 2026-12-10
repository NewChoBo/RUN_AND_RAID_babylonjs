import { officialAmount } from '../../combat/skill-amount.ts';
import { sacrificeRadius, stats } from './tuning.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';
import { shot } from '../archive-skills.ts';
import type { FieldEffect, FieldPulse, HitRule } from '../../combat/attack-rule.ts';
import type { HeroSkill } from '../../combat/skills/skill-rule.ts';
import { slow, silence } from '../../combat/crowd-control.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';

const depthsArea = { kind: 'circle', radius: 2 } as const;
const voidContactRadius = 3;
const voidAttraction = {
  intervalSeconds: 0.2,
  speedMetresPerSecond: 8.8,
  stopDistance: 1,
};

class Abyss implements HeroEvents {
  readonly releaseSounds = { basic: 'void', q: 'void', w: 'spark', e: 'void', r: 'void' } as const;
  readonly view = { phasedUntil: 0 };
  readonly depthHit: HitRule;
  /** The reach of the depths, as the cast that opened them had it. */
  depthsRadius: number = depthsArea.radius;
  constructor(depthHit: HitRule) {
    this.depthHit = depthHit;
  }
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    if (c.self.hero !== 'abyss' || c.self.respawn || hit.skill === undefined) return hit.amount;
    const target = c.position(hit.target);
    return target && distance(c.self, target) <= sacrificeRadius ? hit.amount * 1.25 : hit.amount;
  }
  onBeforeHits(c: HeroCombat) {
    const left = this.view.phasedUntil - c.tick();
    if (
      this.view.phasedUntil &&
      left >= 0 &&
      left < 2 * authoredCombatHz &&
      left % (authoredCombatHz / 2) === 0
    ) {
      c.recordAreaImpact(2, c.self, this.depthsRadius);
      for (const id of c.damageTargets(c.self, this.depthsRadius))
        c.strike(id, { ...this.depthHit, recurring: true }, 2);
    }
  }
}

function vortex(
  range: number,
  radius: number,
  count: number,
  effect: FieldEffect,
  attraction?: FieldPulse['attraction'],
): HeroSkill<Abyss, 'field'> {
  return {
    kind: 'field',
    range,
    attack: {
      kind: 'field',
      area: { kind: 'circle', radius },
      pulse: {
        count,
        intervalTicks: authoredCombatHz,
        effect,
        attraction,
      },
    },
    apply(c, cast) {
      c.record(cast.skill, cast.point, 'ground');
    },
  };
}

function defineAbyss(
  variant: 'abyss' | 'dwight',
  hits: { orb: HitRule; depths: HitRule; distortion: HitRule; voidOrb: HitRule },
) {
  return defineHero(variant, {
    basicDelivery: { kind: 'homing', speed: 36 },
    stats,
    create: () => new Abyss(hits.depths),
    skills: [
      shot({ ...hits.orb, control: [silence(authoredCombatHz)] }, [0], false, 11),
      vortex(15, 3, 1, {
        kind: 'damageEnemies',
        hit: { ...hits.distortion, control: [slow(2 * authoredCombatHz, [20, 25, 30, 35])] },
        pullToCenter: true,
      }),
      {
        kind: 'pulse',
        attack: { kind: 'none', area: depthsArea },
        apply(c, cast, state) {
          state.view.phasedUntil = c.tick() + 2 * authoredCombatHz;
          // Phased out, nothing takes the body as a target: no skill, attack or hazard.
          c.self.untargetableUntil = state.view.phasedUntil;
          state.depthsRadius = cast.radius;
          c.record(cast.skill, c.self, 'ground');
        },
      },
      vortex(
        12,
        5,
        4,
        {
          kind: 'damageEnemies',
          hit: hits.voidOrb,
          ...(variant === 'abyss' ? { radius: voidContactRadius } : { pullToCenter: true }),
        },
        variant === 'abyss' ? voidAttraction : undefined,
      ),
    ],
  });
}

export const abyss = defineAbyss('abyss', {
  orb: officialAmount([135, 160, 185, 210], 0, 0.6),
  depths: officialAmount([20, 30, 40, 50], 0, 0.7),
  distortion: officialAmount([120, 170, 220, 270], 0, 0.7),
  voidOrb: officialAmount(125, 0, 0.7),
});
export const archiveAbyss = defineAbyss('dwight', {
  orb: { powerScale: 3 },
  depths: { powerScale: 1.5 },
  distortion: { powerScale: 3 },
  voidOrb: { powerScale: 2.5 },
});
