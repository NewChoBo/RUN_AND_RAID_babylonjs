import { Box3, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import {
  raidHasWagon,
  type RaidAim,
  type RaidTarget,
  type RaidView,
} from '#game/raid/raid-view.ts';
import { WAGON_BODY, wagonCenter, wagonContact } from '#game/raid/arena/wagon.ts';
import { RAID_CAMERA, raidAimPullback, raidCameraPose } from '#game/raid/movement/raid-sight.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import { raidAimFacing } from '#game/raid/movement/raid-facing.ts';
import { heroBodyScale } from '#content/characters/catalogs/hero-scale.ts';
import { presentRaidTakeoffs } from '../../../../presentation/raid/raid-jump-view.ts';
import { raidImpactCameraLift } from '../../../../presentation/raid/raid-camera-impact.ts';
import {
  createRaidEndingView,
  raidVisualRunnerPosition,
} from '../../../../presentation/raid/raid-ending-view.ts';
import { raidEffectSpace } from '../../../../presentation/raid/raid-effect-space.ts';
import { createTargetPicker } from '../../../../presentation/combat/target-pick.ts';
import { graphicsQuality } from '../../device/battle-settings.ts';
import { battlePixelRatio } from '../../rendering/battle-pixel-ratio.ts';
import { groundAimInRange, type ScreenPoint } from '../../rendering/ground-aim.ts';
import type { RaidCourse } from '../../rendering/raid-course.ts';
import { createAimGuide } from '../combat/aim-guide.ts';
import { createCombatEffects } from '../combat/effects.ts';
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
    const pointer = new Vector2();
    const raycaster = new Raycaster();
    const world = new Vector3();
    const screen = new Vector3();
    const bounds = new Box3();
    let view: RaidView | undefined;
    let localSlot = 0;
    let roadTick = 0;
    let ending: { final: RaidView; sample: ReturnType<typeof createRaidEndingView> } | undefined;
    let aim: RaidAim | null = null;
    let pullback = 0;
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

    function ray(cursor: ScreenPoint) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.set(
        ((cursor.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((cursor.clientY - rect.top) / rect.height) * 2,
      );
      raycaster.setFromCamera(pointer, camera);
      return raycaster.ray;
    }
    function project(x: number, y: number, z: number) {
      screen.set(-x, y, z).project(camera);
      return { x: (screen.x + 1) / 2, y: (1 - screen.y) / 2, depth: screen.z };
    }
    function ground(cursor: ScreenPoint, y: number, horizon = false) {
      const aimRay = ray(cursor);
      if (!aimRay) return null;
      const distance =
        aimRay.direction.y < -0.00001
          ? (y - aimRay.origin.y) / aimRay.direction.y
          : horizon
            ? camera.far
            : -1;
      if (distance < 0) return null;
      const hit = aimRay.at(distance, world);
      return { x: -hit.x, z: hit.z };
    }
    function setAim(next: RaidAim | null) {
      aim = next;
      paintAim(aim);
    }
    function draw(
      source: RaidView,
      dt: number,
      subtick: number,
      slot: number,
      outfits: readonly (string | undefined)[],
      waiting?: number,
      endingTicks?: number,
      shake = false,
      immediateJumpSlot: number | null = slot,
    ) {
      resize();
      const presented = presentRaidTakeoffs(source, subtick, immediateJumpSlot);
      view = presented;
      localSlot = slot;
      const final = ending?.final ?? source;
      const now = presented.tick + subtick;
      roadTick = ending ? final.tick : now;
      const positions = presented.runners.map((runner) =>
        raidVisualRunnerPosition(runner, subtick, !!ending),
      );
      const player = presented.runners[slot]!;
      const focus = ending
        ? raidVisualRunnerPosition(final.runners[slot]!, 0, true)
        : positions[slot]!;
      const heights = presented.runners.map((runner) => raidRunnerHeight(runner, subtick));
      for (const runner of presented.runners) {
        const point = positions[runner.slot]!;
        const actor = actorFor(runner.slot, runner.hero, outfits[runner.slot]);
        actor.draw(
          runner,
          point,
          presented,
          subtick,
          dt,
          slot,
          (target) => {
            if (target === 'wagon' && raidHasWagon(final)) return wagonContact(point, roadTick);
            const opponent = typeof target === 'number' ? presented.runners[target] : undefined;
            if (!opponent) return final.actionTargetPoint?.(runner.slot, target);
            if (opponent.respawn || opponent.slot === runner.slot) return;
            if (
              opponent.team !== player.team &&
              (opponent.heroView.concealedUntil ?? 0) > presented.tick
            )
              return;
            return positions[opponent.slot];
          },
          waiting,
          runner.slot === slot && aim ? raidAimFacing(aim) : undefined,
          endingTicks === undefined ? undefined : endingTicks / runner.tickRate,
        );
      }
      for (let i = presented.runners.length; i < actors.length; i++) actors[i]?.view.hide();
      if (!final.result) {
        const goal = player.respawn ? 0 : raidAimPullback(aim?.kind);
        pullback =
          reducedMotion.matches || Math.abs(goal - pullback) < 0.01
            ? goal
            : goal + (pullback - goal) * Math.exp(-dt / 0.1);
      }
      const pose = raidCameraPose(focus, pullback);
      const lift =
        shake && !reducedMotion.matches && !aim && waiting === undefined && !final.result
          ? raidImpactCameraLift(presented.healthChanges, now, slot)
          : 0;
      camera.position.set(-pose.eye.x, pose.eye.y + lift, pose.eye.z);
      camera.lookAt(-pose.look.x, pose.look.y + lift, pose.look.z);
      camera.updateMatrixWorld();
      paintArena(
        presented,
        roadTick,
        subtick,
        slot,
        focus.z,
        final.result?.reason === 'destruction' ? endingTicks : undefined,
        reducedMotion.matches,
      );
      paintEffects(
        presented,
        subtick,
        positions,
        (index) => heights[index] ?? 0,
        camera,
        reducedMotion.matches,
      );
      renderer.render(scene, camera);
    }

    return {
      prepareRunner: (hero, outfit, slot = 0) => actorFor(slot, hero, outfit).ready,
      render(source, dt, subtick, slot, outfits, waiting, shake, immediateJumpSlot) {
        ending = undefined;
        draw(source, dt, subtick, slot, outfits, waiting, undefined, shake, immediateJumpSlot);
      },
      renderEnding(final, elapsed, dt, slot, outfits, immediateJumpSlot) {
        if (ending?.final !== final) {
          ending = { final, sample: createRaidEndingView(final) };
          setAim(null);
        }
        const age = Math.max(0, elapsed);
        draw(
          ending.sample(age),
          dt,
          age % 1,
          slot,
          outfits,
          undefined,
          age,
          false,
          immediateJumpSlot,
        );
      },
      showAim: setAim,
      placement(cursor, caster, range) {
        const aimRay = ray(cursor);
        if (!aimRay) return { point: { ...caster } };
        const { origin, direction } = aimRay;
        const { point, limited } = groundAimInRange(
          { x: -origin.x, y: origin.y, z: origin.z },
          { x: -direction.x, y: direction.y, z: direction.z },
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
      directionPoint: (cursor) => ground(cursor, 1, true),
      pickTarget(cursor, side, radius, eligible) {
        const point = ground(cursor, 0);
        const aimRay = ray(cursor);
        if (!aimRay || !view) return { point };
        const rect = canvas.getBoundingClientRect();
        const pick = createTargetPicker<RaidTarget>(rect, cursor, radius);
        let exact: RaidTarget | undefined;
        let directPoint = point;
        let exactDepth = point
          ? world.set(-point.x, 0, point.z).distanceToSquared(aimRay.origin)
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
              directPoint = { x: -hit.x, z: hit.z };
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
                const coords = project(-px, py, pz);
                if (Math.abs(coords.depth) > 1) continue;
                left = Math.min(left, rect.left + rect.width * coords.x);
                right = Math.max(right, rect.left + rect.width * coords.x);
                top = Math.min(top, rect.top + rect.height * coords.y);
                bottom = Math.max(bottom, rect.top + rect.height * coords.y);
                depth = Math.min(depth, coords.depth);
              }
          pick.offer(target, allowed, { left, right, top, bottom }, depth);
        }
        const team = view.runners[localSlot]!.team;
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
        if (side !== 'allies' && raidHasWagon(ending?.final ?? view)) {
          const wagon = wagonCenter(roadTick);
          offer(
            'wagon',
            eligible('wagon'),
            -wagon.x,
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
        const runner =
          change.displayTick !== undefined && typeof change.target === 'number'
            ? view?.runners[change.target]
            : undefined;
        if (runner?.respawn) return null;
        const bar =
          typeof change.target === 'number'
            ? (actors[change.target]?.view.head ?? 2.2 * heroBodyScale) + 0.35
            : 3.75;
        const anchor = project(
          runner?.x ?? change.x,
          (runner ? raidRunnerHeight(runner) : change.elevation) + bar,
          runner?.z ?? change.z,
        );
        return Math.abs(anchor.depth) <= 1 &&
          anchor.x >= 0 &&
          anchor.x <= 1 &&
          anchor.y >= 0 &&
          anchor.y <= 1
          ? anchor
          : null;
      },
      cameraPosition: () => ({ x: -camera.position.x, y: camera.position.y, z: camera.position.z }),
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
