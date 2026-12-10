import { officialAmount } from '../../combat/skill-amount.ts';
import { shadow, stats } from './tuning.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';
import type { CombatTarget, Skill } from '../../combat/combat-state.ts';
import { sweep } from '../../combat/skills/skill-effects.ts';
import { secondsToTicks } from '../../session/tick-time.ts';

class Kali implements HeroEvents {
  readonly releaseSounds = {
    basic: 'blade',
    q: 'blade',
    w: 'void',
    e: 'void',
    r: 'blade',
  } as const;
  readonly view = {
    comboPoints: 0,
    ultimateRecasts: 0,
    poisonArmed: false,
    poison: null as { target: CombatTarget; next: number; remaining: number } | null,
  };
  private comboUntil = 0;
  private poisonArmedUntil = 0;
  armPoison(combat: HeroCombat) {
    this.view.poisonArmed = true;
    this.poisonArmedUntil =
      combat.tick() + secondsToTicks(shadow.poisonArmedSeconds, combat.tickRate);
  }
  private disarmPoison() {
    this.view.poisonArmed = false;
    this.poisonArmedUntil = 0;
  }
  private credited = new Set<Skill>();

  onCast(_combat: HeroCombat, skill: Skill) {
    this.credited.delete(skill);
  }
  private gainCombo(combat: HeroCombat, skill: Skill) {
    if (this.credited.has(skill)) return;
    this.credited.add(skill);
    this.view.comboPoints = Math.min(shadow.comboLimit, this.view.comboPoints + 1);
    this.comboUntil = combat.tick() + shadow.comboLifetime;
  }
  onOutgoingHit(combat: HeroCombat, hit: Hit) {
    if (combat.self.respawn) return hit.amount;
    if (hit.skill !== undefined) {
      if (hit.skill !== 1) this.gainCombo(combat, hit.skill);
      return hit.amount;
    }
    const empowered = this.view.comboPoints === shadow.comboLimit;
    if (empowered) this.view.comboPoints = 0;
    if (this.view.poisonArmed) {
      this.disarmPoison();
      this.view.poison = {
        target: hit.target,
        next: combat.tick() + shadow.poisonInterval,
        remaining: shadow.poisonCount,
      };
      this.gainCombo(combat, 1);
    }
    return hit.amount + (empowered ? shadow.comboDamage : 0);
  }
  onTimersAdvanced(combat: HeroCombat) {
    if (this.comboUntil <= combat.tick()) this.view.comboPoints = 0;
    // The armed blade goes out if no basic attack has landed in time (5/2 notice 11486).
    if (this.view.poisonArmed && this.poisonArmedUntil <= combat.tick()) this.disarmPoison();
    const poison = this.view.poison;
    if (!poison) return;
    if (!combat.position(poison.target)) {
      this.view.poison = null;
    } else if (combat.tick() >= poison.next) {
      combat.strike(
        poison.target,
        { ...officialAmount([50, 60, 70, 80], 0.2, 0.6), recurring: true },
        1,
      );
      poison.next += shadow.poisonInterval;
      if (!--poison.remaining) this.view.poison = null;
    }
  }
}
export const kali = defineHero('kali', {
  stats,
  create: () => new Kali(),
  skills: [
    {
      ...sweep(officialAmount([100, 120, 140, 160], 1.2), { kind: 'circle', radius: 1.5 }),
      fx: 'weaponSweep',
    },
    {
      kind: 'pulse',
      attack: { kind: 'none' },
      apply(combat, cast, state) {
        state.armPoison(combat);
        combat.record(cast.skill, combat.self);
      },
    },
    {
      kind: 'target',
      range: shadow.stepRange,
      allowAlly: true,
      attack: { kind: 'direct', on: 'cast', hit: officialAmount([60, 85, 110, 135], 0, 1) },
      movement: {
        kind: 'blink',
        plan(combat, cast) {
          const facing = combat.facing(cast.target);
          return {
            x: cast.point.x - Math.sin(facing) * 0.85,
            z: cast.point.z - Math.cos(facing) * 0.85,
          };
        },
      },
    },
    {
      kind: 'direction',
      range: shadow.bladeRange,
      travelTicks: shadow.bladeTravelTicks,
      cooldownTicks: shadow.bladeInterval,
      attack: { kind: 'dashPath', halfWidth: shadow.bladeHalfWidth, hit: officialAmount(250, 0.5) },
      apply(_combat, _cast, state) {
        state.view.ultimateRecasts = state.view.ultimateRecasts
          ? state.view.ultimateRecasts - 1
          : shadow.bladeCasts - 1;
      },
    },
  ],
});
