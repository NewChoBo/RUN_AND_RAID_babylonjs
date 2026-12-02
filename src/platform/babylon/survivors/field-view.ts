import {
  Color3,
  Color4,
  FreeCamera,
  HemisphericLight,
  LoadAssetContainerAsync,
  Matrix,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  VertexBuffer,
  type Mesh,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { arenaTexture } from '#content/raid/catalogs/texture-url.ts';
import {
  SURVIVAL_FIELD_SIZE,
  SURVIVAL_TICK_RATE,
  type SurvivalPosition,
} from '#game/survivors/field-movement.ts';
import { rollingShot } from '#game/raid/characters/longshot/tuning.ts';
import { longshotSkills } from '#game/raid/characters/longshot/skills.ts';
import { createRaidAimGuide } from '../../../features/raid/aim/raid-aim-guide.ts';
import { pickRaidGroundAim } from '../../../features/raid/aim/raid-ground-aim.ts';
import {
  nearestRaidTarget,
  type RaidTargetBody,
} from '../../../features/raid/aim/raid-target-pick.ts';
import { PRACTICE_RAIN_RADIUS, type LongshotPractice } from '#game/survivors/longshot-practice.ts';
import { createArrow } from '../effects/arrow.ts';
import { createArrowRain } from '../effects/arrow-rain.ts';
import { createDescendingArrows } from '../effects/descending-arrows.ts';
import { raidMaterial } from '../raid/effects/raid-material.ts';
import { raidLightMaterial } from '../raid/effects/raid-light-sprite.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { RAID_RIG_SCALE, RAID_RUNNER_SCALE } from '../raid/actors/hero-appearance.ts';
import { heroModelSource } from '../raid/actors/hero-model-source.ts';
import { applyRaidCharacterFinishes } from '../raid/actors/raid-character-finishes.ts';
import { placeSourceModel } from '../raid/actors/source-model-size.ts';
import { createRenderer } from '../rendering/renderer.ts';

const cameraOffset = new Vector3(-7, 13, -11);
const forward = new Vector3(-cameraOffset.x, 0, -cameraOffset.z).normalize();

export function fieldDirection(right: number, up: number): SurvivalPosition {
  return { x: forward.z * right + forward.x * up, z: forward.z * up - forward.x * right };
}

function createTerrain(scene: Scene) {
  const moss = new Texture(arenaTexture('rock_pitted_mossy_diff_1k.webp'), scene);
  moss.uScale = moss.vScale = SURVIVAL_FIELD_SIZE / 5;
  const soil = new StandardMaterial('meadow soil', scene);
  soil.diffuseTexture = moss;
  soil.specularColor.setAll(0);
  const field = MeshBuilder.CreateGround(
    'meadow',
    { width: SURVIVAL_FIELD_SIZE, height: SURVIVAL_FIELD_SIZE, subdivisions: 120 },
    scene,
  );
  field.material = soil;
  const grass = Color3.FromHexString('#8ca66e');
  const path = Color3.FromHexString('#b0a07a');
  const vertices = field.getVerticesData(VertexBuffer.PositionKind)!;
  const colors = [];
  const pathDistance = (x: number, z: number) =>
    Math.min(Math.abs(x - 4 * Math.sin(z / 13)), Math.abs(z - 3 * Math.sin(x / 10)));
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i]!;
    const z = vertices[i + 2]!;
    const boundary = pathDistance(x, z) + 0.25 * Math.sin(x * 1.7 + z * 0.9);
    const pathBlend = Math.max(0, Math.min(1, (2.9 - boundary) / 1.6));
    const shade = 0.88 + 0.07 * Math.sin(x * 0.42 + z * 0.18) + 0.05 * Math.cos(z * 0.7);
    const color = Color3.Lerp(grass, path, pathBlend).scale(shade);
    colors.push(color.r, color.g, color.b, 1);
  }
  field.setVerticesData(VertexBuffer.ColorKind, colors);
  const outside = MeshBuilder.CreateGround('beyond field', { width: 200, height: 200 }, scene);
  outside.position.y = -0.12;
  const mossEdge = new StandardMaterial('meadow edge', scene);
  mossEdge.diffuseColor = Color3.FromHexString('#64794e');
  mossEdge.specularColor.setAll(0);
  outside.material = mossEdge;
  const bush = MeshBuilder.CreateIcoSphere('scrub', { radius: 1, subdivisions: 1 }, scene);
  bush.material = mossEdge;
  const stone = MeshBuilder.CreateIcoSphere('field stone', { radius: 1, subdivisions: 1 }, scene);
  const rock = new StandardMaterial('stone', scene);
  rock.diffuseColor = Color3.FromHexString('#7d796a');
  rock.specularColor.setAll(0);
  stone.material = rock;
  for (let index = 0; index < 132; index++) {
    const spread = index < 24 ? 30 : 114;
    const x = ((index * 37 + 19) % spread) - spread / 2;
    const z = ((index * 73 + 11) % spread) - spread / 2;
    if (pathDistance(x, z) < 3 || Math.hypot(x, z) < 4) continue;
    const prop = (index % 3 ? bush : stone).createInstance('field detail');
    prop.position.set(x, 0.06, z);
    prop.scaling.set(0.37 + (index % 4) * 0.18, 0.16 + (index % 5) * 0.08, 0.43);
    prop.rotation.y = index;
  }
  bush.position.y = stone.position.y = -3;
}
export async function createSurvivalView(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const engine = await createRenderer(canvas, new URLSearchParams(location.search), {
    antialias: true,
  });
  const scene = new Scene(engine);
  const dispose = () => engine.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  try {
    signal.throwIfAborted();
    scene.clearColor = new Color4(0.13, 0.18, 0.15, 1);
    const camera = new FreeCamera('field camera', cameraOffset.clone(), scene);
    camera.fov = 0.68;
    camera.minZ = 0.2;
    camera.maxZ = 100;
    const target = Vector3.Zero();
    new HemisphericLight('daylight', new Vector3(-0.3, 1, -0.2), scene).intensity = 1.35;
    createTerrain(scene);

    const rig = new TransformNode('longshot', scene);
    rig.scaling.setAll(RAID_RIG_SCALE * RAID_RUNNER_SCALE);
    const source = heroModelSource('longshot');
    const model = await LoadAssetContainerAsync(source.url, scene, {
      pluginOptions: { gltf: { animationStartMode: 0 } },
    });
    if (signal.aborted) {
      model.dispose();
      signal.throwIfAborted();
    }
    model.addAllToScene();
    applyRaidCharacterFinishes(model, source.outfitId);
    const root = model.meshes[0]!;
    const size = placeSourceModel(root, source.outfitId);
    root.parent = rig;
    const motion = new ModelMotion(model.animationGroups, [
      'idle',
      'run',
      'jump',
      'basic',
      'pulse',
      'bolt',
      'field',
      'fury',
    ]);
    const shadow = MeshBuilder.CreateDisc('runner shadow', { radius: 0.56 }, scene);
    shadow.rotation.x = Math.PI / 2;
    const ink = new StandardMaterial('shadow', scene);
    ink.diffuseColor = Color3.FromHexString('#152016');
    ink.disableLighting = true;
    ink.emissiveColor = ink.diffuseColor;
    ink.alpha = 0.55;
    shadow.material = ink;
    const material = (name: string, color: string) => {
      const finish = new StandardMaterial(name, scene);
      finish.diffuseColor = Color3.FromHexString(color);
      finish.specularColor.setAll(0);
      return finish;
    };
    const oak = material('target frame', '#745233');
    const bullseye = material('target face', '#d5a667');
    const hit = material('target hit', '#ff7554');
    const arrow = material('arrow trail', '#f2ecba');
    arrow.emissiveColor = Color3.FromHexString('#b09241');
    const rainMaterial = material('arrow rain', '#edcb74');
    rainMaterial.alpha = 0.44;
    const rain = MeshBuilder.CreateTorus(
      'arrow rain',
      { diameter: PRACTICE_RAIN_RADIUS * 2, thickness: 0.12 },
      scene,
    );
    rain.material = rainMaterial;
    rain.setEnabled(false);
    const targets: Mesh[] = [];
    const targetBodies: RaidTargetBody[] = [];
    const shots = new Map<number, Mesh>();
    const arrowSource = createArrow(scene);
    const arrowRain = createArrowRain(scene);
    const descending = createDescendingArrows(
      scene,
      rollingShot.arrowFlightTicks,
      rollingShot.plantedArrowTicks,
      raidMaterial(scene, 'Longshot falling arrow', '#c9ff91', 0.8),
      raidLightMaterial(scene, '#76eb42'),
    );
    const castingClips = { basic: 'basic', q: 'pulse', w: 'bolt', e: 'field', r: 'fury' } as const;
    const identity = Matrix.Identity();
    const showAim = createRaidAimGuide(scene);

    function aimAt(clientX: number, clientY: number): SurvivalPosition | undefined {
      const rect = canvas.getBoundingClientRect();
      const ray = scene.createPickingRay(
        (clientX - rect.left) * (canvas.clientWidth / rect.width),
        (clientY - rect.top) * (canvas.clientHeight / rect.height),
        identity,
        camera,
      );
      if (ray.direction.y >= -0.001) return;
      const distance = -ray.origin.y / ray.direction.y;
      return {
        x: ray.origin.x + ray.direction.x * distance,
        z: ray.origin.z + ray.direction.z * distance,
      };
    }

    function draw(
      position: SurvivalPosition,
      delta: SurvivalPosition,
      height: number,
      seconds: number,
      dt: number,
      practice: LongshotPractice,
    ) {
      rig.position.set(position.x, height, position.z);
      shadow.position.set(position.x, 0.015, position.z);
      rig.rotation.y = Math.atan2(practice.facing.x, practice.facing.z);
      const moving = Boolean(delta.x || delta.z);
      const action = practice.action;
      if (practice.roll) {
        motion.seek(
          'field',
          (practice.tick - practice.roll.tick) / longshotSkills.e.travelTicks,
          dt,
        );
      } else if (action && practice.tick - action.tick < 10) {
        motion.once(
          castingClips[action.kind],
          (practice.tick - action.tick) / SURVIVAL_TICK_RATE,
          dt,
        );
        if (moving && height === 0) motion.gait('run', seconds, dt, undefined, true);
      } else if (height > 0) {
        motion.once('jump', (practice.tick - practice.jumpTick) / SURVIVAL_TICK_RATE, dt);
      } else if (moving) {
        motion.loop('run', seconds, dt);
      } else motion.loop('idle', seconds, dt);
      practice.targets.forEach(({ point, hitTick }, index) => {
        let face = targets[index];
        if (!face) {
          const stand = MeshBuilder.CreateCylinder(
            'target stand',
            { height: 1.4, diameter: 0.18 },
            scene,
          );
          stand.position.set(point.x, 0.7, point.z);
          stand.material = oak;
          face = MeshBuilder.CreateSphere(
            'archery target',
            { diameter: 1.25, segments: 12 },
            scene,
          );
          face.position.set(point.x, 1.3, point.z);
          face.scaling.z = 0.42;
          targets[index] = face;
          targetBodies.push({ target: index, meshes: [face] });
        }
        face.material = practice.tick - hitTick < 6 ? hit : bullseye;
      });
      const vanished = new Set(shots.keys());
      for (const shot of practice.shots) {
        vanished.delete(shot.id);
        let mesh = shots.get(shot.id);
        if (!mesh) {
          mesh = arrowSource.clone('Longshot arrow');
          mesh.setEnabled(true);
          const size = shot.pierce ? 1.6 : 1;
          mesh.scaling.set(2.2 * size, size, 2.2 * size);
          mesh.rotation.set(-Math.PI / 2, Math.atan2(shot.direction.x, shot.direction.z), 0);
          mesh.material = arrow;
          shots.set(shot.id, mesh);
        }
        mesh.position.set(shot.point.x, 1.08, shot.point.z);
      }
      for (const id of vanished) {
        shots.get(id)?.dispose();
        shots.delete(id);
      }
      rain.setEnabled(Boolean(practice.rain));
      if (practice.rain) {
        const { point, tick } = practice.rain;
        rain.position.set(point.x, 0.08, point.z);
        const { intervalTicks, count } = longshotSkills.w.attack.pulse;
        arrowRain.draw(
          point,
          PRACTICE_RAIN_RADIUS,
          practice.tick - tick,
          intervalTicks,
          (count - 1) * intervalTicks,
          arrow,
        );
      } else arrowRain.hide();
      for (const shot of practice.descending) {
        const land = new Vector3(shot.target.x, 0.06, shot.target.z);
        descending.draw(
          practice.tick - shot.tick,
          new Vector3(shot.from.x, shot.height, shot.from.z),
          land,
          land,
        );
      }
      descending.end();
      target.set(position.x, size.y * rig.scaling.y * 0.42, position.z);
      target.addToRef(cameraOffset, camera.position);
      camera.setTarget(target);
      scene.render();
    }
    return {
      draw,
      fieldDirection,
      aimAt,
      showAim,
      pickTarget: (
        cursor: { clientX: number; clientY: number },
        radius: number,
        eligible: (index: number) => boolean,
      ) =>
        nearestRaidTarget(
          scene,
          targetBodies,
          canvas.getBoundingClientRect(),
          cursor,
          radius,
          (index) => typeof index === 'number' && eligible(index),
          undefined,
        ),
      placement: (
        cursor: { clientX: number; clientY: number },
        caster: SurvivalPosition,
        range: number,
      ) => pickRaidGroundAim(camera, canvas.getBoundingClientRect(), cursor, caster, range),
      resize: () => engine.resize(),
      start: (render: () => void) => engine.runRenderLoop(render),
    };
  } catch (error) {
    signal.removeEventListener('abort', dispose);
    if (!scene.isDisposed) dispose();
    throw error;
  }
}
