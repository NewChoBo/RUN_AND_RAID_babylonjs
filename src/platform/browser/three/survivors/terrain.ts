import { threeX } from '../game-coordinates.ts';
import {
  BufferAttribute,
  Color,
  HemisphereLight,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  IcosahedronGeometry,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Scene,
  type Texture,
} from 'three';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import {
  survivalTerrain,
  terrainTint,
  survivalTerrainProps,
} from '#content/survivors/field-terrain.ts';

export function addSurvivalTerrain(scene: Scene, groundTexture: Texture, signal: AbortSignal) {
  const { subdivisions, repeatMetres, grass, path, edge, stone } = survivalTerrain;
  groundTexture.wrapS = groundTexture.wrapT = RepeatWrapping;
  groundTexture.repeat.setScalar(SURVIVAL_FIELD_SIZE / repeatMetres);
  groundTexture.colorSpace = SRGBColorSpace;

  const ground = new PlaneGeometry(
    SURVIVAL_FIELD_SIZE,
    SURVIVAL_FIELD_SIZE,
    subdivisions,
    subdivisions,
  );
  ground.rotateX(-Math.PI / 2);
  const positions = ground.getAttribute('position');
  const colors = new Float32Array(3 * positions.count);
  const turf = new Color(grass);
  const trail = new Color(path);
  const color = new Color();
  for (let i = 0; i < positions.count; i++) {
    const { blend, shade } = terrainTint(threeX(positions.getX(i)), positions.getZ(i));
    color
      .copy(turf)
      .lerp(trail, blend)
      .multiplyScalar(shade)
      .toArray(colors, 3 * i);
  }
  ground.setAttribute('color', new BufferAttribute(colors, 3));
  const floor = new Mesh(
    ground,
    new MeshLambertMaterial({ map: groundTexture, vertexColors: true }),
  );
  const outside = new Mesh(
    new PlaneGeometry(survivalTerrain.outsideSize, survivalTerrain.outsideSize).rotateX(
      -Math.PI / 2,
    ),
    new MeshLambertMaterial({ color: edge }),
  );
  outside.position.y = survivalTerrain.outsideY;
  const geometry = new IcosahedronGeometry(1);
  const props = [...survivalTerrainProps()];
  const dummy = new Object3D();
  const details = (['scrub', 'stone'] as const).map((kind) => {
    const group = props.filter((prop) => prop.kind === kind);
    const mesh = new InstancedMesh(
      geometry,
      new MeshLambertMaterial({ color: kind === 'stone' ? stone : edge }),
      group.length,
    );
    group.forEach(({ x, y, z, yaw, width, height, depth }, index) => {
      dummy.position.set(threeX(x), y, z);
      dummy.rotation.y = -yaw;
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  });
  const { fill, sun } = SURVIVAL_FIELD_LIGHTING;
  const daylight = new DirectionalLight(new Color(...sun.color), 1.6 * sun.intensity);
  daylight.position.set(sun.direction[0], -sun.direction[1], -sun.direction[2]);
  const sky = new HemisphereLight(
    new Color(...fill.color),
    new Color(...fill.ground),
    1.9 * fill.intensity,
  );
  sky.position.set(-fill.direction[0], fill.direction[1], fill.direction[2]);
  scene.add(floor, outside, ...details, sky, daylight);
  signal.addEventListener(
    'abort',
    () => {
      ground.dispose();
      outside.geometry.dispose();
      geometry.dispose();
      for (const mesh of details) mesh.dispose();
      for (const mesh of [floor, outside, ...details]) mesh.material.dispose();
    },
    { once: true },
  );
}
