import type { CombatView } from '#game/combat/combat-match.ts';
import {
  Color3,
  Geometry,
  Mesh,
  StandardMaterial,
  Vector3,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { actionLocked } from '#game/combat/crowd-control.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import {
  currentActorPosition,
  type FxActorPosition,
} from '../../../../presentation/combat/effect-space.ts';

const rushSkill: Partial<Record<HeroId, Skill>> = {
  swift: 1,
  kaiken: 2,
  rildin: 2,
  magnus: 0,
  theresa: 1,
};

// Cross-sections run from the inner face to the outer edge of a shoulder ribbon.
// Swift W shows a translucent blue sheet with a fine bright rim. Kaiken E has a
// short white taper before the sword starts its separate spinning trail.
const windProfiles = {
  standard: {
    curve: 0.33,
    flare: 0.42,
    trailTicks: 3,
    edges: [
      [0, 0.78, 0.92, 1, 0.8],
      [0.085, 0.92, 0.97, 1, 0.2],
    ],
  },
  swift: {
    curve: 0.39,
    flare: 0.42,
    trailTicks: 3,
    edges: [
      [0, 0.18, 0.48, 0.86, 0],
      [0.17, 0.13, 0.51, 0.96, 0.28],
      [0.4, 0.29, 0.68, 1, 0.51],
      [0.45, 0.84, 0.96, 1, 0.9],
      [0.5, 0.59, 0.84, 1, 0],
    ],
  },
  kaiken: {
    curve: 0.08,
    flare: -0.22,
    trailTicks: 8,
    edges: [
      [0, 0.96, 0.94, 0.91, 0],
      [0.08, 1, 0.97, 0.94, 0.44],
      [0.19, 1, 0.99, 0.97, 0.95],
      [0.225, 1, 0.97, 0.95, 0],
    ],
  },
} as const;

type WindStyle = keyof typeof windProfiles;

function windGeometry(scene: Scene, style: WindStyle) {
  const { curve, flare, edges } = windProfiles[style];
  const strip = new VertexData();
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  // One shoulder starts at the local origin. Mirror the same strip for the other side.
  for (let i = 0; i <= 12; i++) {
    const t = i / 12,
      bend = Math.sin(Math.PI * t);
    const x = curve * bend + flare * t;
    const y = 0.17 * bend - 0.22 * t;
    for (const [edge, [offset, red, green, blue, opacity]] of edges.entries()) {
      const width = offset * bend;
      const vertex = positions.length / 3;
      positions.push(x + width, y + width, -t);
      colors.push(red, green, blue, opacity * bend);
      if (i && edge) {
        const previous = vertex - edges.length;
        indices.push(previous - 1, previous, vertex - 1, vertex - 1, previous, vertex);
      }
    }
  }
  strip.positions = positions;
  strip.colors = colors;
  strip.indices = indices;
  return new Geometry(`rush wind ${style}`, scene, strip);
}

function createWind(scene: Scene) {
  const mesh = new Mesh('rush wind', scene);
  const material = new StandardMaterial('rush wind light', scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  return mesh;
}

export type DashShoulders = { left: TransformNode; right: TransformNode };

export function createRaidDashWind(
  scene: Scene,
  shoulders?: (hero: HeroId) => DashShoulders | undefined,
  position: FxActorPosition = currentActorPosition,
) {
  const pool: Mesh[] = [];
  const geometries: Partial<Record<WindStyle, Geometry>> = {};
  const left = Vector3.Zero(),
    right = Vector3.Zero();
  const anchors = [left, right];
  return (view: CombatView, subtick: number) => {
    let count = 0;
    for (const r of view.runners) {
      const dash = r.dash;
      if (
        !dash ||
        rushSkill[r.hero] !== dash.skill ||
        view.result ||
        r.respawn ||
        actionLocked(r) ||
        r.heroView.rootedTicks ||
        combatantHeight(r, subtick) > 0
      )
        continue;
      const age = dash.elapsed + subtick;
      const style = r.hero === 'swift' || r.hero === 'kaiken' ? r.hero : 'standard';
      const center = position(r, subtick, false);
      const tail = position(r, subtick - Math.min(age, windProfiles[style].trailTicks), false);
      const dx = center.x - tail.x,
        dz = center.z - tail.z;
      const length = Math.min(style === 'kaiken' ? 3.2 : 2, Math.hypot(dx, dz));
      if (length < 0.1 || age >= dash.ticks) continue;
      const yaw = Math.atan2(dx, dz);
      const acrossX = Math.cos(yaw),
        acrossZ = -Math.sin(yaw);
      const pose = shoulders?.(r.hero);
      if (pose) {
        pose.left.computeWorldMatrix(true).getTranslationToRef(left);
        pose.right.computeWorldMatrix(true).getTranslationToRef(right);
      } else {
        left.set(center.x - acrossX * 0.29, 0.76, center.z - acrossZ * 0.29);
        right.set(center.x + acrossX * 0.29, 1, center.z + acrossZ * 0.29);
      }
      const width = pose ? Vector3.Distance(left, right) / 0.58 : 1;
      const leftSign = (left.x - right.x) * acrossX + (left.z - right.z) * acrossZ > 0 ? 1 : -1;
      const geometry = (geometries[style] ??= windGeometry(scene, style));
      for (const anchor of anchors) {
        const mesh = (pool[count++] ??= pool[0]?.clone('rush wind') ?? createWind(scene));
        if (mesh.geometry !== geometry) {
          mesh.releaseSubMeshes();
          geometry.applyToMesh(mesh);
        }
        mesh.position.copyFrom(anchor);
        mesh.rotation.y = yaw;
        mesh.scaling.set((anchor === left ? leftSign : -leftSign) * width, width, length);
        mesh.visibility = Math.min(1, age, dash.ticks - age);
        mesh.setEnabled(true);
      }
    }
    for (let i = count; i < pool.length; i++) pool[i]!.setEnabled(false);
  };
}
