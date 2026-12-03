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
} from 'three';
import { slime } from '#game/survivors/slime.ts';
import { createCombatHealthBar } from '../actors/health-bar.ts';
import { addSurvivalTerrain } from './terrain.ts';
import { createAimGuide } from '../combat/aim-guide.ts';
import { createFxHomingSampler } from '#presentation/combat/effect-space.ts';
import { createCombatEffects } from '../combat/effects.ts';
import {
  survivalGroundTexture,
  survivalPracticeTarget,
  survivalSlimeModel,
} from '#content/survivors/field-assets.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { survivalCameraLens } from '#presentation/survivors/survival-camera.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { threeX, threeYaw } from '../game-coordinates.ts';
import { createRenderRuntime } from '../rendering/renderer.ts';
import { createSceneCamera } from '../rendering/scene-camera.ts';
import type {
  SurvivalView,
  SurvivalViewOptions,
  SurvivalViewSource,
} from '../../rendering/survival-view.ts';

export async function createSurvivalView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  practice: SurvivalViewSource,
  options: SurvivalViewOptions,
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
  const { stand: targetStand, face: targetFace } = survivalPracticeTarget;
  const targetGeometries = [
    new CylinderGeometry(targetStand.radius, targetStand.radius, targetStand.height),
    new SphereGeometry(targetFace.diameter / 2, 24, 12),
  ] as const;
  const targetMaterials = {
    frame: new MeshLambertMaterial({ color: targetStand.color }),
    idle: new MeshLambertMaterial({ color: targetFace.color }),
    hit: new MeshLambertMaterial({ color: targetFace.hitColor }),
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
    let face: Mesh | undefined;
    if (!model) {
      const stand = new Mesh(targetGeometries[0], targetMaterials.frame);
      stand.position.y = targetStand.height / 2;
      face = new Mesh(targetGeometries[1], targetMaterials.idle);
      face.position.y = targetFace.centre;
      face.scale.z = targetFace.depthScale;
      root.add(stand, face);
    }
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    scene.add(root, shadow);
    return { root, model, face, shadow };
  });
  // Health bars follow the pawn in world space and always face the camera.
  const bars: (ReturnType<typeof createCombatHealthBar> | undefined)[] = [];
  const drawAim = createAimGuide(scene, signal);
  let shownAim: Parameters<typeof drawAim>[0] = null;
  const drawEffects = createCombatEffects(
    scene,
    signal,
    createFxHomingSampler((runner, fraction) => practice.positionAfter(runner, fraction)),
  );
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
  const { runtime, resize, render } = createRenderRuntime(canvas, {
    quality: options.quality,
    preserveDrawingBuffer: options.capture,
  });
  signal.addEventListener('abort', runtime.dispose, { once: true });

  const box = ({ height, halfWidth, halfDepth }: typeof heroModel) => ({
    foot: 0,
    head: height,
    halfWidth,
    halfDepth,
  });

  return {
    startRendering: runtime.startRendering,
    models: {
      hero: heroModel.motion,
      heroHeight: heroModel.height,
      slime: enemyModel?.motion,
      boxes: { hero: box(heroModel), slime: enemyModel && box(enemyModel) },
    },
    present(frame) {
      if (!resize(camera)) return;
      tell.visible = !!frame.tell;
      if (frame.tell) {
        tell.position.set(threeX(frame.tell.position.x), 0.045, frame.tell.position.z);
        tell.material.opacity = frame.tell.opacity;
      }
      const positions = frame.actors.map(({ position }) => position);
      for (const [slot, { root, model, face, shadow }] of actors.entries()) {
        const actor = frame.actors[slot]!;
        root.visible = actor.visible;
        root.position.set(threeX(actor.position.x), actor.position.y, actor.position.z);
        if (actor.yaw !== undefined) root.rotation.y = threeYaw(actor.yaw);
        shadow.visible = actor.shadow;
        shadow.position.set(threeX(actor.position.x), 0.022, actor.position.z);
        if (actor.bar) {
          let bar = bars[slot];
          if (!bar) {
            const { width, thickness } = actor.bar;
            bar = bars[slot] = createCombatHealthBar(
              canvas.ownerDocument,
              width,
              thickness,
              signal,
            );
            bar.sprite.position.y = actor.barHeight;
            root.add(bar.sprite);
          }
          bar.draw(actor.vitals, actor.bar.ally);
        }
        if (face) face.material = targetMaterials[actor.hit ? 'hit' : 'idle'];
        if (model && actor.pose) model.apply(actor.pose);
      }
      const aim = frame.aim ?? null;
      if (shownAim !== aim) drawAim((shownAim = aim));
      setPose(frame.camera);
      drawEffects(
        practice.combatView,
        frame.subtick,
        positions,
        (slot) => (slot === practice.playerSlot ? frame.actors[slot]!.position.y : 0),
        camera,
        frame.reducedMotion,
      );
      render(scene, camera);
    },
  };
}
