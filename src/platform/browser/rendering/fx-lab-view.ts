import type { ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { BurstLightStyle } from '#content/combat/hero-fx/types.ts';
import { ORIGINAL_HERO_IDS, type HeroId } from '#game/heroes/hero-id.ts';
import {
  FX_LAB_HERO,
  fxLabClipSeconds,
  fxLabFrame,
  fxLabHeroModel,
  fxLabStageSpec,
  fxLabTexture,
  type FxLabMoment,
} from '#presentation/combat/effects/fx-lab-scene.ts';
import { authoredEffectSpecs } from '#presentation/combat/effects/authored-effect-draw.ts';
import { combatWarmSpec } from '#presentation/combat/effects/fx-preload.ts';
import { heroModelSource } from '../assets/hero-model-source.ts';
import { openScreenStage, type ScreenStage } from './screen-stage.ts';

export interface FxLabMotion {
  readonly hero: HeroId;
  readonly clip: string;
}

export interface FxLabView {
  loadMotion(selection: FxLabMotion, signal: AbortSignal): Promise<number>;
  draw(
    style: BurstLightStyle,
    age: number,
    motionSeconds: number,
    atCaster: boolean,
    showImpact: boolean,
    authored?: FxLabMoment['authored'],
  ): void;
  dispose(): void;
}

/**
 * The FX lab's stage in `surface`, on whichever renderer can draw every hero it offers: a hero
 * performing a clip, the burst being edited and the clip's hit landing on a training dummy.
 */
export async function openFxLabView(surface: HTMLElement, signal: AbortSignal): Promise<FxLabView> {
  const lifetime = new AbortController();
  const stop = () => lifetime.abort();
  signal.addEventListener('abort', stop, { once: true });
  const spec = fxLabStageSpec();
  let stage: ScreenStage;
  try {
    stage = await openScreenStage(surface, spec, lifetime.signal, {
      ...spec,
      models: ORIGINAL_HERO_IDS.map((hero) => fxLabHeroModel(hero, heroModelSource(hero))),
    });
  } finally {
    signal.removeEventListener('abort', stop);
  }
  const { session } = stage;
  let actor: { hero: HeroId; report: ModelReport } | undefined;
  let clip = '';
  let last: Omit<FxLabMoment, 'hero' | 'report' | 'clip' | 'texture'> | undefined;
  /** Authored effects asked of the stage, by id. Until one is ready its fallback shows. */
  const effects = new Set<string>();
  /** The ids the stage knows the burst's images by, by address. */
  const textures = new Map<string, string>();
  const warmed = new Set<HeroId>();

  function present() {
    if (!last || lifetime.signal.aborted || !surface.clientWidth || !surface.clientHeight) return;
    const url = last.style.texture;
    stage.present(
      fxLabFrame({
        ...last,
        hero: actor?.hero ?? 'hammer',
        report: actor?.report,
        clip,
        ...(url && { texture: textureId(url) }),
      }),
    );
  }
  /** The id of a burst's image, loading it the first time; until it loads, its pattern shows. */
  function textureId(url: string) {
    let id = textures.get(url);
    if (id) return id;
    const texture = fxLabTexture(url, `fx-lab-texture-${textures.size}`);
    id = texture.id;
    textures.set(url, id);
    void session.warm({ textures: [texture] }).then(present, () => {});
    return id;
  }

  const resize = new ResizeObserver(present);
  resize.observe(surface);

  return {
    async loadMotion(selection, motionSignal) {
      motionSignal.throwIfAborted();
      if (actor?.hero !== selection.hero) {
        const added = await session.prepare([
          fxLabHeroModel(selection.hero, heroModelSource(selection.hero)),
        ]);
        motionSignal.throwIfAborted();
        const report = added.models[FX_LAB_HERO];
        if (!report) throw new Error('The hero model could not be loaded: ' + selection.hero);
        actor = { hero: selection.hero, report };
        if (!warmed.has(selection.hero)) {
          warmed.add(selection.hero);
          // Everything the hero's hits draw is ready before they land.
          await session.warm(combatWarmSpec([{ hero: selection.hero }, { hero: 'rend' }]));
          motionSignal.throwIfAborted();
        }
      }
      clip = selection.clip;
      present();
      return fxLabClipSeconds(actor.report, clip);
    },
    draw(style, age, motionSeconds, atCaster, showImpact, authored) {
      last = { style, age, motionSeconds, atCaster, showImpact, ...(authored && { authored }) };
      if (authored && !effects.has(authored.effect)) {
        effects.add(authored.effect);
        void session
          .warm({ effects: authoredEffectSpecs(authored.effect) })
          .then(present, () => {});
      }
      present();
    },
    dispose() {
      last = undefined;
      resize.disconnect();
      lifetime.abort();
    },
  };
}
