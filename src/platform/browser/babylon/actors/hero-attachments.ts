import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { HeroAttachmentStyle } from '#content/combat/hero-fx/types.ts';
import { Color3, MeshBuilder, Vector3, type Scene, type TransformNode } from '@babylonjs/core';
import { PAWN_JUMP_BEHAVIOR } from '#game/pawn/movement/air-movement.ts';
import type { CombatantView, CombatPoint } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { HERO_BODY_SCALE } from './hero-appearance.ts';

type Style<Kind extends HeroAttachmentStyle['kind']> = Extract<HeroAttachmentStyle, { kind: Kind }>;

function orbitingOrb(scene: Scene, root: TransformNode, style: Style<'orbitingOrb'>) {
  const orb = MeshBuilder.CreateSphere(style.name, { diameter: 0.36, segments: 12 }, scene);
  orb.parent = root;
  orb.isPickable = false;
  orb.material = effectMaterial(scene, style.name + ' light', style.color, 0.95);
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

function jetExhaust(scene: Scene, root: TransformNode, style: Style<'jetExhaust'>) {
  const exhaust = MeshBuilder.CreateCylinder(
    style.name,
    { height: 0.85, diameterTop: 0.24, diameterBottom: 0, tessellation: 12 },
    scene,
  );
  exhaust.parent = root;
  exhaust.position.set(0, 0.47 * HERO_BODY_SCALE, -0.24 * HERO_BODY_SCALE);
  exhaust.scaling.setAll(HERO_BODY_SCALE);
  exhaust.isPickable = false;
  exhaust.material = effectMaterial(scene, 'jet flame', style.color, 1);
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

function rangeRing(scene: Scene, style: Style<'rangeRing'>) {
  const point = (angle: number) =>
    new Vector3(style.radius * Math.sin(angle), 0, style.radius * Math.cos(angle));
  const lines = Array.from({ length: 48 }, (_, i) => [
    point((i * Math.PI) / 24),
    point(((i + 0.65) * Math.PI) / 24),
  ]);
  const ring = MeshBuilder.CreateLineSystem(style.name, { lines }, scene);
  ring.color = Color3.FromHexString(style.color);
  ring.alpha = style.opacity;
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

/** What the hero's effect profile attaches to it, if anything. */
export function createHeroAttachments(scene: Scene, hero: HeroId, root: TransformNode) {
  const style: HeroAttachmentStyle | undefined = heroFx(hero)?.attachment;
  if (style?.kind === 'orbitingOrb') return orbitingOrb(scene, root, style);
  if (style?.kind === 'jetExhaust') return jetExhaust(scene, root, style);
  if (style?.kind === 'rangeRing') return rangeRing(scene, style);
}
