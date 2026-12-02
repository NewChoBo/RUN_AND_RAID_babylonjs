import { unitDirection, type RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
import { attackArea, fieldHitDelay } from '../../combat/attack-rule.ts';
import { measureSkill } from './skill-range.ts';
import { areaTargets } from '../../combat/attack-area.ts';
import { distance, RAID_HZ, raidLeapTicks } from '../raid-rules.ts';
import {
  limitRaidPlacement,
  planRaidDash,
  raidCanStandAt,
  raidGroundPointAfter,
} from '../movement/runner-motion.ts';
import type { RaidAim, RaidPoint, RaidTarget, Skill } from '../raid-view.ts';
import type { CombatRead } from '../../heroes/hero-definition.ts';
import type { CombatTerrain } from '../../combat/combat-terrain.ts';
import type { ResolvedCast, SkillInfo } from '../../combat/skill-rule.ts';
import { isDirectionalDash } from '../../combat/skill-rule.ts';
import { skillAimKind, usesSteering } from '../../combat/skill-input.ts';
import { raidDirectionFromYaw, raidPointAlongDirection } from '../movement/raid-movement-input.ts';

export interface TargetRead extends CombatRead {
  terrain?(): CombatTerrain | undefined;
  readonly rulesVersion: number;
  targetPoint(id: RaidTarget, from?: RaidPoint): RaidPoint | null;
  canTarget(id: RaidTarget): boolean;
  canShield(id: number, range: number): boolean;
  alliesInArea(center: RaidPoint, radius: number): number;
}
// Prediction and authoritative execution resolve the same footprint in wagon-relative metres.
export function resolveSkill(
  combat: TargetRead,
  rule: SkillInfo,
  skill: Skill,
  available: boolean,
  ground: RaidPoint | null,
  id?: RaidTarget,
  rawDirection?: RaidDirection,
) {
  const { kind, attack } = rule;
  const tickRate = combat.self.tickRate ?? RAID_HZ;
  const leapTicks = raidLeapTicks(tickRate);
  const terrain = combat.terrain?.();
  const bound = (point: RaidPoint, ticks: number) =>
    terrain
      ? terrain.bound(point)
      : limitRaidPlacement(point, ticks, combat.self.runLimitX, tickRate);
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
  let status: RaidAim['status'] = 'ready';
  const direction = steering
    ? raidDirectionFromYaw(combat.self.yaw)
    : point && (kind === 'direction' || (kind === 'target' && attack.kind === 'projectile'))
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
    !(terrain
      ? distance(point, terrain.bound(point)) <= 1e-9
      : raidCanStandAt(point, combat.self.runLimitX))
  )
    status = 'invalidGround';
  else if (
    kind === 'target' &&
    (target === undefined ||
      (attack.kind === 'projectile' && !direction) ||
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
  // Counts describe immediate hits only. Travel, landings and future pulses resolve on their own ticks.
  const immediate =
    (attack.kind === 'field' && !!attack.hit && !fieldHitDelay(attack, combat.rulesVersion)) ||
    (attack.kind === 'area' &&
      (attack.on === 'cast' || (attack.on === 'dashEnd' && !!combat.self.dash)));
  const enemies =
    immediate && area && point && radius > 0 && status === 'ready'
      ? areaTargets(combat, area, point, radius)
      : undefined;
  const end =
    kind === 'direction' && direction
      ? raidPointAlongDirection(combat.self, direction, range)
      : null;
  const resolved: ResolvedCast | null =
    status === 'ready' && point
      ? {
          skill,
          target,
          direction: direction ?? undefined,
          point: end ?? point,
          radius,
          enemies: enemies ?? [],
        }
      : null;
  if (resolved && kind === 'target' && rule.movement) {
    const move = rule.movement;
    resolved.movement =
      move.kind === 'dash'
        ? { kind: 'dash', ...move.plan(combat, resolved) }
        : {
            kind: 'blink',
            point: bound(move.plan(combat, resolved), 0),
          };
  }
  const movement = resolved?.movement;
  const landing =
    kind === 'leap' && point && status === 'ready' ? bound(point, leapTicks) : undefined;
  const preview: RaidAim = {
    kind: skillAimKind(rule),
    status,
    origin,
    point,
    range,
    radius,
    distance: metres,
    target,
    landing,
    landingImpact:
      landing && (terrain ? landing : raidGroundPointAfter(landing, leapTicks, tickRate)),
    flight: attack.kind === 'projectile' ? attack.flight : undefined,
    dash: isDirectionalDash(rule)
      ? {
          ticks: rule.travelTicks,
          aerialVolley: rule.aerialVolley,
          end: end && planRaidDash(combat.self, end, rule.travelTicks, rule, terrain).end,
        }
      : movement?.kind === 'dash'
        ? {
            ticks: movement.ticks,
            end: planRaidDash(combat.self, movement.point, movement.ticks, {}, terrain).end,
          }
        : undefined,
    blinkEnd: movement?.kind === 'blink' ? movement.point : undefined,
    count: enemies?.length,
    allies:
      point &&
      status === 'ready' &&
      attack.kind === 'field' &&
      attack.pulse?.effect.kind === 'healAllies'
        ? combat.alliesInArea(point, radius)
        : undefined,
  };
  return { preview, resolved };
}
export type SkillInput = RaidPoint | RaidTarget | RaidDirection;
export function castInput(
  rule: SkillInfo,
  runner: RaidPoint,
  input: SkillInput | undefined,
): { point: RaidPoint | null; target?: RaidTarget; direction?: RaidDirection } | null {
  if (usesSteering(rule)) return input === undefined ? { point: null } : null;
  switch (rule.kind) {
    case 'pulse':
      return input === undefined ? { point: null } : null;
    case 'direction': {
      if (!input || typeof input !== 'object' || !('dx' in input)) return null;
      return { point: { x: runner.x + input.dx, z: runner.z + input.dz }, direction: input };
    }
    case 'ward':
      return typeof input === 'number' ? { point: null, target: input } : null;
    case 'target':
      return typeof input === 'number' || input === 'wagon' ? { point: null, target: input } : null;
    case 'leap':
    case 'field':
      return input && typeof input === 'object' && 'x' in input ? { point: input } : null;
  }
}
