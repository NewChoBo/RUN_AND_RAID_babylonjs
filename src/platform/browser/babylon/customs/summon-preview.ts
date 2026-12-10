import {
  Color3,
  DynamicTexture,
  FresnelParameters,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  TransformNode,
  type AbstractMesh,
  type Scene,
} from '@babylonjs/core';
import type { JsonValue } from '@run-and-raid/engine-core/contract/json.ts';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import { warmMeshes } from '@run-and-raid/engine-driver-babylon/warm-scene.ts';
import {
  AIM_SUMMON,
  type SummonPreviewParams,
  type SummonPreviewWarm,
} from '#presentation/combat/aim/summon-preview.ts';
import { loadEffectModel } from '../effects/effect-models.ts';

/** Metres between two scan lines, and how fast they climb. */
const lineSpacing = 0.09;
const climbPerSecond = 0.35;
/** Seconds for the bright band to sweep from the feet to the top. */
const sweepSeconds = 1.6;
/** The size the hologram takes until its model has loaded. */
const standIn = { height: 0.9, radius: 0.45 };

interface Hologram {
  readonly root: TransformNode;
  readonly body: StandardMaterial;
  readonly lines: StandardMaterial;
  readonly band: StandardMaterial;
  readonly base: StandardMaterial;
  readonly shell: Mesh;
  readonly sweep: Mesh;
  readonly pad: Mesh;
  readonly meshes: AbstractMesh[];
  ready: Promise<void>;
  bottom: number;
  height: number;
}

/** Horizontal lines on a clear strip, repeated up the shell around the model. */
function scanTexture(scene: Scene) {
  const texture = new DynamicTexture('summon scan lines', { width: 4, height: 32 }, scene, false);
  const context = texture.getContext();
  context.clearRect(0, 0, 4, 32);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 4, 3);
  context.globalAlpha = 0.35;
  context.fillRect(0, 3, 4, 2);
  texture.update(false);
  texture.hasAlpha = true;
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

function glow(scene: Scene, name: string) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.diffuseColor = Color3.Black();
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  return material;
}

/**
 * A see-through copy of what an aimed skill sets down, where it will stand: the model glows in
 * one colour, brighter at its rim, inside a shell of climbing scan lines with a bright band that
 * sweeps up it. The presentation picks the model, colour and whether the lines move; this only
 * draws them.
 */
