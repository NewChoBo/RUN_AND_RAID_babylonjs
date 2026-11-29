import { unitDirection, type RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
import { attackArea } from './attack-rule.ts';
import { measureSkill } from './skill-range.ts';
import { areaTargets } from './attack-area.ts';
import { distance, RAID_LEAP_TICKS } from '../raid-rules.ts';
import {
  limitRaidDash,
  limitRaidPlacement,
  raidGroundPointAfter,
} from '../movement/runner-motion.ts';
import type { RaidAim, RaidPoint, RaidTarget, Skill } from '../raid-view.ts';
import type { CombatRead } from '../heroes/hero-definition.ts';
import type { ResolvedCast, SkillInfo } from './skill-rule.ts';
import { usesSteering } from './skill-rule.ts';
import { raidSteeringYaw } from '../movement/raid-facing.ts';

export interface TargetRead extends CombatRead {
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
  const steering = usesSteering(rule, combat.rulesVersion);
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
  const yaw = steering ? raidSteeringYaw(combat.self) : undefined;
  const direction =
    yaw !== undefined
      ? { dx: Math.sin(yaw), dz: Math.cos(yaw) }
      : kind === 'direction' && point
        ? unitDirection(
            rawDirection?.dx ?? point.x - combat.self.x,
            rawDirection?.dz ?? point.z - combat.self.z,
          )
        : null;
  if (!available) status = 'unavailable';
  else if (kind === 'direction') {
    if (!direction) status = 'needDirection';
  } else if (metres !== null && metres > range + 1e-9) status = 'outOfRange';
  else if ((kind === 'field' || kind === 'leap') && (metres === null || !Number.isFinite(metres)))
    status = 'invalidGround';
  else if (
    kind === 'target' &&
    (target === undefined ||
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
    (attack.kind === 'field' && !!attack.hit) ||
    (attack.kind === 'area' &&
      (attack.on === 'cast' || (attack.on === 'dashEnd' && !!combat.self.dash)));
  const enemies =
    immediate && area && point && radius > 0 && status === 'ready'
      ? areaTargets(combat, area, point, radius)
      : undefined;
  const end = direction && {
    x: combat.self.x + direction.dx * range,
    z: combat.self.z + direction.dz * range,
  };
  const roadTicks =
    'travelTicks' in rule && (!rule.aerialVolley || combat.self.retreat) ? rule.travelTicks : 0;
  const preview: RaidAim = {
    kind: steering ? 'pulse' : kind,
    status,
    origin,
    point,
    range,
    radius,
    distance: metres,
    target,
    landing:
      kind === 'leap' && point && status === 'ready'
        ? limitRaidPlacement(point, RAID_LEAP_TICKS)
        : undefined,
    flight: attack.kind === 'projectile' ? attack.flight : undefined,
    dash:
      'travelTicks' in rule
        ? {
            ticks: rule.travelTicks,
            aerialVolley: rule.aerialVolley,
            end: end && raidGroundPointAfter(limitRaidDash(combat.self, end, roadTicks), roadTicks),
          }
        : undefined,
    count: enemies?.length,
    allies:
      point &&
      status === 'ready' &&
      attack.kind === 'field' &&
      attack.pulse?.effect.kind === 'healAllies'
        ? combat.alliesInArea(point, radius)
        : undefined,
  };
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
  return { preview, resolved };
}
export type SkillInput = RaidPoint | RaidTarget | RaidDirection;
export function castInput(
  rule: SkillInfo,
  runner: RaidPoint,
  input: SkillInput | undefined,
  rulesVersion: number,
): { point: RaidPoint | null; target?: RaidTarget; direction?: RaidDirection } | null {
  if (usesSteering(rule, rulesVersion)) return input === undefined ? { point: null } : null;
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
