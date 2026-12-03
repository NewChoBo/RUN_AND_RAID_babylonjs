import type { Vec3 } from '#engine-interface/vec3.ts';
import type { LightStyle } from '#engine-interface/fx.ts';
import type { SkillId } from '#game/combat/skill-rule.ts';
import type { HeroKit } from '#game/heroes/hero-id.ts';

export interface GroundPulseStyle extends LightStyle {
  readonly impactColor?: string;
  readonly startWidth: number;
  readonly expandTicks: number;
  readonly reducedMotionOpacity: number;
  readonly particles: LightStyle & {
    readonly count: number;
    readonly lifeTicks: number;
    readonly width: number;
    readonly endWidth: number;
    readonly baseHeight: number;
    readonly lift: number;
    /** Starting and ending distance as fractions of the effect radius. */
    readonly distance: readonly [number, number];
    readonly variation: number;
  };
}

export const groundPulseStyles: Partial<Record<SkillId, GroundPulseStyle>> = {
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
}

export const contactLightStyles: Partial<Record<SkillId, BurstLightStyle>> = {
  'abyss:q': {
    color: '#e854bd',
    pattern: 'status-spread',
    roughness: 0.5,
    opacity: 0.9,
    ticks: 8,
    width: [1.1, 2.2],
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

export const basicProjectileColors: Partial<Record<HeroKit, string>> = {
  longshot: '#e7e0ca',
  jade: '#b9e9ff',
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

export const phaseAuraStyle = {
  color: '#38244f',
  pattern: 'mist',
  roughness: 0.5,
  opacity: 0.83,
  diameter: 3.1,
  rotationPerTick: 0.075,
} as const;

export const phaseAuraSkillIds = new Set<SkillId>(['abyss:e', 'dwight:e']);
