import {
  Color3,
  Color4,
  DirectionalLight,
  FreeCamera,
  HemisphericLight,
  Matrix,
  MeshBuilder,
  Scene,
  Vector3,
  type AbstractEngine,
} from '@babylonjs/core';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import { createRaidEndingView, raidVisualRunnerPosition } from './arena/raid-ending-view.ts';
import { presentRaidTakeoffs } from '../../../features/raid/battle/raid-jump-view.ts';
import { createRaidWagonVisual } from './arena/raid-wagon-visual.ts';
import { raidMaterial } from './effects/raid-material.ts';
import { raidHasWagon, type RaidHealthChange } from '../../../game/raid/raid-view.ts';
import { createRaidActor } from './actors/raid-actor.ts';
import { createRaidTrainingDummy } from '../../../features/raid/training/raid-training-dummy.ts';
import { createRaidTrainingGallery } from '../../../features/raid/training/raid-training-gallery.ts';
import { createQuarryMarks } from '../../../features/raid/characters/swift/raid-quarry-mark.ts';
import { createRaidHealingEffects } from '../../../features/raid/combat-feedback/raid-healing-effects.ts';
import { createRaidFrozeEffects } from '../../../features/raid/characters/froze/raid-froze-effects.ts';
import { createRaidHammerThrow } from '../../../features/raid/characters/hammer/raid-hammer-throw.ts';
import { createRaidStatusEffects } from '../../../features/raid/combat-feedback/raid-status-effects.ts';
import { createRaidTeamPings } from '../../../features/raid/ping/raid-team-pings.ts';
import { createRunnerBearings } from '../../../features/raid/battle/raid-runner-bearings.ts';
import { RAID_RUNNER_SCALE } from './actors/hero-appearance.ts';
import { createRenderer } from '../rendering/renderer.ts';
import { observeRaidResolution } from './arena/raid-resolution.ts';
import { observeGraphicsQuality } from '../../browser/device/battle-settings.ts';
import { createRaidSunShadows } from './arena/raid-sun-shadows.ts';
import { setRaidSurfaceQuality } from './arena/raid-surface-light.ts';
import { createRaidCounterVisual } from './arena/raid-counter-visual.ts';
import { raidImpactCameraLift } from '../../../features/raid/combat-feedback/raid-camera-impact.ts';
import { createRaidEffects } from './effects/raid-effects.ts';
import {
  hitRaidTarget,
  nearestRaidTarget,
  type RaidTargetBody,
} from '../../../features/raid/aim/raid-target-pick.ts';
import { createRaidAimGuide } from '../../../features/raid/aim/raid-aim-guide.ts';
import { raidAimFacing } from '../../../game/raid/movement/raid-facing.ts';
import { pickRaidGroundAim } from '../../../features/raid/aim/raid-ground-aim.ts';
import { createRaidCauseway } from './arena/raid-causeway.ts';
import { createRaidHorizon } from './arena/raid-horizon.ts';
import { loadInkApparition } from '../chapter/chapter-creatures.ts';
import { RAID_COUNTERS } from '../../../game/raid/arena/raid-boss.ts';
import { wagonCenter } from '../../../game/raid/arena/wagon.ts';
import {
  RAID_BASIC_HALF_ANGLE,
  RAID_CAMERA,
  raidAimPullback,
  raidCameraPose,
} from '../../../game/raid/movement/raid-sight.ts';
import {
  type RaidHero,
  raidBasicReach,
  raidRunnerHeight,
  type RaidAim,
  type RaidPoint,
  type RaidView,
  type RaidTarget,
} from '../../../game/raid/raid-match.ts';

