import type { Vec3 } from '#engine-interface/vec3.ts';
import type { LightStyle } from '#engine-interface/fx.ts';
import type { CombatAttackVisual } from './attack-effects.ts';

interface GroundPulseStyle extends LightStyle {
  startWidth: number;
  expandTicks: number;
  particles: LightStyle & { count: number; lifeTicks: number; width: number; lift: number };
}

export const groundPulseStyles: Partial<Record<CombatAttackVisual, GroundPulseStyle>> = {
  fire: {
    color: '#ffb45e',
    pattern: 'status-spread',
    startWidth: 0.76,
    expandTicks: 6,
    opacity: 0.56,
    particles: {
      count: 6,
      lifeTicks: 13,
      color: '#ffc876',
      pattern: 'glint',
      opacity: 0.72,
      roughness: 0.5,
      width: 0.4,
      lift: 0.74,
    },
  },
};

interface OrbFlightStyle {
  name: string;
  size: Vec3;
  rim: string;
  center: string;
  halo: LightStyle & { width: number };
  wake?: LightStyle & { width: number; length: number };
}

export type OrbFlightForm = 'orb' | 'fireball';
export const orbFlightStyles: Record<OrbFlightForm, OrbFlightStyle> = {
  orb: {
    name: 'Abyss dark orb',
    size: { x: 0.72, y: 0.72, z: 0.72 },
    rim: '#9e57cc',
    center: '#160c22',
    halo: { color: '#9a43bb', pattern: 'halo', width: 1.48, opacity: 0.48 },
  },
  fireball: {
    name: 'Flare fireball',
    size: { x: 0.65, y: 0.65, z: 0.85 },
    rim: '#ff6622',
    center: '#ffe99e',
    halo: { color: '#ff751f', pattern: 'halo', width: 1.7, opacity: 0.82 },
    wake: { color: '#ff902f', pattern: 'haze', width: 1.04, length: 0.78, opacity: 0.58 },
  },
};
