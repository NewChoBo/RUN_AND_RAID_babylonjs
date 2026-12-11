import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroBodyScale } from '#content/characters/catalogs/hero-scale.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { PAWN_JUMP_BEHAVIOR } from '#game/pawn/movement/air-movement.ts';

/** A hero that may wear something through a fight. */
export interface AttachmentWearer {
  readonly combatant: CombatantView;
  /** Where its feet are drawn. */
  readonly at: Vec3;
  /**
   * The node that shows the hero's own model, posed by its clips. A jet hangs on its bone; a
   * stand-in body gets one flame behind its back.
   */
  readonly node?: number | undefined;
  /** The outfit the model wears, such as `hof/western`. */
  readonly outfit?: string | null | undefined;
  /** Whether the hero's range is shown, as its ground ring is. */
  readonly showRange: boolean;
}

const orbDiameter = 0.36;
const ringDashes = 48;
/** A flame without the model's jet: its wide end, its width and its length, before the body's scale. */
const looseFlame = { top: 0.895, back: 0.24, width: 0.24, length: 0.85 } as const;

/**
 * What each hero's effect profile keeps with it through a fight: an orb circling it while the orb
 * lasts, the flames of a jet while it fires, a dashed ring at its range. `now` is the match clock
 * in ticks, with the part of a tick drawn.
 */
export function heroAttachmentDraws(wearers: readonly AttachmentWearer[], now: number): Draw[] {
  const draws: Draw[] = [];
  for (const { combatant, at, node, outfit, showRange } of wearers) {
    const style = heroFx(combatant.hero)?.attachment;
    if (style?.kind === 'orbitingOrb') {
      if (combatant.respawn || !combatant.heroView.orbTicks) continue;
      draws.push({
        kind: 'shape',
        shape: 'sphere',
        center: {
          x: at.x + Math.cos(now * 0.08) * 0.56,
          y: at.y + 1.5 + 0.12 * Math.sin(now * 0.12),
          z: at.z + Math.sin(now * 0.08) * 0.56,
        },
        size: { x: orbDiameter, y: orbDiameter, z: orbDiameter },
        yaw: 0,
        surface: 'flat',
        ink: { color: style.color, opacity: 1 },
      });
    } else if (style?.kind === 'jetExhaust') {
      const firing = combatant[PAWN_JUMP_BEHAVIOR]?.isFiring?.(combatant) ?? false;
      if (!firing || combatant.respawn) continue;
      const ink = { color: style.color, opacity: 1 };
      // The nozzles flicker out of step.
      const flicker = (index: number) => 0.95 + 0.18 * Math.sin(now * 1.7 + (index ? 2.1 : 0));
      const mount = style.mount;
      const nozzles =
        mount && (mount.nozzles[outfit?.split('/')[1] ?? 'default'] ?? mount.nozzles.default);
      if (node !== undefined && mount && nozzles) {
        // In the bone's own space, the tip runs along the thrust.
        const [tx, ty, tz] = mount.thrust;
        const reach = Math.hypot(tx, ty, tz);
        const [dx, dy, dz] = [tx / reach, ty / reach, tz / reach];
        for (const [index, [x, y, z]] of nozzles.entries()) {
          const length = mount.length * flicker(index);
          draws.push({
            kind: 'shape',
            shape: 'cone',
            center: {
              x: x + (dx * length) / 2,
              y: y + (dy * length) / 2,
              z: z + (dz * length) / 2,
            },
            size: { x: mount.width, y: length, z: mount.width },
            yaw: Math.atan2(dx, dz),
            pitch: Math.acos(Math.max(-1, Math.min(1, dy))),
            surface: 'flat',
            ink,
            socket: { node, bone: mount.bone },
          });
        }
      } else {
        // One flame hangs behind the hero's back, its tip pointing down.
        const scale = heroBodyScale;
        const length = looseFlame.length * scale * flicker(0);
        draws.push({
          kind: 'shape',
          shape: 'cone',
          center: {
            x: at.x,
            y: at.y + looseFlame.top * scale - length / 2,
            z: at.z - looseFlame.back * scale,
          },
          size: { x: looseFlame.width * scale, y: length, z: looseFlame.width * scale },
          yaw: 0,
          pitch: Math.PI,
          surface: 'flat',
          ink,
        });
      }
    } else if (style?.kind === 'rangeRing' && showRange) {
      const point = (angle: number) => ({
        x: at.x + style.radius * Math.sin(angle),
        y: at.y + 0.055,
        z: at.z + style.radius * Math.cos(angle),
      });
      for (let dash = 0; dash < ringDashes; dash++)
        draws.push({
          kind: 'polyline',
          points: [point((dash * Math.PI) / 24), point(((dash + 0.65) * Math.PI) / 24)],
          closed: false,
          width: 0,
          ink: { color: style.color, opacity: style.opacity },
        });
    }
  }
  return draws;
}
