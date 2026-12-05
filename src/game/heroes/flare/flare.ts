import { flarePowers } from './powers.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { slow, stun } from '../../combat/crowd-control.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import type { CombatTarget } from '../../combat/combat-state.ts';
import { noAttack } from '../../combat/attack-rule.ts';
import type { SkillCast } from '../../combat/skill-rule.ts';
import { field, sweep } from '../../combat/skill-effects.ts';
import { shot } from '../archive-skills.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';

class Ignition implements HeroEvents {
  readonly releaseSounds = { basic: 'fire', q: 'fire', w: 'fire', e: 'spark', r: 'fire' } as const;
  readonly view = {
    burns: [] as { target: CombatTarget; started: number; next: number; remaining: number }[],
    controlImmunityTicks: 0,
  };
  ignite(target: CombatTarget, tick: number) {
    const burns = this.view.burns.filter((b) => b.target !== target);
    this.view.burns = [
      ...burns,
      { target, started: tick, next: tick + authoredCombatHz, remaining: 4 },
    ];
  }
  onOutgoingHit(_combat: HeroCombat, hit: Hit) {
    if (hit.skill !== undefined && hit.skill !== 2) {
      const burn = this.view.burns.find((b) => b.target === hit.target);
      if (burn) burn.remaining++;
    }
    return hit.amount;
  }
  resistsControl() {
    return this.view.controlImmunityTicks > 0;
  }
  onTickEnd() {
    if (this.view.controlImmunityTicks) this.view.controlImmunityTicks--;
  }
  onTimersAdvanced(c: HeroCombat) {
    if (!this.view.burns.length) return;
    this.view.burns = this.view.burns.filter((burn) => {
      if (!c.position(burn.target)) return false;
      if (c.tick() >= burn.next) {
        c.strike(burn.target, { powerScale: 1, recurring: true }, 2);
        burn.next += authoredCombatHz;
        burn.remaining--;
      }
      return burn.remaining > 0;
    });
  }
}

const fireball = shot({ powerScale: 3, control: [slow(45, 15)] }, [0], false, 20);
const burst = sweep({ powerScale: 3 }, { kind: 'circle', radius: 3 });
const pillar = field({ powerScale: 6, control: [stun(45)] }, undefined, {
  kind: 'circle',
  radius: 5,
});
export const flare = defineHero('flare', {
  powers: flarePowers,
  basicDelivery: { kind: 'homing', speed: 36 },
  stats: { ...chartStats.flare, power: 10, radius: 4 },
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
      apply(c, cast, state) {
        if (!c.isRespawnProtected(cast.target)) {
          state.ignite(cast.target, c.tick());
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
