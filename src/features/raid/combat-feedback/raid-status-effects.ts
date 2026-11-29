import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  VertexData,
  type Material,
  type Scene,
} from '@babylonjs/core';
import { RaidEffectKind } from '../../../game/raid/raid-effect-kind.ts';
import { raidPawnConditions } from '../../../game/raid/raid-pawn-feedback.ts';
import type { RaidPoint, RaidView, Team } from '../../../game/raid/raid-view.ts';
import { raidRunnerHeight } from '../../../game/raid/runner-motion.ts';
import { raidMaterial } from '../../../platform/babylon/raid/raid-material.ts';

type Point = [number, number, number];
export type RaidGlyphStroke = readonly (readonly [number, number])[];
export const raidStatusGlyphs = {
  // A crossed speech bubble, an anger mark, a closed eye and an ice crystal.
  [RaidEffectKind.Silence]: [
    [
      [-0.2, 0.13],
      [0.2, 0.13],
      [0.2, -0.07],
      [-0.04, -0.07],
      [-0.14, -0.16],
      [-0.14, -0.07],
      [-0.2, -0.07],
      [-0.2, 0.13],
    ],
    [
      [-0.19, -0.18],
      [0.19, 0.2],
    ],
  ],
  [RaidEffectKind.Taunt]: [
    [
      [-0.18, 0.03],
      [-0.08, 0.07],
      [-0.03, 0.18],
    ],
    [
      [0.04, 0.16],
      [0.08, 0.08],
      [0.18, 0.04],
    ],
    [
      [0.17, -0.04],
      [0.08, -0.08],
      [0.04, -0.17],
    ],
    [
      [-0.04, -0.18],
      [-0.08, -0.08],
      [-0.18, -0.04],
    ],
  ],
  [RaidEffectKind.Blind]: [
    [
      [-0.23, 0.07],
      [-0.11, -0.025],
      [0, -0.05],
      [0.11, -0.025],
      [0.23, 0.07],
    ],
    [
      [-0.12, -0.02],
      [-0.18, -0.12],
    ],
    [
      [0, -0.04],
      [0, -0.15],
    ],
    [
      [0.12, -0.02],
      [0.18, -0.12],
    ],
  ],
  [RaidEffectKind.Frostbite]: [
    [
      [-0.17, -0.01],
      [0.02, 0.24],
      [0.17, 0.015],
      [-0.02, -0.22],
      [-0.17, -0.01],
    ],
    [
      [0.02, 0.24],
      [0.055, -0.025],
      [-0.02, -0.22],
    ],
    [
      [-0.17, -0.01],
      [0.055, -0.025],
      [0.17, 0.015],
    ],
  ],
} satisfies Partial<Record<RaidEffectKind, RaidGlyphStroke[]>>;
const colors = {
  [RaidEffectKind.Stun]: '#ffffff',
  [RaidEffectKind.Slow]: '#7fdfff',
  [RaidEffectKind.Haste]: '#97ffac',
  [RaidEffectKind.Silence]: '#e3a5ff',
  [RaidEffectKind.Taunt]: '#ff8364',
  [RaidEffectKind.Blind]: '#cfbeff',
  [RaidEffectKind.Frostbite]: '#bcf4ff',
};
type Status = keyof typeof colors;
const statuses = Object.keys(colors) as Status[];
const glyphs: Partial<Record<Status, RaidGlyphStroke[]>> = raidStatusGlyphs;

function silenceStatusMaterial(scene: Scene) {
  const name = 'silence status';
  const shared = scene.getMaterialByName(name);
  if (shared) return shared;

  const texture = new Texture('./assets/raid/status-icons/silence.svg', scene);
  texture.hasAlpha = true;
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.diffuseTexture = material.emissiveTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  return material;
}

