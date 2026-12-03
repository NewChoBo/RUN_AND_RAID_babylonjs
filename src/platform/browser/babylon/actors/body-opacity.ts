import { Material, type AbstractMesh } from '@babylonjs/core';

export function combatBodyOpacity(meshes: readonly AbstractMesh[]) {
  const original = meshes.map((mesh) => ({ mesh, visibility: mesh.visibility }));
  const materials = new Map<Material, number>();
  for (const { material } of meshes) {
    if (
      material?.transparencyMode === Material.MATERIAL_OPAQUE ||
      material?.transparencyMode === Material.MATERIAL_ALPHATEST
    )
      materials.set(material, material.transparencyMode);
  }
  let previous = 1;
  return (opacity: number) => {
    if (opacity === previous) return;
    if ((opacity === 1) !== (previous === 1)) {
      for (const [material, mode] of materials)
        material.transparencyMode =
          opacity === 1
            ? mode
            : mode === Material.MATERIAL_ALPHATEST
              ? Material.MATERIAL_ALPHATESTANDBLEND
              : Material.MATERIAL_ALPHABLEND;
    }
    previous = opacity;
    for (const { mesh, visibility } of original) mesh.visibility = visibility * opacity;
  };
}
