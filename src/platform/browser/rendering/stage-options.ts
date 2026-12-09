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
  /** Ask a renderer that can for WebGPU, and fail rather than fall back. */
  readonly webgpu: boolean;
}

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
    // ?renderer=webgpu asks for WebGPU where the engine has it.
    webgpu: params.get('renderer') === 'webgpu',
  };
}

/** The options a stage driver draws with, as the device settings stand now. */
export function stageRenderOptions(
  canvas: HTMLCanvasElement,
  { quality, strength, capture, lookOff, lookTrial, webgpu }: StageViewOptions,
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
      webgpu && 'webgpu',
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
