import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { CombatAim } from '#game/combat/combat-state.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { survivalGroundTexture, survivalSlimeModel } from '#content/survivors/field-assets.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { groundAimInRange } from '../../rendering/ground-aim.ts';
import { survivalCameraFov, survivalCameraOffset } from '../../rendering/survival-camera.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
} from '../../../../presentation/actors/combat-motion.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { slimeMotion } from '../../../../presentation/actors/slime-motion.ts';
import type {
  ScreenPoint,
  SurvivalView,
  SurvivalViewSource,
} from '../../rendering/survival-view.ts';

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
  groundTexture.wrapS = groundTexture.wrapT = RepeatWrapping;
  groundTexture.repeat.setScalar(SURVIVAL_FIELD_SIZE / 5);
  groundTexture.colorSpace = SRGBColorSpace;
  const floor = new Mesh(
    new PlaneGeometry(SURVIVAL_FIELD_SIZE, SURVIVAL_FIELD_SIZE),
    new MeshStandardMaterial({ map: groundTexture, color: '#a0b28a', roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  const sun = new DirectionalLight('#fff0cb', 1.9);
  sun.position.set(-6, 11, -8);
  scene.add(floor, new HemisphereLight('#f0f6ff', '#777760', 2), sun);

  const targets: Mesh[] = [];
  const actors = practice.combatView.runners.map(({ slot }) => {
    const model = slot === practice.playerSlot ? heroModel : slot === 1 ? enemyModel : undefined;
    const root =
      model?.root ??
      new Mesh(new SphereGeometry(0.6, 18, 12), new MeshBasicMaterial({ color: '#d5a667' }));
    if (root instanceof Mesh) targets.push(root);
    scene.add(root);
    return { root, height: model?.height ?? 1.25 };
  });
  const heroMotion = new CombatMotion(practice.hero);
  const heading = new CombatHeading();
  let aimYaw: number | undefined;

  const guide = new Mesh(
    new RingGeometry(0.965, 1, 64),
    new MeshBasicMaterial({ color: '#79e2cf' }),
  );
  guide.rotation.x = -Math.PI / 2;
  guide.visible = false;
  const linePoints = new BufferAttribute(new Float32Array(6), 3);
  const line = new Line(
    new BufferGeometry().setAttribute('position', linePoints),
    new LineBasicMaterial({ color: '#79e2cf' }),
  );
  line.visible = false;
  line.frustumCulled = false;
  scene.add(guide, line);

  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  const raycaster = new Raycaster();
  const cursorNdc = new Vector2();
  const projected = new Vector3();
  const positionBuffer = new Vector3();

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

  function showAim(aim: CombatAim | null) {
    aimYaw = aim ? combatAimFacing(aim) : undefined;
    const point = aim?.landingImpact ?? aim?.point;
    guide.visible = !!point && aim?.kind !== 'direction';
    line.visible = !!point && aim?.kind === 'direction';
    if (!aim || !point) return;
    if (line.visible) {
      linePoints.setXYZ(0, -aim.origin.x, 0.04, aim.origin.z);
      linePoints.setXYZ(1, -point.x, 0.04, point.z);
      linePoints.needsUpdate = true;
      return;
    }
    guide.material.color.set(aim.status === 'ready' ? '#79e2cf' : '#ff727b');
    guide.position.set(-point.x, 0.04, point.z);
    guide.scale.setScalar(aim.radius || 0.65);
  }

  signal.addEventListener(
    'abort',
    () => {
      renderer.setAnimationLoop(null);
      for (const object of [floor, ...targets, guide, line]) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material])
          material.dispose();
      }
      renderer.dispose();
    },
    { once: true },
  );

  return {
    start: (render) => renderer.setAnimationLoop(render),
    draw(position, delta, playerHeight, seconds, _dt, subtick) {
      const nextRatio = Math.min(window.devicePixelRatio || 1, 2);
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
      for (const [slot, { root }] of actors.entries()) {
        const runner = runners[slot]!;
        const player = slot === practice.playerSlot;
        const point = player ? position : practice.positionAfter(runner, subtick);
        root.visible = !runner.respawn;
        root.position.set(
          -point.x,
          player ? playerHeight : combatantHeight(runner, subtick),
          point.z,
        );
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
          const pose = frame.pose ?? {
            clip: moving && !frame.groundedStun && playerHeight === 0 ? 'run' : 'idle',
            seconds,
            loop: true,
          };
          heroModel.sample(pose.clip, pose.seconds, pose.loop);
        } else if (slot === 1 && enemyModel) {
          const pose = slimeMotion(enemyModel.motion, view, runner, subtick);
          root.visible = !!pose;
          if (!runner.respawn) root.rotation.y = -runner.yaw;
          if (pose) enemyModel.sample(pose.clip, pose.seconds, pose.loop);
        }
      }
      const target = positionBuffer.set(-position.x, heroModel.height * 0.42, position.z);
      camera.position.copy(target).add(cameraOffset);
      camera.lookAt(target);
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
      let nearest: number | undefined;
      let distance = radius;
      let valid = false;
      for (const [slot, { root, height: actorHeight }] of actors.entries()) {
        if (!root.visible || practice.combatView.runners[slot]?.respawn) continue;
        const allowed = eligible(slot);
        if (valid && !allowed) continue;
        const { x, y, z } = root.position;
        const screen = project(-x, y + actorHeight / 2, z);
        if (Math.abs(screen.depth) > 1) continue;
        const next = Math.hypot(
          cursor.clientX - (bounds.left + screen.x * bounds.width),
          cursor.clientY - (bounds.top + screen.y * bounds.height),
        );
        if (next > radius || (allowed === valid && next >= distance && nearest !== undefined))
          continue;
        nearest = slot;
        distance = next;
        valid = allowed;
      }
      return nearest;
    },
    showAim,
    projectHealthChange(change) {
      const height = typeof change.target === 'number' ? actors[change.target]?.height : undefined;
      const point = project(change.x, change.elevation + (height ?? 1.25) + 0.25, change.z);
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
