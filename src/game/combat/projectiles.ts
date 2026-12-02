import type { ProjectileAttack, HitRule } from './attack-rule.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import type { CombatTargetId, Hittable, ProjectileSweep } from './combat-target.ts';
import type { ShotDirection } from './projectile-contact.ts';
import { planarDistance } from '../../shared/math.ts';

interface ProjectileSource<Hero> extends PawnPosition {
  readonly slot: number;
  readonly hero: Hero;
}

interface Projectile<Hero, Skill, Target> extends PawnPosition, ShotDirection {
  readonly caster: number;
  readonly hero: Hero;
  readonly skill: Skill;
  readonly metersPerTick: number;
  readonly attack: ProjectileAttack;
  remaining: number;
  // Piercing shots remember targets already passed. Most volleys share their hit set.
  readonly hit: Set<Target>;
  readonly volleyTargets?: Set<Target>;
}
export type ProjectileView<Hero, Skill, Target> = Readonly<
  Omit<Projectile<Hero, Skill, Target>, 'hit' | 'volleyTargets'>
>;

/** Fixed directions and reach in the match frame. Only contact during flight deals damage. */
export class Projectiles<Hero, Skill, Target extends CombatTargetId> {
  #active: Projectile<Hero, Skill, Target>[] = [];
  readonly #ended: ProjectileView<Hero, Skill, Target>[] = [];
  get active(): readonly ProjectileView<Hero, Skill, Target>[] {
    return this.#active;
  }
  get ended(): readonly ProjectileView<Hero, Skill, Target>[] {
    return this.#ended;
  }
  beginTick() {
    this.#ended.length = 0;
  }
  launch(
    r: ProjectileSource<Hero>,
    skill: Skill,
    direction: ShotDirection,
    attack: ProjectileAttack,
    hz: number,
  ) {
    const profile = attack.flight;
    const heading = Math.atan2(direction.dx, direction.dz);
    const first = this.#active.length;
    const hit = new Set<Target>();
    const volleyTargets = profile.repeatHitScale === undefined ? undefined : new Set<Target>();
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
        hit: profile.hitPerArrow ? new Set<Target>() : hit,
      });
    }
    return this.#active[first];
  }
  step(
    teamOf: (slot: number) => number,
    tick: number,
    strike: (caster: number, target: Target, skill: Skill, hit: HitRule) => void,
    targets: {
      readonly contact: readonly Hittable<Target>[];
      readonly splash: readonly Hittable<Target>[];
    },
  ) {
    this.#active = this.#active.filter((p) => {
      const step = Math.min(p.remaining, p.metersPerTick);
      const dx = p.dx * step,
        dz = p.dz * step;
      const contacts: { t: number; target: Target }[] = [];
      const team = teamOf(p.caster);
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
