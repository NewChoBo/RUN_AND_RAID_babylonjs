// Open tools/assets/raid-portrait-studio.html on the local Vite server to reproduce a WebP.
import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  HemisphericLight,
  LoadAssetContainerAsync,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { HERO_IDS, PRACTICE_HERO_IDS } from '../../src/game/raid/heroes/hero-id.ts';
import { outfitCatalog } from '../../src/content/characters/catalogs/battle-outfits.ts';
import { characterFallbackModel } from '../../src/content/characters/catalogs/character-assets.ts';
import { equipRaidGear } from '../../src/platform/babylon/raid/actors/raid-equipment.ts';
import { appearance } from '../../src/platform/babylon/raid/actors/hero-appearance.ts';
import { raidMaterial } from '../../src/platform/babylon/raid/effects/raid-material.ts';

const canvas = globalThis.document.getElementById('view');
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, alpha: true }, false);
// These eight originally used transparent stand-ins. Frame their corresponding authored bodies.
const castPortraits = new Set([
  'abyss',
  'hammer',
  'jade',
  'kaiken',
  'kali',
  'longshot',
  'rildin',
  'swift',
]);
// The archive models range from a palm-sized bird to an armored giant. These are their individual
// face-center positions and view widths, in each rig's own coordinates (then optional azimuth/beta).
const faceCameras = {
  airi: [0.01832, 1.5943, 0.11837, 0.295],
  bird: [0.03534, 0.85538, 0.712, 0.31, 1.04, 1.16],
  demon: [0.00634, 2.25503, 0.49085, 0.49, 1.52],
  demonslayer: [-0.0028, 2.03756, 0.2837, 0.35, 1.63, 1.3],
  dwight: [0.01106, 1.79059, 0.10532, 0.28],
  elfprince: [0.01443, 1.85445, 0.10325, 0.315],
  ella: [0.01106, 1.55628, 0.08394, 0.24],
  ent: [0.02883, 1.45357, 0.56853, 1.4, 1.5],
  general: [0.00724, 1.94488, 0.15561, 0.54, 1.51],
  goblin: [0.21403, 25.16212, 2.45224, 7.35, 1.4, 1.32],
  orc: [0.03692, 2.0681, 0.5762, 0.5],
  shaman: [0.13757, -0.1643, 1.96608, 3.55, 1.5],
  silurian: [0.017, 1.5759, 0.09367, 0.245],
};
const entries = new Map();
for (const hero of HERO_IDS) {
  const practice = PRACTICE_HERO_IDS.includes(hero);
  const source = practice
    ? characterFallbackModel(hero)
    : outfitCatalog.find((outfit) => outfit.group === hero && outfit.skin === 'default').model;
  entries.set('portraits/' + hero, { hero, source, type: practice ? 'practice' : 'default' });
  if (Object.hasOwn(faceCameras, hero))
    entries.set('pick-faces/' + hero, { hero, source, type: 'face' });
}
for (const outfit of outfitCatalog) {
  if (outfit.skin !== 'default' && outfit.skinInfo)
    entries.set('skin-previews/' + outfit.group + '-' + outfit.skin, {
      hero: outfit.group,
      source: outfit.model,
      type: 'skin',
    });
}

function freezePose(model, take, fraction) {
  const clip = model.animationGroups.find((g) => g.name === take);
  if (!clip) throw new Error('Missing preview animation: ' + take);
  clip.start(true);
  clip.goToFrame(clip.from + fraction * (clip.to - clip.from));
  clip.pause();
}

function practicePortrait(scene, model, hero) {
  // The practice portraits use the original transparent three-quarter camera and in-game gear.
  scene.clearColor = new Color4(0, 0, 0, 0);
  const camera = new FreeCamera('portrait', new Vector3(0.7, 1.85, 3.35), scene);
  camera.setTarget(new Vector3(0, 1.38, 0));
  camera.fov = 0.53;
  new HemisphericLight('fill', Vector3.Up(), scene).intensity = 1.25;
  new DirectionalLight('key', new Vector3(0.5, -0.65, -1), scene).intensity = 1.1;
  const rig = new TransformNode('portrait rig', scene);
  rig.scaling.setAll(0.8);
  model.meshes[0].parent = rig;
  const cape = model.meshes.find((m) => m.name.endsWith('_Cape') || m.name.endsWith('_Cloak'));
  if (cape) cape.material = raidMaterial(scene, hero + ' mantle', appearance[hero].cape, 0.12);
  equipRaidGear(scene, hero, model.transformNodes, cape ?? rig);
  freezePose(model, 'run', 0);
}

