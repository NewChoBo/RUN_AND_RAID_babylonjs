import type { ProjectileAttack, HitRule } from '../../../combat/attack-rule.ts';
import type { RaidHero } from '../../heroes/hero-id.ts';
import type { RaidPoint, RaidRunner, Skill } from '../../raid-view.ts';
import type { RaidDamageTarget } from '../raid-deployables.ts';
import type { Hittable, ProjectileSweep } from '../../../combat/combat-target.ts';
import type { ShotDirection } from '../../../combat/projectile-contact.ts';
import { planarDistance } from '../../../../shared/math.ts';

export { unitDirection } from '../../../combat/projectile-contact.ts';
export type RaidDirection = ShotDirection;

interface Projectile extends RaidPoint, RaidDirection {
  readonly caster: number;
  readonly hero: RaidHero;
  readonly skill: Skill;
  readonly metersPerTick: number;
  readonly attack: ProjectileAttack;
  remaining: number;
  // Piercing shots remember targets already passed. Most volleys share their hit set.
  readonly hit: Set<RaidDamageTarget>;
  readonly volleyTargets?: Set<RaidDamageTarget>;
}
export type RaidProjectile = Readonly<Omit<Projectile, 'hit' | 'volleyTargets'>>;

/** Fixed directions and reach in wagon-relative metres. Only contact during flight deals damage. */
export class RaidProjectiles {
  #active: Projectile[] = [];
  readonly #ended: RaidProjectile[] = [];
  get active(): readonly RaidProjectile[] {
    return this.#active;
  }
  get ended(): readonly RaidProjectile[] {
    return this.#ended;
  }
  beginTick() {
    this.#ended.length = 0;
  }
  launch(
    r: RaidRunner,
    skill: Skill,
    direction: RaidDirection,
    attack: ProjectileAttack,
    hz: number,
  ) {
    const profile = attack.flight;
    const heading = Math.atan2(direction.dx, direction.dz);
    const hit = new Set<RaidDamageTarget>();
    const volleyTargets =
      profile.repeatHitScale === undefined ? undefined : new Set<RaidDamageTarget>();
    for (const angle of profile.angles) {
      this.#active.push({
        volleyTargets,
        x: r.x,
        z: r.z,
        dx: Math.sin(heading + angle),
        dz: Math.cos(heading + angle),
        caster: r.slot,
        hero: r.hero,
        skill,
        remaining: profile.reach,
        metersPerTick: profile.speed / hz,
        attack,
        hit: profile.hitPerArrow ? new Set<RaidDamageTarget>() : hit,
      });
    }
  }
  step(
    runners: readonly RaidRunner[],
    tick: number,
    strike: (caster: number, target: RaidDamageTarget, skill: Skill, hit: HitRule) => void,
    targets: {
      readonly contact: readonly Hittable<RaidDamageTarget>[];
      readonly splash: readonly Hittable<RaidDamageTarget>[];
    },
  ) {
    this.#active = this.#active.filter((p) => {
      const step = Math.min(p.remaining, p.metersPerTick);
      const dx = p.dx * step,
        dz = p.dz * step;
      const contacts: { t: number; target: RaidDamageTarget }[] = [];
      const team = runners[p.caster]!.team;
      const sweep: ProjectileSweep = {
        from: p,
        to: { x: p.x + dx, z: p.z + dz },
        delta: { x: dx, z: dz },
        direction: p,
        travel: step,
        tick,
        profile: p.attack.flight.contact,
      };
      for (const body of targets.contact) {
        if (body.team === team) continue;
        const t = body.projectileContact(sweep);
        if (t !== null) contacts.push({ t, target: body.id });
      }
      for (const { target, t } of contacts.sort((a, b) => a.t - b.t)) {
        if (!p.hit.has(target)) {
          const flight = p.attack.flight;
          const scale = p.volleyTargets?.has(target)
            ? flight.repeatHitScale!
            : flight.pierceScale === undefined
              ? 1
              : flight.pierceScale ** p.hit.size;
          p.hit.add(target);
          p.volleyTargets?.add(target);
          const hit =
            scale === 1
              ? p.attack.hit
              : { ...p.attack.hit, powerScale: p.attack.hit.powerScale * scale };
          strike(p.caster, target, p.skill, hit);
          if (p.attack.splashRadius) {
            const impact = { x: p.x + dx * t, z: p.z + dz * t };
            for (const body of targets.splash)
              if (
                body.id !== target &&
                body.team !== team &&
                planarDistance(impact, body.splashPoint(impact, tick, t)) <= p.attack.splashRadius
              )
                strike(p.caster, body.id, p.skill, p.attack.hit);
          }
        }
        if (!p.attack.flight.pierces) {
          p.x += dx * t;
          p.z += dz * t;
          p.remaining = 0;
          this.#ended.push(p);
          return false;
        }
      }
      p.x += dx;
      p.z += dz;
      p.remaining -= step;
      if (p.remaining === 0) this.#ended.push(p);
      return p.remaining > 0;
    });
  }
}
