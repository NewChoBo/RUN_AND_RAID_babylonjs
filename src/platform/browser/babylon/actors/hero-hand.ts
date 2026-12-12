import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';

export type HeroMaterial = (
  scene: Scene,
  name: string,
  hex: string,
  glow?: number,
  surface?: 'steel' | 'gem' | 'bronze',
) => StandardMaterial;

export function equipHeroHand(
  scene: Scene,
  hero: HeroId,
  gear: 'warhammer' | 'staff',
  socket: TransformNode,
  paint: HeroMaterial = effectMaterial,
) {
  const iron = paint(scene, hero + ' weapon steel', '#4d566a', 0, 'steel');
  const trim = paint(
    scene,
    hero + ' weapon inlay',
    heroFx(heroKit(hero)).tint,
    0.5,
    gear === 'staff' ? 'gem' : 'bronze',
  );
  const haft = MeshBuilder.CreateCylinder(
    hero + ' haft',
    { height: 1.54, diameter: 0.11, tessellation: 8 },
    scene,
  );
  haft.material = paint(scene, hero + ' weapon haft', '#684129');
  haft.parent = socket;
  haft.position.y = 0.25;
  if (gear === 'warhammer') {
    const head = MeshBuilder.CreateBox(
      'warhammer head',
      { width: 0.93, height: 0.46, depth: 0.44 },
      scene,
    );
    head.parent = haft;
    head.position.y = 0.71;
    head.material = iron;
    for (const x of [-0.38, 0, 0.38]) {
      const band = MeshBuilder.CreateBox(
        'hammer bronze band',
        { width: 0.1, height: 0.49, depth: 0.47 },
        scene,
      );
      band.parent = head;
      band.position.x = x;
      band.material = trim;
    }
  } else {
    const bud = MeshBuilder.CreatePolyhedron('jade blossom', { type: 1, size: 0.24 }, scene);
    bud.parent = haft;
    bud.material = trim;
    bud.scaling.y = 1.45;
    bud.position.y = 0.99;
    for (const sign of [-1, 1]) {
      const leaf = MeshBuilder.CreatePolyhedron('bronze calyx', { type: 1, size: 0.16 }, scene);
      leaf.parent = haft;
      leaf.position.set(0.17 * sign, 0.82, 0);
      leaf.scaling.set(0.55, 1.6, 0.7);
      leaf.rotation.z = -0.5 * sign;
      leaf.material = iron;
    }
  }
}
