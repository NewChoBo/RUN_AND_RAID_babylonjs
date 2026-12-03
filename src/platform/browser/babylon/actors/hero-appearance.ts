import type { HeroKit } from '#game/heroes/hero-id.ts';
import { frozeAssets } from '#content/characters/froze/assets.ts';

/** Scale of the shared hero rig, in world metres. */
export {
  heroBodyScale as HERO_BODY_SCALE,
  heroModelScale as HERO_MODEL_SCALE,
  heroRigScale as HERO_RIG_SCALE,
} from '#content/characters/catalogs/hero-scale.ts';

export interface HeroAppearance {
  cape: string;
  equipment?: 'warhammer' | 'staff' | 'rapier' | 'saber' | 'quiver' | 'shieldBlade' | 'crystal';
  barHeight?: number;
}

export const appearance: Record<HeroKit, HeroAppearance> = {
  flare: { cape: '#ff7544' },
  hof: { cape: '#e9bf63' },
  froze: { cape: frozeAssets.appearance.cape },
  magnus: { cape: '#eab251' },
  theresa: { cape: '#f0d168' },
  vallet: { cape: '#ea9a8c' },
  freesia: { cape: '#98efbc' },
  drizz: { cape: '#75394e' },
  alice: { cape: '#f0cb8b' },
  kali: { cape: '#713594' },
  rildin: { cape: '#a12f29' },
  kaiken: { cape: '#cfcedc', equipment: 'saber' },
  swift: { cape: '#18525d', equipment: 'rapier' },
  hammer: { cape: '#a64028', equipment: 'warhammer' },
  abyss: { cape: '#693bad', barHeight: 2.48 },
  longshot: { cape: '#a57629', equipment: 'quiver' },
  jade: { cape: '#168768', equipment: 'staff' },
  rend: { cape: '#912f29' },
  bastion: { cape: '#395878', equipment: 'shieldBlade' },
  rime: { cape: '#43829a', equipment: 'crystal' },
};
