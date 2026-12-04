import { arenaTexture } from '#content/raid/catalogs/texture-url.ts';
import { BaseTexture, Color3, PBRMaterial, Texture, type Scene } from '@babylonjs/core';
import type { WatchBattleLook } from '@run-and-raid/engine-driver-babylon/battle-lighting.ts';

function loadAlbedo(scene: Scene, surface: 'wood' | 'iron') {
  const path = arenaTexture(`wagon-weathered-${surface}`);
  return new Texture(path + '.webp', scene, {
    invertY: false,
    useSRGBBuffer: true,
    gammaSpace: true,
  });
}

function loadDetail(scene: Scene, surface: 'wood' | 'iron') {
  const path = arenaTexture(`wagon-weathered-${surface}`);
  const normal = new Texture(path + '-normal.webp', scene, { invertY: false, gammaSpace: false });
  normal.level = surface === 'iron' ? 0.55 : 0.44;
  const arm = new Texture(path + '-arm.webp', scene, { invertY: false, gammaSpace: false });
  return { normal, arm };
}

export function createRaidWagonMaterials(scene: Scene, watchLook: WatchBattleLook) {
  const albedo = { wood: loadAlbedo(scene, 'wood'), iron: loadAlbedo(scene, 'iron') };
  const parts: {
    part: PBRMaterial;
    surface: keyof typeof albedo;
    metal: number;
    roughness: number;
  }[] = [];
  function material(
    name: string,
    surface: keyof typeof albedo,
    tint: string,
    metal: number,
    roughness = 1,
  ) {
    const part = new PBRMaterial('wagon ' + name, scene);
    part.albedoColor = Color3.FromHexString(tint);
    part.albedoTexture = albedo[surface];
    part.useRoughnessFromMetallicTextureAlpha = false;
    part.useRoughnessFromMetallicTextureGreen = true;
    part.useMetallnessFromMetallicTextureBlue = true;
    part.useAmbientOcclusionFromMetallicTextureRed = true;
    part.invertNormalMapX = !scene.useRightHandedSystem;
    part.invertNormalMapY = scene.useRightHandedSystem;
    part.metallic = metal * 0.45;
    part.roughness = 0.86 * roughness;
    part.metallicF0Factor = surface === 'iron' ? 0.56 : 0.25;
    parts.push({ part, surface, metal, roughness });
    return part;
  }
  const finish = {
    oak: material('weathered oak', 'wood', '#fff7ec', 0),
    heartwood: material('darkened oak', 'wood', '#ae8a72', 0),
    iron: material('road-worn iron', 'iron', '#f3f6fa', 0.32),
    fittings: material('worn iron fittings', 'iron', '#ffffff', 0.35, 0.88),
    copper: material('tarnished straps', 'iron', '#d4b190', 0.25),
    lacquer: material('worn red paint', 'iron', '#ff6a5f', 0.14),
  };
  let detail:
    { wood: ReturnType<typeof loadDetail>; iron: ReturnType<typeof loadDetail> } | undefined;
  const stop = watchLook(({ quality }) => {
    if (quality === 'high') {
      if (detail) return;
      const added = { wood: loadDetail(scene, 'wood'), iron: loadDetail(scene, 'iron') };
      detail = added;
      BaseTexture.WhenAllReady(
        Object.values(added).flatMap(({ normal, arm }) => [normal, arm]),
        () => {
          if (added !== detail || scene.isDisposed) return;
          for (const { part, surface, metal, roughness } of parts) {
            part.bumpTexture = added[surface].normal;
            part.metallicTexture = added[surface].arm;
            part.metallic = metal;
            part.roughness = roughness;
          }
        },
      );
    } else if (detail) {
      for (const { part, metal, roughness } of parts) {
        part.bumpTexture = part.metallicTexture = null;
        part.metallic = metal * 0.45;
        part.roughness = 0.86 * roughness;
      }
      for (const { normal, arm } of Object.values(detail)) {
        normal.dispose();
        arm.dispose();
      }
      detail = undefined;
    }
  });
  scene.onDisposeObservable.addOnce(stop);
  return finish;
}
