import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { HeroAttachmentStyle } from '#content/combat/hero-fx/types.ts';
import {
  Color3,
  Matrix,
  MeshBuilder,
  Quaternion,
  Vector3,
  type Mesh,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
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

/** A flame whose wide end is at its origin and whose tip runs down its -Y. */
function flame(scene: Scene, name: string, width: number, length: number) {
  const mesh = MeshBuilder.CreateCylinder(
    name,
    { height: length, diameterTop: width, diameterBottom: 0, tessellation: 12 },
    scene,
  );
  mesh.bakeTransformIntoVertices(Matrix.Translation(0, -length / 2, 0));
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}

function jetExhaust(scene: Scene, root: TransformNode, style: Style<'jetExhaust'>) {
  const material = effectMaterial(scene, 'jet flame', style.color, 1);
  // Without the model's own jet, one flame hangs behind the hero's back.
  const loose = flame(scene, style.name, 0.24, 0.85);
  loose.material = material;
  loose.parent = root;
  loose.position.set(0, 0.895 * HERO_BODY_SCALE, -0.24 * HERO_BODY_SCALE);
  loose.scaling.setAll(HERO_BODY_SCALE);
  let mounted: Mesh[] = [];
  let shown: Mesh[] = [loose];
  const mount = style.mount;
  const toward = mount && new Vector3(...mount.thrust).normalize().negate();
  const turn = toward && Quaternion.FromUnitVectorsToRef(Vector3.Up(), toward, new Quaternion());

  function hide() {
    for (const mesh of shown) mesh.setEnabled(false);
  }

  return {
    /** Put the flames on the nozzles of `model`, or behind the hero when it has none. */
    wear(nodes: readonly TransformNode[] | undefined, outfit: string | null) {
      hide();
      for (const mesh of mounted) mesh.dispose();
      mounted = [];
      shown = [loose];
      const bone = mount && nodes?.find((node) => node.name === mount.bone);
      const skin = outfit?.split('/')[1] ?? 'default';
      const nozzles = mount?.nozzles[skin] ?? mount?.nozzles.default;
      if (!mount || !bone || !nozzles) return;
      mounted = nozzles.map((nozzle, index) => {
        const mesh = flame(scene, style.name + ' ' + index, mount.width, mount.length);
        mesh.material = material;
        mesh.parent = bone;
        mesh.position.set(...nozzle);
        mesh.rotationQuaternion = turn!.clone();
        return mesh;
      });
      shown = mounted;
    },
    draw(runner: CombatantView, now: number) {
      const firing = runner[PAWN_JUMP_BEHAVIOR]?.isFiring?.(runner) ?? false;
      const on = firing && !runner.respawn;
      const flicker = 0.95 + 0.18 * Math.sin(now * 1.7);
      for (const [index, mesh] of shown.entries()) {
        mesh.setEnabled(on);
        // The nozzles flicker out of step.
        const step = index ? 0.95 + 0.18 * Math.sin(now * 1.7 + 2.1) : flicker;
        mesh.scaling.y = (mesh === loose ? HERO_BODY_SCALE : 1) * step;
      }
    },
    hide,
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

/** Something drawn with a hero through a fight. */
export interface HeroAttachment {
  draw(runner: CombatantView, now: number, position: CombatPoint, showRange: boolean): void;
  hide(): void;
  /** Fit the attachment to the model the hero now wears: its nodes and outfit id. */
  wear?(nodes: readonly TransformNode[] | undefined, outfit: string | null): void;
}

/** What the hero's effect profile attaches to it, if anything. */
export function createHeroAttachments(
  scene: Scene,
  hero: HeroId,
  root: TransformNode,
): HeroAttachment | undefined {
  const style: HeroAttachmentStyle | undefined = heroFx(hero)?.attachment;
  if (style?.kind === 'orbitingOrb') return orbitingOrb(scene, root, style);
  if (style?.kind === 'jetExhaust') return jetExhaust(scene, root, style);
  if (style?.kind === 'rangeRing') return rangeRing(scene, style);
}
