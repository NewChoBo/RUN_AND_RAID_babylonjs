import type { EffectSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/** What an authored effect is for, so one file serves every hero and mode that needs that kind. */
export type AuthoredEffectKind = 'hit' | 'projectile' | 'area' | 'aura';

/**
 * An effect made in an effect editor rather than drawn by code. Frames name it by `id` and pass
 * its place, turn, size, tint and seed; the engines map the id to their own copy of the file.
 */
export interface AuthoredEffect {
  readonly id: string;
  readonly kind: AuthoredEffectKind;
  /** How long it plays, in 60ths of a second. */
  readonly frames: number;
  /** The Effekseer file under `public/player-assets/effekseer/`, from the asset drive. */
  readonly effekseer: string;
  /** Metres per unit of the file. */
  readonly scale: number;
  /** Who made it and under which licence. */
  readonly source: string;
}

/** The folder the packaging step fills with effect files. Not in git. */
const folder = './player-assets/effekseer/';

/**
 * Effects of the X1 experiment (docs/architecture/EFFEKSEER.md): Effekseer's own samples, used
 * only to measure the runtime. Their licence is unverified, so no match names them and they are
 * never packed for players.
 */
export const authoredEffects: readonly AuthoredEffect[] = [
  {
    id: 'sample/hit-toon',
    kind: 'hit',
    frames: 60,
    effekseer: '02_Tktk03/ToonHit.efkefc',
    scale: 0.3,
    source: 'Effekseer ResourceData samples/02_Tktk03 (tktk), licence unverified',
  },
  {
    id: 'sample/projectile-laser',
    kind: 'projectile',
    frames: 120,
    effekseer: '00_Basic/Laser01.efkefc',
    scale: 0.15,
    source: 'Effekseer ResourceData samples/00_Basic, licence unverified',
  },
  {
    id: 'sample/area-ring',
    kind: 'area',
    frames: 120,
    effekseer: '00_Basic/Simple_Ring_Shape1.efkefc',
    scale: 0.3,
    source: 'Effekseer ResourceData samples/00_Basic, licence unverified',
  },
  {
    id: 'sample/aura-barrier',
    kind: 'aura',
    frames: 120,
    effekseer: '00_Version16/Barrior01.efkefc',
    scale: 0.3,
    source: 'Effekseer ResourceData samples/00_Version16, licence unverified',
  },
];

/** The stage's view of an effect: its files by format. */
export const authoredEffectSpec = (effect: AuthoredEffect): EffectSpec => ({
  id: effect.id,
  files: [
    {
      format: 'effekseer',
      url: folder + effect.effekseer,
      asset: 'effekseer/' + effect.effekseer,
      scale: effect.scale,
    },
  ],
});