async function sourcePortrait(scene, model, hero, type) {
  const cast = type === 'default' && castPortraits.has(hero);
  scene.clearColor = cast ? new Color4(0, 0, 0, 0) : new Color4(0.12, 0.15, 0.2, 1);
  const studio = type !== 'default';
  const camera = new ArcRotateCamera(
    'portrait',
    1.5,
    studio ? 1.49 : 1.45,
    3,
    Vector3.Zero(),
    scene,
  );
  camera.fov = studio ? 0.52 : 0.54;
  camera.minZ = studio ? 0.0001 : 0.001;
  const key = new HemisphericLight(
    'sky',
    studio ? new Vector3(-0.3, 0.7, 0.8) : new Vector3(-0.4, 1, 1),
    scene,
  );
  key.intensity = studio ? 1.55 : 1.4;
  key.groundColor = studio ? new Color3(0.65, 0.61, 0.59) : new Color3(0.64, 0.58, 0.59);
  const root = model.meshes[0];
  if (type === 'skin') {
    // Original outfit shots freeze the start of the run. Measure the skinned pose, including gear.
    freezePose(model, 'run', 0.12);
    await scene.whenReadyAsync();
    scene.render();
    for (const mesh of model.meshes)
      if (mesh.getTotalVertices())
        mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: true });
  }
  const { min, max } = root.getHierarchyBoundingVectors(true);
  const size = max.subtract(min);
  const center = min.add(max).scale(0.5);
  if (type === 'face') {
    const [x, y, z, width, azimuth = 1.36, beta = 1.59] = faceCameras[hero];
    camera.alpha = azimuth;
    camera.beta = beta;
    camera.setTarget(new Vector3(x, y, z), false, true, true);
    camera.radius = width / (2 * Math.tan(camera.fov / 2));
    camera.maxZ = Math.max(1000, 200 * size.y);
  } else if (type === 'skin') {
    camera.maxZ = Math.max(1000, 200 * size.y);
    camera.setTarget(center, false, true, true);
    camera.radius = (Math.max(size.x, size.y, size.z) * 1.17) / (2 * Math.tan(camera.fov / 2));
  } else if (cast || hero === 'ella') {
    const bone = (name) => {
      const node = model.transformNodes.find((n) => n.name === name);
      node.computeWorldMatrix(true);
      return node.absolutePosition;
    };
    const head = bone('Bip001 Head');
    const crown = bone('Bip001 HeadNub');
    const width =
      hero === 'ella'
        ? size.y * 0.74
        : Math.max(size.y * 0.54, Vector3.Distance(head, crown) * 4.5);
    const target = Vector3.Lerp(head, crown, 0.5);
    target.y -= 0.19 * width;
    camera.setTarget(target, false, true, true);
    camera.radius = width / (2 * Math.tan(camera.fov / 2));
  } else if (['bird', 'goblin', 'shaman'].includes(hero)) {
    camera.setTarget(center);
    camera.alpha = 0.9;
    camera.beta = 1.25;
    camera.radius = Math.max(size.x, size.y, size.z) * 2.35;
  } else {
    const alice = hero === 'alice';
    center.x += alice ? 0.085 * size.y : 0;
    center.y = min.y + (alice ? 0.585 : 0.68) * size.y;
    camera.setTarget(center);
    camera.radius = (alice ? 0.72 : 1.3) * size.y;
  }
}

export async function renderPortrait(name, resolution) {
  const { hero, source, type } = entries.get(name);
  const pixels = resolution ?? (type === 'face' ? 256 : 768);
  engine.setSize(pixels, pixels);
  const scene = new Scene(engine);
  try {
    const model = await LoadAssetContainerAsync(
      new globalThis.URL(source, globalThis.location.origin).href,
      scene,
      {
        pluginOptions: { gltf: { animationStartMode: 0 } },
      },
    );
    model.addAllToScene();
    if (type === 'practice') practicePortrait(scene, model, hero);
    else await sourcePortrait(scene, model, hero, type);
    await scene.whenReadyAsync();
    scene.render();
    return canvas.toDataURL('image/webp', 0.91);
  } finally {
    scene.dispose();
  }
}

const select = globalThis.document.getElementById('model');
const button = globalThis.document.getElementById('render');
const save = globalThis.document.getElementById('save');
for (const name of entries.keys()) {
  const option = globalThis.document.createElement('option');
  option.textContent = name;
  select.add(option);
}
button.onclick = async () => {
  button.disabled = true;
  save.hidden = true;
  try {
    save.href = await renderPortrait(select.value);
    save.download = select.value.split('/')[1] + '.webp';
    save.hidden = false;
  } finally {
    button.disabled = false;
  }
};
