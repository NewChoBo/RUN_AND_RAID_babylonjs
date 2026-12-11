import {
  createPracticeModelMotion,
  type PracticeMotionMetadata,
} from '#presentation/field/practice-model-motion.ts';
import {
  encodePracticeFrame,
  practiceEngineStage,
} from '#presentation/field/practice-transport.ts';
import { graphicsStrengthScale } from '../device/battle-settings.ts';
import { battlePixelRatio } from '../rendering/battle-pixel-ratio.ts';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';
import type { PracticeView, PracticeViewSource } from '../rendering/practice-view.ts';
import type { StageViewOptions } from '../rendering/stage-options.ts';
import { unityDesktop } from '../rendering/native-shell.ts';
import { supportsUnityPractice, type UnityStageEvents } from './stage-transport.ts';
import { showActiveStage } from '../rendering/active-stage.ts';

/** Model bounds as Unity measures them, before the stage's scale. */
interface Box {
  halfWidth: number;
  halfDepth: number;
  height: number;
}
interface UnityModels extends PracticeMotionMetadata {
  heroBox: Box;
  slimeBox: Box;
}

/**
 * Unity renderer for the practice field. The page keeps the session, input, HUD and audio and
 * answers aim questions from the shared frame; Unity draws that frame from its flattened JSON.
 */
export async function createPracticeView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: PracticeViewSource,
  options: StageViewOptions,
): Promise<PracticeView> {
  if (!supportsUnityPractice(source.hero, source.encounter))
    throw new Error('The Unity stage only has the hammer and slime models');
  let started!: () => void;
  let modelsReady!: (models: UnityModels) => void;
  let failed!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    started = resolve;
    failed = reject;
  });
  const loaded = new Promise<UnityModels>((resolve, reject) => {
    modelsReady = resolve;
    const previous = failed;
    failed = (error) => {
      previous(error);
      reject(error);
    };
  });
  void loaded.catch(() => undefined);
  void ready.catch(() => undefined);
  const events: UnityStageEvents = {
    started: () => started(),
    models(json) {
      try {
        modelsReady(JSON.parse(json) as UnityModels);
      } catch {
        failed(new Error('Unity returned invalid model metadata'));
      }
    },
    failed: (message) => failed(new Error(message)),
  };
  const stageTransport = unityDesktop
    ? (await import('./unity-desktop.ts')).startUnityDesktop(canvas, events, signal)
    : await (
        await import('./unity-web.ts')
      ).startUnityWeb(
        canvas,
        events,
        battlePixelRatio(
          {
            width: canvas.getBoundingClientRect().width,
            height: canvas.getBoundingClientRect().height,
            density: devicePixelRatio || 1,
          },
          options.graphics().resolution,
        ),
        signal,
      );
  const abortOpen = () => failed(new Error('Unity stage cancelled'));
  signal.addEventListener('abort', abortOpen, { once: true });
  let running = true;
  const quit = () => {
    if (!running) return;
    running = false;
    void stageTransport.close().catch(() => undefined);
  };
  signal.addEventListener('abort', quit, { once: true });
  try {
    signal.throwIfAborted();
    await ready;
    signal.throwIfAborted();
    showActiveStage({ driver: 'unity', api: undefined }, signal);
    // Unity grades the field by the same strength scale; tone mapping is part of the grade.
    const { grading } = options.graphics().detail;
    const stage = practiceEngineStage(
      graphicsStrengthScale[grading],
      grading === 'medium' || grading === 'strong',
    );
    stageTransport.configure(JSON.stringify({ ...stage, look: options.lookOff }));
    const models = await loaded;
    signal.throwIfAborted();

    const box = ({ halfWidth, halfDepth, height }: Box, scale: number) => ({
      foot: 0,
      head: height * scale,
      halfWidth: halfWidth * scale,
      halfDepth: halfDepth * scale,
    });

    let request = 0;
    const runtime = bindRenderRuntime(
      (frame) => {
        let last = -Infinity;
        const tick = (now: number) => {
          request = requestAnimationFrame(tick);
          // The frame limit is read on every frame: the settings menu can change it.
          const limit = options.graphics().fpsLimit;
          // A little slack keeps a 60 FPS limit from skipping frames of a 60 Hz screen.
          if (limit && now - last < 1000 / limit - 2) return;
          last = now;
          frame();
        };
        request = requestAnimationFrame(tick);
      },
      () => cancelAnimationFrame(request),
      quit,
    );
    signal.addEventListener('abort', runtime.dispose, { once: true });

    return {
      startRendering: runtime.startRendering,
      models: {
        ...createPracticeModelMotion(stage.heroScale, models),
        boxes: {
          hero: box(models.heroBox, stage.heroScale),
          slime: box(models.slimeBox, stage.slimeScale),
        },
      },
      present(frame) {
        if (running) stageTransport.draw(JSON.stringify(encodePracticeFrame(frame)));
      },
    };
  } catch (error) {
    quit();
    throw error;
  } finally {
    signal.removeEventListener('abort', abortOpen);
  }
}
