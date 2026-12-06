import type { AttackArea } from '../combat/attack-area.ts';
import type { CombatLoadout } from '../combat/combat-loadout.ts';
import type { Skill } from '../combat/combat-state.ts';
import type { CombatSkillDefinition } from '../combat/skills/skill-rule.ts';
import type { AreaAttack } from '../combat/attack-rule.ts';
import { spin } from '../combat/skills/skill-effects.ts';
import type { Infusion } from '../combat/element.ts';

/**
 * What a power does, for its card: the skill it changes and how. The text is made from these,
 * so a power needs no words of its own.
 */
export type PowerChange =
  /** Its shots go through everything they meet. */
  | { readonly kind: 'pierce' }
  /** It fires this many more shots, fanned out. */
  | { readonly kind: 'multishot'; readonly value: number }
  /** Its area is this much wider, in percent. */
  | { readonly kind: 'wider'; readonly value: number }
  /** It lasts this much longer, in percent. */
  | { readonly kind: 'longer'; readonly value: number }
  /** It acts this much more often, in percent. */
  | { readonly kind: 'faster'; readonly value: number }
  /** What it places has this much more health, in percent. */
  | { readonly kind: 'sturdier'; readonly value: number }
  /** It hits this many more times. */
  | { readonly kind: 'morePulses'; readonly value: number }
  /** It hits this much harder, in percent. */
  | { readonly kind: 'harder'; readonly value: number }
  /** What it hits burns for this many seconds. */
  | { readonly kind: 'ignite'; readonly value: number };

/**
 * A power: a change to one skill of one hero that a mode can grant during a match, such as the
 * survivors run's level-up picks. It either rewrites the skill's rule, or the hero's own rules
 * read its level (`powerLevel`) where the rule cannot say it, such as how long a turret stands.
 */
export interface HeroPower {
  /** Unique among all heroes, such as `longshot:q-pierce`. */
  readonly id: string;
  /** The skill it changes, or `all` for every attack of the hero, basic attacks included. */
  readonly slot: Skill | 'all';
  readonly maxLevel: number;
  /** What one level does, for its card. */
  readonly change: PowerChange;
  /** The skill's rule at `level`, from 1. Absent when the hero's own rules read the level. */
  readonly skill?: (rule: CombatSkillDefinition, level: number) => CombatSkillDefinition;
  /** The element it lays over the attacks at `level`, such as fire arrows. */
  readonly infusion?: (level: number) => Infusion;
}

/** The level of power `id` in a loadout. Zero without it. */
export function powerLevel(loadout: Pick<CombatLoadout, 'powers'>, id: string) {
  return loadout.powers?.[id] ?? 0;
}

// By loadout, then by the skill's own rule (one per hero and slot), then by slot.
const cache = new WeakMap<
  object,
  WeakMap<CombatSkillDefinition, Map<Skill, CombatSkillDefinition>>
>();

/**
 * The rule of `slot` with every power in the loadout applied. A loadout without powers gives the
 * rule itself. The result is kept for the loadout and the rule: a new loadout makes a new rule,
 * and two heroes that share a loadout object still get their own.
 */
export function poweredSkill(
  rule: CombatSkillDefinition,
  slot: Skill,
  powers: readonly HeroPower[] | undefined,
  loadout: Pick<CombatLoadout, 'powers'>,
) {
  if (!loadout.powers || !powers?.length) return rule;
  let byLoadout = cache.get(loadout);
  if (!byLoadout) cache.set(loadout, (byLoadout = new WeakMap()));
  let byRule = byLoadout.get(rule);
  if (!byRule) byLoadout.set(rule, (byRule = new Map()));
  const held = byRule.get(slot);
  if (held) return held;
  let next = rule;
  for (const power of powers) {
    const level = powerLevel(loadout, power.id);
    if (power.slot === slot && level && power.skill) next = power.skill(next, level);
  }
  byRule.set(slot, next);
  return next;
}

// The rewrites below copy what they change and keep the rest of the rule as it is.

type Attack = CombatSkillDefinition['attack'];
const withAttack = (rule: CombatSkillDefinition, attack: Attack) =>
  ({ ...rule, attack }) as CombatSkillDefinition;
const scaleRadius = <A extends AttackArea>(area: A, scale: number): A => {
  const radius = area.radius;
  return {
    ...area,
    radius: typeof radius === 'number' ? radius * scale : (read) => radius(read) * scale,
  };
};

