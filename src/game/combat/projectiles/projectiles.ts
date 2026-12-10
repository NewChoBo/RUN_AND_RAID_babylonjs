import type {
  HitRule,
  LockedProjectileAttack,
  ProjectileAttack,
  ProjectileDelivery,
} from '../attack-rule.ts';
import type { PawnPosition } from '../../pawn/pawn.ts';
import type { CombatTargetId, Hittable, ProjectileSweep } from '../combat-target.ts';
import type { ShotDirection } from './projectile-contact.ts';
import { planarDistance } from '../../../shared/math.ts';
import { secondsToTicks } from '../../session/tick-time.ts';

interface ProjectileSource<Hero> extends PawnPosition {
  readonly slot: number;
  readonly hero: Hero;
}

export type ProjectileLaunch<Target> =
  | { readonly attack: ProjectileAttack; readonly lockedTarget?: never }
  | { readonly attack: LockedProjectileAttack; readonly lockedTarget: Target };

export interface ProjectileTrace extends ShotDirection {
  readonly tick: number;
  readonly from: Readonly<PawnPosition>;
  readonly range: number;
  readonly metresPerTick: number;
  readonly fadeTicks: number;
  stop?: { readonly tick: number; readonly distance: number };
}

interface Projectile<Hero, Skill, Target> extends PawnPosition, ShotDirection {
  readonly caster: number;
  readonly hero: Hero;
  readonly skill: Skill;
  readonly metersPerTick: number;
  height?: number;
  readonly attack: ProjectileDelivery;
  readonly lockedTarget?: Target;
  readonly trace?: ProjectileTrace;
  remaining: number;
  // Piercing shots remember targets already passed. Most volleys share their hit set.
  readonly hit: Set<Target>;
  readonly volleyTargets?: Set<Target>;
}
export type ProjectileView<Hero, Skill, Target> = Readonly<
  Omit<Projectile<Hero, Skill, Target>, 'hit' | 'volleyTargets' | 'trace'>
> & { readonly trace?: Readonly<ProjectileTrace> };

