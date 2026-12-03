import { createTargetPicker } from '../../../../presentation/combat/target-pick.ts';
import { graphicsQuality } from '../../device/battle-settings.ts';
import { battlePixelRatio } from '../../rendering/battle-pixel-ratio.ts';
import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { slime } from '#game/survivors/slime.ts';
import { healthMeter } from '../../../../ui/combat-health-meter.ts';
import { createCombatHealthBar } from '../actors/health-bar.ts';
import { addSurvivalTerrain } from './terrain.ts';
import { createAimGuide } from '../combat/aim-guide.ts';
import { createFxHomingSampler } from '../../../../presentation/combat/effect-space.ts';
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
import { groundAimInRange, type ScreenPoint } from '../../rendering/ground-aim.ts';
import { survivalCameraFov, survivalCameraOffset } from '../../rendering/survival-camera.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
} from '../../../../presentation/actors/combat-motion.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { slimeMotion } from '../../../../presentation/actors/slime-motion.ts';
import type { SurvivalView, SurvivalViewSource } from '../../rendering/survival-view.ts';

// Mirror the simulation's X axis into Three.js so both web views use the same camera bearing.
const cameraOffset = new Vector3(
  -survivalCameraOffset.x,
  survivalCameraOffset.y,
  survivalCameraOffset.z,
);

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
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const scene = new Scene();
  scene.background = new Color('#222e26');
  const camera = new PerspectiveCamera((survivalCameraFov * 180) / Math.PI, 1, 0.2, 100);
  addSurvivalTerrain(scene, groundTexture, signal);
  const targetGeometries = [
    new CylinderGeometry(0.09, 0.09, 1.4),
    new SphereGeometry(0.625, 24, 12),
  ] as const;
  const targetMaterials = ['#745233', '#d5a667', '#ff7554'].map(
    (color) => new MeshLambertMaterial({ color }),
  );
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
      const stand = new Mesh(targetGeometries[0], targetMaterials[0]);
      stand.position.y = 0.7;
      targetFace = new Mesh(targetGeometries[1], targetMaterials[1]);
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
  const heroMotion = new CombatMotion(practice.hero);
  const heading = new CombatHeading();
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

  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  const raycaster = new Raycaster();
  const cursorNdc = new Vector2();
  const projected = new Vector3();
  const positionBuffer = new Vector3();
  const corner = new Vector3();

  function ray(cursor: ScreenPoint) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    cursorNdc.set(
      ((cursor.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((cursor.clientY - bounds.top) / bounds.height) * 2,
    );
    raycaster.setFromCamera(cursorNdc, camera);
    return raycaster.ray;
  }

  function project(x: number, y: number, z: number) {
    const value = projected.set(-x, y, z).project(camera);
    return { x: (1 + value.x) / 2, y: (1 - value.y) / 2, depth: value.z };
  }

  signal.addEventListener(
    'abort',
    () => {
      renderer.setAnimationLoop(null);
      for (const geometry of [...targetGeometries, shadowGeometry, tell.geometry])
        geometry.dispose();
      for (const material of [...targetMaterials, shadowMaterial, tell.material])
        material.dispose();
      shadowMap.dispose();
      renderer.dispose();
    },
    { once: true },
  );

  return {
    start: (render) => renderer.setAnimationLoop(render),
    draw(position, delta, playerHeight, seconds, _dt, subtick) {
      const nextRatio = battlePixelRatio(
        canvas.clientWidth,
        canvas.clientHeight,
        window.devicePixelRatio || 1,
        graphicsQuality(),
      );
      if (
        width !== canvas.clientWidth ||
        height !== canvas.clientHeight ||
        pixelRatio !== nextRatio
      ) {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        pixelRatio = nextRatio;
        if (!width || !height) return;
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      if (!width || !height) return;
      const view = practice.combatView;
      const { tick, runners, actions } = view;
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
        root.visible = !runner.respawn;
        root.position.set(
          -point.x,
          player ? playerHeight : combatantHeight(runner, subtick),
          point.z,
        );
        shadow.visible = root.visible;
        shadow.position.set(-point.x, 0.022, point.z);
        bar?.draw(healthMeter(runner, tick), player);
        if (targetFace)
          targetFace.material = view.healthChanges.some(
            (hit) => hit.target === slot && hit.amount < 0 && tick - hit.tick < 6,
          )
            ? targetMaterials[2]!
            : targetMaterials[1]!;
        if (player) {
          const { motion } = heroModel;
          const frame = heroMotion.resolve(motion, runner, actions, { tick, subtick });
          const actionFacing = combatPoseFacing(
            runner,
            frame,
            position,
            (target) => practice.actionTargetPoint(slot, target),
            practice.action,
          );
          const front = heading.update(runner, tick, runner.yaw, actionFacing);
          root.rotation.y = -(actionFacing ?? (frame.groundedStun ? undefined : aimYaw) ?? front);
          const moving = Math.hypot(delta.x, delta.z) * runner.tickRate >= 0.05;
          const running = moving && !frame.groundedStun && playerHeight === 0;
          const run = heroMotion.stanceClip(motion, runner, 'run', 'run');
          const idle = motion.has('idle') ? 'idle' : run;
          const pose = frame.pose ?? {
            clip: running ? run : idle,
            seconds: running || motion.has('idle') ? seconds : 0,
            loop: true,
          };
          const stride =
            frame.pose && frame.stride
              ? {
                  clip: running ? run : idle,
                  seconds: running ? seconds : 0,
                  loop: running,
                }
              : undefined;
          heroModel.sample(pose.clip, pose.seconds, pose.loop, stride);
        } else if (slot === 1 && enemyModel) {
          const pose = slimeMotion(enemyModel.motion, view, runner, subtick);
          root.visible = !!pose;
          if (!runner.respawn) root.rotation.y = -runner.yaw;
          if (pose)
            enemyModel.sample(
              pose.clip,
              pose.loop && reducedMotion.matches ? 0 : pose.seconds,
              pose.loop,
            );
          tell.visible = pose?.charge !== undefined;
          tell.position.set(-point.x, 0.045, point.z);
          tell.material.opacity = 0.42 + (pose?.charge ?? 0) * 0.58;
        }
      }
      const target = positionBuffer.set(-position.x, heroModel.height * 0.42, position.z);
      camera.position.copy(target).add(cameraOffset);
      camera.lookAt(target);
      drawEffects(
        view,
        subtick,
        positions,
        (slot) => (slot === practice.playerSlot ? playerHeight : 0),
        camera,
        reducedMotion.matches,
      );
      renderer.render(scene, camera);
    },
    aimAt(clientX, clientY) {
      const groundRay = ray({ clientX, clientY });
      if (!groundRay || groundRay.direction.y >= -0.001) return;
      const distance = -groundRay.origin.y / groundRay.direction.y;
      const point = groundRay.at(distance, positionBuffer);
      return { x: -point.x, z: point.z };
    },
    placement(cursor, caster, range) {
      const groundRay = ray(cursor);
      if (!groundRay) return;
      const { origin, direction } = groundRay;
      const { point, limited } = groundAimInRange(
        { x: -origin.x, y: origin.y, z: origin.z },
        { x: -direction.x, y: direction.y, z: direction.z },
        caster,
        range,
      );
      if (!limited) return { point };
      const { x, y } = project(point.x, 0, point.z);
      const bounds = canvas.getBoundingClientRect();
      return {
        point,
        limitedCursor: {
          clientX: bounds.left + x * bounds.width,
          clientY: bounds.top + y * bounds.height,
        },
      };
    },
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
              const screen = project(-corner.x, corner.y, corner.z);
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
