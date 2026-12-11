import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import { graphicsSettings, type GraphicsSettings } from '../device/battle-settings.ts';
import { battlePixelRatio } from './battle-pixel-ratio.ts';

/** Device and debug choices the host reads for a renderer. */
export interface StageViewOptions {
  /** Read when needed: the settings menu can change them during a session. */
  readonly graphics: () => GraphicsSettings;
  /** Keep the drawing buffer readable for screenshots. */
  readonly capture: boolean;
  /** Comma-separated look features to switch off for comparison. */
  readonly lookOff: string;
  /** Comma-separated candidates to enable for a lighting comparison. */
  readonly lookTrial?: string;
  /** `?renderer=webgpu` or `?renderer=webgl` overrides the setting, for comparison captures. */
  readonly api?: RenderOptions['api'];
}

const rendererApi = (asked: string | null) =>
  asked === 'webgpu' || asked === 'webgl' ? asked : undefined;

/** Device and debug choices for a renderer, read from settings and the page address. */
export function stageViewOptions(): StageViewOptions {
  const params = new URLSearchParams(location.search);
  const api = rendererApi(params.get('renderer'));
  return {
    graphics: graphicsSettings,
    capture: params.get('capture') === '1',
    // ?raidLookOff=materials,ground switches look features off for comparison.
    lookOff: params.get('raidLookOff') ?? '',
    lookTrial: params.get('lookTrial') ?? '',
    // ?renderer=webgpu or ?renderer=webgl insists on one interface where the engine has both.
    ...(api && { api }),
  };
}

/** The options a stage driver draws with, as the device settings stand now. */
export function stageRenderOptions(
  canvas: HTMLCanvasElement,
  { graphics, capture, lookOff, lookTrial, api }: StageViewOptions,
  reducedMotion: boolean,
  previous?: RenderOptions,
): RenderOptions {
  const { width, height } = canvas.getBoundingClientRect();
  const settings = graphics();
  return {
    ...settings.detail,
    // A canvas without a size keeps its ratio until it is laid out.
    pixelRatio:
      width && height
        ? battlePixelRatio(
            { width, height, density: window.devicePixelRatio || 1 },
            settings.resolution,
          )
        : (previous?.pixelRatio ?? 1),
    fpsLimit: settings.fpsLimit,
    api: api ?? settings.api,
    reducedMotion,
    capture,
    debug: [
      lookOff,
      ...(lookTrial
        ? lookTrial
            .split(',')
            .filter(Boolean)
            .map((name) => 'trial-' + name)
        : []),
    ]
      .filter(Boolean)
      .join(','),
  };
}

/** The entries of `next` that differ from `previous`. */
function changedOptions(previous: RenderOptions, next: RenderOptions) {
  const changed: Partial<Record<keyof RenderOptions, unknown>> = {};
  let any = false;
  for (const key of Object.keys(next) as (keyof RenderOptions)[]) {
    if (previous[key] === next[key]) continue;
    changed[key] = next[key];
    any = true;
  }
  return any ? (changed as Partial<RenderOptions>) : undefined;
}

/**
 * Keeps the options of one stage in step with the device. Drivers never read device settings
 * themselves: the host reads them here on every frame and passes on what changed.
 */
export function createStageOptions(
  canvas: HTMLCanvasElement,
  view: StageViewOptions,
  reducedMotion: boolean,
) {
  let options = stageRenderOptions(canvas, view, reducedMotion);
  return {
    /** The options as last read. Open the stage with them. */
    get current() {
      return options;
    },
    /** Read the settings again and pass what changed to the stage. */
    refresh(stage: { setOptions(changed: Partial<RenderOptions>): void }, reducedMotion: boolean) {
      const next = stageRenderOptions(canvas, view, reducedMotion, options);
      const changed = changedOptions(options, next);
      if (changed) stage.setOptions(changed);
      options = next;
      return options;
    },
  };
}
