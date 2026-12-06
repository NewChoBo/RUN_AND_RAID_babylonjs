/**
 * Picks which of a sound's takes plays: one at random, never the take that just played while
 * another exists, so a repeated swing or shot does not sound the same twice in a row. The host
 * supplies `random` (values in [0, 1)); sound need not follow the match's seed.
 */
export function createVariantPicker(random: () => number) {
  const last = new Map<string, number>();
  return function pick<Take>(sound: string, takes: readonly Take[]): Take | undefined {
    if (!takes.length) return undefined;
    const previous = last.get(sound);
    const count = previous === undefined || takes.length === 1 ? takes.length : takes.length - 1;
    let index = Math.min(count - 1, Math.floor(random() * count));
    if (previous !== undefined && takes.length > 1 && index >= previous) index++;
    last.set(sound, index);
    return takes[index];
  };
}
