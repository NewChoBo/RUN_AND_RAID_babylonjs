import type { EffectFile } from '@run-and-raid/engine-core/contract/stage.ts';
import type { EffectCatalog } from '@run-and-raid/fx/catalog.ts';

/** The folder the packaging step fills with effect files. Not in git. */
const folder = './player-assets/effekseer/';

/** An Effekseer file under the effect folder, with metres per unit of the file. */
const effekseer = (file: string, scale: number): EffectFile => ({
  format: 'effekseer',
  url: folder + file,
  asset: 'effekseer/' + file,
  scale,
});

/**
 * Every authored effect of the game (docs/architecture/EFFEKSEER.md). Hero FX modules and modes
 * name these ids; no id names a hero or a mode.
 *
 * For now only the X1 experiment's elements: Effekseer's own samples, used to measure the runtime.
 * Their licence is unverified, so only the FX lab plays them and they are never packed for players.
 */
export const effectCatalog: EffectCatalog = {
  elements: [
    {
      id: 'hit/toon-sample',
      kind: 'hit',
      length: 60,
      files: [effekseer('02_Tktk03/ToonHit.efkefc', 0.3)],
      source: 'Effekseer ResourceData samples/02_Tktk03 (tktk), licence unverified',
    },
    {
      id: 'projectile/laser-sample',
      kind: 'projectile',
      length: 120,
      files: [effekseer('00_Basic/Laser01.efkefc', 0.15)],
      source: 'Effekseer ResourceData samples/00_Basic, licence unverified',
    },
    {
      id: 'area/ring-sample',
      kind: 'area',
      length: 120,
      files: [effekseer('00_Basic/Simple_Ring_Shape1.efkefc', 0.3)],
      source: 'Effekseer ResourceData samples/00_Basic, licence unverified',
    },
    {
      id: 'aura/barrier-sample',
      kind: 'aura',
      length: 120,
      files: [effekseer('00_Version16/Barrior01.efkefc', 0.3)],
      source: 'Effekseer ResourceData samples/00_Version16, licence unverified',
    },
  ],
  recipes: [],
};
