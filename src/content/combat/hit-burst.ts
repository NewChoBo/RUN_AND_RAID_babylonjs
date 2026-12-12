import type { HitBurstStyle, HitKind, HitSprayStyle } from './hero-fx/types.ts';

/** Streaks of light: the sparks most hits throw. */
const sparks = {
  form: 'streak',
  bend: 0.3,
  breakChance: 0.38,
  opacity: 1,
} as const satisfies Partial<HitSprayStyle>;

/**
 * How each kind of hit bursts where it lands (docs/architecture/FX.md, 피격 폭발). A core at the
 * contact, the mark of its kind and pieces thrown mostly away from whoever struck: a cut or a shot
 * leans hardest that way, light that blooms at the contact hardly at all. Sizes are those of a
 * skill's hit; a basic attack is smaller, an ultimate bigger (`hitBurstWeights`).
 */
export const hitBursts: Readonly<Record<HitKind, HitBurstStyle>> = {
  // A swung weapon: a crisp line cut across the body along the swing, and a few sparks.
  slash: {
    color: '#e6edff',
    core: {
      color: '#ffffff',
      pattern: 'halo',
      opacity: 0.9,
      width: [0.6, 0.95],
      stretch: 0.55,
      ticks: 3,
    },
    mark: { kind: 'cut', length: 1.4, width: 0.12, ticks: 6, opacity: 1 },
    spray: {
      ...sparks,
      count: 5,
      lifeTicks: 6,
      spread: 0.5,
      strays: 0.2,
      length: [0.4, 0.85],
      width: 0.05,
      start: 0.08,
      reach: 0.8,
      fall: 0.2,
      bend: 0.35,
    },
  },
  // A heavy blow: a short broad flash, a flat puff of dust that spreads level below it and
  // chunks knocked off that fall.
  blunt: {
    color: '#e8c48c',
    core: {
      color: '#fff1d0',
      pattern: 'halo',
      roughness: 0.35,
      opacity: 1,
      width: [1.2, 1.7],
      stretch: 0.6,
      ticks: 3,
    },
    mark: {
      kind: 'puff',
      color: '#d9c29c',
      pattern: 'mist',
      opacity: 0.6,
      width: [0.9, 2],
      stretch: 0.35,
      ticks: 9,
    },
    spray: {
      form: 'chunk',
      count: 6,
      lifeTicks: 9,
      spread: 0.75,
      strays: 0.2,
      length: [0.2, 0.36],
      width: 0.12,
      start: 0.15,
      reach: 0.75,
      fall: 0.95,
      bend: 0,
      breakChance: 0,
      opacity: 1,
    },
  },
  // A small puncture and narrow sparks that carry on the way the arrow flew.
  arrow: {
    color: '#f2dfa8',
    core: {
      color: '#fff6dc',
      pattern: 'halo',
      opacity: 1,
      width: [0.7, 1],
      stretch: 0.4,
      ticks: 3,
    },
    spray: {
      ...sparks,
      count: 5,
      lifeTicks: 5,
      spread: 0.38,
      strays: 0.15,
      length: [0.55, 1.1],
      width: 0.06,
      start: 0.08,
      reach: 0.95,
      fall: 0.05,
      bend: 0.15,
    },
  },
  // Like an arrow, hotter: a smaller, harder flash and shorter sparks, scattered a little wider.
  bullet: {
    color: '#ffc990',
    core: {
      color: '#fff0c8',
      pattern: 'halo',
      opacity: 1,
      width: [0.65, 0.9],
      stretch: 0.45,
      ticks: 2,
    },
    spray: {
      ...sparks,
      count: 6,
      lifeTicks: 5,
      spread: 0.5,
      strays: 0.2,
      length: [0.3, 0.7],
      width: 0.055,
      start: 0.06,
      reach: 0.85,
      fall: 0.25,
      bend: 0.2,
    },
  },
  // A hit of no weapon of its own: a flash and sparks.
  physical: {
    color: '#ffdeb0',
    core: {
      color: '#fff4e0',
      pattern: 'halo',
      roughness: 0.25,
      opacity: 1,
      width: [0.8, 1.2],
      stretch: 0.6,
      ticks: 3,
    },
    spray: {
      ...sparks,
      count: 5,
      lifeTicks: 6,
      spread: 0.7,
      strays: 0.2,
      length: [0.35, 0.75],
      width: 0.05,
      start: 0.08,
      reach: 0.7,
      fall: 0.3,
    },
  },
  // Light that blooms at the contact, leaning a little along the hit, with motes drifting out of it.
  magic: {
    color: '#cd9aff',
    core: {
      color: '#ecd9ff',
      pattern: 'halo',
      opacity: 1,
      width: [0.9, 1.35],
      stretch: 0.75,
      ticks: 4,
    },
    spray: {
      ...sparks,
      form: 'ember',
      count: 7,
      lifeTicks: 8,
      spread: 1.3,
      strays: 0.2,
      length: [0.3, 0.7],
      width: 0.08,
      start: 0.12,
      reach: 0.7,
      fall: -0.1,
      bend: 0.5,
    },
  },
  // A tongue of flame that leans a little the way the hit went, and embers that rise from it.
  fire: {
    color: '#ffa048',
    core: {
      color: '#ffd08a',
      pattern: 'halo',
      opacity: 0.9,
      width: [0.7, 1.05],
      stretch: 0.85,
      ticks: 3,
    },
    mark: { kind: 'tongue', width: 0.75, height: 1.2, ticks: 8, opacity: 1, lean: 0.25 },
    spray: {
      ...sparks,
      form: 'ember',
      count: 6,
      lifeTicks: 9,
      spread: 1.2,
      strays: 0.2,
      length: [0.18, 0.4],
      width: 0.08,
      start: 0.2,
      reach: 0.7,
      fall: -0.45,
      bend: 0.6,
    },
  },
  // Angular shards thrown on the way the hit went, out past the flash, slowing and dropping.
  ice: {
    color: '#c4f3ff',
    core: {
      color: '#f0fdff',
      pattern: 'halo',
      opacity: 1,
      width: [0.75, 1.05],
      stretch: 0.6,
      ticks: 3,
    },
    spray: {
      form: 'shard',
      count: 6,
      lifeTicks: 9,
      spread: 0.8,
      strays: 0.2,
      length: [0.4, 0.75],
      width: 0.16,
      start: 0.2,
      reach: 1.05,
      fall: 0.45,
      bend: 0,
      breakChance: 0,
      opacity: 1,
    },
  },
  // Arcs that fork out of the contact and flicker: redrawn every other tick.
  lightning: {
    color: '#b4c8ff',
    core: {
      color: '#e8efff',
      pattern: 'halo',
      opacity: 0.85,
      width: [0.75, 1.1],
      stretch: 1,
      ticks: 4,
    },
    spray: {
      form: 'arc',
      count: 4,
      lifeTicks: 6,
      spread: 1.4,
      strays: 0.15,
      length: [0.7, 1.3],
      width: 0.06,
      start: 0.05,
      reach: 0.25,
      fall: 0,
      bend: 0.22,
      breakChance: 0,
      opacity: 1,
    },
  },
  // Drops that splash forward, hang for a moment and fall.
  poison: {
    color: '#aad942',
    core: {
      color: '#e4ffa8',
      pattern: 'halo',
      opacity: 0.85,
      width: [0.6, 0.95],
      stretch: 0.7,
      ticks: 3,
    },
    spray: {
      form: 'drop',
      count: 7,
      lifeTicks: 10,
      spread: 0.7,
      strays: 0.2,
      length: [0.2, 0.36],
      width: 0.15,
      start: 0.1,
      reach: 0.7,
      fall: 1.1,
      bend: 0,
      breakChance: 0,
      opacity: 1,
    },
  },
};

/**
 * How much bigger or smaller a burst is, by what landed it and how hard: a basic attack is
 * lighter than a skill and an ultimate heavier; a heavy hit is bigger and one that repeats small.
 */
export const hitBurstWeights = {
  attack: { basic: 0.9, skill: 1, ultimate: 1.25 },
  impact: { light: 0.9, heavy: 1.15, repeated: 0.55 },
} as const;
