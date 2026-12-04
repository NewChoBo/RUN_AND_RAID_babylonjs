import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { Color3, MeshBuilder, Vector3, type Scene, type TransformNode } from '@babylonjs/core';
import { sacrificeRadius } from '#game/heroes/abyss/tuning.ts';
import { PAWN_JUMP_BEHAVIOR } from '#game/pawn/movement/air-movement.ts';
import type { CombatantView, CombatPoint } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { HERO_BODY_SCALE } from './hero-appearance.ts';

export function createHeroAttachments(scene: Scene, hero: HeroId, root: TransformNode) {
  if (hero === 'alice') {
    const orb = MeshBuilder.CreateSphere('Holy Orb', { diameter: 0.36, segments: 12 }, scene);
    orb.parent = root;
    orb.isPickable = false;
    orb.material = effectMaterial(scene, 'Holy Orb light', heroFx('alice').tint, 0.95);
    orb.setEnabled(false);
    return {
      draw(runner: CombatantView, now: number) {
        orb.setEnabled(!runner.respawn && !!runner.heroView.orbTicks);
        orb.position.set(
          Math.cos(now * 0.08) * 0.56,
          1.5 + 0.12 * Math.sin(now * 0.12),
          Math.sin(now * 0.08) * 0.56,
        );
      },
      hide: () => orb.setEnabled(false),
    };
  }
  if (hero === 'hof') {
    const exhaust = MeshBuilder.CreateCylinder(
      'Hof jet exhaust',
      { height: 0.85, diameterTop: 0.24, diameterBottom: 0, tessellation: 12 },
      scene,
    );
    exhaust.parent = root;
    exhaust.position.set(0, 0.47 * HERO_BODY_SCALE, -0.24 * HERO_BODY_SCALE);
    exhaust.scaling.setAll(HERO_BODY_SCALE);
    exhaust.isPickable = false;
    exhaust.material = effectMaterial(scene, 'jet flame', '#7bdcff', 1);
    exhaust.setEnabled(false);
    return {
      draw(runner: CombatantView, now: number) {
        const firing = runner[PAWN_JUMP_BEHAVIOR]?.isFiring?.(runner) ?? false;
        exhaust.setEnabled(firing && !runner.respawn);
        exhaust.scaling.y = HERO_BODY_SCALE * (0.95 + 0.18 * Math.sin(now * 1.7));
      },
      hide: () => exhaust.setEnabled(false),
    };
  }
  if (hero === 'abyss') {
    const point = (angle: number) =>
      new Vector3(sacrificeRadius * Math.sin(angle), 0, sacrificeRadius * Math.cos(angle));
    const lines = Array.from({ length: 48 }, (_, i) => [
      point((i * Math.PI) / 24),
      point(((i + 0.65) * Math.PI) / 24),
    ]);
    const ring = MeshBuilder.CreateLineSystem('Abyss sacrifice radius', { lines }, scene);
    ring.color = Color3.FromHexString('#cc9aed');
    ring.alpha = 0.65;
    ring.isPickable = false;
    ring.setEnabled(false);
    return {
      draw(_runner: CombatantView, _now: number, position: CombatPoint, showRange: boolean) {
        ring.setEnabled(showRange);
        if (showRange) ring.position.set(position.x, 0.055, position.z);
      },
      hide: () => ring.setEnabled(false),
    };
  }
}
