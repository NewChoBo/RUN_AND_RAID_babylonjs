import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { SkillId } from '#game/combat/skills/skill-rule.ts';
import { barrierShell, fitBarrierShell, standsInShell, type ShellBody } from './barrier-shell.ts';

/** A body a protection may stand around. */
export interface ShellWearer {
  /** Where its feet are drawn. */
  readonly at: Vec3;
  /** Where it faces, in radians from +Z towards +X. The shell turns with it. */
  readonly facing: number;
  readonly vitals: {
    readonly invulnerable: boolean;
    readonly barrier: number;
    readonly barrierSource?: SkillId;
  };
  /** The measured body the shell is fitted around. The unmeasured egg when absent. */
  readonly body?: ShellBody | undefined;
  /** How much larger than the unmeasured egg the shell of an unmeasured body stands. */
  readonly scale?: number;
}

/** A barrier whose skill has no look of its own: a pale blue glass. */
const plainWard = { color: '#78a7ff', opacity: 0.09 } as const;
/** The protection after a respawn: a faint warm glow. */
const respawnWard = { color: '#ffdc88', opacity: 0.05 } as const;
/** The surface stands just outside the glass. */
const skinScale = 1.02;

/**
 * The shells of protections: a barrier's glass, its glints and the surface that drifts around it,
 * and the glow of respawn protection. A guard the body holds itself has no shell; it is a guard
 * mark. `seconds` is the match clock, which the surface drifts on.
 */
export function barrierShellDraws(wearers: readonly ShellWearer[], seconds: number): Draw[] {
  const draws: Draw[] = [];
  for (const { at, facing, vitals, body, scale } of wearers) {
    if (!standsInShell(vitals)) continue;
    const { invulnerable, barrier, barrierSource } = vitals;
    const style = !invulnerable && barrier > 0 ? skillFx(barrierSource)?.barrier : undefined;
    const shell = fitBarrierShell(body, style, scale);
    const center = { x: at.x, y: at.y + shell.centre, z: at.z };
    const size = { x: 2 * shell.halfWidth, y: 2 * shell.halfHeight, z: 2 * shell.halfDepth };
    if (!style) {
      const ward = invulnerable ? respawnWard : plainWard;
      draws.push({
        kind: 'shape',
        shape: 'sphere',
        center,
        size,
        yaw: facing,
        surface: 'flat',
        ink: { color: ward.color, opacity: ward.opacity },
      });
      continue;
    }
    draws.push({
      kind: 'shape',
      shape: 'sphere',
      center,
      size,
      yaw: facing,
      surface: 'shell',
      ink: { color: style.color, opacity: 1 },
    });
    if (style.surface)
      draws.push({
        kind: 'shape',
        shape: 'sphere',
        center,
        size: { x: skinScale * size.x, y: skinScale * size.y, z: skinScale * size.z },
        yaw: facing + 2 * Math.PI * (((style.surfaceTurnsPerSecond ?? 0) * seconds) % 1),
        surface: style.surface,
        ink: { color: style.glintColor, opacity: style.surfaceOpacity ?? 0.5, blend: 'add' },
      });
    // Glints are placed and sized on the unmeasured egg, then stretched with the shell and turned
    // with the body.
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    for (const point of style.glints) {
      const x = (point.x * shell.halfWidth) / barrierShell.radius;
      const z = (point.z * shell.halfDepth) / barrierShell.radius;
      draws.push({
        kind: 'sprite',
        center: {
          x: center.x + x * cos + z * sin,
          y: center.y + (point.y * shell.halfHeight) / barrierShell.radius,
          z: center.z - x * sin + z * cos,
        },
        width: (style.glintWidth * shell.halfWidth) / barrierShell.radius,
        height: (style.glintWidth * shell.halfHeight) / barrierShell.radius,
        rotation: 0,
        ink: { color: style.glintColor, opacity: 1, pattern: 'glint', blend: 'add' },
      });
    }
  }
  return draws;
}
