import type { MonsterAct } from '#game/monsters/monster-kinds.ts';

/** How one act's warning and blow look. Colours are sRGB hex. */
export interface MonsterWarningLook {
  /** The mark on the ground and the body of the blow. */
  readonly color: string;
  /** The brightest part of the blow. */
  readonly core: string;
}

/** The warning and the blow of each act (docs/architecture/FX.md: warn, peak, fade, trace). */
export const monsterWarningLooks = {
  charge: { color: '#ff5a3c', core: '#fff0dc' },
  explode: { color: '#ff7a2e', core: '#fff3c4' },
  lob: { color: '#ffd24a', core: '#fffbe0' },
  mend: { color: '#6dff9c', core: '#e6fff0' },
} as const satisfies Record<MonsterAct['kind'], MonsterWarningLook>;

/** Numbers every warning shares. Lengths are metres, times seconds. */
export const monsterWarningStyle = {
  /** Height of a mark above the ground, so it never sinks into it. */
  lift: 0.06,
  /** A mark's outline: its width, and its opacity as the warning starts and as the act lands. */
  rim: { width: 0.08, from: 0.55, to: 0.95 },
  /** The inside of a mark, filling toward the moment the act lands. */
  fill: { from: 0.16, to: 0.42 },
  /** A blow spreads to its full size in this long, then holds and fades over `life`. */
  blow: { spread: 0.1, life: 0.5 },
  /** The dark trace a burst leaves on the ground, fading over `life`. */
  scorch: { color: '#2a1a10', opacity: 0.4, life: 0.6 },
  /** A body about to burst blinks between its tint and this, faster as the fuse runs out. */
  fuse: { tint: '#ffffff', blinksPerSecond: { from: 3, to: 11 } },
  /**
   * A lobbed shell: its size, how high its arc rises (low enough to stay in a quarter view), the
   * height it leaves from, and the shadow that runs under it along the ground.
   */
  shell: {
    size: 0.65,
    apex: 3,
    launchHeight: 1.6,
    color: '#e8ff7a',
    shadow: { color: '#152016', opacity: 0.5, radius: 0.4 },
  },
  /** How far above a body's head the light of a fuse or a mending hangs. */
  overhead: 0.35,
  /** Arrow heads along a charge lane, as shares of its length. */
  chevrons: [0.3, 0.55, 0.8],
} as const;
