import { Box3, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import type { RaidTarget } from '#game/raid/raid-view.ts';
import { WAGON_BODY } from '#game/raid/arena/wagon.ts';
import { RAID_CAMERA } from '#game/raid/movement/raid-sight.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import { heroBodyScale } from '#content/characters/catalogs/hero-scale.ts';
import {
  createRaidPresentation,
  raidHealthAnchor,
  type RaidPresentationFrame,
} from '../../../../presentation/raid/raid-presentation.ts';
import { raidEffectSpace } from '../../../../presentation/raid/raid-effect-space.ts';
import { createTargetPicker } from '../../../../presentation/combat/target-pick.ts';
import { graphicsQuality } from '../../device/battle-settings.ts';
import { battlePixelRatio } from '../../rendering/battle-pixel-ratio.ts';
import { groundAimInRange, pointOnAimPlane } from '../../../../presentation/combat/ground-aim.ts';
import type { RaidCourse } from '../../rendering/raid-course.ts';
import { createAimGuide } from '../combat/aim-guide.ts';
import { createCombatEffects } from '../combat/effects.ts';
import { createGameViewport, gameGroundPoint, gameVector, threeX } from '../game-coordinates.ts';
import { createRaidArena } from './arena.ts';
import { createRaidRunnerView } from './runner-view.ts';

export async function openRaidCourse(
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
  onResize: () => void,
  loadSignal: AbortSignal,
): Promise<RaidCourse> {
  loadSignal.throwIfAborted();
  const controller = new AbortController();
  const { signal } = controller;
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: new URLSearchParams(location.search).get('capture') === '1',
  });
  const scene = new Scene();
  function dispose() {
    controller.abort();
    renderer.setAnimationLoop(null);
    renderer.dispose();
    renderer.forceContextLoss();
    scene.clear();
  }
  try {
    return createCourse();
  } catch (error) {
    dispose();
    throw error;
  }

  function createCourse(): RaidCourse {
    const camera = new PerspectiveCamera(
      (RAID_CAMERA.fov * 180) / Math.PI,
      1,
      RAID_CAMERA.near,
      RAID_CAMERA.far,
    );
    const paintArena = createRaidArena(scene, signal);
    const paintAim = createAimGuide(scene, signal);
    const paintEffects = createCombatEffects(scene, signal, raidEffectSpace.homing);
    const actors: { view: ReturnType<typeof createRaidRunnerView>; lifetime: AbortController }[] =
      [];
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const { ray, project, projectScenePoint } = createGameViewport(camera, canvas);
    const world = new Vector3();
    const bounds = new Box3();
    let displayed: RaidPresentationFrame | undefined;
    let frame: (() => void) | undefined;
    let size = { width: 0, height: 0, ratio: 0 };

    signal.addEventListener(
      'abort',
      () => {
        for (const actor of actors) actor?.lifetime.abort();
      },
      { once: true },
    );
    function actorFor(slot: number, hero: RaidHero, outfit?: string) {
      const existing = actors[slot];
      if (existing && existing.view.hero === hero && existing.view.outfit === outfit)
        return existing.view;
      existing?.lifetime.abort();
      const lifetime = new AbortController();
      const actor = createRaidRunnerView(
        scene,
        canvas.ownerDocument,
        hero,
        outfit,
        lifetime.signal,
      );
      actors[slot] = { view: actor, lifetime };
      return actor;
    }

    function resize() {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = battlePixelRatio(width, height, devicePixelRatio || 1, graphicsQuality());
      if (size.width === width && size.height === height && size.ratio === ratio) return;
      size = { width, height, ratio };
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      onResize();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });

    const presentation = createRaidPresentation(draw, paintAim, () => reducedMotion.matches);
    function draw(frame: RaidPresentationFrame) {
      resize();
      displayed = frame;
      const {
        view,
        positions,
        slot,
        subtick,
        dt,
        outfits,
        waitingSeconds,
        endingTicks,
        camera: pose,
      } = frame;
      for (const runner of view.runners) {
        const point = positions[runner.slot]!;
        const actor = actorFor(runner.slot, runner.hero, outfits[runner.slot]);
        actor.draw(
          runner,
          point,
          view,
          subtick,
          dt,
          slot,
          (target) => frame.targetPoint(runner.slot, target),
          waitingSeconds,
          runner.slot === slot ? frame.aimFacing : undefined,
          endingTicks === undefined ? undefined : endingTicks / runner.tickRate,
        );
      }
      for (let i = view.runners.length; i < actors.length; i++) actors[i]?.view.hide();
      camera.position.set(threeX(pose.eye.x), pose.eye.y, pose.eye.z);
      camera.lookAt(threeX(pose.look.x), pose.look.y, pose.look.z);
      camera.updateMatrixWorld();
      paintArena(frame);
      paintEffects(
        view,
        subtick,
        positions,
        (index) => raidRunnerHeight(view.runners[index]!, subtick),
        camera,
        frame.reducedMotion,
      );
      renderer.render(scene, camera);
    }

    const healthBarAnchor = (slot: number) =>
      (actors[slot]?.view.head ?? 2.2 * heroBodyScale) + 0.35;
    return {
      prepareRunner: (hero, outfit, slot = 0) => actorFor(slot, hero, outfit).ready,
      ...presentation,
      placement(cursor, caster, range) {
        const aimRay = ray(cursor);
        if (!aimRay) return { point: { ...caster } };
        const { origin, direction } = aimRay;
        const { point, limited } = groundAimInRange(
          gameVector(origin),
          gameVector(direction),
          caster,
          range,
        );
        if (!limited) return { point };
        const anchor = project(point.x, 0, point.z);
        const rect = canvas.getBoundingClientRect();
        return {
          point,
          limitedCursor: {
            clientX: rect.left + anchor.x * rect.width,
            clientY: rect.top + anchor.y * rect.height,
          },
        };
      },
      directionPoint(cursor) {
        const aimRay = ray(cursor);
        return aimRay
          ? pointOnAimPlane(gameVector(aimRay.origin), gameVector(aimRay.direction), 1, camera.far)
          : null;
      },
      pickTarget(cursor, side, radius, eligible) {
        const aimRay = ray(cursor);
        if (!aimRay) return { point: null };
        const point = pointOnAimPlane(gameVector(aimRay.origin), gameVector(aimRay.direction), 0);
        if (!displayed) return { point };
        const rect = canvas.getBoundingClientRect();
        const pick = createTargetPicker<RaidTarget>(rect, cursor, radius);
        let exact: RaidTarget | undefined;
        let directPoint = point;
        let exactDepth = point
          ? world.set(threeX(point.x), 0, point.z).distanceToSquared(aimRay.origin)
          : Infinity;
        function offer(
          target: RaidTarget,
          allowed: boolean,
          x: number,
          y: number,
          z: number,
          halfWidth: number,
          height: number,
          halfDepth: number,
        ) {
          bounds.min.set(x - halfWidth, y, z - halfDepth);
          bounds.max.set(x + halfWidth, y + height, z + halfDepth);
          const hit = aimRay!.intersectBox(bounds, world);
          if (hit) {
            const depth = hit.distanceToSquared(aimRay!.origin);
            if (depth < exactDepth) {
              exactDepth = depth;
              exact = target;
              directPoint = gameGroundPoint(hit);
            }
          }
          if (!pick.accepts(allowed)) return;
          let left = Infinity,
            right = -Infinity,
            top = Infinity,
            bottom = -Infinity,
            depth = Infinity;
          for (const px of [bounds.min.x, bounds.max.x])
            for (const py of [bounds.min.y, bounds.max.y])
              for (const pz of [bounds.min.z, bounds.max.z]) {
                const coords = projectScenePoint(px, py, pz);
                if (Math.abs(coords.depth) > 1) continue;
                left = Math.min(left, rect.left + rect.width * coords.x);
                right = Math.max(right, rect.left + rect.width * coords.x);
                top = Math.min(top, rect.top + rect.height * coords.y);
                bottom = Math.max(bottom, rect.top + rect.height * coords.y);
                depth = Math.min(depth, coords.depth);
              }
          pick.offer(target, allowed, { left, right, top, bottom }, depth);
        }
        const {
          player: { team },
          view,
          wagon,
          wagonActive,
        } = displayed;
        for (const runner of view.runners) {
          const ally = runner.team === team;
          if (runner.respawn || (side !== 'either' && (side === 'allies') !== ally)) continue;
          const actor = actors[runner.slot]?.view;
          if (!actor?.root.visible) continue;
          const center = actor.root.position;
          offer(
            runner.slot,
            eligible(runner.slot),
            center.x,
            center.y,
            center.z,
            actor.halfWidth,
            actor.head,
            actor.halfDepth,
          );
        }
        if (side !== 'allies' && wagonActive) {
          offer(
            'wagon',
            eligible('wagon'),
            threeX(wagon.x),
            0,
            wagon.z,
            WAGON_BODY.halfWidth,
            3.25,
            WAGON_BODY.halfDepth,
          );
        }
        return {
          point: directPoint,
          target: exact !== undefined && eligible(exact) ? exact : pick.result(exact),
        };
      },
      projectHealthChange(change) {
        const point = raidHealthAnchor(change, displayed?.view, healthBarAnchor);
        if (!point) return null;
        const anchor = project(point.x, point.y, point.z);
        return Math.abs(anchor.depth) <= 1 &&
          anchor.x >= 0 &&
          anchor.x <= 1 &&
          anchor.y >= 0 &&
          anchor.y <= 1
          ? anchor
          : null;
      },
      cameraPosition: () => gameVector(camera.position),
      viewAspect: () => canvas.clientWidth / Math.max(1, canvas.clientHeight) || 1,
      startRendering(render) {
        if (frame === render) return;
        frame = render;
        let previous = -Infinity;
        const interval = fpsLimit ? 1000 / fpsLimit : 0;
        renderer.setAnimationLoop((now) => {
          if (now - previous + 1 < interval) return;
          previous = now;
          render();
        });
      },
      stopRendering(render) {
        if (frame !== render) return;
        frame = undefined;
        renderer.setAnimationLoop(null);
      },
      dispose,
    };
  }
}