const straightAhead = [0];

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
    { attack, lockedTarget }: ProjectileLaunch<Target>,
    tick: number,
    tickRate: number,
    height?: number,
  ) {
    const profile = attack.flight;
    const heading = Math.atan2(direction.dx, direction.dz);
    const slope = direction.slope;
    const planarShare = slope === undefined ? 1 : 1 / Math.hypot(1, slope);
    const flightSpeed = (profile.speed / tickRate) * planarShare;
    const hit = new Set<Target>();
    const volley = attack.kind === 'projectile' ? attack.flight : undefined;
    const volleyTargets = volley?.repeatHitScale === undefined ? undefined : new Set<Target>();
    let trace: ProjectileTrace | undefined;
    for (const angle of volley?.angles ?? straightAhead) {
      const dx = Math.sin(heading + angle);
      const dz = Math.cos(heading + angle);
      if (attack.kind === 'lockedProjectile' && attack.trailSeconds)
        trace = {
          tick,
          from: { x: r.x, z: r.z },
          dx,
          dz,
          range: profile.reach,
          metresPerTick: flightSpeed,
          fadeTicks: secondsToTicks(attack.trailSeconds, tickRate),
        };
      this.#active.push({
        volleyTargets,
        x: r.x,
        z: r.z,
        dx,
        dz,
        caster: r.slot,
        hero: r.hero,
        skill,
        ...(height !== undefined && { height }),
        ...(slope !== undefined && { slope }),
        remaining: profile.reach * planarShare,
        metersPerTick: flightSpeed,
        attack,
        ...(lockedTarget !== undefined && { lockedTarget }),
        ...(trace && { trace }),
        hit: volley?.hitPerArrow ? new Set<Target>() : hit,
      });
    }
    return trace;
  }
  #finish(shot: Projectile<Hero, Skill, Target>, tick: number) {
    const { trace } = shot;
    if (trace) trace.stop = { tick, distance: planarDistance(trace.from, shot) };
    this.#ended.push(shot);
  }
  step(
    teamOf: (slot: number) => number,
    tick: number,
    strike: (caster: number, target: Target, skill: Skill, hit: HitRule) => void,
    targets: {
      readonly contact: readonly Hittable<Target>[];
      readonly splash: readonly Hittable<Target>[];
    },
    recordSplash?: (caster: number, skill: Skill, center: PawnPosition, radius: number) => void,
    /**
     * Where along this tick's path, from 0 to 1, something in the way stops the shot, such as a
     * wall. Null when nothing does. Bodies past it are not reached.
     */
    wall?: (
      caster: number,
      from: PawnPosition,
      to: PawnPosition,
      height?: number,
      endHeight?: number,
    ) => number | null,
  ) {
    this.#active = this.#active.filter((p) => {
      const step = Math.min(p.remaining, p.metersPerTick);
      const dx = p.dx * step,
        dz = p.dz * step;
      const to = { x: p.x + dx, z: p.z + dz };
      const rise = (p.slope ?? 0) * step;
      const endHeight =
        p.slope !== undefined && p.height !== undefined ? p.height + rise : undefined;
      const stop = wall
        ? wall(p.caster, p, to, p.height, endHeight)
        : endHeight !== undefined && endHeight < 0 && p.height !== undefined
          ? -p.height / rise
          : null;
      const advance = (fraction: number) => {
        p.x += dx * fraction;
        p.z += dz * fraction;
        if (endHeight !== undefined && p.height !== undefined) p.height += rise * fraction;
      };
      const contacts: { t: number; target: Target }[] = [];
      const team = teamOf(p.caster);
      const sweep: ProjectileSweep = {
        from: p,
        to,
        delta: { x: dx, z: dz },
        direction: p,
        travel: step,
        tick,
        profile: p.attack.flight.contact,
        ...(p.height !== undefined && { height: p.height }),
        ...(endHeight !== undefined && { endHeight }),
      };
      const { pierceScale } = p.attack.flight;
      // A locked shot meets only the body it was aimed at, unless it pierces along its line.
      const only = pierceScale === undefined ? p.lockedTarget : undefined;
      for (const body of targets.contact) {
        if (body.team === team || (only !== undefined && only !== body.id)) continue;
        const t = body.projectileContact(sweep);
        if (t !== null && (stop === null || t <= stop)) contacts.push({ t, target: body.id });
      }
      for (const { target, t } of contacts.sort((a, b) => a.t - b.t)) {
        if (!p.hit.has(target)) {
          const flight = p.attack.kind === 'projectile' ? p.attack.flight : undefined;
          const splash = p.attack.kind === 'projectile' ? p.attack.splashRadius : undefined;
          const scale = p.volleyTargets?.has(target)
            ? flight!.repeatHitScale!
            : pierceScale === undefined
              ? 1
              : pierceScale ** p.hit.size;
          p.hit.add(target);
          p.volleyTargets?.add(target);
          const hit =
            scale === 1
              ? p.attack.hit
              : { ...p.attack.hit, powerScale: p.attack.hit.powerScale * scale };
          strike(p.caster, target, p.skill, hit);
          if (splash) {
            const impact = { x: p.x + dx * t, z: p.z + dz * t };
            recordSplash?.(p.caster, p.skill, impact, splash);
            for (const body of targets.splash) {
              if (body.id === target || body.team === team) continue;
              const point = body.splashPoint(
                impact,
                tick,
                t,
                p.height === undefined ? undefined : p.height + rise * t,
              );
              if (point && planarDistance(impact, point) <= splash)
                strike(p.caster, body.id, p.skill, p.attack.hit);
            }
          }
        }
        if (
          p.attack.kind === 'lockedProjectile'
            ? pierceScale === undefined
            : !p.attack.flight.pierces
        ) {
          advance(t);
          p.remaining = 0;
          this.#finish(p, tick);
          return false;
        }
      }
      if (stop !== null) {
        advance(stop);
        p.remaining = 0;
        this.#finish(p, tick);
        return false;
      }
      advance(1);
      p.remaining -= step;
      if (p.remaining === 0) this.#finish(p, tick);
      return p.remaining > 0;
    });
  }
}