/** The lobby can be used before a renderer or animation loop exists. */
export async function openRaidCourse(
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
  onResize: () => void,
) {
  const engine = await createRenderer(canvas, new URLSearchParams(location.search), {
    antialias: true,
  });
  engine.maxFPS = fpsLimit ?? undefined;
  try {
    observeRaidResolution(canvas, engine);
    const course = await createRaidCourse(engine, canvas);
    engine.onResizeObservable.add(onResize);
    return {
      ...course,
      startRendering: (frame: () => void) => engine.runRenderLoop(frame),
      stopRendering: (frame: () => void) => engine.stopRenderLoop(frame),
    };
  } catch (error) {
    engine.dispose();
    throw error;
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
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = new Color3(0.63, 0.72, 0.77);
  const camera = new FreeCamera('chase camera', new Vector3(0, 6.7, -12), scene);
  camera.fov = RAID_CAMERA.fov;
  camera.minZ = RAID_CAMERA.near;
  camera.maxZ = RAID_CAMERA.far;
  const fill = new HemisphericLight('canyon skylight', Vector3.Up(), scene);
  fill.diffuse = new Color3(0.85, 0.89, 0.94);
  fill.groundColor = new Color3(0.32, 0.26, 0.19);
  fill.intensity = 0.83;
  const sun = new DirectionalLight('low warm sidelight', new Vector3(0.55, -0.9, 0.32), scene);
  sun.diffuse = new Color3(1, 0.91, 0.73);
  sun.intensity = 0.93;
  const shadows = createRaidSunShadows(sun);
  const stopObservingQuality = observeGraphicsQuality((quality) => {
    setRaidSurfaceQuality(scene, quality);
    shadows.setEnabled(quality === 'high');
  });
  scene.onDisposeObservable.addOnce(stopObservingQuality);
  const blue = raidMaterial(scene, 'allied ward', '#61dad0', 0.65),
    red = raidMaterial(scene, 'rival ward', '#ff667a', 0.65);
  const { ground, gate, update: drawCauseway } = createRaidCauseway(scene);
  const horizon = createRaidHorizon(scene, gate);
  const wagon = createRaidWagonVisual(scene, red, shadows);
  let boss: Awaited<ReturnType<typeof loadInkApparition>> | undefined;
  // A missing decorative model must not prevent joining a running match.
  void loadInkApparition(scene, wagon.commander).then(
    (model) => {
      if (scene.isDisposed) return;
      boss = model;
      // The animated cloak and fingers share the wagon's target and one inexpensive pick volume.
      wagon.addCommanderTarget();
    },
    () => wagon.commander.setEnabled(false),
  );
  const alliedBodies: RaidTargetBody[] = [];
  const rivalBodies: RaidTargetBody[] = [];
  const shadowMat = raidMaterial(scene, 'runner contact shade', '#1a1b23');
  shadowMat.alpha = 0.55;
  const actors = new Map<RaidHero, ReturnType<typeof createRaidActor>>();
  const activeActors: ReturnType<typeof createRaidActor>[] = [];
  const lightningOrb = MeshBuilder.CreateSphere(
    'Jade lightning orb',
    { diameter: 0.31, segments: 12 },
    scene,
  );
  lightningOrb.material = raidMaterial(scene, 'Jade orb light', '#8aeaff', 1);
  lightningOrb.isPickable = false;
  lightningOrb.setEnabled(false);
  const effects = createRaidEffects(
    scene,
    (hero) => actors.get(hero)?.hasBladeTrail ?? false,
    (hero) => actors.get(hero)?.dashShoulders,
  );
  const drawCounter = createRaidCounterVisual(scene);
  const drawTeamPings = createRaidTeamPings(scene);
  const drawQuarryMarks = createQuarryMarks(scene);
  const drawHealing = createRaidHealingEffects(scene);
  const drawFroze = createRaidFrozeEffects(scene);
  const drawHammer = createRaidHammerThrow(scene, (slot) => activeActors[slot]?.facingNode);
  const drawStatus = createRaidStatusEffects(scene);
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
  const drawAim = createRaidAimGuide(scene);
  let aimKind: RaidAim['kind'] | undefined;
  let aimFacing: number | undefined;
  function showAim(aim: RaidAim | null) {
    aimKind = aim?.kind;
    aimFacing = aim ? raidAimFacing(aim) : undefined;
    canvas.classList.toggle('raid-placement-aim', aimKind === 'field' || aimKind === 'leap');
    drawAim(aim);
  }
  await scene.whenReadyAsync();
  const look = new Vector3();
  const impact = new Vector3();
  const projected = new Vector3();
  let displayedView: RaidView | undefined;
  let practiceDummy: ReturnType<typeof createRaidTrainingDummy> | undefined;
  let trainingGallery: ReturnType<typeof createRaidTrainingGallery> | undefined;
  function barHeight(slot: number) {
    if (slot === displayedView?.training?.dummySlot && practiceDummy) return practiceDummy.height;
    const runner = displayedView?.runners[slot];
    return (runner && actors.get(runner.hero)?.barHeight) ?? 2.2 * RAID_RUNNER_SCALE;
  }
  function projectHealthChange(change: RaidHealthChange) {
    const recipient =
      change.displayTick !== undefined && change.target !== 'wagon'
        ? displayedView?.runners[change.target]
        : undefined;
    if (recipient?.respawn) return null;
    impact.set(
      recipient?.x ?? change.x,
      (recipient ? raidRunnerHeight(recipient) : change.elevation) +
        (change.target === 'wagon' ? 3.75 : barHeight(change.target) + 0.15 * RAID_RUNNER_SCALE),
      recipient?.z ?? change.z,
    );
    // Project into the normalized canvas viewport, independently of the drawing-buffer density.
    Vector3.ProjectToRef(
      impact,
      Matrix.IdentityReadOnly,
      scene.getTransformMatrix(),
      camera.viewport,
      projected,
    );
    const { x, y, z } = projected;
    return z >= 0 && z <= 1 && x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
  }
  let displayedMatch: RaidView | undefined;
  function actorFor(hero: RaidHero) {
    let actor = actors.get(hero);
    if (!actor) {
      actor = createRaidActor(scene, hero, blue, red, shadowMat, shadows);
      actors.set(hero, actor);
    }
    return actor;
  }
  let pullback = 0;
  let ending: { final: RaidView; sample: ReturnType<typeof createRaidEndingView> } | undefined;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function draw(
    source: RaidView,
    dt: number,
    subtick: number,
    slot = 0,
    outfits: readonly (string | undefined)[] = [],
    waitingSeconds?: number,
    endingTicks?: number,
    cameraShake = false,
    immediateJumpSlot: number | null = slot,
  ) {
    const view = presentRaidTakeoffs(source, subtick, immediateJumpSlot);
    displayedView = view;
    const player = view.runners[slot]!;
    const localTeam = player.team;
    const frameTick = view.tick + subtick;
    // Linger and debris have their own clock while the chase camera and track stay at the verdict.
    const match = ending?.final ?? source;
    const roadTick = ending ? match.tick : frameTick;
    const carriage = wagonCenter(roadTick);
    const lastHit = view.healthChanges.reduce(
      (tick, change) =>
        change.target === 'wagon' && change.amount < 0 ? Math.max(tick, change.tick) : tick,
      -Infinity,
    );
    const flash =
      Math.max(0, 1 - (frameTick - lastHit) / 3) * (reducedMotion.matches ? 0.22 : 0.65);
    const wreckTicks = match.result?.reason === 'destruction' ? endingTicks : undefined;
    const wagonActive = raidHasWagon(match);
    if (wagonActive) wagon.draw(carriage, roadTick, flash, wreckTicks);
    const positions = view.runners.map((r) => raidVisualRunnerPosition(r, subtick, !!ending));
    const runnerPosition = ending
      ? raidVisualRunnerPosition(match.runners[slot]!, 0, true)
      : positions[player.slot]!;
    drawCauseway(runnerPosition.z, roadTick, frameTick);
    horizon.position.z = runnerPosition.z;
    if (view.training && !view.training.tutorial) {
      trainingGallery ??= createRaidTrainingGallery(scene);
      trainingGallery.draw(view, runnerPosition, subtick, reducedMotion.matches);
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
      pullback = 0;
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
          reducedMotion.matches,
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
        waitingSeconds,
        r.slot === slot && !match.result ? aimFacing : undefined,
        endingTicks === undefined ? undefined : endingTicks / RAID_HZ,
        r.slot === slot && !match.result ? localRing : undefined,
      );
    }
    effects(view, subtick, outfits, localTeam, reducedMotion.matches, roadTick);
    const jade = view.runners.find((r) => r.hero === 'jade' && !r.respawn);
    lightningOrb.setEnabled(!!jade);
    if (jade) {
      const carrier = view.runners[jade.lastWard ?? jade.slot]!;
      const p = positions[carrier.slot]!;
      lightningOrb.position.set(p.x, 2 + raidRunnerHeight(carrier, subtick), p.z);
    }
    drawQuarryMarks(view, positions, subtick, barHeight);
    drawHealing(view, positions, subtick, localTeam, barHeight, reducedMotion.matches, roadTick);
    drawFroze(view, positions, subtick, localTeam, reducedMotion.matches);
    drawHammer(view, subtick, reducedMotion.matches);
    drawStatus(view, positions, subtick, localTeam, barHeight, reducedMotion.matches);
    drawTeamPings(view, positions, subtick, slot, barHeight, carriage, boss ? 5.85 : 4.4);
    const hazard = view.hazard;
    if (boss && wagonActive && wreckTicks === undefined) {
      const elapsed = hazard ? view.tick + subtick - hazard.startedAt : 0;
      const timing = hazard && RAID_COUNTERS[hazard.kind];
      const windupTicks = hazard?.windupTicks ?? timing?.windup ?? 0;
      const activeTicks = hazard?.activeTicks ?? timing?.active ?? 0;
      const winding = elapsed < windupTicks;
      const releasing = elapsed < windupTicks + activeTicks;
      boss.pose(dt, false, 0, {
        kind: 'ranged',
        phase: winding ? 'windup' : releasing ? 'recovery' : 'ready',
        progress: winding
          ? elapsed / windupTicks
          : releasing
            ? (elapsed - windupTicks) / activeTicks
            : 0,
      });
    }
    drawCounter(hazard, subtick, ending ? 0 : subtick, reducedMotion.matches);
    if (!match.result) {
      const goal = player.respawn ? 0 : raidAimPullback(aimKind);
      // Only the live chase changes zoom. Closing the aim guide at the verdict preserves framing.
      pullback =
        reducedMotion.matches || Math.abs(goal - pullback) < 0.01
          ? goal
          : goal + (pullback - goal) * Math.exp(-dt / 0.1);
    }
    const pose = raidCameraPose(runnerPosition, pullback);
    const lift =
      cameraShake &&
      !reducedMotion.matches &&
      !aimKind &&
      waitingSeconds === undefined &&
      !match.result
        ? raidImpactCameraLift(view.healthChanges, frameTick, slot)
        : 0;
    // Keep the wagon readable when the runner brakes far behind it.
    const fogOffset = pullback + Math.max(0, carriage.z - runnerPosition.z - 36);
    scene.fogStart = 31 + fogOffset;
    scene.fogEnd = 115 + fogOffset;
    camera.position.copyFromFloats(pose.eye.x, pose.eye.y + lift, pose.eye.z);
    look.set(pose.look.x, pose.look.y + lift, pose.look.z);
    camera.setTarget(look);
    scene.render();
  }
  type ScreenPoint = Pick<PointerEvent, 'clientX' | 'clientY'>;
  function directionPoint(event: ScreenPoint): RaidPoint | null {
    const rect = canvas.getBoundingClientRect();
    const ray = scene.createPickingRay(
      event.clientX - rect.left,
      event.clientY - rect.top,
      null,
      camera,
    );
    if (ray.direction.y >= -0.00001)
      return {
        x: ray.origin.x + ray.direction.x * camera.maxZ,
        z: ray.origin.z + ray.direction.z * camera.maxZ,
      };
    const t = (1 - ray.origin.y) / ray.direction.y;
    return t < 0
      ? null
      : { x: ray.origin.x + t * ray.direction.x, z: ray.origin.z + t * ray.direction.z };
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
    const hit = hitRaidTarget(ray, ground, bodies);
    if (hit.target !== undefined && eligible(hit.target)) return hit;
    const target = nearestRaidTarget(scene, bodies, bounds, event, radius, eligible, hit.target);
    return { target, point: hit.point };
  }
  return {
    render(
      view: RaidView,
      dt: number,
      subtick: number,
      slot = 0,
      outfits: readonly (string | undefined)[] = [],
      waitingSeconds?: number,
      cameraShake = false,
      immediateJumpSlot: number | null = slot,
    ) {
      ending = undefined;
      draw(
        view,
        dt,
        subtick,
        slot,
        outfits,
        waitingSeconds,
        undefined,
        cameraShake,
        immediateJumpSlot,
      );
    },
    renderEnding(
      final: RaidView,
      elapsedTicks: number,
      dt: number,
      slot: number,
      outfits: readonly (string | undefined)[],
      immediateJumpSlot: number | null = slot,
    ) {
      if (ending?.final !== final) {
        ending = { final, sample: createRaidEndingView(final) };
        showAim(null);
      }
      const age = Math.max(0, elapsedTicks);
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
    prepareRunner: (hero: RaidHero, outfit?: string) => actorFor(hero).prepareModel(outfit),
    projectHealthChange,
    placement: (event: ScreenPoint, caster: RaidPoint, range: number) =>
      pickRaidGroundAim(camera, canvas.getBoundingClientRect(), event, caster, range),
    directionPoint,
    pickTarget,
    showAim,
    cameraPosition: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
    viewAspect: () => engine.getAspectRatio(camera),
  };
}
