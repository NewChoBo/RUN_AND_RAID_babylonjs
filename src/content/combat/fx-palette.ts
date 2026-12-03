import type { Vec3 } from '#engine-interface/vec3.ts';
import type { LightStyle } from '#engine-interface/fx.ts';
import type { SkillId } from '#game/combat/skill-rule.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroKit } from '#game/heroes/hero-id.ts';

export interface GroundPulseStyle extends LightStyle {
  readonly impactColor?: string;
  readonly castSeconds?: number;
  readonly startWidth: number;
  readonly expandTicks: number;
  readonly reducedMotionOpacity: number;
  readonly rings?: readonly {
    readonly radiusScale: number;
    readonly height: number;
    readonly rise: number;
    readonly opacity: number;
  }[];
  readonly column?: LightStyle & {
    readonly ticks: number;
    readonly width: number;
    readonly height: number;
  };
  readonly particles: LightStyle & {
    readonly count: number;
    readonly lifeTicks: number;
    readonly width: number;
    readonly endWidth: number;
    readonly baseHeight: number;
    readonly lift: number;
    readonly rising?: true;
    /** Starting and ending distance as fractions of the effect radius. */
    readonly distance: readonly [number, number];
    readonly variation: number;
  };
}

export const groundPulseStyles: Partial<Record<SkillId, GroundPulseStyle>> = {
  'freesia:q': {
    color: '#f28eac',
    impactColor: '#ffdbc9',
    pattern: 'halo',
    castSeconds: 0.94,
    startWidth: 0.54,
    expandTicks: 8,
    opacity: 0.57,
    reducedMotionOpacity: 0.72,
    rings: [
      { radiusScale: 1, height: 0.09, rise: 0, opacity: 0.83 },
      { radiusScale: 0.81, height: 0.13, rise: 0.32, opacity: 0.63 },
      { radiusScale: 0.58, height: 0.2, rise: 0.8, opacity: 0.58 },
    ],
    particles: {
      color: '#ffc8cc',
      pattern: 'glint',
      opacity: 0.88,
      count: 10,
      lifeTicks: 25,
      width: 0.48,
      endWidth: 0.65,
      baseHeight: 0.14,
      lift: 1.35,
      rising: true,
      distance: [0.18, 0.84],
      variation: 0.35,
    },
  },
  'alice:q': {
    color: '#fff0c4',
    impactColor: '#fff4d5',
    pattern: 'halo',
    startWidth: 0.42,
    expandTicks: 5,
    opacity: 0.66,
    reducedMotionOpacity: 0.7,
    particles: {
      color: '#fff4d5',
      pattern: 'glint',
      opacity: 0.76,
      count: 6,
      lifeTicks: 10,
      width: 0.38,
      endWidth: 0.5,
      baseHeight: 0.16,
      lift: 0.5,
      distance: [0.24, 0.83],
      variation: 0.25,
    },
  },
  'flare:w': {
    color: '#ffb45e',
    pattern: 'status-spread',
    startWidth: 0.76,
    expandTicks: 6,
    opacity: 0.56,
    reducedMotionOpacity: 0.5,
    particles: {
      count: 6,
      lifeTicks: 13,
      color: '#ffc876',
      pattern: 'glint',
      opacity: 0.72,
      roughness: 0.5,
      width: 0.4,
      endWidth: 0.45,
      baseHeight: 0.14,
      lift: 0.74,
      distance: [0.22, 0.82],
      variation: 0.28,
    },
  },
  'hammer:q': {
    color: '#a6d4ed',
    impactColor: '#d7edff',
    pattern: 'status-spread',
    roughness: 0.75,
    startWidth: 0.48,
    expandTicks: 5,
    opacity: 0.49,
    reducedMotionOpacity: 0.5,
    particles: {
      count: 5,
      lifeTicks: 8,
      color: '#cfe9f8',
      pattern: 'glint',
      opacity: 0.65,
      roughness: 0.75,
      width: 0.3,
      endWidth: 0.5,
      baseHeight: 0.09,
      lift: 0.28,
      distance: [0.24, 0.93],
      variation: 0.34,
    },
  },
  'froze:r': {
    color: '#a9ebff',
    impactColor: '#d2f3ff',
    pattern: 'status-spread',
    roughness: 0.5,
    startWidth: 0.78,
    expandTicks: 5,
    opacity: 0.78,
    reducedMotionOpacity: 0.6,
    particles: {
      color: '#d8f8ff',
      pattern: 'glint',
      roughness: 0.25,
      opacity: 0.8,
      count: 10,
      lifeTicks: 18,
      width: 0.48,
      endWidth: 0.64,
      baseHeight: 0.28,
      lift: 0.9,
      distance: [0.38, 0.94],
      variation: 0.35,
    },
  },
  'theresa:r': {
    color: '#fff1bb',
    impactColor: '#ffe6a0',
    pattern: 'halo',
    startWidth: 0.45,
    expandTicks: 7,
    opacity: 0.62,
    reducedMotionOpacity: 0.72,
    column: {
      color: '#ffefc2',
      pattern: 'glint',
      opacity: 0.93,
      ticks: 10,
      width: 2.4,
      height: 6.2,
    },
    particles: {
      color: '#ffefa8',
      pattern: 'glint',
      opacity: 0.67,
      count: 5,
      lifeTicks: 17,
      width: 0.5,
      endWidth: 0.66,
      baseHeight: 0.32,
      lift: 1.7,
      rising: true,
      distance: [0.12, 0.4],
      variation: 0.3,
    },
  },
};

