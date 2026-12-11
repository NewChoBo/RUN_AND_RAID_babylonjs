import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import {
  graphicsQuality,
  graphicsStrength,
  type GraphicsLevel,
  type GraphicsStrength,
} from '../device/battle-settings.ts';
import { battlePixelRatio } from './battle-pixel-ratio.ts';

/** Device and debug choices the host reads for a renderer. */
export interface StageViewOptions {
  /** Read when needed: the settings menu can change them during a session. */
  readonly quality: () => GraphicsLevel;
  readonly strength: () => GraphicsStrength;
  /** Keep the drawing buffer readable for screenshots. */
  readonly capture: boolean;
  /** Comma-separated look features to switch off for comparison. */
  readonly lookOff: string;
  /** Comma-separated candidates to enable for a lighting comparison. */
  readonly lookTrial?: string;
  /**
   * The graphics interface a renderer that has a choice draws with. `auto` tries WebGPU first and
   * falls back on WebGL; `webgpu` and `webgl` insist, for comparison.
   */
  readonly api: 'auto' | 'webgpu' | 'webgl';
}

const rendererApi = (asked: string | null): StageViewOptions['api'] =>
  asked === 'webgpu' || asked === 'webgl' ? asked : 'auto';

/** Device and debug choices for a renderer, read from settings and the page address. */
export function stageViewOptions(): StageViewOptions {
  const params = new URLSearchParams(location.search);
  return {
    quality: graphicsQuality,
    strength: graphicsStrength,
    capture: params.get('capture') === '1',
    // ?raidLookOff=materials,ground switches look features off for comparison.
    lookOff: params.get('raidLookOff') ?? '',
    lookTrial: params.get('lookTrial') ?? '',
    // ?renderer=webgpu or ?renderer=webgl insists on one interface where the engine has both.
    api: rendererApi(params.get('renderer')),
  };
}

/** The options a stage driver draws with, as the device settings stand now. */
export function stageRenderOptions(
  canvas: HTMLCanvasElement,
  { quality, strength, capture, lookOff, lookTrial, api }: StageViewOptions,
  reducedMotion: boolean,
  previous?: RenderOptions,
  fpsLimit: number | null = null,
): RenderOptions {
  const { width, height } = canvas.getBoundingClientRect();
  return {
    quality: quality(),
    strength: strength(),
    // A canvas without a size keeps its ratio until it is laid out.
    pixelRatio:
      width && height
        ? battlePixelRatio(width, height, window.devicePixelRatio || 1, quality())
        : (previous?.pixelRatio ?? 1),
    fpsLimit,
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
      api !== 'auto' && api,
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
  fpsLimit: number | null = null,
) {
  let options = stageRenderOptions(canvas, view, reducedMotion, undefined, fpsLimit);
  return {
    /** The options as last read. Open the stage with them. */
    get current() {
      return options;
    },
    /** Read the settings again and pass what changed to the stage. */
    refresh(stage: { setOptions(changed: Partial<RenderOptions>): void }, reducedMotion: boolean) {
      const next = stageRenderOptions(canvas, view, reducedMotion, options, fpsLimit);
      const changed = changedOptions(options, next);
      if (changed) stage.setOptions(changed);
      options = next;
      return options;
    },
  };
}