function makeStatusMesh(scene: Scene, kind: Status, silenceMaterial: Material) {
  if (kind === RaidEffectKind.Silence) {
    const icon = MeshBuilder.CreatePlane('runner silence', { size: 0.54 }, scene);
    icon.billboardMode = Mesh.BILLBOARDMODE_ALL;
    icon.isPickable = false;
    icon.material = silenceMaterial;
    return icon;
  }
  const positions: number[] = [];
  const indices: number[] = [];
  const tints: number[] = [];
  function polygon(...points: Point[]) {
    const base = positions.length / 3;
    for (const point of points) positions.push(...point);
    for (let i = 2; i < points.length; i++) indices.push(base, base + i - 1, base + i);
  }
  const strokes = glyphs[kind];
  if (strokes) {
    for (const stroke of strokes) {
      for (let i = 1; i < stroke.length; i++) {
        const [x, y] = stroke[i - 1]!;
        const [endX, endY] = stroke[i]!;
        const width = 0.025 / Math.hypot(endX - x, endY - y);
        const nx = (endY - y) * width;
        const ny = (x - endX) * width;
        polygon(
          [x + nx, y + ny, 0],
          [x - nx, y - ny, 0],
          [endX - nx, endY - ny, 0],
          [endX + nx, endY + ny, 0],
        );
      }
    }
  } else {
    // Dazed stars orbit the crown, frost clasps the ankles, and rising wind curls mark haste.
    for (let sector = 0; sector < 3; sector++) {
      const start = (sector * Math.PI * 2) / 3;
      function edge(t: number, top: boolean): Point {
        const angle = start + t * 1.64;
        const radius = kind === RaidEffectKind.Stun ? 0.55 + (top ? 0.075 * t : 0) : 0.46;
        const lift =
          kind === RaidEffectKind.Stun ? 0.08 * t : kind === RaidEffectKind.Haste ? 0.24 * t : 0;
        const width = kind === RaidEffectKind.Stun ? 0.085 * t : 0.08 * Math.sin(Math.PI * t);
        return [radius * Math.cos(angle), lift + (top ? width : 0), radius * Math.sin(angle)];
      }
      for (let i = 0; i < 8; i++) {
        polygon(
          edge(i / 8, false),
          edge((i + 1) / 8, false),
          edge((i + 1) / 8, true),
          edge(i / 8, true),
        );
        if (kind === RaidEffectKind.Stun) {
          // Each amber wake widens and brightens toward its moving star.
          for (const t of [i / 8, (i + 1) / 8, (i + 1) / 8, i / 8])
            tints.push(0.5 + 0.5 * t, 0.21 + 0.5 * t, 0.03, 1);
        }
      }
      if (kind === RaidEffectKind.Slow) {
        const [x, y, z] = edge(0.5, false);
        polygon(edge(0.35, false), edge(0.65, false), [x, y - 0.12, z]);
      } else if (kind === RaidEffectKind.Stun) {
        const [x, y, z] = edge(1, false);
        const starSize = 0.21 - sector * 0.03;
        // Two crossed star faces keep the fast-moving silhouette visible from either side.
        for (const plane of [0, Math.PI / 2]) {
          const point = (i: number): Point => {
            const angle = (i * Math.PI) / 5;
            const radius = starSize * (i % 2 ? 0.45 : 1);
            const side = radius * Math.sin(angle);
            return [
              x + side * Math.cos(plane),
              y + radius * Math.cos(angle),
              z + side * Math.sin(plane),
            ];
          };
          for (let i = 0; i < 10; i++) {
            polygon([x, y, z], point(i), point(i + 1));
            tints.push(1, 1, 0.78, 1, 1, 0.69, 0.1, 1, 1, 0.69, 0.1, 1);
          }
        }
      }
    }
  }
  const mesh = new Mesh('runner ' + kind, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  if (tints.length) data.colors = tints;
  data.applyToMesh(mesh);
  const material = raidMaterial(scene, kind + ' status', colors[kind], 1);
  material.disableLighting = true;
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.isPickable = false;
  if (strokes) mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  return mesh;
}

export function createRaidStatusEffects(scene: Scene) {
  const silenceMaterial = silenceStatusMaterial(scene);
  const sources: Partial<Record<Status, Mesh>> = {};
  const pools: Partial<Record<Status, Mesh>>[] = [];
  return (
    view: Pick<RaidView, 'runners' | 'tick' | 'result'>,
    positions: readonly RaidPoint[],
    subtick: number,
    localTeam: Team,
    barHeight: (slot: number) => number,
    reducedMotion: boolean,
  ) => {
    const frame = reducedMotion ? 0 : view.tick + subtick;
    const phase = frame * 0.085;
    for (let slot = 0; slot < Math.max(pools.length, view.runners.length); slot++) {
      const r = view.runners[slot];
      const pool = (pools[slot] ??= {});
      if (
        !r ||
        r.respawn ||
        r.hp <= 0 ||
        view.result ||
        (r.team !== localTeam && (r.heroView.concealedUntil ?? 0) > view.tick)
      ) {
        for (const kind of statuses) pool[kind]?.setEnabled(false);
        continue;
      }
      const active = raidPawnConditions(view, r);
      const glyphCount =
        Number(!!active.silence) +
        Number(!!active.taunt) +
        Number(!!active.blind) +
        Number(!!active.frostbite);
      let glyphX = (1 - glyphCount) * 0.27;
      const point = positions[slot]!;
      const height = raidRunnerHeight(r, subtick);
      for (const kind of statuses) {
        if (!active[kind]) {
          pool[kind]?.setEnabled(false);
          continue;
        }
        let mesh = pool[kind];
        if (!mesh) {
          const source = sources[kind];
          mesh = source ? source.clone(source.name) : makeStatusMesh(scene, kind, silenceMaterial);
          sources[kind] ??= mesh;
          pool[kind] = mesh;
        }
        mesh.setEnabled(true);
        if (kind === RaidEffectKind.Stun) {
          mesh.position.set(point.x, height + barHeight(slot) + 0.52, point.z);
          // Even the 18-tick wagon stun shows three quarters of a revolution.
          mesh.rotation.y = (-frame * Math.PI) / 12;
        } else if (kind === RaidEffectKind.Slow || kind === RaidEffectKind.Haste) {
          mesh.position.set(point.x, height + (kind === RaidEffectKind.Slow ? 0.2 : 0.29), point.z);
          mesh.rotation.y = kind === RaidEffectKind.Slow ? -phase / 4 : phase;
        } else {
          const offset = active.stun ? 1.12 : 0.32;
          mesh.position.set(point.x + glyphX, height + barHeight(slot) + offset, point.z);
          glyphX += 0.54;
        }
      }
    }
  };
}
