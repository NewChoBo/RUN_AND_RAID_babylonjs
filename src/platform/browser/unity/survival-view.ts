import type { CameraPose } from '#engine-interface/camera.ts';
import type { Vec3 } from '#engine-interface/vec3.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { createTargetPicker } from '#presentation/combat/target-pick.ts';
import { perspectiveViewport, projectActorBox } from '#presentation/camera/perspective-viewport.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import {
  createSurvivalEngineFrames,
  survivalEngineStage,
  type SurvivalEngineFrame,
} from '#presentation/survivors/survival-engine-frame.ts';
import {
  graphicsQuality,
  graphicsStrength,
  graphicsStrengthScale,
} from '../device/battle-settings.ts';
import { battlePixelRatio } from '../rendering/battle-pixel-ratio.ts';
import { bindRenderRuntime } from '../rendering/render-runtime.ts';
import type { SurvivalView, SurvivalViewSource } from '../rendering/survival-view.ts';
import { startUnityWeb, type UnityInstance } from './unity-web.ts';

interface Clip {
  name: string;
  length: number;
}
interface Box {
  halfWidth: number;
  halfDepth: number;
  height: number;
}
interface UnityModels {
  hero: Clip[];
  slime: Clip[];
  heroHeight: number;
  heroBox: Box;
  slimeBox: Box;
}

const STAGE = 'Practice host';

function motionClips(clips: readonly Clip[]) {
  const lengths = new Map(clips.map(({ name, length }) => [name, length]));
  return {
    has: (name: string) => lengths.has(name),
    duration: (name: string) => lengths.get(name) ?? 0,
  };
}

/**
 * Unity Web renderer for the survival field. The page keeps the session, input, HUD and audio;
 * Unity draws the shared engine frame. Aim rays and overlays use the shared camera pose, so no
 * query waits on the engine.
 */
export async function createSurvivalView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
): Promise<SurvivalView> {
  if (source.hero !== 'hammer' || source.encounter !== 'slime')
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
  const bounds = canvas.getBoundingClientRect();
  const instance: UnityInstance = await startUnityWeb(
    canvas,
    {
      started: () => started(),
      models: (json) => modelsReady(JSON.parse(json) as UnityModels),
      failed: (message) => failed(new Error(message)),
    },
    battlePixelRatio(
      bounds.width || innerWidth,
      bounds.height || innerHeight,
      devicePixelRatio || 1,
      graphicsQuality(),
    ),
    signal,
  );
  let running = true;
  const quit = () => {
    if (!running) return;
    running = false;
    void instance.Quit().catch(() => undefined);
  };
  signal.addEventListener('abort', quit, { once: true });
  try {
    await ready;
    signal.throwIfAborted();
    const strength = graphicsStrength();
    const stage = survivalEngineStage(
      graphicsStrengthScale[strength],
      strength === 'medium' || strength === 'strong',
    );
    // ?raidLookOff=materials,ground on the page switches look features off for comparison.
    const look = new URLSearchParams(location.search).get('raidLookOff') ?? '';
    instance.SendMessage(STAGE, 'Configure', JSON.stringify({ ...stage, look }));
    const models = await loaded;
    signal.throwIfAborted();

    const heroHeight = models.heroHeight * stage.heroScale;
    const frames = createSurvivalEngineFrames(source, {
      hero: motionClips(models.hero),
      heroHeight,
      slime: motionClips(models.slime),
    });
    const boxes = {
      hero: { ...models.heroBox, scale: stage.heroScale },
      slime: { ...models.slimeBox, scale: stage.slimeScale },
    };
    let pose: CameraPose = survivalCameraPose(
      source.combatView.runners[source.playerSlot]!,
      heroHeight,
    );
    let latest: SurvivalEngineFrame | undefined;
    let aim: CombatAim | null = null;
    let aimYaw: number | undefined;
    const rect = () => canvas.getBoundingClientRect();
    const viewport = perspectiveViewport(() => pose, survivalCameraLens, rect);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    let request = 0;
    const runtime = bindRenderRuntime(
      (frame) => {
        const tick = () => {
          request = requestAnimationFrame(tick);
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
      draw(position, delta, height, seconds, dt, subtick) {
        if (!running) return;
        latest = frames({
          position,
          delta,
          height,
          seconds,
          subtick,
          dt,
          aimYaw,
          aim,
          reducedMotion: reducedMotion.matches,
        });
        pose = latest.camera;
        instance.SendMessage(STAGE, 'ApplyFrame', JSON.stringify(latest));
      },
      aimAt: (clientX, clientY) => groundPointAt(viewport, { clientX, clientY }),
      placement: (cursor, caster, range) => pickGroundAim(viewport, cursor, caster, range),
      pickTarget(cursor, radius, eligible) {
        const area = rect();
        const pick = createTargetPicker<number>(area, cursor, radius);
        for (const actor of latest?.actors ?? []) {
          if (!actor.visible || actor.kind === 'target') continue;
          const allowed = eligible(actor.slot);
          if (!pick.accepts(allowed)) continue;
          const { halfWidth, halfDepth, height, scale } = boxes[actor.kind];
          const box = projectActorBox(viewport.project, area, actor.position, actor.yaw, {
            foot: 0,
            head: height * scale,
            halfWidth: halfWidth * scale,
            halfDepth: halfDepth * scale,
          });
          pick.offer(actor.slot, allowed, box.bounds, box.depth);
        }
        return pick.result();
      },
      showAim(next) {
        aim = next;
        aimYaw = next ? combatAimFacing(next) : undefined;
      },
      projectHealthChange(change) {
        const actor = typeof change.target === 'number' ? latest?.actors[change.target] : undefined;
        const anchor: Vec3 = {
          x: change.x,
          y: change.elevation + (actor?.barHeight ?? 1.5) + 0.25,
          z: change.z,
        };
        const point = viewport.project(anchor);
        return Math.abs(point.depth) <= 1 &&
          point.x >= 0 &&
          point.x <= 1 &&
          point.y >= 0 &&
          point.y <= 1
          ? point
          : null;
      },
    };
  } catch (error) {
    quit();
    throw error;
  }
}