export const alliedHealPulseStyles: Partial<
  Record<SkillId, GroundPulseStyle & { radius: number; durationTicks: number }>
> = {
  'alice:w': {
    color: '#cbdfff',
    pattern: 'halo',
    startWidth: 0.66,
    expandTicks: 12,
    opacity: 0.92,
    reducedMotionOpacity: 0.66,
    radius: 1.65,
    durationTicks: 27,
    particles: {
      count: 7,
      lifeTicks: 26,
      color: '#f2f7ff',
      pattern: 'glint',
      opacity: 0.92,
      width: 0.3,
      endWidth: 0.85,
      baseHeight: 0.43,
      lift: 1.7,
      distance: [0.3, 0.85],
      variation: 0.35,
    },
  },
};

export interface OrbFlightStyle {
  name: string;
  size: Vec3;
  rim: string;
  center: string;
  height: number;
  ripplePerTick: number;
  halo: LightStyle & { width: number; widthRipple: number };
  wake?: LightStyle & {
    width: number;
    widthRipple: number;
    length: number;
    bend: number;
    rise: number;
    fadeInDistance: number;
  };
}

export type OrbFlightForm = 'orb' | 'fireball';
export const orbFlightStyles: Record<OrbFlightForm, OrbFlightStyle> = {
  orb: {
    name: 'Abyss dark orb',
    size: { x: 0.72, y: 0.72, z: 0.72 },
    rim: '#9e57cc',
    center: '#160c22',
    height: 1,
    ripplePerTick: 0.28,
    halo: { color: '#9a43bb', pattern: 'halo', width: 1.48, widthRipple: 0.09, opacity: 0.48 },
  },
  fireball: {
    name: 'Flare fireball',
    size: { x: 0.65, y: 0.65, z: 0.85 },
    rim: '#ff6622',
    center: '#ffe99e',
    height: 1,
    ripplePerTick: 0.28,
    halo: { color: '#ff751f', pattern: 'halo', width: 1.7, widthRipple: 0.09, opacity: 0.82 },
    wake: {
      color: '#ff902f',
      pattern: 'haze',
      width: 1.04,
      widthRipple: 0.1,
      length: 0.78,
      opacity: 0.58,
      bend: 0.07,
      rise: 0.16,
      fadeInDistance: 0.45,
    },
  },
};

export interface BurstLightStyle extends LightStyle {
  readonly ticks: number;
  readonly width: readonly [number, number];
  readonly rotation?: number;
}

export const contactLightStyles: Partial<
  Record<SkillId, BurstLightStyle & { contactOnly?: true }>
> = {
  'abyss:q': {
    color: '#e854bd',
    pattern: 'status-spread',
    roughness: 0.5,
    opacity: 0.9,
    ticks: 8,
    width: [1.1, 2.2],
  },
  'swift:r': {
    color: '#edfaff',
    pattern: 'glint',
    opacity: 0.98,
    ticks: 5,
    width: [2.6, 1.5],
    rotation: Math.PI / 4,
  },
  'freesia:w': {
    contactOnly: true,
    color: '#ffc5e6',
    pattern: 'glint',
    opacity: 0.94,
    ticks: 7,
    width: [0.9, 0.52],
  },
};

export const releaseLightStyles: Partial<Record<SkillId, BurstLightStyle>> = {
  'longshot:r': {
    color: '#d9f3ff',
    pattern: 'haze',
    roughness: 0.25,
    opacity: 0.94,
    ticks: 5,
    width: [3.1, 4.2],
    rotation: Math.PI / 2,
  },
  'vallet:w': {
    color: '#ffdb79',
    pattern: 'glint',
    roughness: 0.5,
    opacity: 0.92,
    ticks: 4,
    width: [1.4, 0.8],
    rotation: -0.25,
  },
};

