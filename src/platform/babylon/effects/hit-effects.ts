import type { CombatView } from '#game/combat/combat-match.ts';
import { Color3, Mesh, MeshBuilder, StandardMaterial, Texture, type Scene } from '@babylonjs/core';
import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';
import { RAID_IMPACT_FEEDBACK } from '#content/raid/battle/impact-feedback.ts';
import type { RaidHealthChange, RaidTarget, Team } from '#game/raid/raid-view.ts';
import { raidImpactOutcome, type RaidImpactOutcome } from '#game/raid/combat/raid-pawn-feedback.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { createFlame } from './ignition.ts';
import { raidLightMaterial } from './light-sprite.ts';

export const attackColors: Record<CombatAttackVisual, string> = {
  physical: '#ffdeb0',
  magic: '#cd9aff',
  fire: '#ff7334',
  poison: '#aad942',
  ice: '#8ce6ff',
  lightning: '#a1baff',
  heal: '#8cf4ad',
  support: '#ffe09d',
};

type HitVisual = Exclude<CombatAttackVisual, 'heal' | 'support'>;
type HitBurst = { body: Mesh; light?: Mesh };
type ImpactGlint = { mesh: Mesh; intensity: number };
const { durationTicks: glintTicks, heavyWidth, lightWidth } = RAID_IMPACT_FEEDBACK.glint;

// One sharp contact at each recipient, before the wider elemental debris opens.
function drawImpactGlint(
  accents: Map<RaidTarget, ImpactGlint>,
  hit: RaidHealthChange,
  body: Mesh,
  age: number,
  outcome: RaidImpactOutcome,
) {
  if (age >= glintTicks || hit.impact === 'repeated') return;
  const life = 1 - age / glintTicks;
  const heavy = hit.impact === 'heavy';
  const intensity = (heavy ? 1 : 0.72) * life;
  let accent = accents.get(hit.target);
  if (accent && intensity <= accent.intensity) return;
  const scene = body.getScene();
  if (!accent) {
    const mesh = MeshBuilder.CreatePlane('impact glint', { size: 1 }, scene);
    mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    mesh.isPickable = false;
    mesh.rotation.z = -0.38;
    accent = { mesh, intensity: 0 };
    accents.set(hit.target, accent);
  }
  accent.intensity = intensity;
  const glint = accent.mesh;
  glint.material =
    outcome === 'damage'
      ? raidLightMaterial(scene, attackColors[hit.visual], 'glint')
      : raidLightMaterial(scene, '#74cef5', 'halo');
  glint.position.copyFrom(body.position);
  glint.position.z -= 0.08;
  const size = (heavy ? heavyWidth : lightWidth) * (0.7 + 0.3 * life);
  glint.scaling.set(size, size * 0.7, 1);
  glint.visibility = intensity;
}

// One small additional billboard for the heat shimmer, ice glint or electric afterglow.
const contactLights = {
  fire: ['#ffad77', 'haze'],
  ice: ['#e6fcff', 'glint'],
  lightning: ['#8cafff', 'halo'],
} as const;

function drawContactLight(burst: HitBurst, kind: keyof typeof contactLights, t: number) {
  let light = burst.light;
  if (!light) {
    const scene = burst.body.getScene();
    light = burst.light = MeshBuilder.CreatePlane(kind + ' contact light', { size: 1 }, scene);
    const [color, shape] = contactLights[kind];
    light.material = raidLightMaterial(scene, color, shape);
    light.billboardMode = Mesh.BILLBOARDMODE_ALL;
    light.isPickable = false;
  }
  light.position.copyFrom(burst.body.position);
  light.position.z -= 0.06;
  if (kind === 'fire') {
    const curl = Math.sin(t * 2 * Math.PI);
    light.position.x += 0.15 * curl;
    light.position.y += 0.25 + t * 0.38;
    light.rotation.z = 0.22 * curl;
    light.scaling.set(0.85 + 0.65 * t, 1.1 + 0.5 * t, 1);
    light.visibility = 0.55 * Math.sin(Math.PI * (0.15 + 0.85 * t));
  } else if (kind === 'ice') {
    // A single highlight sweeps diagonally across the separating ice facets.
    const shine = Math.sin(Math.PI * t);
    light.position.x += (t - 0.5) * 0.65;
    light.position.y += t * 0.27;
    light.rotation.z = -0.23;
    light.scaling.set(0.65 + 0.75 * shine, 0.45 + 0.38 * shine, 1);
    light.visibility = shine;
  } else {
    // The thin arc collapses first. Its diffuse blue halo lingers without another flash.
    light.scaling.set(0.55 + 0.85 * t, 1.3 - 0.35 * t, 1);
    light.visibility = 0.8 * (1 - t);
  }
  light.setEnabled(light.visibility > 0.01);
}

