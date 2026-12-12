import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';

// One in six is large, two are middling and three are small.
const sizes = [1, 0.62, 0.62, 0.36, 0.36, 0.36] as const;
const smallest = 0.36;

/**
 * One of `count` things thrown around a point, never evenly: its direction is off the even
 * spacing by up to 40%, it is one of three sizes, and it starts late and lasts for its own share
 * of the life. Everything comes from the seed. `spare` gives further values for the same thing.
 */
export function scattered(seed: number, index: number, count: number) {
  const key = index * 8;
  const size = sizes[Math.floor(sizes.length * hash01(seed, key + 3))]!;
  return {
    /** Direction around the point, in radians. */
    angle:
      2 * Math.PI * hash01(seed, 0) +
      (2 * Math.PI * (index + 0.8 * (hash01(seed, key + 5) - 0.5))) / count,
    /** 1, 0.62 or 0.36. */
    size,
    /** 0 for the largest size, 1 for the smallest. */
    smallness: (1 - size) / (1 - smallest),
    /** How long it waits before it appears, as a share of the full life. */
    delay: 0.3 * hash01(seed, key + 1),
    /** When it is gone, as a share of the full life. */
    end: 0.55 + 0.45 * hash01(seed, key + 2),
    spare: (which: 0 | 1 | 2) => hash01(seed, key + [4, 6, 7][which]!),
  };
}
