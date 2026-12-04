import { Color3, Color4, MeshBuilder, Scene, Vector3, type AbstractEngine } from '@babylonjs/core';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import { RAID_COURSE_LIGHTING } from '#content/raid/arena/course-lighting.ts';
import {
  createRaidPresentation,
  raidHealthAnchor,
  type RaidPresentationFrame,
} from '#presentation/raid/raid-presentation.ts';
import { createRaidWagonVisual } from './arena/raid-wagon-visual.ts';
import { raidMaterial } from './effects/raid-material.ts';
import type { RaidHealthChange } from '#game/raid/raid-view.ts';
import { createRaidActor } from './actors/raid-actor.ts';
import { createRaidTrainingDummy } from './training/raid-training-dummy.ts';
import { createRaidTrainingGallery } from './training/raid-training-gallery.ts';
import { createRaidTeamPings } from './arena/raid-team-pings.ts';
import { createRunnerBearings } from './actors/raid-runner-bearings.ts';
import { HERO_BODY_SCALE } from '../actors/hero-appearance.ts';
import {
  addressRendererChoice,
  createRenderRuntime,
} from '@run-and-raid/engine-driver-babylon/renderer.ts';
import { createSceneCamera } from '@run-and-raid/engine-driver-babylon/scene-camera.ts';
import { createViewportProjection } from '../rendering/viewport-projection.ts';
import { createSceneViewport } from '../rendering/scene-viewport.ts';
import { createBattleGraphics } from '../rendering/battle-graphics.ts';
import { observeBattleResolution } from '@run-and-raid/engine-driver-babylon/battle-resolution.ts';
import { battleLightingSpec } from '#presentation/rendering/battle-lighting-levels.ts';
import { graphicsQuality, observeGraphicsSettings } from '../../device/battle-settings.ts';
import { battlePixelRatio } from '../../rendering/battle-pixel-ratio.ts';
import { raidSunShadowProfile } from './arena/raid-shadow-profile.ts';
import { setRaidSurfaceQuality } from './arena/raid-surface-light.ts';
import { createRaidCounterVisual } from './arena/raid-counter-visual.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { hitTarget, nearestTarget, type AimTargetBody } from '../aim/target-pick.ts';
import { createAimGuide } from '../aim/aim-guide.ts';
import { createRaidCauseway } from './arena/raid-causeway.ts';
import { createRaidHorizon } from './arena/raid-horizon.ts';
import { RAID_BASIC_HALF_ANGLE, RAID_CAMERA } from '#game/raid/movement/raid-sight.ts';
import {
  type RaidHero,
  raidBasicReach,
  type RaidPoint,
  type RaidView,
  type RaidTarget,
} from '#game/raid/raid-match.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import type { RaidCourse } from '../../rendering/raid-course.ts';
import { pickGroundAim, pointOnAimPlane } from '#presentation/combat/ground-aim.ts';
import type { ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';

/** The lobby can be used before a renderer or animation loop exists. */
export async function openRaidCourse(
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
  onResize: () => void,
  signal: AbortSignal,
): Promise<RaidCourse> {
  signal.throwIfAborted();
  const { engine, runtime } = await createRenderRuntime(canvas, {
    fpsLimit,
    ...addressRendererChoice(),
  });
  let abort: (() => void) | undefined;
  try {
    signal.throwIfAborted();
    const cancelled = new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    });
    const course = await Promise.race([createRaidCourse(engine, canvas), cancelled]);
    signal.throwIfAborted();
    engine.onResizeObservable.add(onResize);
    return {
      ...course,
      ...runtime,
    };
  } catch (error) {
    runtime.dispose();
    throw error;
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
  }
}

