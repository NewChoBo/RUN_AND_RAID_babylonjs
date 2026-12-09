import type { StageSession } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import type { ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';
import { pickActor } from '@run-and-raid/engine-core/runtime/pick.ts';
import {
  visibleProjectedPoint,
  type ViewRect,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import type { ArenaMatch } from '#game/arena/arena-match.ts';
import type { CombatPoint, HealthChange } from '#game/combat/combat-state.ts';
import { traceCrosshair } from './crosshair.ts';
import type { ReticleCaster } from './field-reticle.ts';
import { aimFrom, aimRayDistance, groundPointAt, pickGroundAim } from './ground-aim.ts';

type Caster = CombatPoint & { readonly slot?: number };

/** Both cursor and centre aim use the local camera and actors of the last presented frame. */
export function createArenaAim(
  stage: Pick<StageSession, 'frame' | 'viewport' | 'nodeCandidates'>,
  rect: () => ViewRect,
  terrain: Pick<ArenaMatch['terrain'], 'rayBlocked' | 'groundAt'>,
  far: number,
) {
  const { viewport } = stage;
  const drawn = (id?: number) => stage.frame?.nodes.find((n) => n.id === id)?.position;
  return {
    crosshair(caster: ReticleCaster, range: number) {
      const body = drawn(caster.slot);
      if (!body) return;
      const bounds = rect();
      const ray = viewport.rayAt({
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
      });
      if (!ray) return;
      return traceCrosshair(
        ray,
        caster,
        body,
        range,
        far,
        stage.nodeCandidates().filter((b) => b.target !== caster.slot),
        terrain.rayBlocked,
        terrain.groundAt,
      );
    },
    aimAt(cursor: ScreenPoint, caster?: Caster) {
      const point = stage.frame && groundPointAt(viewport, cursor, terrain.groundAt);
      return point && caster ? aimFrom(point, caster, drawn(caster.slot)) : point;
    },
    placement(cursor: ScreenPoint, caster: Caster, range: number) {
      return (
        stage.frame &&
        pickGroundAim(viewport, cursor, caster, range, drawn(caster.slot), terrain.groundAt)
      );
    },
    pickTarget(cursor: ScreenPoint, radius: number, eligible: (slot: number) => boolean) {
      if (!stage.frame) return;
      const ray = viewport.rayAt(cursor);
      if (!ray) return;
      const reach = aimRayDistance(ray.origin, ray.direction, 0, Infinity, terrain.groundAt);
      return pickActor(viewport, rect(), cursor, radius, stage.nodeCandidates(), eligible, reach)
        .target;
    },
    projectHealthChange(change: HealthChange) {
      if (!stage.frame) return null;
      return visibleProjectedPoint(
        viewport.project({ x: change.x, y: change.elevation + 2.2, z: change.z }),
      );
    },
  };
}