const draw: BabylonCustom = ({ scene }) => {
  const holograms = new Map<string, Hologram>();
  const stripes = scanTexture(scene);
  let clock = 0;

  function build(url: string): Hologram {
    const known = holograms.get(url);
    if (known) return known;
    const root = new TransformNode('summon hologram', scene);
    root.setEnabled(false);
    const body = new StandardMaterial('summon hologram body', scene);
    body.disableLighting = true;
    body.diffuseColor = Color3.Black();
    body.specularColor = Color3.Black();
    // Only the nearest surface shows, so the model reads as one shape and not a tangle of parts.
    body.needDepthPrePass = true;
    body.emissiveFresnelParameters = new FresnelParameters({
      bias: 0.15,
      power: 2.2,
      leftColor: Color3.White(),
      rightColor: Color3.White(),
    });
    const lines = glow(scene, 'summon hologram scan');
    lines.emissiveTexture = lines.opacityTexture = stripes;
    const band = glow(scene, 'summon hologram sweep');
    const base = glow(scene, 'summon hologram base');
    const shell = MeshBuilder.CreateCylinder(
      'summon hologram shell',
      { height: 1, diameter: 2, tessellation: 32, cap: Mesh.NO_CAP },
      scene,
    );
    shell.material = lines;
    const sweep = MeshBuilder.CreateCylinder(
      'summon hologram sweep',
      { height: 1, diameter: 2, tessellation: 32, cap: Mesh.NO_CAP },
      scene,
    );
    sweep.material = band;
    const pad = MeshBuilder.CreateDisc(
      'summon hologram base',
      { radius: 1, tessellation: 32 },
      scene,
    );
    pad.rotation.x = Math.PI / 2;
    pad.position.y = 0.03;
    pad.material = base;
    const meshes: AbstractMesh[] = [shell, sweep, pad];
    for (const mesh of meshes) {
      mesh.parent = root;
      mesh.isPickable = false;
    }
    const hologram: Hologram = {
      root,
      body,
      lines,
      band,
      base,
      shell,
      sweep,
      pad,
      meshes,
      bottom: 0,
      height: standIn.height,
      ready: Promise.resolve(),
    };
    fit(hologram, standIn.radius);
    hologram.ready = loadEffectModel(scene, url)
      .then((asset) => {
        if (scene.isDisposed || holograms.get(url) !== hologram) return;
        const model = asset.instantiateModelsToScene((name) => 'summon hologram ' + name, false, {
          doNotInstantiate: true,
        });
        // Hold a resting pose: the model's idle or run clip at its first frame, or none.
        for (const group of model.animationGroups) group.stop();
        const rest = model.animationGroups.find(({ name }) => /(idle|run)$/i.test(name));
        if (rest) {
          rest.start(true);
          rest.goToFrame(rest.from);
          rest.pause();
        }
        for (const node of model.rootNodes) {
          node.parent = root;
          for (const mesh of node.getChildMeshes()) {
            mesh.material = body;
            mesh.isPickable = false;
            meshes.push(mesh);
          }
        }
        const { min, max } = root.getHierarchyBoundingVectors(true, (mesh) => {
          return mesh !== shell && mesh !== sweep && mesh !== pad;
        });
        const local = root.position.y;
        hologram.bottom = min.y - local;
        hologram.height = Math.max(0.2, max.y - min.y);
        const reach = Math.max(
          Math.abs(min.x - root.position.x),
          Math.abs(max.x - root.position.x),
          Math.abs(min.z - root.position.z),
          Math.abs(max.z - root.position.z),
        );
        fit(hologram, Math.max(0.25, reach));
      })
      .catch((error) => {
        if (!scene.isDisposed) console.warn('Could not load summon hologram', url, error);
      });
    holograms.set(url, hologram);
    return hologram;
  }

  /** Size the shell and the pad around a model this wide and tall. */
  function fit(hologram: Hologram, radius: number) {
    const { shell, sweep, pad, bottom, height } = hologram;
    const around = radius * 1.12;
    shell.scaling.set(around, height * 1.04, around);
    shell.position.y = bottom + height / 2;
    sweep.scaling.set(around * 1.01, height * 0.035, around * 1.01);
    pad.scaling.set(around, around, 1);
  }

  function paint(draws: readonly { readonly params: JsonValue }[]) {
    const seconds = scene.getEngine().getDeltaTime() / 1000;
    clock += Math.min(seconds, 0.1);
    const shown = new Set<Hologram>();
    for (const { params } of draws) {
      const { model, x, y, z, color, opacity, scan } = params as unknown as SummonPreviewParams;
      const hologram = build(model);
      shown.add(hologram);
      const { root, body, lines, band, base, sweep, bottom, height } = hologram;
      root.position.set(x, y, z);
      root.setEnabled(true);
      const glowColor = Color3.FromHexString(color);
      body.emissiveColor = glowColor;
      body.emissiveFresnelParameters!.rightColor = glowColor;
      body.alpha = opacity;
      lines.emissiveColor = band.emissiveColor = base.emissiveColor = glowColor;
      lines.alpha = 0.5;
      stripes.vScale = (height * 1.04) / lineSpacing;
      band.alpha = 0.55;
      base.alpha = 0.28;
      // Reduced motion holds the lines still and leaves out the sweeping band.
      if (scan) stripes.vOffset = -((clock * climbPerSecond) / lineSpacing);
      sweep.setEnabled(scan);
      sweep.position.y = bottom + ((clock / sweepSeconds) % 1) * height;
    }
    for (const hologram of holograms.values())
      if (!shown.has(hologram)) hologram.root.setEnabled(false);
  }

  /** Load each model and compile its hologram before the match, so the first aim does not stop. */
  async function warm(params: JsonValue) {
    const { models } = params as unknown as SummonPreviewWarm;
    await Promise.all(
      models.map(async (url) => {
        const hologram = build(url);
        await hologram.ready;
        if (!scene.isDisposed) await warmMeshes(hologram.meshes);
      }),
    );
  }

  return Object.assign(paint, { warm });
};

export const summonPreview: BabylonCustomEntry = [AIM_SUMMON, draw];
