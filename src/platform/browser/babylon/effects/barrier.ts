import {
  Color3,
  Constants,
  FresnelParameters,
  Mesh,
  MeshBuilder,
  RawTexture,
  StandardMaterial,
  Texture,
  type Scene,
} from '@babylonjs/core';
import {
  createBarrierMaskPixels,
  type BarrierSurface,
} from '@run-and-raid/engine-core/runtime/barrier-mask.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { SkillId } from '#game/combat/skill-rule.ts';
import { barrierShell } from '#presentation/combat/barrier-shell.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { lightSpriteMaterial } from './light-sprite.ts';

export const barrierDiameter = 2 * barrierShell.radius;

/** What a protection draws from: the vitals of the body it stands around. */
interface ProtectionVitals {
  readonly invulnerable: boolean;
  readonly reducedDamage: boolean;
  readonly barrier: number;
  readonly guarding: boolean;
  readonly barrierSource?: SkillId;
}

const surfaces = new WeakMap<Scene, Map<BarrierSurface, RawTexture>>();

/** The surface of a shell, wrapped once around it. Baked once for a scene. */
function surfaceTexture(scene: Scene, surface: BarrierSurface) {
  let baked = surfaces.get(scene);
  if (!baked) {
    baked = new Map();
    surfaces.set(scene, baked);
    scene.onDisposeObservable.addOnce(() => surfaces.delete(scene));
  }
  let texture = baked.get(surface);
  if (!texture) {
    const { width, height, pixels } = createBarrierMaskPixels(surface);
    texture = RawTexture.CreateRGBATexture(
      pixels,
      width,
      height,
      scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    texture.name = 'barrier surface ' + surface;
    texture.hasAlpha = true;
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    baked.set(surface, texture);
  }
  return texture;
}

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

export function createBarrier(scene: Scene, name: string) {
  const mesh = MeshBuilder.CreateSphere(
    name + ' ward',
    { diameter: barrierDiameter, segments: 14 },
    scene,
  );
  mesh.position.y = barrierShell.centre;
  mesh.scaling.y = barrierShell.heightScale;
  mesh.isPickable = false;
  mesh.material = wardMaterial(scene, name + ' ward glow', '#78a7ff', 0.13);
  return mesh;
}

export function createCombatProtection(scene: Scene, name: string) {
  const mesh = createBarrier(scene, name);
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
  // The surface is a second skin just outside the glass: plates, ripples or veins.
  const skin = mesh.clone(name + ' ward surface');
  skin.parent = mesh;
  skin.position.setAll(0);
  skin.scaling.setAll(1.02);
  skin.isPickable = false;
  const skinInk = new StandardMaterial(name + ' ward surface ink', scene);
  skinInk.disableLighting = true;
  skinInk.disableDepthWrite = true;
  skinInk.backFaceCulling = false;
  skinInk.alphaMode = Constants.ALPHA_ADD;
  skin.material = skinInk;
  skin.setEnabled(false);
  const glints: Mesh[] = [];
  return {
    mesh,
    draw(
      vitals: ProtectionVitals,
      visible = true,
      /** The match clock in seconds: the surface drifts around the shell on it. */
      seconds = 0,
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
        const glintMaterial = lightSpriteMaterial(scene, style.glintColor, 'glint');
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
      const surface = source && style?.surface;
      skin.setEnabled(!!surface);
      if (surface && style) {
        const texture = surfaceTexture(scene, surface);
        skinInk.opacityTexture = texture;
        skinInk.emissiveColor = Color3.FromHexString(style.glintColor);
        skinInk.alpha = style.surfaceOpacity ?? 0.5;
        texture.uOffset = ((style.surfaceTurnsPerSecond ?? 0) * seconds) % 1;
      }
      mesh.material = activeMaterial;
    },
  };
}
