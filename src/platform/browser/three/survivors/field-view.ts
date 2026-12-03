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
} from 'three';
import { slime } from '#game/survivors/slime.ts';
import { createCombatHealthBar } from '../actors/health-bar.ts';
import { addSurvivalTerrain } from './terrain.ts';
import { createAimGuide } from '../combat/aim-guide.ts';
import { createFxHomingSampler } from '#presentation/combat/effect-space.ts';
import { createCombatEffects } from '../combat/effects.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import type { Vec3 } from '#engine-interface/vec3.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import {
  slimeHeadHeight,
  survivalGroundTexture,
  survivalSlimeModel,
} from '#content/survivors/field-assets.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { survivalCameraLens } from '#presentation/survivors/survival-camera.ts';
import { createSurvivalSceneFrames } from '#presentation/survivors/survival-scene-frame.ts';
import { projectActorBox } from '#presentation/camera/perspective-viewport.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { createGameViewport, threeX, threeYaw } from '../game-coordinates.ts';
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
  const sceneFrame = createSurvivalSceneFrames(practice, {
    hero: heroModel.motion,
    heroHeight: heroModel.height,
    slime: enemyModel?.motion,
  });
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

  const { viewport, project } = createGameViewport(camera, canvas);
  const projectPoint = ({ x, y, z }: Vec3) => project(x, y, z);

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
      const frame = sceneFrame({
        position,
        delta,
        height: playerHeight,
        seconds,
        subtick,
        aimYaw,
        reducedMotion: reducedMotion.matches,
      });
      tell.visible = !!frame.tell;
      if (frame.tell) {
        tell.position.set(threeX(frame.tell.position.x), 0.045, frame.tell.position.z);
        tell.material.opacity = frame.tell.opacity;
      }
      const positions = frame.actors.map(({ position }) => position);
      for (const [slot, { root, bar, targetFace, shadow }] of actors.entries()) {
        const actor = frame.actors[slot]!;
        const player = actor.kind === 'hero';
        const model = player ? heroModel : actor.kind === 'slime' ? enemyModel : undefined;
        root.visible = actor.visible;
        root.position.set(threeX(actor.position.x), actor.position.y, actor.position.z);
        if (actor.yaw !== undefined) root.rotation.y = threeYaw(actor.yaw);
        shadow.visible = !view.runners[slot]!.respawn;
        shadow.position.set(threeX(actor.position.x), 0.022, actor.position.z);
        bar?.draw(actor.vitals, player);
        if (targetFace) targetFace.material = targetMaterials[actor.hit ? 'hit' : 'idle'];
        if (model && actor.playback) model.play(actor.playback);
      }
      setPose(frame.camera);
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
        const position = { x: threeX(root.position.x), y: root.position.y, z: root.position.z };
        const box = projectActorBox(projectPoint, bounds, position, threeYaw(root.rotation.y), {
          foot,
          head,
          halfWidth,
          halfDepth,
        });
        pick.offer(slot, allowed, box.bounds, box.depth);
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
