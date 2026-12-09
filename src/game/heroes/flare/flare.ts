import { officialAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { flarePowers } from './powers.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { slow, stun } from '../../combat/crowd-control.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import { noAttack } from '../../combat/attack-rule.ts';
import type { SkillCast } from '../../combat/skills/skill-rule.ts';
import { field, sweep } from '../../combat/skills/skill-effects.ts';
import { shot } from '../archive-skills.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';

/** Ignition's burn: four hits a second apart, each of Flare's power, counted to E. */
const burn = {
  key: 'flare:burn',
  element: 'fire',
  skill: 2,
  ...officialAmount([41, 50, 59, 68], 0, 0.2),
  pulses: 4,
} as const;

class Ignition implements HeroEvents {
  readonly releaseSounds = { basic: 'fire', q: 'fire', w: 'fire', e: 'spark', r: 'fire' } as const;
  readonly view = { controlImmunityTicks: 0 };
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    // Another skill landing on a burning target keeps it burning a second longer.
    if (hit.skill !== undefined && hit.skill !== burn.skill) {
      const held = c.affliction(hit.target, burn.key);
      if (held) held.remaining++;
    }
    return hit.amount;
  }
  resistsControl() {
    return this.view.controlImmunityTicks > 0;
  }
  onTickEnd() {
    if (this.view.controlImmunityTicks) this.view.controlImmunityTicks--;
  }
}

const fireball = shot(
  { ...officialAmount([110, 145, 180, 215], 0, 0.9), control: [slow(45, [15, 20, 25, 30])] },
  [0],
  false,
  20,
);
const burst = sweep(
  { ...officialAmount([105, 150, 195, 240], 0, 0.8) },
  { kind: 'circle', radius: 3 },
);
const pillar = field({ ...officialAmount(470, 0, 0.8), control: [stun(45)] }, undefined, {
  kind: 'circle',
  radius: 5,
});
export const flare = defineHero('flare', {
  powers: flarePowers,
  basicDelivery: { kind: 'homing', speed: 36 },
  stats: {
    ...chartStats.flare,

    power: 0,
    effectPower: fromLegacyHealth(10),
    radius: 4,
  },
  create: () => new Ignition(),
  skills: [
    { ...fireball, attack: { ...fireball.attack, splashRadius: 1.5 } },
    {
      ...burst,
      apply(c: HeroCombat, cast: SkillCast<'pulse'>, state: Ignition) {
        state.view.controlImmunityTicks = authoredCombatHz / 2;
        c.record(cast.skill, c.self, 'ground');
      },
    },
    {
      kind: 'target',
      range: 10,
      attack: noAttack,
      apply(c, cast) {
        if (!c.isRespawnProtected(cast.target)) {
          c.afflict(cast.target, burn);
          c.self.lastStrike = cast.target;
        }
        c.record(cast.skill, cast.point);
      },
    },
    {
      ...pillar,
      fx: 'firePillar',
      attack: {
        ...pillar.attack,
        hitDelayTicks: Math.round(0.6 * authoredCombatHz),
      },
    },
  ],
});
