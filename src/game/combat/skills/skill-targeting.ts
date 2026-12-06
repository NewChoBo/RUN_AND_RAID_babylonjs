import { unitDirection, type ShotDirection } from '../projectiles/projectile-contact.ts';
import { attackArea } from '../attack-rule.ts';
import { measureSkill } from './skill-range.ts';
import { areaTargets } from '../attack-area.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import type {
  CombatAim,
  CombatantView,
  CombatPoint,
  CombatTarget,
  Skill,
} from '../combat-state.ts';
import type { CombatRead } from '../../heroes/hero-definition.ts';
import type { ResolvedCast, SkillInfo } from './skill-rule.ts';
import { isDirectionalDash } from './skill-rule.ts';
import { skillAimKind, usesSteering } from './skill-input.ts';

export interface TargetRead extends CombatRead {
  targetPoint(id: CombatTarget, from?: CombatPoint): CombatPoint | null;
  canTarget(id: CombatTarget): boolean;
  canShield(id: number, range: number): boolean;
  alliesInArea(center: CombatPoint, radius: number): number;
}
export interface SkillGeometry {
  readonly leapTicks: number;
  bound(point: CombatPoint, travelTicks: number): CombatPoint;
  canStandAt(point: CombatPoint): boolean;
  /** Whether a body may come down at a point, on ground with walls. Absent where it always may. */
  canLandAt?(point: CombatPoint): boolean;
  groundAreaActive(point: CombatPoint, radius: number): boolean;
  groundPointAfter(point: CombatPoint, ticks: number): CombatPoint;
  dashEnd(
    point: CombatPoint,
    ticks: number,
    travel: { readonly aerialVolley?: true; readonly airSteering?: true },
    runner: CombatantView,
  ): CombatPoint;
}

// Prediction and execution use the same terrain geometry.

export function resolveSkill(
  combat: TargetRead,
  geometry: SkillGeometry,
  rule: SkillInfo,
  skill: Skill,
  available: boolean,
  ground: CombatPoint | null,
  id?: CombatTarget,
  rawDirection?: ShotDirection,
) {
  const { kind, attack } = rule;
  const { leapTicks } = geometry;
  const steering = usesSteering(rule);
  const area = attackArea(attack);
  const { range, radius } = measureSkill(rule, combat, skill);
  const target = kind === 'target' || kind === 'ward' ? id : undefined;
  const origin = rule.origin?.(combat) ?? combat.self;
  const point =
    kind === 'pulse' || steering
      ? origin
      : target === undefined
        ? ground
        : combat.targetPoint(target, origin);
  const metres = point ? distance(origin, point) : null;
  let status: CombatAim['status'] = 'ready';
  const direction = steering
    ? { dx: Math.sin(combat.self.yaw), dz: Math.cos(combat.self.yaw) }
    : point && (kind === 'direction' || attack.kind === 'lockedProjectile')
      ? unitDirection(
          (kind === 'direction' ? rawDirection?.dx : undefined) ?? point.x - combat.self.x,
          (kind === 'direction' ? rawDirection?.dz : undefined) ?? point.z - combat.self.z,
        )
      : null;
  if (!available) status = 'unavailable';
  else if (kind === 'direction') {
    if (!direction) status = 'needDirection';
  } else if (metres !== null && metres > range + 1e-9) status = 'outOfRange';
  else if ((kind === 'field' || kind === 'leap') && (metres === null || !Number.isFinite(metres)))
    status = 'invalidGround';
  else if (
    kind === 'field' &&
    rule.placement === 'walkable' &&
    point &&
    !geometry.canStandAt(point)
  )
    status = 'invalidGround';
  // A leap cannot come down inside a wall, on ground that has walls.
  else if (kind === 'leap' && point && geometry.canLandAt && !geometry.canLandAt(point))
    status = 'invalidGround';
  else if (
    kind === 'target' &&
    (target === undefined ||
      (attack.kind === 'lockedProjectile' && !direction) ||
      (!combat.canTarget(target) &&
        !(
          rule.allowAlly &&
          typeof target === 'number' &&
          (target !== combat.self.slot || rule.allowAlly === 'includingSelf') &&
          combat.canShield(target, range)
        )))
  )
    status = 'needTarget';
  else if (kind === 'ward' && (typeof target !== 'number' || !combat.canShield(target, range)))
    status = 'needTarget';
  // Immediate attacks and target-bound fields reuse the preview's targets on cast.
  const immediate =
    (attack.kind === 'field' && !!attack.hit && !attack.hitDelayTicks) ||
    (attack.kind === 'area' &&
      (attack.on === 'cast' || (attack.on === 'dashEnd' && !!combat.self.dash)));
  const damageEffect =
    attack.kind === 'field' && attack.pulse?.effect.kind === 'damageEnemies'
      ? attack.pulse.effect
      : undefined;
  const locksRecipients = attack.kind === 'field' && !!attack.locksRecipients;
  const enemies =
    (immediate || damageEffect || locksRecipients) &&
    area &&
    point &&
    radius > 0 &&
    status === 'ready'
      ? areaTargets(combat, area, point, damageEffect?.radius ?? radius)
      : undefined;
  const end =
    kind === 'direction' && direction
      ? {
          x: combat.self.x + direction.dx * range,
          z: combat.self.z + direction.dz * range,
        }
      : null;
  const resolved: ResolvedCast | null =
    status === 'ready' && point
      ? {
          skill,
          target,
          direction: direction ?? undefined,
          point: end ?? point,
          radius,
          enemies: immediate || locksRecipients ? (enemies ?? []) : [],
        }
      : null;
  if (resolved && kind === 'target' && rule.movement) {
    const move = rule.movement;
    resolved.movement =
      move.kind === 'dash'
        ? { kind: 'dash', ...move.plan(combat, resolved) }
        : {
            kind: 'blink',
            point: geometry.bound(move.plan(combat, resolved), 0),
          };
  }
  const movement = resolved?.movement;
  const landing =
    kind === 'leap' && point && status === 'ready' ? geometry.bound(point, leapTicks) : undefined;
  const preview: CombatAim = {
    kind: skillAimKind(rule),
    status,
    origin,
    point,
    range,
    radius,
    distance: metres,
    target,
    landing,
    landingImpact: landing && geometry.groundPointAfter(landing, leapTicks),
    flight: attack.kind === 'projectile' ? attack.flight : undefined,
    dash: isDirectionalDash(rule)
      ? {
          ticks: rule.travelTicks,
          aerialVolley: rule.aerialVolley,
          end: end && geometry.dashEnd(end, rule.travelTicks, rule, combat.self),
        }
      : movement?.kind === 'dash'
        ? {
            ticks: movement.ticks,
            end: geometry.dashEnd(movement.point, movement.ticks, {}, combat.self),
          }
        : undefined,
    blinkEnd: movement?.kind === 'blink' ? movement.point : undefined,
    count: enemies?.length,
    allies:
      point &&
      status === 'ready' &&
      attack.kind === 'field' &&
      (attack.pulse?.effect.kind === 'healAllies' || locksRecipients)
        ? combat.alliesInArea(point, radius)
        : undefined,
  };
  return { preview, resolved };
}