type ChargeWindStyle = {
  color: string;
  coreColor: string;
  coreHeight: number;
  coreOffset: number;
  coreWidth: readonly [number, number];
  gatherRadius: readonly [number, number];
  releaseRadius: readonly [number, number];
  releaseSeconds: number;
  turns: number;
  arcs: readonly { radius: number; height: number; phase: number }[];
};

export const chargeWindStyles: Partial<Record<SkillId, ChargeWindStyle>> = {
  'longshot:r': {
    color: '#e2f8ff',
    coreColor: '#f1ffc1',
    coreHeight: 1.05,
    coreOffset: 0.48,
    coreWidth: [0.32, 1.35],
    gatherRadius: [2.4, 0.66],
    releaseRadius: [0.9, 4.2],
    releaseSeconds: 0.42,
    turns: 0.8,
    arcs: [
      { radius: 1, height: 0.12, phase: 0 },
      { radius: 0.84, height: 0.28, phase: 2.1 },
      { radius: 1.08, height: 0.08, phase: 4.2 },
    ],
  },
};

export const hammerImpactStyle = {
  shellColor: '#ffdc8b',
  flashColor: '#fff5c3',
  ringColor: '#ffe3a3',
  shellSeconds: 0.32,
  flashSeconds: 0.13,
  groundSeconds: 0.58,
  shellRadiusScale: [0.24, 0.53],
  groundRadiusScale: [0.33, 1],
  shellBands: [
    { scale: 0.94, lift: -0.17, pitch: 0.18, roll: -0.13 },
    { scale: 0.81, lift: -0.34, pitch: -0.24, roll: 0.16 },
    { scale: 0.86, lift: 0.25, pitch: 0.25, roll: 0.12 },
  ],
} as const;

type BarrierLightStyle = {
  color: string;
  opacity: number;
  rimOpacity: number;
  glintColor: string;
  glintWidth: number;
  glints: readonly Vec3[];
};

export const barrierLightStyles: Partial<Record<SkillId, BarrierLightStyle>> = {
  'alice:e': {
    color: '#fff1cb',
    opacity: 0.12,
    rimOpacity: 0.68,
    glintColor: '#fff5d9',
    glintWidth: 0.24,
    glints: [
      { x: -0.53, y: -0.27, z: -0.41 },
      { x: 0.36, y: -0.45, z: -0.44 },
      { x: 0.48, y: 0.31, z: 0.42 },
      { x: -0.31, y: 0.44, z: 0.4 },
    ],
  },
  'freesia:w': {
    color: '#a6e9ff',
    opacity: 0.27,
    rimOpacity: 0.74,
    glintColor: '#d6f6ff',
    glintWidth: 0.16,
    glints: [
      { x: -0.36, y: 0.27, z: -0.5 },
      { x: 0.43, y: -0.26, z: -0.36 },
    ],
  },
};

export const periodicContactLightStyles: Partial<Record<SkillId, BurstLightStyle>> = {
  'freesia:q': {
    color: '#d1e882',
    pattern: 'status-spread',
    roughness: 0.25,
    opacity: 0.64,
    ticks: 9,
    width: [0.76, 1.32],
  },
  'magnus:q': {
    color: '#ffdda0',
    pattern: 'glint',
    opacity: 0.82,
    ticks: 5,
    width: [1.25, 0.72],
  },
  'vallet:r': {
    color: '#cf5242',
    pattern: 'status-spread',
    roughness: 0.5,
    opacity: 0.6,
    ticks: 6,
    width: [0.86, 1.45],
  },
};

export const basicReleaseLightStyles: Partial<Record<HeroKit, BurstLightStyle>> = {
  vallet: {
    color: '#fff0bf',
    pattern: 'glint',
    roughness: 0.25,
    opacity: 0.82,
    ticks: 2,
    width: [1.05, 0.63],
    rotation: -0.25,
  },
};

export const linkEndpointStyles: Partial<Record<SkillId, BurstLightStyle>> = {
  'jade:e': {
    color: '#abcfff',
    pattern: 'glint',
    opacity: 0.76,
    ticks: 8,
    width: [0.86, 0.52],
  },
};

export const arrowVolleyStyle = {
  width: 1.18,
  length: 1.28,
  wake: { length: 0.34, width: 0.29, opacity: 0.55 },
} as const;

