import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { MetalMode } from '@run-and-raid/engine-core/contract/options.ts';
import type { ModelPart } from '@run-and-raid/engine-core/contract/stage.ts';
import type { WatchBattleLook } from './battle-lighting.ts';
import { effectMaterial } from './effect-material.ts';
import type { BabylonModel } from './models.ts';
import { unitShape } from './unit-shapes.ts';

/** How much of a metal's specular colour each metals setting shows. */
const metalSpecular: Readonly<Record<Exclude<MetalMode, 'plain'>, number>> = {
  polished: 0.62,
  reflective: 0.84,
};
/** How much of the stage's light probe a reflective metal mirrors. */
const metalReflection = 0.18;

/** One reflection of each scene's light probe for its metal parts, made while they ask for it. */
const reflections = new WeakMap<Scene, { probe: BaseTexture; texture: BaseTexture }>();

function reflectionOf(scene: Scene) {
  const probe = scene.environmentTexture;
  const held = reflections.get(scene);
  if (held?.probe === probe) return held.texture;
  held?.texture.dispose();
  reflections.delete(scene);
  if (!probe) return null;
  const texture = probe.clone();
  if (!texture) return null;
  texture.level = metalReflection;
  reflections.set(scene, { probe, texture });
  return texture;
}

/** A part's surface: plain, or metal that shines as the metals setting asks. */
function partMaterial(scene: Scene, part: ModelPart, name: string, watch: WatchBattleLook) {
  const material = effectMaterial(scene, name, part.color, part.glow ?? 0);
  const { metal } = part;
  if (!metal) return material;
  const plain = { specular: material.specularColor.clone(), power: material.specularPower };
  const shine = Color3.FromHexString(metal.specular);
  watch(({ metals }) => {
    if (metals === 'plain') {
      material.specularColor.copyFrom(plain.specular);
      material.specularPower = plain.power;
      material.reflectionTexture = null;
      return;
    }
    material.specularColor.copyFrom(shine.scale(metalSpecular[metals]));
    material.specularPower = metal.power;
    material.reflectionTexture = metals === 'reflective' ? reflectionOf(scene) : null;
  });
  return material;
}

/**
 * Hang the model's parts on its bones and paint the surfaces its paints name. What they make
 * joins the model's container, so it goes with the model.
 */
export function dressModel(model: BabylonModel) {
  const { spec, scene, container } = model;
  for (const [index, paint] of (spec.paints ?? []).entries()) {
    const pattern = new RegExp(paint.mesh);
    const painted = container.meshes.filter((mesh) => pattern.test(mesh.name));
    if (!painted.length) continue;
    const material = effectMaterial(scene, `${spec.id} paint ${index}`, paint.color, paint.glow);
    container.materials.push(material);
    for (const mesh of painted) mesh.material = material;
  }
  const nodes = [...container.transformNodes, ...container.meshes];
  for (const [index, part] of (spec.parts ?? []).entries()) {
    const bone = nodes.find((node) => node.name === part.bone);
    if (!bone) continue;
    const name = `${spec.id} part ${index}`;
    const mesh: AbstractMesh = unitShape(scene, part.shape, name);
    mesh.parent = bone;
    mesh.position.set(part.center.x, part.center.y, part.center.z);
    mesh.rotation.set(part.pitch ?? 0, part.yaw, part.roll ?? 0);
    mesh.scaling.set(part.size.x, part.size.y, part.size.z);
    mesh.isPickable = false;
    const material = partMaterial(scene, part, name, model.watchLook);
    mesh.material = material;
    container.meshes.push(mesh);
    container.materials.push(material);
  }
}
