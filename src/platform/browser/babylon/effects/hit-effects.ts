import type { CombatView } from '#game/combat/combat-match.ts';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { CombatPoint, HealthChange, CombatTarget, Team } from '#game/combat/combat-state.ts';
import { impactOutcome, type ImpactOutcome } from '#game/combat/pawn-feedback.ts';

import { createFlame } from './ignition.ts';
import { lightSpriteMaterial } from './light-sprite.ts';
import { createFlightLights } from './flight-lights.ts';
import { contactBurstLights, contactLight } from '#presentation/combat/effects/burst-light.ts';

import {
  impactFragments,
  impactBurstDuration,
  impactColor,
  impactGlintStyle,
  impactShape,
  impactShapes,
  type ImpactFragmentShape,
  type ImpactShape,
} from '#presentation/combat/effects/impact-shape.ts';
import { fadeOut, flashOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';

type ImpactView = Pick<CombatView, 'tick' | 'result' | 'healthChanges'> & {
  readonly combatants: readonly Pick<
    CombatView['combatants'][number],
    'hero' | 'team' | 'heroView' | 'x' | 'z'
  >[];
};
type HitBurst = { body: Mesh; light?: Mesh };
type ImpactGlint = { mesh: Mesh; intensity: number };

// One sharp contact at each recipient, before the wider elemental debris opens.
function drawImpactGlint(
  accents: Map<CombatTarget, ImpactGlint>,
  hit: HealthChange,
  body: Mesh,
  age: number,
  outcome: ImpactOutcome,
  shape: ImpactShape,
) {
  const style = impactGlintStyle(hit, age, outcome, shape);
  if (!style) return;
  let accent = accents.get(hit.target);
  if (accent && style.opacity <= accent.intensity) return;
  const scene = body.getScene();
  if (!accent) {
    const mesh = MeshBuilder.CreatePlane('impact glint', { size: 1 }, scene);
    mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    mesh.isPickable = false;
    mesh.rotation.z = -0.38;
    accent = { mesh, intensity: 0 };
    accents.set(hit.target, accent);
  }
  accent.intensity = style.opacity;
  const glint = accent.mesh;
  glint.material = lightSpriteMaterial(scene, style.color, style.pattern, style.roughness);
  glint.position.copyFrom(body.position);
  glint.position.z -= 0.08;
  glint.scaling.set(style.width, style.width * 0.7, 1);
  glint.visibility = style.opacity;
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
    light.material = lightSpriteMaterial(scene, color, shape);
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
    light.visibility = 0.8 * fadeOut(t);
  }
  light.setEnabled(light.visibility > 0.01);
}

// One mesh per burst. Its pieces separate as the silhouette expands from the contact point.
function fragments(scene: Scene, kind: ImpactFragmentShape) {
  const pieces = impactFragments(kind).map(({ angle, width, height }, i) => {
    const piece =
      kind === 'poison'
        ? MeshBuilder.CreateSphere('drop', { diameter: 0.27 - 0.04 * i, segments: 5 }, scene)
        : MeshBuilder.CreatePolyhedron('chip', { type: 1, size: 1 }, scene);
    if (kind === 'poison') piece.scaling.set(0.88, 1.3, 0.85);
    else {
      piece.scaling.set(width, height, width);
      piece.rotation.z = -angle;
    }
    piece.position.set(0.34 * Math.sin(angle), 0.34 * Math.cos(angle), 0);
    return piece;
  });
  return Mesh.MergeMeshes(pieces, true)!;
}

