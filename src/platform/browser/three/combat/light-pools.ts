import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type Scene,
} from 'three';
import type { LightPattern } from '#engine-interface/fx.ts';
import { createLightMaskPixels, lightRoughnessLevel } from '#presentation/combat/light-mask.ts';
import { groundCrackTriangles } from '#presentation/combat/ground-cracks.ts';
import { threeX } from '../game-coordinates.ts';

/** Light masks baked from the same shared sample as the Babylon sprites. */
function createLightMasks(signal: AbortSignal) {
  const masks = new Map<string, DataTexture>();
  signal.addEventListener(
    'abort',
    () => {
      for (const mask of masks.values()) mask.dispose();
    },
    { once: true },
  );
  return (pattern: LightPattern, roughness = 0) => {
    const key = pattern + '/' + lightRoughnessLevel(roughness);
    let mask = masks.get(key);
    if (!mask) {
      const { size, pixels } = createLightMaskPixels(pattern, roughness);
      mask = new DataTexture(pixels, size, size);
      mask.needsUpdate = true;
      masks.set(key, mask);
    }
    return mask;
  };
}

// Babylon adds every light pattern except mist, which it blends over the scene.
const blendingFor = (pattern: LightPattern) =>
  pattern === 'mist' ? NormalBlending : AdditiveBlending;

interface Pool<T> {
  next(): T;
  finish(): void;
}

function pool<T extends Mesh | Sprite>(
  scene: Scene,
  create: () => T,
  signal: AbortSignal,
): Pool<T> {
  const items: T[] = [];
  let count = 0;
  signal.addEventListener(
    'abort',
    () => {
      for (const item of items) {
        const material = item.material as { dispose(): void };
        material.dispose();
        if (item instanceof Mesh) item.geometry.dispose();
      }
    },
    { once: true },
  );
  return {
    next() {
      let item = items[count];
      if (!item) {
        item = create();
        items.push(item);
        scene.add(item);
      }
      count++;
      item.visible = true;
      return item;
    },
    finish() {
      for (let i = count; i < items.length; i++) items[i]!.visible = false;
      count = 0;
    },
  };
}

export interface LightInk {
  color: string;
  pattern: LightPattern;
  roughness?: number;
}

/** Camera-facing and flat light layers for ground pulses and arrow splashes. */
export function createLightPools(scene: Scene, signal: AbortSignal) {
  const mask = createLightMasks(signal);
  const sprites = pool(
    scene,
    () =>
      new Sprite(
        new SpriteMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }),
      ),
    signal,
  );
  const flatGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const flats = pool(
    scene,
    () =>
      new Mesh(
        flatGeometry,
        new MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          side: DoubleSide,
        }),
      ),
    signal,
  );
  const ringGeometries = new Map<number, BufferGeometry>();
  const rings = pool(
    scene,
    () =>
      new Mesh(
        undefined,
        new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: NormalBlending }),
      ),
    signal,
  );
  const crackGeometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(groundCrackTriangles(), 3),
  );
  const cracks = pool(
    scene,
    () =>
      new Mesh(
        crackGeometry,
        new MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          blending: NormalBlending,
          side: DoubleSide,
        }),
      ),
    signal,
  );
  const domeGeometry = new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const domes = pool(
    scene,
    () =>
      new Mesh(
        domeGeometry,
        new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          uniforms: { color: { value: new Color() }, opacity: { value: 0 } },
          vertexShader: `varying vec3 vNormal; varying vec3 vView;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-view.xyz);
  gl_Position = projectionMatrix * view;
}`,
          // The see-through top and bright outline match the Babylon fresnel dome.
          fragmentShader: `uniform vec3 color; uniform float opacity; varying vec3 vNormal; varying vec3 vView;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.0);
  gl_FragColor = vec4(color, opacity * (0.05 + rim));
}`,
        }),
      ),
    signal,
  );
  signal.addEventListener(
    'abort',
    () => {
      for (const geometry of ringGeometries.values()) geometry.dispose();
    },
    { once: true },
  );

  return {
    /** A light quad facing the camera. `y` is its centre. Rotation turns it in screen space. */
    sprite(
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      opacity: number,
      ink: LightInk,
      rotation = 0,
    ) {
      if (opacity <= 0 || width <= 0 || height <= 0) return;
      const sprite = sprites.next();
      const material = sprite.material;
      material.map = mask(ink.pattern, ink.roughness);
      material.blending = blendingFor(ink.pattern);
      material.color.set(ink.color);
      material.opacity = Math.min(1, opacity);
      material.rotation = rotation;
      sprite.position.set(threeX(x), y, z);
      sprite.scale.set(width, height, 1);
    },
    /** A light lying on the road, centred on a game point. */
    flat(x: number, z: number, y: number, diameter: number, opacity: number, ink: LightInk) {
      if (opacity <= 0 || diameter <= 0) return;
      const mesh = flats.next();
      mesh.material.map = mask(ink.pattern, ink.roughness);
      mesh.material.blending = blendingFor(ink.pattern);
      mesh.material.color.set(ink.color);
      mesh.material.opacity = Math.min(1, opacity);
      mesh.position.set(threeX(x), y, z);
      mesh.scale.set(diameter, 1, diameter);
    },
    ring(
      x: number,
      z: number,
      y: number,
      radius: number,
      thickness: number,
      color: string,
      opacity: number,
    ) {
      if (opacity <= 0 || radius <= 0) return;
      const key = Math.round(thickness * 1000);
      let geometry = ringGeometries.get(key);
      if (!geometry) {
        geometry = new RingGeometry(1 - key / 1000, 1, 64).rotateX(-Math.PI / 2);
        ringGeometries.set(key, geometry);
      }
      const mesh = rings.next();
      mesh.geometry = geometry;
      mesh.material.color.set(color);
      mesh.material.opacity = Math.min(1, opacity);
      mesh.position.set(threeX(x), y, z);
      mesh.scale.set(radius, 1, radius);
    },
    cracks(x: number, z: number, radius: number, color: string, opacity: number) {
      if (opacity <= 0) return;
      const mesh = cracks.next();
      mesh.material.color.set(color);
      mesh.material.opacity = Math.min(1, opacity);
      mesh.position.set(threeX(x), 0.08, z);
      mesh.scale.set(radius, 1, radius);
    },
    dome(x: number, z: number, radius: number, height: number, color: string, opacity: number) {
      if (opacity <= 0) return;
      const mesh = domes.next();
      mesh.material.uniforms.color!.value.set(color);
      mesh.material.uniforms.opacity!.value = opacity;
      mesh.position.set(threeX(x), 0.08, z);
      mesh.scale.set(radius, height, radius);
    },
    finish() {
      for (const layer of [sprites, flats, rings, cracks, domes]) layer.finish();
    },
  };
}
