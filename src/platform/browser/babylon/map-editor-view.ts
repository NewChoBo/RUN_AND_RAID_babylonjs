import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
// `Scene.pick` comes with the ray.
import '@babylonjs/core/Culling/ray.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import type {
  MapEditorPiece,
  MapEditorStage,
  MapEditorView,
} from '../rendering/map-editor-view.ts';

export function createMapEditorView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  modelFailed: () => void,
  stage: MapEditorStage,
): MapEditorView {
  const engine = new Engine(canvas, true);
  const scene = new Scene(engine);
  scene.clearColor = Color4.FromHexString('#202a30ff');
  const { eye, look } = stage.camera;
  const mapSize = stage.size;
  const camera = new FreeCamera('overview', new Vector3(eye.x, eye.y, eye.z), scene);
  let magnification = 1;
  camera.setTarget(new Vector3(look.x, look.y, look.z));
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  new HemisphericLight('sky', new Vector3(0, 1, 0), scene).intensity = 0.85;
  new DirectionalLight('sun', new Vector3(0.5, -1, 0.35), scene).intensity = 0.85;
  function material(name: string, color: string) {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = Color3.FromHexString(color);
    m.specularColor = Color3.Black();
    return m;
  }
  const ground = MeshBuilder.CreateGround('ground', { width: mapSize.x, height: mapSize.z }, scene);
  ground.material = material('courtyard', '#79876d');
  const groundMaterials = {
    platform: material('platform', '#b5ab8f'),
    wall: material('wall', '#827b70'),
  };
  const placeholder = material('loading', '#bdab85');
  const lines: Vector3[][] = [];
  for (let x = -mapSize.x / 2; x <= mapSize.x / 2; x += 2)
    lines.push([new Vector3(x, 0.018, -mapSize.z / 2), new Vector3(x, 0.018, mapSize.z / 2)]);
  for (let z = -mapSize.z / 2; z <= mapSize.z / 2; z += 2)
    lines.push([new Vector3(-mapSize.x / 2, 0.018, z), new Vector3(mapSize.x / 2, 0.018, z)]);
  const grid = MeshBuilder.CreateLineSystem('grid', { lines }, scene);
  grid.color = Color3.FromHexString('#535f53');
  grid.isPickable = false;
  const spawn = MeshBuilder.CreateTorus(
    'spawn',
    { diameter: 1.4, thickness: 0.075, tessellation: 32 },
    scene,
  );
  spawn.material = material('spawn', '#93dce6');
  spawn.isPickable = false;
  const edge = MeshBuilder.CreateLines(
    'selection',
    {
      points: [
        new Vector3(-1, 0, -1),
        new Vector3(1, 0, -1),
        new Vector3(1, 0, 1),
        new Vector3(-1, 0, 1),
        new Vector3(-1, 0, -1),
      ],
    },
    scene,
  );
  edge.color = Color3.FromHexString('#ffdd77');
  edge.isPickable = false;
  const regionRing = MeshBuilder.CreateLines(
    'event-region',
    {
      points: Array.from(
        { length: 65 },
        (_, i) => new Vector3(Math.cos((i * Math.PI) / 32), 0, Math.sin((i * Math.PI) / 32)),
      ),
    },
    scene,
  );
  regionRing.color = Color3.FromHexString('#77e2ee');
  regionRing.isPickable = false;
  const regionFill = MeshBuilder.CreateDisc('event-area', { radius: 1, tessellation: 64 }, scene);
  regionFill.parent = regionRing;
  regionFill.rotation.x = Math.PI / 2;
  regionFill.position.y = -0.01;
  regionFill.isPickable = false;
  const tint = material('event-area', '#165d72');
  tint.backFaceCulling = false;
  tint.alpha = 0.45;
  regionFill.material = tint;
  const nodes = new Map<string, TransformNode>();
  const containers = new Map<string, Promise<AssetContainer>>();
  let raf = 0;
  function render() {
    if (!raf && !signal.aborted && canvas.clientWidth && canvas.clientHeight)
      raf = requestAnimationFrame(() => {
        raf = 0;
        scene.render();
        if (!scene.isReady()) render();
      });
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    engine.resize();
    const { halfWidth, halfHeight } = stage.frustum(canvas.clientWidth / canvas.clientHeight);
    camera.orthoTop = halfHeight / magnification;
    camera.orthoBottom = -halfHeight / magnification;
    camera.orthoLeft = -halfWidth / magnification;
    camera.orthoRight = halfWidth / magnification;
    render();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  function createPiece(p: MapEditorPiece) {
    const root = new TransformNode(p.id, scene);
    root.metadata = p.id;
    nodes.set(p.id, root);
    const { halfX, halfZ, height } = p.size;
    const box = MeshBuilder.CreateBox(
      'footprint',
      { width: 2 * halfX, depth: 2 * halfZ, height },
      scene,
    );
    box.parent = root;
    box.position.y = height / 2;
    const appearance = p.appearance;
    if (appearance.kind !== 'model') box.material = groundMaterials[appearance.kind];
    else {
      box.material = placeholder;
      let loading = containers.get(appearance.url);
      if (!loading) {
        const load = LoadAssetContainerAsync(appearance.url, scene);
        containers.set(appearance.url, load);
        // A failed load is forgotten, so the next piece with this model tries again.
        void load.catch(() => {
          if (containers.get(appearance.url) === load) containers.delete(appearance.url);
        });
        loading = load;
      }
      void loading
        .then((container) => {
          if (signal.aborted || root.isDisposed()) return;
          const instance = container.instantiateModelsToScene();
          for (const node of instance.rootNodes) {
            node.parent = root;
            if (node instanceof TransformNode) node.scaling.scaleInPlace(appearance.scale);
          }
          box.dispose();
          render();
        })
        .catch(() => {
          if (!signal.aborted && !root.isDisposed()) modelFailed();
        });
    }
    return root;
  }
  function pick(x: number, y: number, floor: boolean) {
    const rect = canvas.getBoundingClientRect();
    const hit = scene.pick(
      ((x - rect.left) * canvas.clientWidth) / rect.width,
      ((y - rect.top) * canvas.clientHeight) / rect.height,
      (mesh) => (floor ? mesh === ground : mesh.isPickable && mesh !== ground),
    );
    return hit?.hit ? hit : undefined;
  }
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      for (const pending of containers.values())
        void pending.then(
          (container) => container.dispose(),
          () => {},
        );
      scene.dispose();
      engine.dispose();
    },
    { once: true },
  );
  return {
    zoom(factor) {
      magnification = Math.max(0.6, Math.min(4, magnification * factor));
      resize();
    },
    pan(dx, dy) {
      if (!canvas.clientHeight || !camera.orthoTop) return;
      const shift = stage.pan(dx, dy, (2 * camera.orthoTop) / canvas.clientHeight);
      camera.position.x =
        eye.x +
        Math.max(-mapSize.x / 2, Math.min(mapSize.x / 2, camera.position.x - eye.x + shift.x));
      camera.position.z =
        eye.z +
        Math.max(-mapSize.z / 2, Math.min(mapSize.z / 2, camera.position.z - eye.z + shift.z));
      render();
    },
    fit() {
      camera.position.set(eye.x, eye.y, eye.z);
      magnification = 1;
      resize();
    },
    show({ pieces, selected, spawn: start, region }) {
      const ids = new Set(pieces.map((p) => p.id));
      for (const [id, node] of nodes)
        if (!ids.has(id)) {
          node.dispose();
          nodes.delete(id);
        }
      edge.setEnabled(false);
      spawn.position.set(start.x, start.y + 0.06, start.z);
      regionRing.setEnabled(!!region);
      if (region) {
        regionRing.position.set(region.center.x, region.center.y + 0.09, region.center.z);
        regionRing.scaling.set(region.radius, 1, region.radius);
      }
      for (const p of pieces) {
        const root = nodes.get(p.id) ?? createPiece(p);
        const { x, y, z } = p.position;
        root.position.set(x, y, z);
        root.scaling.setAll(p.scale);
        if (p.id === selected) {
          const size = p.size;
          edge.setEnabled(true);
          edge.position.set(x, y + size.height * p.scale + 0.05, z);
          edge.scaling.set(size.halfX * p.scale + 0.08, 1, size.halfZ * p.scale + 0.08);
        }
      }
      render();
    },
    hit(x, y) {
      let node = pick(x, y, false)?.pickedMesh?.parent;
      while (node) {
        if (typeof node.metadata === 'string' && nodes.get(node.metadata) === node)
          return node.metadata;
        node = node.parent;
      }
      return undefined;
    },
    ground(x, y) {
      const p = pick(x, y, true)?.pickedPoint;
      return p ? { x: p.x, z: p.z } : undefined;
    },
  };
}