export function createHitEffects(
  scene: Scene,
  fire: StandardMaterial,
  groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint = (point) => point,
) {
  const sources = new Map<ImpactShape, Mesh>();
  function source(kind: ImpactShape) {
    const existing = sources.get(kind);
    if (existing) return existing;
    let mesh: Mesh;
    if (kind === 'fire') {
      mesh = createFlame(scene, 'fire hit', fire);
    } else {
      const ink = new StandardMaterial(kind + ' hit material', scene);
      const color = Color3.FromHexString(impactColor(kind));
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
  const pool = new Map<ImpactShape, HitBurst[]>();
  const used = new Map<ImpactShape, number>();
  const accents = new Map<CombatTarget, ImpactGlint>();
  const bursts = createFlightLights(scene, 'skill contact burst');
  const draw = (
    view: ImpactView,
    subtick: number,
    team: Team,
    reducedMotion: boolean,
    groundTick = view.tick + subtick,
  ) => {
    used.clear();
    for (const accent of accents.values()) accent.intensity = 0;
    for (const hit of view.healthChanges) {
      const outcome = impactOutcome(hit);
      // Boss discharges and positive health changes already have their own contact effects.
      if (view.result || !outcome || hit.from === null) continue;
      const sourceCombatant = view.combatants[hit.from];
      const attacker = sourceCombatant?.hero;
      const kind = impactShape(hit, attacker);
      if (!kind) continue;
      const age = view.tick + subtick - hit.tick;
      const duration = impactBurstDuration(kind);
      if (age < 0) continue;
      const contact = contactLight(hit, attacker, age, reducedMotion);
      const light = contact?.light;
      if (contact?.only ? !light && !contact.afterglow : age >= duration) continue;
      const target = typeof hit.target === 'number' ? view.combatants[hit.target] : undefined;
      if (target && target.team !== team && (target.heroView.concealedUntil ?? 0) > view.tick)
        continue;
      const point = groundPointAfter(hit, Math.max(0, groundTick - hit.tick));
      if (contact?.only) {
        for (const sample of contactBurstLights(hit, point, sourceCombatant, !!target, contact))
          bursts.draw(
            sample.x,
            sample.y,
            sample.z,
            sample.width,
            sample.opacity,
            lightSpriteMaterial(
              scene,
              sample.color,
              sample.pattern,
              sample.roughness,
              sample.texture,
            ),
            { rotation: sample.rotation },
          );
        continue;
      }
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
      let opacity = heldFade(t, 1, 0.5);
      mesh.rotation.z = 0;
      if (!reducedMotion) {
        switch (kind) {
          case 'blunt':
            mesh.scaling.set(scale * 1.25, scale * 0.72, scale);
            opacity = 1 - t * t;
            break;
          case 'slash':
            mesh.scaling.set(scale * 1.18, scale * 0.65, scale);
            mesh.rotation.z = -0.45 - t * 0.52;
            break;
          case 'arrow':
            mesh.scaling.set(scale, scale * 0.58, scale);
            opacity = 1 - t;
            break;
          case 'bullet':
            mesh.scaling.setAll(scale * 0.68);
            opacity = flashOut(t);
            break;
          case 'fire':
            drift = 0.65 * t;
            mesh.rotation.z = 0.1 * Math.sin(2 * Math.PI * t);
            break;
          case 'ice':
            drift = 0.3 * t - 0.6 * t * t;
            break;
          case 'lightning':
            mesh.scaling.set(0.65 + 0.65 * (1 - t), 0.7 + 0.8 * (1 - t), 1);
            opacity = flashOut(t);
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
      mesh.position.set(
        point.x,
        hit.elevation + (target ? 1.05 : 1.8) + drift,
        point.z - (target ? 0.55 : 0.15),
      );
      mesh.visibility = opacity;
      mesh.setEnabled(true);
      for (const sample of contact
        ? contactBurstLights(hit, point, sourceCombatant, !!target, contact, drift)
        : [])
        bursts.draw(
          sample.x,
          sample.y,
          sample.z,
          sample.width,
          sample.opacity,
          lightSpriteMaterial(
            scene,
            sample.color,
            sample.pattern,
            sample.roughness,
            sample.texture,
          ),
          { rotation: sample.rotation },
        );
      if (!reducedMotion) drawImpactGlint(accents, hit, mesh, age, outcome, kind);
      if (!reducedMotion && (kind === 'fire' || kind === 'ice' || kind === 'lightning'))
        drawContactLight(burst, kind, t);
      else burst.light?.setEnabled(false);
    }
    bursts.end();
    for (const accent of accents.values()) accent.mesh.setEnabled(accent.intensity > 0);
    for (const [kind, meshes] of pool)
      for (let i = used.get(kind) ?? 0; i < meshes.length; i++) {
        meshes[i]!.body.setEnabled(false);
        meshes[i]!.light?.setEnabled(false);
      }
  };
  /** Make the source of every hit shape, so the first hit of each kind does not make it. */
  function warm() {
    for (const kind of impactShapes) source(kind);
    for (const [color, shape] of Object.values(contactLights))
      lightSpriteMaterial(scene, color, shape);
  }
  return Object.assign(draw, { warm });
}
