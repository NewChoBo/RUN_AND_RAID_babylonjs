import { sacrificeRadius, stats } from './tuning.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';
import { shot } from '../archive-skills.ts';
import type { FieldEffect, FieldPulse } from '../../combat/attack-rule.ts';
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
  readonly depthPower: number;
  /** The reach of the depths, as the cast that opened them had it. */
  depthsRadius: number = depthsArea.radius;
  constructor(depthPower: number) {
    this.depthPower = depthPower;
  }
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    if (c.self.hero !== 'abyss' || c.self.respawn || hit.skill === undefined) return hit.amount;
    const target = c.position(hit.target);
    return target && distance(c.self, target) <= sacrificeRadius ? hit.amount * 1.25 : hit.amount;
  }
  onIncomingHit(c: HeroCombat) {
    return c.tick() < this.view.phasedUntil;
  }
  onBeforeHits(c: HeroCombat) {
    const left = this.view.phasedUntil - c.tick();
    if (this.view.phasedUntil && left >= 0 && left % (authoredCombatHz / 2) === 0) {
      c.recordAreaImpact(2, c.self, this.depthsRadius);
      for (const id of c.damageTargets(c.self, this.depthsRadius))
        c.strike(id, { powerScale: this.depthPower, recurring: true }, 2);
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
  power: { orb: number; depths: number; voidOrb: number },
) {
  return defineHero(variant, {
    basicDelivery: { kind: 'homing', speed: 36 },
    stats,
    create: () => new Abyss(power.depths),
    skills: [
      shot({ powerScale: power.orb, control: [silence(authoredCombatHz)] }, [0], false, 11),
      vortex(15, 3, 1, {
        kind: 'damageEnemies',
        hit: { powerScale: 3, control: [slow(2 * authoredCombatHz, 20)] },
        pullToCenter: true,
      }),
      {
        kind: 'pulse',
        attack: { kind: 'none', area: depthsArea },
        apply(c, cast, state) {
          state.view.phasedUntil = c.tick() + 2 * authoredCombatHz;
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
          hit: { powerScale: power.voidOrb },
          ...(variant === 'abyss' ? { radius: voidContactRadius } : { pullToCenter: true }),
        },
        variant === 'abyss' ? voidAttraction : undefined,
      ),
    ],
  });
}

export const abyss = defineAbyss('abyss', { orb: 2.4, depths: 1.2, voidOrb: 2.4 });
export const archiveAbyss = defineAbyss('dwight', { orb: 3, depths: 1.5, voidOrb: 2.5 });
