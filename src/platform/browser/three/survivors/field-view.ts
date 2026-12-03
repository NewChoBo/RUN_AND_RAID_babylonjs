import { createTargetPicker } from '#presentation/combat/target-pick.ts';
import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SphereGeometry,
  TextureLoader,
  Vector3,
} from 'three';
import { slime } from '#game/survivors/slime.ts';
import { healthMeter } from '#presentation/combat/health-display.ts';
import { createCombatHealthBar } from '../actors/health-bar.ts';
import { addSurvivalTerrain } from './terrain.ts';
import { createAimGuide } from '../combat/aim-guide.ts';
import { createFxHomingSampler } from '#presentation/combat/effect-space.ts';
import { createCombatEffects } from '../combat/effects.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import {
  slimeHeadHeight,
  survivalGroundTexture,
  survivalSlimeModel,
} from '#content/survivors/field-assets.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import { createSurvivalPlayerPresentation } from '#presentation/survivors/survival-player-presentation.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { createGameViewport, threeX, threeYaw } from '../game-coordinates.ts';
import {
  survivalSlimeFrame,
  survivalTargetHit,
} from '#presentation/survivors/survival-actor-frame.ts';
import { createRenderRuntime } from '../rendering/renderer.ts';
import { createSceneCamera } from '../rendering/scene-camera.ts';
import type { SurvivalView, SurvivalViewSource } from '../../rendering/survival-view.ts';

