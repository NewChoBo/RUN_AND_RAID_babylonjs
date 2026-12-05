import {
  Color3,
  Constants,
  FresnelParameters,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';

export function createPulseDome(scene: Scene) {
  const mesh = MeshBuilder.CreateSphere(
    'ground pulse dome',
    { diameter: 2, segments: 24, slice: 0.5 },
    scene,
  );
  const ink = new StandardMaterial('ground pulse dome light', scene);
  ink.disableLighting = true;
  ink.disableDepthWrite = true;
  ink.alphaMode = Constants.ALPHA_ADD;
  ink.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  const fresnel = new FresnelParameters({
    leftColor: Color3.Black(),
    rightColor: Color3.Black(),
    // Keep the top of the dome see-through so its outline reads as the edge of the blast.
    power: 2,
  });
  ink.opacityFresnelParameters = fresnel;
  mesh.material = ink;
  mesh.isPickable = false;
  let color: string | undefined;
  return {
    hide() {
      mesh.setEnabled(false);
    },
    draw(
      x: number,
      z: number,
      sample: { color: string; radius: number; height: number; opacity: number },
      floor = 0,
    ) {
      if (color !== sample.color) {
        color = sample.color;
        ink.emissiveColor = Color3.FromHexString(color);
      }
      mesh.position.set(x, floor + 0.08, z);
      mesh.scaling.set(sample.radius, sample.height, sample.radius);
      ink.alpha = sample.opacity * 0.05;
      fresnel.leftColor.set(sample.opacity, sample.opacity, sample.opacity);
      mesh.setEnabled(true);
    },
  };
}