/** Shots that go through everything they meet. */
export function piercing(rule: CombatSkillDefinition) {
  const attack = rule.attack;
  if (attack.kind !== 'projectile') return rule;
  return withAttack(rule, { ...attack, flight: { ...attack.flight, pierces: true } });
}

/** `extra` more shots, spread evenly across a fan as wide as `spread` radians per shot. */
export function moreShots(rule: CombatSkillDefinition, extra: number, spread = 0.2) {
  const attack = rule.attack;
  if (attack.kind !== 'projectile') return rule;
  const count = attack.flight.angles.length + extra;
  const angles = Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * spread);
  return withAttack(rule, { ...attack, flight: { ...attack.flight, angles } });
}

/** An area, splash or field this many times as wide. */
export function wider(rule: CombatSkillDefinition, scale: number) {
  const attack = rule.attack as Attack & {
    area?: AttackArea;
    splash?: { area: AttackArea };
    splashRadius?: number;
  };
  const next: Record<string, unknown> = { ...attack };
  if (attack.area) next.area = scaleRadius(attack.area, scale);
  if (attack.splash)
    next.splash = { ...attack.splash, area: scaleRadius(attack.splash.area, scale) };
  if (attack.splashRadius) next.splashRadius = attack.splashRadius * scale;
  return withAttack(rule, next as unknown as Attack);
}

/** A spin that turns for `ticks` (at 30 Hz) instead, with its area as the rule has it now. */
export function spinFor(
  rule: CombatSkillDefinition,
  ticks: number,
  options?: Parameters<typeof spin>[2],
) {
  if (rule.attack.kind !== 'area' || rule.attack.on !== 'spinPulse') return rule;
  return {
    ...rule,
    ...spin(Math.round(ticks), rule.attack as AreaAttack<'spinPulse'>, options),
  } as CombatSkillDefinition;
}

/** A field that pulses `extra` more times. */
export function morePulses(rule: CombatSkillDefinition, extra: number) {
  const attack = rule.attack;
  if (attack.kind !== 'field' || !attack.pulse) return rule;
  return withAttack(rule, {
    ...attack,
    pulse: { ...attack.pulse, count: attack.pulse.count + extra },
  });
}

/** Every hit of the skill this many times as strong. */
export function harder(rule: CombatSkillDefinition, scale: number) {
  const attack = rule.attack as Attack & { hit?: { powerScale: number } };
  if (!attack.hit) return rule;
  return withAttack(rule, {
    ...attack,
    hit: { ...attack.hit, powerScale: attack.hit.powerScale * scale },
  } as Attack);
}

/**
 * Powers made from the shape of a hero's skills, for a hero without powers of its own: more
 * shots for a fan of shots, a wider area for an area, more pulses for a pulsing field.
 */
export function shapedPowers(hero: string, skills: readonly CombatSkillDefinition[]): HeroPower[] {
  const powers: HeroPower[] = [];
  const keys = ['q', 'w', 'e', 'r'] as const;
  for (const [index, rule] of skills.entries()) {
    const slot = index as Skill;
    const attack = rule.attack as Attack & { area?: AttackArea; pulse?: unknown };
    const id = `${hero}:${keys[index]}`;
    if (attack.kind === 'projectile') {
      powers.push({
        id: id + '-shots',
        slot,
        maxLevel: 2,
        change: { kind: 'multishot', value: 2 },
        skill: (next, level) => moreShots(next, 2 * level),
      });
      if (!attack.flight.pierces)
        powers.push({
          id: id + '-pierce',
          slot,
          maxLevel: 1,
          change: { kind: 'pierce' },
          skill: piercing,
        });
    } else if (attack.kind === 'field' && attack.pulse)
      powers.push({
        id: id + '-pulses',
        slot,
        maxLevel: 2,
        change: { kind: 'morePulses', value: 2 },
        skill: (next, level) => morePulses(next, 2 * level),
      });
    else if (attack.area)
      powers.push({
        id: id + '-wide',
        slot,
        maxLevel: 2,
        change: { kind: 'wider', value: 35 },
        skill: (next, level) => wider(next, 1 + 0.35 * level),
      });
  }
  // Every hero with a striking ultimate can at least make it hit harder.
  const ultimate = skills[3]?.attack as (Attack & { hit?: unknown }) | undefined;
  if (ultimate?.hit)
    powers.push({
      id: `${hero}:r-harder`,
      slot: 3,
      maxLevel: 2,
      change: { kind: 'harder', value: 40 },
      skill: (next, level) => harder(next, 1 + 0.4 * level),
    });
  return powers;
}
