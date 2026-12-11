/**
 * What an attack is made of, beyond its damage school (physical or magic). An attack without an
 * element is plain. See docs/architecture/COMBAT.md#속성.
 */
export type CombatElement = 'fire' | 'frost' | 'lightning' | 'poison';

/** What a hit of an infused attack leaves on its target. */
export type InfusionHit = {
  /** It burns for `seconds`, one hit a second of the attacker's power times `powerScale`. */
  readonly kind: 'burn';
  readonly seconds: number;
  readonly powerScale: number;
};

/**
 * An element laid over a combatant's attacks, from a power, an item or an augment: fire arrows
 * make every arrow fire. The attacks keep their shape and damage; their hits take the element
 * and leave what it leaves.
 */
export interface Infusion {
  /** Its source, such as `longshot:fire-arrows`. A target keeps one effect per source. */
  readonly id: string;
  readonly element: CombatElement;
  /** Which attacks it covers. */
  readonly attacks: 'all' | 'basic' | 'skills';
  readonly onHit?: InfusionHit;
}

/**
 * The infusion over one attack, `skill` being a skill slot or `basic` (or undefined) for a basic
 * attack. When several cover it, the last one wins.
 */
export function infusionFor(
  infusions: readonly Infusion[],
  skill: number | 'basic' | undefined,
): Infusion | undefined {
  const basic = skill === undefined || skill === 'basic';
  for (let index = infusions.length - 1; index >= 0; index--) {
    const infusion = infusions[index]!;
    if (infusion.attacks === 'all' || (infusion.attacks === 'basic') === basic) return infusion;
  }
  return undefined;
}
