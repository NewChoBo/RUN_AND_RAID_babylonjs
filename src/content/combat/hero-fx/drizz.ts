import type { HeroFxProfile } from './types.ts';

export const drizzFx = {
  tint: '#f38ca7',
  sprite: 'scorch_01',
  suppressDefaultDash: true,
  particles: 'heavy',
  skills: { q: { projectile: 'hand' }, r: { projectile: 'hand' } },
} as const satisfies HeroFxProfile;