// One mesh per burst. Its pieces separate as the silhouette expands from the contact point.
function fragments(scene: Scene, kind: 'physical' | 'ice' | 'poison') {
  const pieces = Array.from({ length: kind === 'poison' ? 4 : 5 }, (_, i) => {
    const angle = (2 * Math.PI * i) / (kind === 'poison' ? 4 : 5) + 0.27;
    const piece =
      kind === 'poison'
        ? MeshBuilder.CreateSphere('drop', { diameter: 0.27 - 0.04 * i, segments: 5 }, scene)
        : MeshBuilder.CreatePolyhedron('chip', { type: 1, size: 1 }, scene);
    if (kind === 'poison') piece.scaling.set(0.88, 1.3, 0.85);
    else {
      const thin = kind === 'physical' ? 0.047 + 0.009 * (i % 3) : 0.095;
      piece.scaling.set(thin, kind === 'physical' ? 0.23 + 0.085 * (i % 3) : 0.22, thin);
      piece.rotation.z = -angle;
    }
    piece.position.set(0.34 * Math.sin(angle), 0.34 * Math.cos(angle), 0);
    return piece;
  });
  return Mesh.MergeMeshes(pieces, true)!;
}

export function createRaidHitEffects(
  scene: Scene,
  fire: StandardMaterial,
  groundPointAfter = (point: { x: number; z: number }, ticks: number) => ({
    x: point.x,
    z: point.z - raidRoadTravel(ticks),
  }),
) {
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
          './assets/raid/combat-feedback/particles/' +
            (kind === 'magic' ? 'magic_01' : 'spark_05') +
            '.png',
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
  const pool = new Map<HitVisual, HitBurst[]>();
  const used = new Map<HitVisual, number>();
  const accents = new Map<RaidTarget, ImpactGlint>();
  return (
    view: Pick<CombatView, 'runners' | 'tick' | 'result' | 'healthChanges'>,
    subtick: number,
    team: Team,
    reducedMotion: boolean,
    roadTick = view.tick + subtick,
  ) => {
    used.clear();
    for (const accent of accents.values()) accent.intensity = 0;
    for (const hit of view.healthChanges) {
      const kind = hit.visual;
      const outcome = raidImpactOutcome(hit);
      // Boss discharges and positive health changes already have their own contact effects.
      if (view.result || !outcome || hit.from === null || kind === 'heal' || kind === 'support')
        continue;
      const age = view.tick + subtick - hit.tick;
      const duration = kind === 'physical' || kind === 'lightning' ? 7 : 12;
      if (age < 0 || age >= duration) continue;
      const target = typeof hit.target === 'number' ? view.runners[hit.target] : undefined;
      if (target && target.team !== team && (target.heroView.concealedUntil ?? 0) > view.tick)
        continue;
      let meshes = pool.get(kind);
      if (!meshes) pool.set(kind, (meshes = []));
      const index = used.get(kind) ?? 0;
      used.set(kind, index + 1);
      const burst = (meshes[index] ??= { body: source(kind).clone(kind + ' hit') });
      const mesh = burst.body;
      const t = age / duration;
      const scale = reducedMotion ? 0.95 : 0.55 + 1.05 * Math.sin((t * Math.PI) / 2);
      mesh.scaling.setAll(scale);
      if (kind === 'fire') mesh.scaling.y *= 1.6;
      let drift = 0;
      let opacity = Math.min(1, (1 - t) * 2);
      mesh.rotation.z = 0;
      if (!reducedMotion) {
        switch (kind) {
          case 'fire':
            drift = 0.65 * t;
            mesh.rotation.z = 0.1 * Math.sin(2 * Math.PI * t);
            break;
          case 'ice':
            drift = 0.3 * t - 0.6 * t * t;
            break;
          case 'lightning':
            mesh.scaling.set(0.65 + 0.65 * (1 - t), 0.7 + 0.8 * (1 - t), 1);
            opacity = (1 - t) ** 2;
            break;
          case 'poison':
            // Viscous drops fan out, hang for a moment and fall below the contact.
            drift = 1.45 * t - 1.85 * t * t;
            mesh.scaling.set(0.65 + t, 0.8 + 0.55 * t * t, 1);
            break;
          case 'magic':
            mesh.rotation.z = 0.85 * (1 - (1 - t) ** 2);
            break;
        }
      }
      const point = groundPointAfter(hit, Math.max(0, roadTick - hit.tick));
      mesh.position.set(
        point.x,
        hit.elevation + (target ? 1.05 : 1.8) + drift,
        point.z - (target ? 0.55 : 0.15),
      );
      mesh.visibility = opacity;
      mesh.setEnabled(true);
      if (!reducedMotion) drawImpactGlint(accents, hit, mesh, age, outcome);
      if (!reducedMotion && (kind === 'fire' || kind === 'ice' || kind === 'lightning'))
        drawContactLight(burst, kind, t);
      else burst.light?.setEnabled(false);
    }
    for (const accent of accents.values()) accent.mesh.setEnabled(accent.intensity > 0);
    for (const [kind, meshes] of pool)
      for (let i = used.get(kind) ?? 0; i < meshes.length; i++) {
        meshes[i]!.body.setEnabled(false);
        meshes[i]!.light?.setEnabled(false);
      }
  };
}
