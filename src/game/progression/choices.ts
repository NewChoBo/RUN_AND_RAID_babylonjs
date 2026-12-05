import type { SeededRandom } from '../session/random.ts';

/** Something a level-up can offer: how often it comes up and how far it can be taken. */
export interface ChoiceOption<Id extends string = string> {
  readonly id: Id;
  /** Relative chance to be drawn. */
  readonly weight: number;
  readonly maxLevel: number;
}

/**
 * Up to `count` different options to offer, drawn by weight. Options already at their highest
 * level are left out. The genre's reference draws this way (docs/architecture/modes/survivors.md).
 */
export function drawChoices<Id extends string>(
  options: readonly ChoiceOption<Id>[],
  levels: Readonly<Partial<Record<Id, number>>>,
  count: number,
  random: SeededRandom,
): Id[] {
  const open = options.filter((option) => (levels[option.id] ?? 0) < option.maxLevel);
  const drawn: Id[] = [];
  while (drawn.length < count && open.length) {
    const total = open.reduce((sum, option) => sum + option.weight, 0);
    let roll = random.next() * total;
    let index = 0;
    while (index < open.length - 1 && roll >= open[index]!.weight) roll -= open[index++]!.weight;
    drawn.push(open[index]!.id);
    open.splice(index, 1);
  }
  return drawn;
}
