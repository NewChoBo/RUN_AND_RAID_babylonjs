import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import { defaultDashRibbon } from '#content/combat/hero-fx/dash-ribbon.ts';
import type { DashRibbonStyle } from '#content/combat/hero-fx/types.ts';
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
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import {
  currentActorPosition,
  type FxActorPosition,
} from '#presentation/combat/effects/effect-space.ts';

function windGeometry(scene: Scene, profile: DashRibbonStyle, name: string) {
  const { curve, flare, edges } = profile;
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
  return new Geometry(`rush wind ${name}`, scene, strip);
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

export function createDashWind(
  scene: Scene,
  shoulders?: (hero: HeroId) => DashShoulders | undefined,
  position: FxActorPosition = currentActorPosition,
) {
  const pool: Mesh[] = [];
  const geometries = new Map<DashRibbonStyle, Geometry>();
  const left = Vector3.Zero(),
    right = Vector3.Zero();
  const anchors = [left, right];
  return (view: CombatView, subtick: number) => {
    let count = 0;
    for (const r of view.combatants) {
      const dash = r.dash;
      const profile = dash && skillFx(`${r.hero}:${skillKeys[dash.skill]}`)?.dashRibbon;
      if (
        !dash ||
        !profile ||
        view.result ||
        r.respawn ||
        actionLocked(r) ||
        r.heroView.rootedTicks ||
        combatantHeight(r, subtick) > 0
      )
        continue;
      const age = dash.elapsed + subtick;
      const center = position(r, subtick, false);
      const tail = position(r, subtick - Math.min(age, profile.trailTicks), false);
      const dx = center.x - tail.x,
        dz = center.z - tail.z;
      const length = Math.min(profile.maxLength, Math.hypot(dx, dz));
      if (length < 0.1 || age >= dash.ticks) continue;
      const yaw = Math.atan2(dx, dz);
      const acrossX = Math.cos(yaw),
        acrossZ = -Math.sin(yaw);
      const pose = shoulders?.(r.hero);
      if (pose) {
        pose.left.computeWorldMatrix(true).getTranslationToRef(left);
        pose.right.computeWorldMatrix(true).getTranslationToRef(right);
      } else {
        left.set(center.x - acrossX * 0.29, r.floor + 0.76, center.z - acrossZ * 0.29);
        right.set(center.x + acrossX * 0.29, r.floor + 1, center.z + acrossZ * 0.29);
      }
      const width = pose ? Vector3.Distance(left, right) / 0.58 : 1;
      const leftSign = (left.x - right.x) * acrossX + (left.z - right.z) * acrossZ > 0 ? 1 : -1;
      let geometry = geometries.get(profile);
      if (!geometry) {
        geometry = windGeometry(
          scene,
          profile,
          profile === defaultDashRibbon ? 'standard' : r.hero,
        );
        geometries.set(profile, geometry);
      }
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
