import { Color3, Mesh, MeshBuilder, StandardMaterial, Texture, type Scene } from '@babylonjs/core';
import type { RaidAttackVisual } from '../../../content/raid/attack-effects.ts';
import type { RaidView, Team } from '../../../game/raid/raid-view.ts';
import { raidRoadTravel } from '../../../game/raid/runner-motion.ts';
import { createFlame } from './raid-ignition.ts';

export const attackColors: Record<RaidAttackVisual, string> = {
  physical: '#ffdeb0',
  magic: '#cd9aff',
  fire: '#ff7334',
  poison: '#aad942',
  ice: '#8ce6ff',
  lightning: '#a1baff',
  heal: '#8cf4ad',
  support: '#ffe09d',
};

type HitVisual = Exclude<RaidAttackVisual, 'heal' | 'support'>;

// One mesh per burst. Its pieces separate as the silhouette expands from the contact point.
function fragments(scene: Scene, kind: 'physical' | 'ice' | 'poison') {
  const pieces = Array.from({ length: kind === 'poison' ? 4 : 5 }, (_, i) => {
    const angle = (2 * Math.PI * i) / (kind === 'poison' ? 4 : 5) + 0.27;
    const piece =
      kind === 'poison'
        ? MeshBuilder.CreateSphere('drop', { diameter: 0.27 - 0.04 * i, segments: 5 }, scene)
        : MeshBuilder.CreatePolyhedron('chip', { type: 1, size: 1 }, scene);
    if (kind !== 'poison') {
      const thin = kind === 'physical' ? 0.026 : 0.095;
      piece.scaling.set(thin, kind === 'physical' ? 0.32 : 0.22, thin);
      piece.rotation.z = -angle;
    }
    piece.position.set(0.34 * Math.sin(angle), 0.34 * Math.cos(angle), 0);
    return piece;
  });
  return Mesh.MergeMeshes(pieces, true)!;
}

export function createRaidHitEffects(scene: Scene, fire: StandardMaterial) {
  const sources = new Map<HitVisual, Mesh>();
  function source(kind: HitVisual) {
    const existing = sources.get(kind);
    if (existing) return existing;
    let mesh: Mesh;
    if (kind === 'fire') {
      mesh = createFlame(scene, 'fire hit', fire);
    } else {
      const ink = new StandardMaterial(kind + ' hit material', scene);
      const color = Color3.FromHexString(attackColors[kind]);
      if (kind === 'magic' || kind === 'lightning') {
        mesh = MeshBuilder.CreatePlane(kind + ' hit', { size: 1.6 }, scene);
        const mask = new Texture(
          './assets/raid/' + (kind === 'magic' ? 'magic_01' : 'spark_05') + '.png',
          scene,
        );
        mask.getAlphaFromRGB = true;
        if (kind === 'magic') mask.level = 2.4;
        ink.opacityTexture = mask;
        ink.emissiveColor = color;
        ink.disableLighting = ink.disableDepthWrite = true;
      } else {
        mesh = fragments(scene, kind);
        ink.diffuseColor = color;
        ink.emissiveColor = color.scale(kind === 'physical' ? 0.82 : 0.64);
      }
      mesh.material = ink;
    }
    mesh.name = kind + ' hit source';
    mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    mesh.isPickable = false;
    mesh.setEnabled(false);
    sources.set(kind, mesh);
    return mesh;
  }
  const pool = new Map<HitVisual, Mesh[]>();
  const used = new Map<HitVisual, number>();
  return (
    view: RaidView,
    subtick: number,
    team: Team,
    reducedMotion: boolean,
    roadTick = view.tick + subtick,
  ) => {
    used.clear();
    for (const hit of view.healthChanges) {
      const kind = hit.visual;
      // Boss discharges and positive health changes already have their own contact effects.
      if (
        view.result ||
        hit.amount >= 0 ||
        hit.from === null ||
        kind === 'heal' ||
        kind === 'support'
      )
        continue;
      const age = view.tick + subtick - hit.tick;
      const duration = kind === 'physical' || kind === 'lightning' ? 7 : 12;
      if (age < 0 || age >= duration) continue;
      const target = hit.target === 'wagon' ? undefined : view.runners[hit.target];
      if (target && target.team !== team && (target.heroView.concealedUntil ?? 0) > view.tick)
        continue;
      let meshes = pool.get(kind);
      if (!meshes) pool.set(kind, (meshes = []));
      const index = used.get(kind) ?? 0;
      used.set(kind, index + 1);
      const mesh = (meshes[index] ??= source(kind).clone(kind + ' hit'));
      const t = age / duration;
      const scale = reducedMotion ? 0.95 : 0.55 + 1.05 * Math.sin((t * Math.PI) / 2);
      mesh.scaling.setAll(scale);
      if (kind === 'fire') mesh.scaling.y *= 1.6;
      let drift = 0;
      if (!reducedMotion) {
        if (kind === 'ice') drift = 0.3 * t - 0.6 * t * t;
        if (kind === 'poison' || kind === 'fire') drift = 0.65 * t;
      }
      mesh.position.set(
        hit.x,
        hit.elevation + (target ? 1.05 : 1.8) + drift,
        hit.z - raidRoadTravel(Math.max(0, roadTick - hit.tick)) - (target ? 0.55 : 0.15),
      );
      mesh.visibility = Math.min(1, (1 - t) * 2);
      mesh.setEnabled(true);
    }
    for (const [kind, meshes] of pool)
      for (let i = used.get(kind) ?? 0; i < meshes.length; i++) meshes[i]!.setEnabled(false);
  };
}