export const arrowRainStyle = {
  drops: 72,
  layouts: 12,
  maxRadiusFraction: 0.97,
  angle: 0.22,
  firstLandingSeconds: 0.28,
  lastLandingLeadSeconds: 0.035,
  flightSeconds: [0.2, 1 / 3],
  lingerSeconds: [0.065, 0.165],
  altitudeMetres: [4.6, 7],
  groundHeightMetres: 0.06,
} as const;

export const basicProjectileColors: Partial<Record<HeroKit, string>> = {
  longshot: '#e7e0ca',
  jade: '#b9e9ff',
  alice: '#fff4dc',
};

export const basicFlightLightStyles: Partial<Record<HeroKit, LightStyle & { width: number }>> = {
  alice: { color: '#fff4dc', pattern: 'glint', opacity: 0.88, width: 0.64 },
};

export const fieldLightStyles: Partial<
  Record<SkillId, LightStyle & { widthInRadii: number; rimOpacity: number }>
> = {
  'abyss:w': {
    color: '#58417a',
    opacity: 0.53,
    pattern: 'mist',
    roughness: 0.25,
    widthInRadii: 1.88,
    rimOpacity: 0.29,
  },
};

interface DecoyStyle {
  skill: Skill;
  allyOpacity: number;
  flash: { color: string; opacity: number; seconds: number; width: readonly [number, number] };
  rim: { color: string; opacity: number; seconds: number };
}

export const combatDecoyStyles: Partial<Record<HeroKit, DecoyStyle>> = {
  freesia: {
    skill: 2,
    allyOpacity: 0.28,
    flash: { color: '#ffddd5', opacity: 0.95, seconds: 0.26, width: [1.05, 2.65] },
    rim: { color: '#ffc5bd', opacity: 0.5, seconds: 0.36 },
  },
};

export const vortexFieldStyles: Partial<
  Record<
    SkillId,
    {
      core: string;
      rim: string;
      field: string;
      innerBoundary: string;
      outerBoundary: string;
      wisp: string;
      wispCount: number;
      cycleSeconds: number;
    }
  >
> = {
  'abyss:r': {
    core: '#1b0d2a',
    rim: '#a55cf0',
    field: '#49226b',
    innerBoundary: '#cf89fa',
    outerBoundary: '#74469e',
    wisp: '#9163bb',
    wispCount: 7,
    cycleSeconds: 1.35,
  },
};

export const placedTrapLightStyles: Partial<
  Record<
    SkillId,
    LightStyle & {
      widthInRadii: number;
      impact: { color: string; opacity: number; seconds: number };
    }
  >
> = {
  'freesia:r': {
    color: '#83b9aa',
    opacity: 0.48,
    pattern: 'status-spread',
    roughness: 0.42,
    widthInRadii: 2,
    impact: { color: '#bcebd8', opacity: 0.65, seconds: 0.3 },
  },
};

export const phaseAuraStyle = {
  color: '#38244f',
  pattern: 'mist',
  roughness: 0.5,
  opacity: 0.83,
  diameter: 3.1,
  rotationPerTick: 0.075,
} as const;

export const phaseAuraSkillIds = new Set<SkillId>(['abyss:e', 'dwight:e']);

// Cross-sections run from the inner face to the outer edge of a shoulder ribbon.
// Swift W shows a translucent blue sheet with a fine bright rim. Kaiken E has a
// short white taper before the sword starts its separate spinning trail.
export const dashRibbonStyles = {
  standard: {
    curve: 0.33,
    flare: 0.42,
    trailTicks: 3,
    maxLength: 2,
    edges: [
      [0, 0.78, 0.92, 1, 0.8],
      [0.085, 0.92, 0.97, 1, 0.2],
    ],
  },
  swift: {
    curve: 0.39,
    flare: 0.42,
    trailTicks: 4.5,
    maxLength: 2.8,
    edges: [
      [0, 0.18, 0.48, 0.86, 0],
      [0.17, 0.13, 0.51, 0.96, 0.28],
      [0.4, 0.37, 0.74, 1, 0.64],
      [0.45, 0.9, 0.98, 1, 0.96],
      [0.5, 0.59, 0.84, 1, 0],
    ],
  },
  kaiken: {
    curve: 0.08,
    flare: -0.22,
    trailTicks: 8,
    maxLength: 3.2,
    edges: [
      [0, 0.96, 0.94, 0.91, 0],
      [0.08, 1, 0.97, 0.94, 0.44],
      [0.19, 1, 0.99, 0.97, 0.95],
      [0.225, 1, 0.97, 0.95, 0],
    ],
  },
} as const;
