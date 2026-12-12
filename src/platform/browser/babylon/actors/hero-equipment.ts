import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { appearance } from './hero-appearance.ts';
import { equipHeroHand, type HeroMaterial } from './hero-hand.ts';

export function equipFallbackHero(
  model: AssetContainer,
  hero: HeroId,
  rig: TransformNode,
  paint: HeroMaterial = effectMaterial,
) {
  const scene = rig.getScene();
  const meshCount = scene.meshes.length;
  const materialCount = scene.materials.length;
  const cape = model.meshes.find((mesh) => /_(?:Cape|Cloak)$/.test(mesh.name));
  if (cape) cape.material = paint(scene, hero + ' mantle', appearance[heroKit(hero)].cape, 0.12);
  equipHeroGear(scene, hero, model.transformNodes, cape ?? rig, paint);
  model.meshes.push(...scene.meshes.slice(meshCount));
  model.materials.push(...scene.materials.slice(materialCount));
}

function equipHeroGear(
  scene: Scene,
  hero: HeroId,
  nodes: readonly TransformNode[],
  back: TransformNode,
  paint: HeroMaterial,
) {
  const gear = appearance[heroKit(hero)].equipment;
  const socket = nodes.find((node) => node.name === 'handslot.r');
  if (socket && (gear === 'rapier' || gear === 'saber')) {
    const rapier = gear === 'rapier';
    const steel = paint(scene, hero + ' blade steel', '#dce5ec', 0.28, 'steel');
    const blade = MeshBuilder.CreateCylinder(
      hero + ' blade',
      {
        height: 1.35,
        diameterTop: 0.018,
        diameterBottom: rapier ? 0.072 : 0.18,
        tessellation: 4,
      },
      scene,
    );
    blade.parent = socket;
    blade.position.y = 0.79;
    blade.material = steel;
    if (!rapier) {
      blade.scaling.z = 0.34;
      blade.rotation.z = -0.065;
    }
    const guard = MeshBuilder.CreateSphere(
      hero + ' guard',
      { diameter: rapier ? 0.31 : 0.25, segments: 10 },
      scene,
    );
    guard.parent = socket;
    guard.position.y = 0.12;
    guard.scaling.y = rapier ? 0.54 : 0.2;
    guard.material = paint(
      scene,
      hero + ' guard metal',
      rapier ? '#d5a645' : '#515267',
      0,
      rapier ? 'bronze' : 'steel',
    );
  }
  if (gear === 'quiver') {
    const quiver = MeshBuilder.CreateCylinder(
      'leather bolt case',
      { height: 0.92, diameterTop: 0.28, diameterBottom: 0.19, tessellation: 8 },
      scene,
    );
    quiver.parent = back;
    quiver.position.set(0, -0.49, -0.43);
    quiver.rotation.z = -0.48;
    quiver.material = paint(scene, 'quiver leather', '#69462f');
    const feathers = paint(scene, 'bolt fletching', '#e5e1bd');
    for (const x of [-0.08, 0, 0.08]) {
      const bolt = MeshBuilder.CreateCylinder(
        'fletched bolt',
        { height: 0.36, diameterTop: 0.075, diameterBottom: 0.024, tessellation: 4 },
        scene,
      );
      bolt.parent = quiver;
      bolt.position.set(x, 0.52 + x * 0.5, -0.04);
      bolt.material = feathers;
    }
  }
  if (socket && (gear === 'staff' || gear === 'warhammer'))
    equipHeroHand(scene, hero, gear, socket, paint);
  if (socket && (gear === 'shieldBlade' || gear === 'crystal')) {
    const weapon =
      gear === 'shieldBlade'
        ? MeshBuilder.CreateBox('tomb blade', { width: 0.25, height: 1.4, depth: 0.09 }, scene)
        : MeshBuilder.CreatePolyhedron('rime crystal', { type: 1, size: 0.29 }, scene);
    weapon.parent = socket;
    weapon.position.y = 0.52;
    weapon.material = paint(
      scene,
      hero + ' relic',
      heroFx(heroKit(hero)).tint,
      0.4,
      gear === 'crystal' ? 'gem' : 'steel',
    );
    const shieldSocket = gear === 'shieldBlade' && nodes.find((node) => node.name === 'handslot.l');
    if (shieldSocket) {
      const buckler = MeshBuilder.CreateCylinder(
        'tomb shield',
        { height: 0.13, diameter: 0.92, tessellation: 8 },
        scene,
      );
      buckler.parent = shieldSocket;
      buckler.rotation.z = Math.PI / 2;
      buckler.material = paint(scene, 'tomb shield bronze', '#b5996d', 0, 'bronze');
    }
  }
}
