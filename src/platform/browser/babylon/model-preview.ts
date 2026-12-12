import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';

export { LoadAssetContainerAsync };
export function createView(
  canvas: HTMLCanvasElement,
  visible: () => boolean,
  background: readonly [number, number, number] = [0.14, 0.19, 0.23],
) {
  const engine = new Engine(canvas, true, { stencil: true });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(...background, 1);
  const camera = new ArcRotateCamera('orbit', 1.1, 1.3, 4, Vector3.Zero(), scene);
  camera.attachControl(canvas, true);
  new HemisphericLight('light', new Vector3(0.3, 1, 0.5), scene).intensity = 1.2;
  const render = () => scene.render();
  function syncPreview() {
    if (document.hidden || !visible() || !canvas.clientWidth || !canvas.clientHeight) {
      engine.stopRenderLoop(render);
      return;
    }
    engine.resize();
    engine.runRenderLoop(render);
  }
  // A hidden canvas or ancestor reports zero size, including on hash-route changes.
  const resize = new ResizeObserver(syncPreview);
  resize.observe(canvas);
  document.addEventListener('visibilitychange', syncPreview);
  window.addEventListener('pageshow', syncPreview);
  window.addEventListener('pagehide', (e) => {
    engine.stopRenderLoop(render);
    if (!e.persisted) {
      resize.disconnect();
      document.removeEventListener('visibilitychange', syncPreview);
      window.removeEventListener('pageshow', syncPreview);
      engine.dispose();
    }
  });
  return { engine, scene, camera };
}
export function frameModel(v: ReturnType<typeof createView>, model: AssetContainer) {
  let lo = new Vector3(Infinity, Infinity, Infinity),
    hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of model.meshes) {
    if (!mesh.getTotalVertices()) continue;
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    lo = Vector3.Minimize(lo, box.minimumWorld);
    hi = Vector3.Maximize(hi, box.maximumWorld);
  }
  const span = Vector3.Distance(lo, hi);
  if (Number.isFinite(span) && span > 0) {
    v.camera.target = lo.add(hi).scale(0.5);
    v.camera.radius = span * 1.5;
    v.camera.minZ = span / 1000;
    v.camera.maxZ = span * 100;
    v.camera.lowerRadiusLimit = span * 0.15;
    v.camera.upperRadiusLimit = span * 8;
    v.camera.wheelPrecision = 60 / span;
  }
}
