import type { Draw, Shape } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { lightSprite } from '../draw-kit.ts';
import { createFxHomingSampler, flatFxGround } from '../effect-space.ts';

/**
 * A war hammer about its middle, its haft upright: a wooden haft, an iron head and three bands
 * in the hero's colour round the head. Sizes and places in metres.
 */
const hammer: readonly {
  readonly shape: Shape;
  readonly at: Vec3;
  readonly size: Vec3;
  readonly color: string | 'tint';
}[] = [
  {
    shape: 'cylinder',
    at: { x: 0, y: -0.15, z: 0 },
    size: { x: 0.11, y: 1.54, z: 0.11 },
    color: '#684129',
  },
  {
    shape: 'box',
    at: { x: 0, y: 0.56, z: 0 },
    size: { x: 0.93, y: 0.46, z: 0.44 },
    color: '#4d566a',
  },
  ...[-0.38, 0, 0.38].map((x) => ({
    shape: 'box' as const,
    at: { x, y: 0.56, z: 0 },
    size: { x: 0.1, y: 0.49, z: 0.47 },
    color: 'tint',
  })),
];

const defaultHoming = createFxHomingSampler();

/** A point of the weapon turned end over end by `pitch`, then onto its heading by `yaw`. */
function turn({ x, y, z }: Vec3, yaw: number, pitch: number): Vec3 {
  const up = y * Math.cos(pitch) - z * Math.sin(pitch);
  const ahead = y * Math.sin(pitch) + z * Math.cos(pitch);
  return {
    x: x * Math.cos(yaw) + ahead * Math.sin(yaw),
    y: up,
    z: -x * Math.sin(yaw) + ahead * Math.cos(yaw),
  };
}

/**
 * A weapon thrown at a target it follows, as draws every driver shows the same. While its hero
 * winds up, light gathers round them; the weapon then tumbles end over end along its flight in
 * a glow, a glint trailing it.
 */
export function thrownWeaponDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, reducedMotion } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const homing =
    scene.homing ??
    (scene.groundAt ? createFxHomingSampler(undefined, undefined, groundAt) : defaultHoming);
  const now = view.tick + subtick;
  const draws: Draw[] = [];
  if (!reducedMotion)
    for (const cue of view.actions) {
      if (cue.fx !== 'hammerThrow' || cue.releaseTick === undefined) continue;
      if (now < cue.tick || now >= cue.releaseTick || now >= (cue.cancelledAt ?? Infinity))
        continue;
      const combatant = view.combatants[cue.slot]!;
      const stand = positions[cue.slot] ?? combatant;
      const progress = (now - cue.tick) / (cue.releaseTick - cue.tick);
      draws.push(
        ...lightSprite(
          { x: stand.x, y: scene.height(cue.slot) + 1.1, z: stand.z },
          3.2,
          0.68 * Math.sin(progress * Math.PI * 0.5) ** 2,
          { color: '#ffc76c', pattern: 'halo' },
        ),
      );
    }
  for (const recorded of view.homingShots) {
    if (recorded.skill === 'basic' || recorded.impactTick !== null) continue;
    const block = skillFx(`${recorded.hero}:${skillKeys[recorded.skill]}`)?.shotDraw?.block;
    if (!block) continue;
    const { shot, point } = homing.frame(recorded, view.combatants, view.tick, subtick);
    const dx = point.x - shot.previous.x;
    const dz = point.z - shot.previous.z;
    const yaw = dx * dx + dz * dz > 1e-8 ? Math.atan2(dx, dz) : 0;
    const age = now - shot.launchTick;
    const pitch = reducedMotion ? 0 : age * block.spinPerTick;
    const tint = heroFx(heroKit(shot.hero)).tint ?? block.color;
    for (const part of hammer) {
      const offset = turn(part.at, yaw, pitch);
      draws.push({
        kind: 'shape',
        shape: part.shape,
        center: { x: point.x + offset.x, y: point.height + offset.y, z: point.z + offset.z },
        size: part.size,
        yaw,
        pitch,
        ink: { color: part.color === 'tint' ? tint : part.color, opacity: 1 },
      });
    }
    if (reducedMotion) continue;
    const center = { x: point.x, y: point.height, z: point.z };
    draws.push(
      ...lightSprite(center, 2.5, 0.68, { color: '#ffba45', pattern: 'halo' }),
      ...lightSprite(
        { x: center.x - dx * 0.6, y: center.y + 0.2, z: center.z - dz * 0.6 },
        1.4,
        0.75,
        { color: '#ffe5a3', pattern: 'glint' },
      ),
    );
  }
  return draws;
}