/** The course scrolls past the formation. Picking returns the same wagon-relative metres as the rules. */
async function createRaidCourse(engine: AbstractEngine, canvas: HTMLCanvasElement) {
  const scene = new Scene(engine);
  // The HUD marks claimed touches as handled. Let ordinary canvas clicks reach the course picker.
  scene.preventDefaultOnPointerDown = false;
  // Gameplay picks its own target bodies after the HUD has handled the gesture.
  scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
  scene.clearColor = new Color4(0.49, 0.72, 0.87, 1);
  const lighting = RAID_COURSE_LIGHTING;
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = new Color3(...lighting.fog.color);
  const { camera, setPose } = createSceneCamera(scene, 'chase camera', RAID_CAMERA, {
    x: 0,
    y: 6.7,
    z: -12,
  });
  // The raid reads the device settings itself until it moves onto a stage driver.
  observeBattleResolution(canvas, engine, (width, height) =>
    battlePixelRatio(width, height, window.devicePixelRatio, graphicsQuality()),
  );
  const graphics = createBattleGraphics(
    scene,
    camera,
    battleLightingSpec(lighting),
    raidSunShadowProfile(),
  );
  const { shadows } = graphics;
  scene.onDisposeObservable.addOnce(
    observeGraphicsSettings((settings) => {
      graphics.setLook(settings);
      setRaidSurfaceQuality(scene, settings.quality);
    }),
  );
  const blue = raidMaterial(scene, 'allied ward', '#61dad0', 0.65),
    red = raidMaterial(scene, 'rival ward', '#ff667a', 0.65);
  const { ground, gate, update: drawCauseway } = createRaidCauseway(scene, shadows);
  const horizon = createRaidHorizon(scene, gate);
  const wagon = createRaidWagonVisual(scene, shadows);
  void wagon.loadCommander().catch(() => {
    // Keep the temporary rig if the optional asset cannot be loaded.
  });
  const alliedBodies: AimTargetBody[] = [];
  const rivalBodies: AimTargetBody[] = [];
  const shadowMat = raidMaterial(scene, 'runner contact shade', '#1a1b23');
  shadowMat.alpha = 0.55;
  const actors = new Map<RaidHero, ReturnType<typeof createRaidActor>>();
  const activeActors: ReturnType<typeof createRaidActor>[] = [];
  const effects = createCombatEffects(scene, {
    hasBladeTrail: (hero) => actors.get(hero)?.hasBladeTrail ?? false,
    shoulders: (hero) => actors.get(hero)?.dashShoulders,
    ...raidEffectSpace,
    rigFor: (slot) => activeActors[slot]?.facingNode,
    barHeight,
  });
  const drawCounter = createRaidCounterVisual(scene);
  const drawTeamPings = createRaidTeamPings(scene);
  const localRing = raidMaterial(scene, 'local runner ring', '#94bd42', 1);
  localRing.disableLighting = true;
  const drawRunnerBearings = createRunnerBearings(scene);
  const edge = Array.from({ length: 33 }, (_, i) => {
    const angle = RAID_BASIC_HALF_ANGLE * (i / 16 - 1);
    return new Vector3(Math.sin(angle), 0, Math.cos(angle));
  });
  const basicRange = MeshBuilder.CreateLines(
    'basic attack range',
    { points: [Vector3.Zero(), ...edge, Vector3.Zero()] },
    scene,
  );
  basicRange.color = Color3.FromHexString('#98dccd');
  basicRange.alpha = 0.62;
  basicRange.isPickable = false;
  const drawAim = createAimGuide(scene);
  await scene.whenReadyAsync();
  const project = createViewportProjection(scene, camera);
  const viewport = createSceneViewport(camera, canvas);
  let displayedView: RaidView | undefined;
  let practiceDummy: ReturnType<typeof createRaidTrainingDummy> | undefined;
  let trainingGallery: ReturnType<typeof createRaidTrainingGallery> | undefined;
  function barHeight(slot: number) {
    if (slot === displayedView?.training?.dummySlot && practiceDummy) return practiceDummy.height;
    const runner = displayedView?.runners[slot];
    return (runner && actors.get(runner.hero)?.barHeight) ?? 2.2 * HERO_BODY_SCALE;
  }
  function projectHealthChange(change: RaidHealthChange) {
    const anchor = raidHealthAnchor(change, displayedView, healthBarAnchor);
    return anchor ? project(anchor.x, anchor.y, anchor.z) : null;
  }
  const healthBarAnchor = (slot: number) => barHeight(slot) + 0.15 * HERO_BODY_SCALE;
  let displayedMatch: RaidView | undefined;
  function actorFor(hero: RaidHero) {
    let actor = actors.get(hero);
    if (!actor) {
      actor = createRaidActor(scene, hero, blue, red, shadowMat, shadows);
      actors.set(hero, actor);
    }
    return actor;
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const presentation = createRaidPresentation(draw, drawAim, () => reducedMotion.matches);
  function draw(frame: RaidPresentationFrame) {
    const {
      view,
      match,
      player,
      slot,
      dt,
      subtick,
      outfits,
      positions,
      decoys,
      focus: runnerPosition,
      frameTick,
      roadTick,
      wagon: carriage,
      wagonActive,
      wagonHitAge,
      wreckTicks,
      aimKind,
      aimFacing,
      endingTicks,
      waitingSeconds,
      reducedMotion,
      fogOffset,
      camera: pose,
    } = frame;
    displayedView = view;
    const localTeam = player.team;
    const flash = Math.max(0, 1 - wagonHitAge / 3) * (reducedMotion ? 0.22 : 0.65);
    if (wagonActive) {
      wagon.draw(carriage, roadTick, flash, wreckTicks, reducedMotion);
      wagon.drawCommander(wreckTicks === undefined ? frameTick : roadTick, view.hazard, {
        reducedMotion,
        idleTick:
          wreckTicks !== undefined
            ? roadTick
            : waitingSeconds === undefined
              ? frameTick
              : waitingSeconds * RAID_HZ,
        hitAge: wagonHitAge - (wreckTicks === undefined ? 0 : frameTick - roadTick),
      });
    }
    drawCauseway(runnerPosition.z, roadTick, frameTick);
    horizon.position.z = runnerPosition.z;
    if (view.training) {
      trainingGallery ??= createRaidTrainingGallery(scene);
      trainingGallery.draw(view, runnerPosition, subtick, reducedMotion);
    } else trainingGallery?.hide();
    drawRunnerBearings(
      view,
      positions,
      slot,
      waitingSeconds === undefined && !match.result,
      subtick,
    );
    basicRange.setEnabled(!aimKind && !player.respawn && !match.result);
    basicRange.position.set(runnerPosition.x, 0.065, runnerPosition.z);
    basicRange.scaling.setAll(raidBasicReach(player, view.tick));
    if (displayedMatch !== match) {
      alliedBodies.length = rivalBodies.length = 0;
      wagon.setVisible(wagonActive);
      practiceDummy?.hide();
      if (wagonActive) rivalBodies.push(wagon.body);
      for (const actor of actors.values()) actor.hide();
      activeActors.length = 0;
      for (const { hero, slot: target, team } of view.runners) {
        if (target === match.training?.dummySlot) {
          practiceDummy ??= createRaidTrainingDummy(scene, shadows);
          rivalBodies.push({ target, meshes: practiceDummy.meshes });
          continue;
        }
        const actor = actorFor(hero);
        activeActors[target] = actor;
        actor.prepareModel(outfits[target]);
        (team === localTeam ? alliedBodies : rivalBodies).push({ target, meshes: [actor.hit] });
      }
      displayedMatch = match;
    }
    for (const r of view.runners) {
      if (r.slot === match.training?.dummySlot) {
        const lastHit = view.healthChanges.reduce(
          (last, change) =>
            change.target === r.slot && change.amount < 0 ? Math.max(last, change.tick) : last,
          -Infinity,
        );
        practiceDummy!.draw(
          positions[r.slot]!,
          raidRunnerHeight(r, subtick),
          frameTick - lastHit,
          reducedMotion,
        );
        continue;
      }
      activeActors[r.slot]!.draw(
        r,
        positions[r.slot]!,
        view.actions,
        view.tick,
        subtick,
        dt,
        localTeam,
        (target) => frame.targetPoint(r.slot, target),
        waitingSeconds,
        r.slot === slot && !match.result ? aimFacing : undefined,
        endingTicks === undefined ? undefined : endingTicks / RAID_HZ,
        r.slot === slot && !match.result ? localRing : undefined,
        decoys[r.slot],
      );
    }
    effects(view, subtick, outfits, localTeam, reducedMotion, roadTick, positions);
    drawTeamPings(view, positions, subtick, slot, barHeight, carriage, wagon.markerHeight);
    const hazard = view.hazard;
    drawCounter(hazard, subtick, endingTicks === undefined ? subtick : 0, reducedMotion);
    scene.fogStart = lighting.fog.startMetres + fogOffset;
    scene.fogEnd = lighting.fog.endMetres + fogOffset;
    setPose(pose);
    scene.render();
  }
  function directionPoint(event: ScreenPoint): RaidPoint | null {
    const rect = canvas.getBoundingClientRect();
    const ray = scene.createPickingRay(
      event.clientX - rect.left,
      event.clientY - rect.top,
      null,
      camera,
    );
    return pointOnAimPlane(ray.origin, ray.direction, 1, camera.maxZ);
  }
  function pickTarget(
    event: ScreenPoint,
    side: 'allies' | 'enemies' | 'either',
    radius: number,
    eligible: (target: RaidTarget) => boolean,
  ) {
    const bounds = canvas.getBoundingClientRect();
    const ray = scene.createPickingRay(
      event.clientX - bounds.left,
      event.clientY - bounds.top,
      null,
      camera,
    );
    const bodies =
      side === 'either'
        ? [...rivalBodies, ...alliedBodies]
        : side === 'allies'
          ? alliedBodies
          : rivalBodies;
    const hit = hitTarget(ray, ground, bodies);
    if (hit.target !== undefined && eligible(hit.target)) return hit;
    const target = nearestTarget(scene, bodies, bounds, event, radius, eligible, hit.target);
    return { target, point: hit.point };
  }
  return {
    ...presentation,
    prepareRunner: async (hero: RaidHero, outfit?: string) => actorFor(hero).prepareModel(outfit),
    projectHealthChange,
    placement: (event: ScreenPoint, caster: RaidPoint, range: number) =>
      pickGroundAim(viewport, event, caster, range) ?? { point: { ...caster } },
    directionPoint,
    pickTarget,
    cameraPosition: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
    viewAspect: () => engine.getAspectRatio(camera),
  };
}
