import type { SeededRandom } from '../session/random.ts';

/**
 * How a stretch of a wave keeps the field filled. Every `intervalSeconds` it counts the living:
 * below `minimum` it fills up to it at once; otherwise it adds one of each kind, never past
 * `maximum`. Killing fast brings more. (docs/architecture/modes/survivors.md)
 */
export interface WaveRule<Kind extends string = string> {
  readonly monsters: readonly Kind[];
  readonly minimum: number;
  readonly maximum: number;
  readonly intervalSeconds: number;
}

/** The kinds to bring in on `tick`, `elapsed` ticks into the rule. Empty between intervals. */
export function waveSpawns<Kind extends string>(
  rule: WaveRule<Kind>,
  elapsed: number,
  tickRate: number,
  alive: number,
  random: SeededRandom,
): Kind[] {
  if (!rule.monsters.length) return [];
  const interval = Math.max(1, Math.round(rule.intervalSeconds * tickRate));
  if (elapsed % interval !== 0) return [];
  const room = Math.max(0, rule.maximum - alive);
  const wanted = alive < rule.minimum ? rule.minimum - alive : rule.monsters.length;
  const count = Math.min(room, wanted);
  return Array.from({ length: count }, (_, index) =>
    alive < rule.minimum
      ? random.pick(rule.monsters)
      : rule.monsters[index % rule.monsters.length]!,
  );
}
