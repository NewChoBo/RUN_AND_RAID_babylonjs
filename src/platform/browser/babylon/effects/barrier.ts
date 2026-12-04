import { Color3, FresnelParameters, Mesh, MeshBuilder, type Scene } from '@babylonjs/core';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { SkillId } from '#game/combat/skill-rule.ts';
import type { CombatVitals } from '#presentation/combat/health-display.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { raidLightMaterial } from './light-sprite.ts';

export const raidBarrierDiameter = 1.5;

function wardMaterial(scene: Scene, name: string, color: string, opacity: number) {
  const material = effectMaterial(scene, name, color, 0.8);
  material.opacityFresnelParameters = new FresnelParameters({
    leftColor: Color3.Black(),
    rightColor: Color3.FromHexString('#afafaf'),
    power: 2,
  });
  material.alpha = opacity;
  return material;
}

export function createRaidBarrier(scene: Scene, name: string) {
  const mesh = MeshBuilder.CreateSphere(
    name + ' ward',
    { diameter: raidBarrierDiameter, segments: 14 },
    scene,
  );
  mesh.position.y = 0.99;
  mesh.scaling.y = 1.39;
  mesh.isPickable = false;
  mesh.material = wardMaterial(scene, name + ' ward glow', '#78a7ff', 0.13);
  return mesh;
}

export function createCombatProtection(scene: Scene, name: string) {
  const mesh = createRaidBarrier(scene, name);
  const shield = mesh.material;
  const respawn = effectMaterial(scene, name + ' respawn rim', '#ffdc88', 1);
  respawn.disableLighting = true;
  respawn.alpha = 0.07;
  respawn.opacityFresnelParameters = new FresnelParameters({
    leftColor: Color3.FromHexString('#c6c6c6'),
    rightColor: Color3.Black(),
    power: 1,
  });
  const wards = new Map<SkillId, ReturnType<typeof wardMaterial>>();
  const glints: Mesh[] = [];
  return {
    mesh,
    draw(
      vitals: Pick<
        CombatVitals,
        'invulnerable' | 'reducedDamage' | 'barrier' | 'guarding' | 'barrierSource'
      >,
      visible = true,
    ) {
      const { invulnerable, reducedDamage, barrier, guarding, barrierSource } = vitals;
      const source = visible && !invulnerable && barrier > 0 ? barrierSource : undefined;
      const style = skillFx(source)?.barrier;
      mesh.setEnabled(visible && (invulnerable || reducedDamage || barrier > 0 || guarding));
      let activeMaterial = invulnerable ? respawn : shield;
      if (source && style) {
        let material = wards.get(source);
        if (!material) {
          material = wardMaterial(scene, source + ' ward glow', style.color, style.opacity);
          material.disableLighting = true;
          material.disableDepthWrite = true;
          material.emissiveColor = Color3.FromHexString(style.color);
          material.opacityFresnelParameters = new FresnelParameters({
            leftColor: new Color3(style.rimOpacity, style.rimOpacity, style.rimOpacity),
            rightColor: Color3.Black(),
            power: 1.5,
          });
          wards.set(source, material);
        }
        activeMaterial = material;
        const glintMaterial = raidLightMaterial(scene, style.glintColor, 'glint');
        for (const [index, point] of style.glints.entries()) {
          const glint = (glints[index] ??= MeshBuilder.CreatePlane(
            name + ' ward glint',
            { size: 1 },
            scene,
          ));
          glint.parent = mesh;
          glint.billboardMode = Mesh.BILLBOARDMODE_ALL;
          glint.isPickable = false;
          glint.material = glintMaterial;
          glint.position.set(point.x, point.y, point.z);
          glint.scaling.setAll(style.glintWidth);
          glint.setEnabled(true);
        }
      }
      for (let i = style?.glints.length ?? 0; i < glints.length; i++) glints[i]!.setEnabled(false);
      mesh.material = activeMaterial;
    },
  };
}
