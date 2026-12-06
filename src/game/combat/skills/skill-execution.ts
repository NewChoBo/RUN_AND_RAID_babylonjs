import type { HeroCombat } from '../../heroes/hero-definition.ts';
import type { CombatPoint, CombatTarget, Skill } from '../combat-state.ts';
import { planarDistance } from '../../../shared/math.ts';
import type { AreaAttack, SkillAttack } from '../attack-rule.ts';
import { areaTargets, areaRadius } from '../attack-area.ts';
import type { HeroSkill, ResolvedCast } from './skill-rule.ts';
import { isDirectionalDash } from './skill-rule.ts';

// Motion and defense publish impact events for the slot that started them.
export function triggerAttack(
  combat: HeroCombat,
  skill: Skill,
  attack: SkillAttack,
  event: Exclude<AreaAttack['on'], 'cast'>,
  center: CombatPoint,
  target?: CombatTarget,
) {
  if (attack.kind === 'area' && attack.on === event) {
    const hit = event === 'spinPulse' ? { ...attack.hit, recurring: true as const } : attack.hit;
    const spin = event === 'spinPulse' ? combat.self.spin : null;
    const radius = spin?.radius ?? areaRadius(attack.area, combat);
    if (spin) combat.recordAreaImpact(skill, center, radius);
    for (const id of areaTargets(combat, attack.area, center, radius))
      combat.strike(id, hit, skill);
  }
  if (
    attack.kind === 'direct' &&
    attack.on === 'dashEnd' &&
    event === 'dashEnd' &&
    target !== undefined
  ) {
    const point = combat.position(target, center);
    if (point && planarDistance(center, point) <= attack.contactRange)
      combat.deliverAt({
        target,
        hit: attack.hit,
        skill,
        delivery: { kind: 'instant' },
        designated: true,
      });
  }
}
// The registered attack drives both prediction and execution, including for a customized factory skill.
// A successful slot may update its caster or start motion before its immediate impact is queued.
export function applySkill<S>(
  rule: HeroSkill<S>,
  combat: HeroCombat,
  cast: ResolvedCast,
  state: S,
) {
  switch (rule.kind) {
    case 'direction': {
      if (!cast.direction) break;
      const cooldown = rule.apply?.(combat, { ...cast, direction: cast.direction }, state);
      if (isDirectionalDash(rule)) combat.dash(cast.skill, cast.point, rule.travelTicks);
      else combat.fire(cast.skill, cast.direction, rule.attack);
      return cooldown;
    }
    case 'ward':
      if (typeof cast.target === 'number')
        return rule.apply?.(combat, { ...cast, target: cast.target }, state);
      break;
    case 'target': {
      if (cast.target === undefined) break;
      const movement = cast.movement;
      if (movement?.kind === 'dash')
        combat.dash(cast.skill, movement.point, movement.ticks, { target: cast.target });
      if (movement?.kind === 'blink') combat.blink(cast.skill, movement.point, cast.point);
      const cooldown = rule.apply?.(combat, { ...cast, target: cast.target }, state);
      if (rule.allowAlly && !combat.position(cast.target)) {
        combat.self.lastStrike = cast.target;
        return cooldown;
      }
      const attack = rule.attack;
      if (attack.kind === 'homing' || attack.kind === 'lockedProjectile')
        combat.fireAt(cast.skill, cast.target, cast.point, attack);
      else if (attack.kind === 'direct' && attack.on === 'cast') {
        combat.deliverAt({
          target: cast.target,
          hit: attack.hit,
          skill: cast.skill,
          delivery: { kind: 'instant' },
          designated: true,
        });
        if (attack.splash) {
          for (const id of areaTargets(combat, attack.splash.area, cast.point, cast.radius))
            if (id !== cast.target && combat.canTarget(id))
              combat.strike(id, attack.splash.hit, cast.skill);
        }
      }
      return cooldown;
    }
    case 'leap':
      combat.self.leap = {
        skill: cast.skill,
        from: { x: combat.self.x, z: combat.self.z },
        to: { x: cast.point.x, z: cast.point.z },
        elapsed: 0,
        ...(cast.leapRise !== undefined && { rise: cast.leapRise }),
      };
      return rule.apply?.(combat, cast, state);
    case 'field':
    case 'pulse': {
      const cooldown = rule.apply?.(combat, cast, state);
      const attack = rule.attack;
      if (attack.kind === 'field' && attack.pulse)
        combat.placeField(cast.skill, cast.point, cast.radius, attack.pulse);
      if (attack.kind === 'area' && attack.on === 'cast') combat.strikeArea(cast, attack);
      else if (attack.kind === 'field' && attack.hit) {
        const delay = attack.hitDelayTicks;
        if (delay)
          combat.placeField(cast.skill, cast.point, cast.radius, {
            intervalTicks: delay,
            count: 1,
            effect: { kind: 'damageEnemies', hit: attack.hit },
          });
        else for (const id of cast.enemies) combat.strike(id, attack.hit, cast.skill);
      }
      return cooldown;
    }
  }
  throw new Error('Missing resolved skill input: ' + rule.kind);
}
