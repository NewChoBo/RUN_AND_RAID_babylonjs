import {
  Color3,
  Color4,
  FreeCamera,
  HemisphericLight,
  LoadAssetContainerAsync,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { arenaTexture } from '#content/raid/catalogs/texture-url.ts';
import { SURVIVAL_FIELD_SIZE, type SurvivalPosition } from '#game/survivors/field-movement.ts';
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
  moss.uScale = moss.vScale = 2;
  const materials = ['#536348', '#59694b', '#5d6a4b', '#506145', '#746749', '#303e33'].map(
    (color, index) => {
      const material = new StandardMaterial(color, scene);
      material.diffuseColor = Color3.FromHexString(color);
      if (index < 5) material.diffuseTexture = moss;
      material.specularColor.setAll(0);
      return material;
    },
  );
  const tileSize = 10;
  const tiles = SURVIVAL_FIELD_SIZE / tileSize;
  const batches: [number, number][][] = materials.map(() => []);
  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const x = (col + 0.5 - tiles / 2) * tileSize;
      const z = (row + 0.5 - tiles / 2) * tileSize;
      const variant = col === 6 || row === 5 ? 4 : (row * 13 + col * 31 + row * col) % 4;
      batches[variant]!.push([x, z]);
    }
  }
  for (const [variant, offsets] of batches.entries()) {
    const [first, ...instances] = offsets;
    if (!first) continue;
    const tile = MeshBuilder.CreateGround('meadow', { width: tileSize, height: tileSize }, scene);
    tile.material = materials[variant]!;
    tile.position.set(first[0], 0, first[1]);
    for (const [x, z] of instances) tile.createInstance('meadow tile').position.set(x, 0, z);
  }
  const outside = MeshBuilder.CreateGround('beyond field', { width: 200, height: 200 }, scene);
  outside.position.y = -0.12;
  outside.material = materials[5]!;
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
    const motion = new ModelMotion(model.animationGroups, ['idle', 'run']);
    const shadow = MeshBuilder.CreateDisc('runner shadow', { radius: 0.56 }, scene);
    shadow.rotation.x = Math.PI / 2;
    const ink = new StandardMaterial('shadow', scene);
    ink.diffuseColor = Color3.FromHexString('#152016');
    ink.disableLighting = true;
    ink.emissiveColor = ink.diffuseColor;
    ink.alpha = 0.55;
    shadow.material = ink;

    function draw(
      position: SurvivalPosition,
      delta: SurvivalPosition,
      seconds: number,
      dt: number,
    ) {
      rig.position.set(position.x, 0, position.z);
      shadow.position.set(position.x, 0.015, position.z);
      if (delta.x || delta.z) {
        rig.rotation.y = Math.atan2(delta.x, delta.z);
        motion.loop('run', seconds, dt);
      } else motion.loop('idle', seconds, dt);
      target.set(position.x, size.y * rig.scaling.y * 0.42, position.z);
      target.addToRef(cameraOffset, camera.position);
      camera.setTarget(target);
      scene.render();
    }
    return {
      draw,
      resize: () => engine.resize(),
      start: (render: () => void) => engine.runRenderLoop(render),
    };
  } catch (error) {
    signal.removeEventListener('abort', dispose);
    if (!scene.isDisposed) dispose();
    throw error;
  }
}
