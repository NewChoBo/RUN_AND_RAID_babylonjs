import { unitDirection, type ShotDirection } from '../projectiles/projectile-contact.ts';
import { shotHeight, type CombatGround, type DashTravel } from '../combat-ground.ts';
import { attackArea, isProjectileAttack } from '../attack-rule.ts';
import { areaGroundLimit } from '../area-reach.ts';
import { measureSkill } from './skill-range.ts';
import { areaTargets } from '../attack-area.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import type {
  CombatAim,
  LeapPath,
  CombatantView,
  CombatPoint,
  CombatTarget,
  Skill,
} from '../combat-state.ts';
import type { CombatRead } from '../../heroes/hero-definition.ts';
import type { AerialVolleySkill, ResolvedCast, SkillInfo } from './skill-rule.ts';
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
  aerialPath?(
    from: CombatantView,
    rule: AerialVolleySkill,
    skill: Skill,
  ): NonNullable<CombatAim['aerialPath']>;
  leapPath?(from: CombatantView, to: CombatPoint): LeapPath;
  blockedAlong?: CombatGround['blockedAlong'];
  areaFloorAt?: CombatGround['areaFloorAt'];
  landingPoint?: CombatGround['landingPoint'];
  bound(point: CombatPoint, travelTicks: number): CombatPoint;
  canStandAt(point: CombatPoint): boolean;
  /** Whether a body may come down at a point, on ground with walls. Absent where it always may. */
  canLandAt?(point: CombatPoint): boolean;
  groundAreaActive(point: CombatPoint, radius: number): boolean;
  groundPointAfter(point: CombatPoint, ticks: number): CombatPoint;
  dashEnd(
    point: CombatPoint,
    ticks: number,
    travel: DashTravel,
    combatant: CombatantView,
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
  showTravel = true,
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
  const steeredYaw =
    'steeringCast' in rule && rule.steeringCast === 'forward'
      ? combat.forwardYaw()
      : combat.self.yaw;
  const direction = steering
    ? { dx: Math.sin(steeredYaw), dz: Math.cos(steeredYaw) }
    : point && (kind === 'direction' || attack.kind === 'lockedProjectile')
      ? unitDirection(
          (kind === 'direction' ? rawDirection?.dx : undefined) ?? point.x - combat.self.x,
          (kind === 'direction' ? rawDirection?.dz : undefined) ?? point.z - combat.self.z,
        )
      : null;
  if (direction && Number.isFinite(rawDirection?.slope)) direction.slope = rawDirection!.slope;
  const leapPath =
    kind === 'leap' && point && metres !== null && Number.isFinite(metres) && metres <= range + 1e-9
      ? geometry.leapPath?.(combat.self, point)
      : undefined;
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
  else if (
    kind === 'leap' &&
    point &&
    (leapPath ? !leapPath.canLand : geometry.canLandAt?.(point) === false)
  )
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
  const links = available ? rule.links?.(combat) : undefined;
  if (status === 'ready' && links && !links.some((link) => link.strikes)) status = 'needTarget';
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
          ...(leapPath && { leapRise: leapPath.rise }),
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
  if (resolved && rule.selfDash) resolved.selfDash = rule.selfDash(combat, resolved);
  const selfDash = resolved?.selfDash;
  const movement = resolved?.movement;
  const blinkEnd =
    movement?.kind === 'blink'
      ? (geometry.landingPoint?.(combat.self, movement.point) ?? movement.point)
      : undefined;
  const projectile = isProjectileAttack(attack) ? attack : undefined;
  const flight =
    projectile?.kind === 'projectile'
      ? projectile.flight
      : projectile && geometry.blockedAlong
        ? { ...projectile.flight, angles: [0] }
        : undefined;
  const flightYaw = direction ? Math.atan2(direction.dx, direction.dz) : undefined;
  const flightDistances =
    showTravel && flight && projectile && flightYaw !== undefined && geometry.blockedAlong
      ? flight.angles.map((angle) => {
          const length = projectile.flight.reach;
          const yaw = flightYaw + angle;
          const from = combat.self;
          const to = { x: from.x + Math.sin(yaw) * length, z: from.z + Math.cos(yaw) * length };
          return length * (geometry.blockedAlong!(from, to, from.floor + shotHeight) ?? 1);
        })
      : undefined;
  const landing =
    kind === 'leap' && point && status === 'ready' ? geometry.bound(point, leapTicks) : undefined;
  const aerialPath =
    showTravel &&
    status === 'ready' &&
    isDirectionalDash(rule) &&
    rule.aerialVolley &&
    rule.airSteering
      ? geometry.aerialPath?.(combat.self, rule, skill)
      : undefined;
  const preview: CombatAim = {
    aerialPath,
    kind: skillAimKind(rule),
    skill,
    status,
    origin,
    point,
    range,
    radius,
    distance: metres,
    target,
    landing,
    landingImpact: landing && geometry.groundPointAfter(landing, leapTicks),
    leapPath,
    flight,
    flightDistances,
    flightYaw: flightDistances ? flightYaw : undefined,
    selfDashEnd:
      selfDash &&
      geometry.dashEnd(selfDash.point, selfDash.ticks, selfDash.options ?? {}, combat.self),
    areaSector:
      area?.kind === 'sector'
        ? { yaw: area.rearwardYaw?.(combat) ?? 0, halfAngle: area.halfAngle }
        : undefined,
    launchFloor: flightDistances ? combat.self.floor : undefined,
    areaHeightLimit:
      area && !(attack.kind === 'field' && attack.pulse?.effect.kind === 'healAllies')
        ? areaGroundLimit(area.reach)
        : undefined,
    areaFloor: area && point ? geometry.areaFloorAt?.(point) : undefined,
    dash: isDirectionalDash(rule)
      ? {
          ticks: rule.travelTicks,
          aerialVolley: rule.aerialVolley,
          end:
            aerialPath?.at(-1) ??
            (end && geometry.dashEnd(end, rule.travelTicks, rule, combat.self)),
        }
      : movement?.kind === 'dash'
        ? {
            ticks: movement.ticks,
            end: geometry.dashEnd(movement.point, movement.ticks, {}, combat.self),
          }
        : undefined,
    blinkEnd,
    ...(links?.length && { links }),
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
