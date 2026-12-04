import type { HeroFxProfile } from './types.ts';

export const hofFx = {
  tint: '#e9bf63',
  sprite: 'scorch_01',
  particles: 'heavy',
  basic: { weaponImpact: 'bullet' },
  attachment: { kind: 'jetExhaust', name: 'Hof jet exhaust', color: '#7bdcff' },
  skills: { q: { weaponImpact: 'bullet' } },
} as const satisfies HeroFxProfile;
