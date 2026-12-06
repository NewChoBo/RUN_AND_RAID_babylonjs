import {
  Color3,
  Constants,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import type { FirePillarStyle } from '#content/combat/hero-fx/types.ts';
import {
  firePillarRibbonPath,
  type sampleFirePillar,
} from '#presentation/combat/effects/area/fire-pillar.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { createFlame } from './ignition.ts';
import { lightSpriteMaterial } from './light-sprite.ts';
import { setRangeLine } from './range-line.ts';

function lightMaterial(scene: Scene, name: string, color: string) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.FromHexString(color);
  return material;
}

function createRibbon(scene: Scene, { turns, width, height }: FirePillarStyle['ribbon']) {
  const mesh = new Mesh('fire pillar ribbon', scene);
  const geometry = new VertexData();
  geometry.positions = [];
  geometry.colors = [];
  geometry.indices = [];
  const path = firePillarRibbonPath(turns, width / height);
  for (const [i, point] of path.entries()) {
    geometry.positions.push(
      point.x,
      point.y - point.width / 2,
      point.z,
      point.x,
      point.y,
      point.z,
      point.x,
      point.y + point.width / 2,
      point.z,
    );
    geometry.colors.push(1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0);
    if (i > 0) {
      const v = i * 3;
      geometry.indices.push(
        v - 3,
        v,
        v - 2,
        v,
        v + 1,
        v - 2,
        v - 2,
        v + 1,
        v - 1,
        v + 1,
        v + 2,
        v - 1,
      );
    }
  }
  geometry.applyToMesh(mesh);
  mesh.hasVertexAlpha = true;
  return mesh;
}

export function createFirePillar(
  scene: Scene,
  fire: StandardMaterial,
  style: FirePillarStyle,
  rangeLineMetres: number,
) {
  const rim = MeshBuilder.CreateTorus(
    'fire pillar footprint',
    { diameter: 2, thickness: 0.038, tessellation: 56 },
    scene,
  );
  const glow = MeshBuilder.CreateGround('fire pillar ground light', { width: 2, height: 2 }, scene);
  rim.material = lightMaterial(scene, 'fire pillar gold rim', style.warning.color);
  glow.material = lightSpriteMaterial(
    scene,
    style.glow.color,
    style.glow.pattern,
    style.glow.roughness,
  );
  const flames = style.flames.map(() => createFlame(scene, 'fire pillar tongue', fire));
  const coreInk = lightSpriteMaterial(
    scene,
    style.core.color,
    style.core.pattern,
    style.core.roughness,
  );
  const cores = style.flames.map(() => createFlame(scene, 'fire pillar core', coreInk));
  const curtain = Array.from({ length: style.curtain?.count ?? 0 }, () =>
    createFlame(scene, 'fire pillar curtain', fire),
  );
  const ribbonSource = createRibbon(scene, style.ribbon);
  const ribbons = style.ribbon.colors.map((color, i) => {
    const mesh = i === 0 ? ribbonSource : ribbonSource.clone('fire pillar ribbon');
    const material = lightMaterial(scene, 'fire pillar ribbon light', color);
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    material.alphaMode = Constants.ALPHA_ADD;
    material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
    mesh.material = material;
    return mesh;
  });
  const stone = new StandardMaterial('fire pillar dark stone', scene);
  stone.diffuseColor = Color3.FromHexString(style.debris.color);
  stone.specularColor = Color3.Black();
  const debrisSource = MeshBuilder.CreatePolyhedron(
    'fire pillar debris',
    { type: 1, size: 1 },
    scene,
  );
  debrisSource.material = stone;
  const debris = Array.from({ length: style.debris.count }, (_, i) =>
    i === 0 ? debrisSource : debrisSource.clone('fire pillar debris'),
  );
  const parts = [rim, glow, ...flames, ...cores, ...curtain, ...ribbons, ...debris];
  for (const mesh of parts) mesh.isPickable = false;

  function hide() {
    for (const mesh of parts) mesh.setEnabled(false);
  }
  return {
    hide,
    draw(center: CombatPoint, frame: ReturnType<typeof sampleFirePillar>, floor = 0) {
      if (!frame) return hide();
      rim.position.set(center.x, floor + 0.09, center.z);
      rim.scaling.set(frame.radius, 1, frame.radius);
      // The warning circle is a range line: thin, whatever the size of the pillar.
      setRangeLine(rim, frame.radius, rangeLineMetres);
      rim.visibility = frame.rimOpacity;
      rim.setEnabled(true);
      glow.position.set(center.x, floor + 0.07, center.z);
      glow.scaling.set(frame.radius, 1, frame.radius);
      glow.visibility = frame.glowOpacity;
      glow.setEnabled(true);
      for (const [i, flame] of flames.entries()) {
        const sample = frame.flames[i];
        const core = cores[i]!;
        flame.setEnabled(!!sample);
        core.setEnabled(!!sample?.coreOpacity);
        if (!sample) continue;
        flame.position.set(center.x + sample.x, floor + sample.height / 2, center.z + sample.z);
        flame.scaling.set(sample.width, sample.height, 1);
        flame.visibility = sample.opacity;
        core.position.copyFrom(flame.position);
        core.scaling.set(style.core.width, sample.height, 1);
        core.visibility = sample.coreOpacity;
      }
      for (const [i, mesh] of curtain.entries()) {
        const sample = frame.curtain[i];
        mesh.setEnabled(!!sample);
        if (!sample) continue;
        mesh.position.set(center.x + sample.x, floor + sample.height / 2, center.z + sample.z);
        mesh.scaling.set(sample.width, sample.height, 1);
        mesh.visibility = sample.opacity;
      }
      for (const [i, mesh] of ribbons.entries()) {
        const sample = frame.ribbons[i];
        mesh.setEnabled(!!sample);
        if (!sample) continue;
        mesh.position.set(center.x, floor + sample.y, center.z);
        mesh.scaling.set(sample.radius, sample.height, sample.radius);
        mesh.rotation.y = sample.yaw;
        mesh.visibility = sample.opacity;
      }
      for (const [i, mesh] of debris.entries()) {
        const sample = frame.debris[i];
        mesh.setEnabled(!!sample?.opacity);
        if (!sample) continue;
        mesh.position.set(center.x + sample.x, floor + sample.y, center.z + sample.z);
        mesh.scaling.setAll(sample.size);
        mesh.rotation.set(sample.roll, sample.yaw, 0);
        mesh.visibility = sample.opacity;
      }
    },
  };
}