export async function createSurvivalView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  practice: SurvivalViewSource,
): Promise<SurvivalView> {
  signal.throwIfAborted();
  const [heroModel, enemyModel, groundTexture] = await Promise.all([
    loadActorModel(heroModelSource(practice.hero).url, 1, signal),
    practice.encounter === 'slime'
      ? loadActorModel(survivalSlimeModel.url, survivalSlimeModel.scale, signal)
      : undefined,
    new TextureLoader().loadAsync(survivalGroundTexture).then((texture) => {
      if (signal.aborted) texture.dispose();
      else signal.addEventListener('abort', () => texture.dispose(), { once: true });
      return texture;
    }),
  ]);
  signal.throwIfAborted();
  const scene = new Scene();
  scene.background = new Color('#222e26');
  const { camera, setPose } = createSceneCamera(survivalCameraLens);
  addSurvivalTerrain(scene, groundTexture, signal);
  const targetGeometries = [
    new CylinderGeometry(0.09, 0.09, 1.4),
    new SphereGeometry(0.625, 24, 12),
  ] as const;
  const targetMaterials = {
    frame: new MeshLambertMaterial({ color: '#745233' }),
    idle: new MeshLambertMaterial({ color: '#d5a667' }),
    hit: new MeshLambertMaterial({ color: '#ff7554' }),
  };
  const shadowGeometry = new PlaneGeometry(1.12, 1.12).rotateX(-Math.PI / 2);
  const shadowMaterial = new MeshBasicMaterial({
    color: '#152016',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const shadowTexture = canvas.ownerDocument.createElement('canvas');
  shadowTexture.width = shadowTexture.height = 32;
  const shadowPaint = shadowTexture.getContext('2d')!;
  const gradient = shadowPaint.createRadialGradient(16, 16, 3, 16, 16, 16);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(1, '#fff0');
  shadowPaint.fillStyle = gradient;
  shadowPaint.fillRect(0, 0, 32, 32);
  const shadowMap = new CanvasTexture(shadowTexture);
  shadowMaterial.map = shadowMap;
  const actors = practice.combatView.runners.map(({ slot }) => {
    const player = slot === practice.playerSlot;
    const model = player ? heroModel : slot === 1 ? enemyModel : undefined;
    const root = model?.root ?? new Group();
    let targetFace: Mesh | undefined;
    if (!model) {
      const stand = new Mesh(targetGeometries[0], targetMaterials.frame);
      stand.position.y = 0.7;
      targetFace = new Mesh(targetGeometries[1], targetMaterials.idle);
      targetFace.position.y = 1.3;
      targetFace.scale.z = 0.42;
      root.add(stand, targetFace);
    }
    // Health bars follow the pawn in world space and always face the camera.
    const barHeight = player ? heroModel.height + 0.31 : model ? slimeHeadHeight : 1.925;
    const bar = model
      ? createCombatHealthBar(
          canvas.ownerDocument,
          player ? 1.48 : 1.1,
          player ? 0.22 : 0.16,
          signal,
        )
      : undefined;
    if (bar) {
      bar.sprite.position.y = barHeight;
      root.add(bar.sprite);
    }
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    scene.add(root, shadow);
    return {
      root,
      barHeight,
      bar,
      targetFace,
      shadow,
      halfWidth: model?.halfWidth ?? 0.625,
      halfDepth: model?.halfDepth ?? 0.263,
      foot: model ? 0 : 0.675,
      head: model?.height ?? 1.925,
    };
  });
  const playerPresentation = createSurvivalPlayerPresentation(
    practice.hero,
    practice.playerSlot,
    heroModel.motion,
    (slot, target) => practice.actionTargetPoint(slot, target),
  );
  const drawAim = createAimGuide(scene, signal);
  const drawEffects = createCombatEffects(
    scene,
    signal,
    createFxHomingSampler((runner, fraction) => practice.positionAfter(runner, fraction)),
  );
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const tell = new Mesh(
    new RingGeometry(slime.reach - 0.022, slime.reach + 0.022, 48).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: '#ffac4d',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  scene.add(tell);
  let aimYaw: number | undefined;

  const { viewport, project, projectScenePoint } = createGameViewport(camera, canvas);
  const corner = new Vector3();

  signal.addEventListener(
    'abort',
    () => {
      for (const geometry of [...targetGeometries, shadowGeometry, tell.geometry])
        geometry.dispose();
      for (const material of [...Object.values(targetMaterials), shadowMaterial, tell.material])
        material.dispose();
      shadowMap.dispose();
    },
    { once: true },
  );
  const { runtime, resize, render } = createRenderRuntime(canvas);
  signal.addEventListener('abort', runtime.dispose, { once: true });

  return {
    startRendering: runtime.startRendering,
    draw(position, delta, playerHeight, seconds, _dt, subtick) {
      if (!resize(camera)) return;
      const view = practice.combatView;
      const { tick, runners } = view;
      tell.visible = false;
      const positions = runners.map((runner) =>
        runner.slot === practice.playerSlot
          ? position
          : runner.respawn
            ? runner
            : practice.positionAfter(runner, subtick),
      );
      for (const [slot, { root, bar, targetFace, shadow }] of actors.entries()) {
        const runner = runners[slot]!;
        const player = slot === practice.playerSlot;
        const point = positions[slot]!;
        const enemy =
          !player && slot === 1 && enemyModel
            ? survivalSlimeFrame(
                view,
                runner,
                enemyModel.motion,
                point,
                subtick,
                reducedMotion.matches,
              )
            : undefined;
        root.visible = enemy ? !!enemy.playback : !runner.respawn;
        root.position.set(
          threeX(point.x),
          player ? playerHeight : (enemy?.position.y ?? combatantHeight(runner, subtick)),
          point.z,
        );
        shadow.visible = !runner.respawn;
        shadow.position.set(threeX(point.x), 0.022, point.z);
        bar?.draw(enemy?.vitals ?? healthMeter(runner, tick), player);
        if (targetFace)
          targetFace.material = targetMaterials[survivalTargetHit(view, slot) ? 'hit' : 'idle'];
        if (player) {
          const { motion } = heroModel;
          const { yaw, playback, run } = playerPresentation({
            view,
            position,
            delta,
            height: playerHeight,
            seconds,
            subtick,
            aimYaw,
            action: practice.action,
          });
          root.rotation.y = threeYaw(yaw);
          const idle = motion.has('idle') ? 'idle' : run;
          if (playback) heroModel.play(playback);
          else heroModel.sample(idle, motion.has('idle') ? seconds : 0, true);
        } else if (enemy && enemyModel) {
          const { yaw, playback, tellOpacity, position } = enemy;
          if (yaw !== undefined) root.rotation.y = threeYaw(yaw);
          if (playback) enemyModel.sample(playback.clip, playback.seconds, playback.loop);
          tell.visible = tellOpacity !== undefined;
          if (tellOpacity !== undefined) {
            tell.position.set(threeX(position.x), 0.045, position.z);
            tell.material.opacity = tellOpacity;
          }
        }
      }
      setPose(survivalCameraPose(position, heroModel.height));
      drawEffects(
        view,
        subtick,
        positions,
        (slot) => (slot === practice.playerSlot ? playerHeight : 0),
        camera,
        reducedMotion.matches,
      );
      render(scene, camera);
    },
    aimAt: (clientX, clientY) => groundPointAt(viewport, { clientX, clientY }),
    placement: (cursor, caster, range) => pickGroundAim(viewport, cursor, caster, range),
    pickTarget(cursor, radius, eligible) {
      const bounds = canvas.getBoundingClientRect();
      const pick = createTargetPicker<number>(bounds, cursor, radius);
      for (const [slot, { root, foot, head, halfWidth, halfDepth }] of actors.entries()) {
        if (!root.visible || practice.combatView.runners[slot]?.respawn) continue;
        const allowed = eligible(slot);
        if (!pick.accepts(allowed)) continue;
        let left = Infinity,
          right = -Infinity,
          top = Infinity,
          bottom = -Infinity,
          nearestDepth = Infinity;
        for (const y of [foot, head]) {
          for (const x of [-halfWidth, halfWidth]) {
            for (const z of [-halfDepth, halfDepth]) {
              corner.set(x, y, z).applyQuaternion(root.quaternion).add(root.position);
              const screen = projectScenePoint(corner.x, corner.y, corner.z);
              if (Math.abs(screen.depth) > 1) continue;
              const px = bounds.left + screen.x * bounds.width;
              const py = bounds.top + screen.y * bounds.height;
              left = Math.min(left, px);
              right = Math.max(right, px);
              top = Math.min(top, py);
              bottom = Math.max(bottom, py);
              nearestDepth = Math.min(nearestDepth, screen.depth);
            }
          }
        }
        pick.offer(slot, allowed, { left, right, top, bottom }, nearestDepth);
      }
      return pick.result();
    },
    showAim(aim: CombatAim | null) {
      aimYaw = aim ? combatAimFacing(aim) : undefined;
      drawAim(aim);
    },
    projectHealthChange(change) {
      const height =
        typeof change.target === 'number' ? actors[change.target]?.barHeight : undefined;
      const point = project(
        change.x,
        change.elevation + (height ?? slimeHeadHeight) + 0.25,
        change.z,
      );
      return Math.abs(point.depth) <= 1 &&
        point.x >= 0 &&
        point.x <= 1 &&
        point.y >= 0 &&
        point.y <= 1
        ? point
        : null;
    },
  };
}
