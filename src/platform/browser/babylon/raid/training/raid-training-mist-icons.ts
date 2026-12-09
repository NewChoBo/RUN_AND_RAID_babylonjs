import { Color3, DynamicTexture, StandardMaterial, type Scene } from '@babylonjs/core';
import {
  trainingEffectTiming,
  trainingMistIconArt as art,
  type TrainingEffect,
} from '../../../../../features/raid/training/training-effects.ts';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { createFlightLights } from '../../effects/flight-lights.ts';
import { statusGlyphs, type GlyphStroke } from '../../effects/status-effects.ts';

/** A spot on the ground in game metres. */
type GroundPoint = Readonly<{ x: number; z: number }>;

const glyphs = {
  ...statusGlyphs,
  [CombatEffectKind.Stun]: [
    Array.from({ length: 11 }, (_, i) => {
      const angle = (i * Math.PI) / 5;
      const radius = i % 2 ? 0.11 : 0.24;
      return [radius * Math.sin(angle), radius * Math.cos(angle)] as const;
    }),
  ],
  [CombatEffectKind.Slow]: [
    [
      [-0.17, 0.12],
      [0, 0],
      [0.17, 0.12],
    ],
    [
      [-0.17, -0.04],
      [0, -0.16],
      [0.17, -0.04],
    ],
  ],
  [CombatEffectKind.Burn]: [
    [
      [-0.1, -0.19],
      [-0.18, -0.08],
      [-0.14, 0.07],
      [-0.07, 0],
      [0.04, 0.24],
      [0.14, 0.09],
      [0.18, -0.08],
      [0.09, -0.19],
      [-0.1, -0.19],
    ],
  ],
  [CombatEffectKind.Poison]: [
    [
      [0, 0.22],
      [0.15, 0.01],
      [0.12, -0.13],
      [0, -0.19],
      [-0.12, -0.13],
      [-0.15, 0.01],
      [0, 0.22],
    ],
  ],
  [CombatEffectKind.KnockUp]: [
    [
      [-0.17, -0.12],
      [0, 0],
      [0.17, -0.12],
    ],
    [
      [-0.17, 0.04],
      [0, 0.16],
      [0.17, 0.04],
    ],
  ],
  [CombatEffectKind.Push]: [
    [
      [-0.23, 0],
      [0.21, 0],
    ],
    [
      [0.08, 0.12],
      [0.22, 0],
      [0.08, -0.12],
    ],
  ],
  [CombatEffectKind.Pull]: [
    [
      [-0.22, 0],
      [0.22, 0],
    ],
    [
      [-0.08, 0.12],
      [-0.22, 0],
      [-0.08, -0.12],
    ],
  ],
  [CombatEffectKind.Barrier]: [
    [
      [0, 0.22],
      [0.18, 0.13],
      [0.15, -0.08],
      [0, -0.22],
      [-0.15, -0.08],
      [-0.18, 0.13],
      [0, 0.22],
    ],
  ],
  [CombatEffectKind.Counter]: [
    [
      [-0.19, 0.02],
      [-0.07, -0.12],
      [0.18, 0.16],
    ],
    [
      [-0.04, -0.17],
      [0.21, 0.11],
    ],
  ],
  [CombatEffectKind.Lifesteal]: [
    [
      [-0.2, 0],
      [0.2, 0],
    ],
    [
      [0, -0.2],
      [0, 0.2],
    ],
  ],
} satisfies Record<TrainingEffect, GlyphStroke[]>;

function makeIconMaterial(scene: Scene, effect: TrainingEffect, tint: string) {
  const name = 'training mist icon ' + effect;
  const size = 64;
  const texture = new DynamicTexture(name, size, scene, true);
  const ctx = texture.getContext();
  ctx.translate(size / 2, size / 2);
  ctx.scale(size * 1.65, -size * 1.65);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const stroke of glyphs[effect]) {
    const [first, ...points] = stroke;
    ctx.moveTo(first![0], first![1]);
    for (const [x, y] of points) ctx.lineTo(x, y);
  }
  ctx.lineWidth = 0.068;
  ctx.strokeStyle = '#211b29';
  ctx.stroke();
  ctx.lineWidth = 0.033;
  ctx.strokeStyle = Color3.Lerp(Color3.FromHexString(tint), Color3.White(), 0.6).toHexString();
  ctx.stroke();
  texture.hasAlpha = true;
  texture.update();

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

export function createTrainingMistIcons(scene: Scene) {
  const sprites = createFlightLights(scene, 'training mist icon');
  const materials = new Map<TrainingEffect, StandardMaterial>();
  return {
    draw(
      effect: TrainingEffect,
      tint: string,
      point: GroundPoint,
      floor: number,
      age: number,
      still: boolean,
    ) {
      const burst = Math.floor((age - art.firstTick) / art.intervalTicks);
      if (burst < 0) return;
      const start = art.firstTick + burst * art.intervalTicks;
      for (let index = 0; index < art.count; index++) {
        const spawn = start + index * art.staggerTicks;
        const elapsed = age - spawn;
        if (
          spawn >= trainingEffectTiming.activeTicks ||
          elapsed <= 0 ||
          elapsed >= art.lifetimeTicks
        )
          continue;

        let material = materials.get(effect);
        if (!material) {
          material = makeIconMaterial(scene, effect, tint);
          materials.set(effect, material);
        }
        const progress = elapsed / art.lifetimeTicks;
        const pop = Math.min(1, elapsed / art.popTicks);
        const angle = -0.6 + (index * 2 * Math.PI) / art.count + (still ? 0 : burst * 1.4);
        const spread = art.radiusMetres + (still ? 0 : art.driftMetres * progress);
        const lift = still ? 0.28 : art.riseMetres * (1 - (1 - progress) ** 1.4);
        const scale = still ? 1 : 0.58 + 0.42 * pop + 0.32 * Math.sin(Math.PI * pop);
        const fade = Math.min(1, (art.lifetimeTicks - elapsed) / art.fadeTicks);
        sprites.draw(
          point.x + spread * Math.cos(angle),
          floor + art.heightMetres + lift,
          point.z + spread * Math.sin(angle),
          art.diameterMetres * scale,
          art.opacity * Math.min(1, pop * 2) * fade,
          material,
        );
      }
    },
    end: sprites.end,
  };
}
