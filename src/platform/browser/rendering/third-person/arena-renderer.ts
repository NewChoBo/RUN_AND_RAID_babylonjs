import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { visibleProjectedPoint } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { traceCrosshair } from '#presentation/combat/aim/crosshair.ts';
import {
  arenaLens,
  arenaStageSpec,
  createArenaScene,
} from '#presentation/third-person/arena-scene.ts';
import type { TeamDeathmatch } from '#game/third-person/team-deathmatch.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { createFieldRenderHost } from '../field-render-host.ts';
import { fieldStageDriver } from '../battle-renderer.ts';
import { createStageOptions } from '../stage-options.ts';

export function arenaRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  label: string,
  game: TeamDeathmatch,
  slot: number,
) {
  return createFieldRenderHost(
    surface,
    signal,
    label,
    () => ['babylon', 'three'],
    async (renderer, canvas, lifetime, view, reduced) => {
      const driver = fieldStageDriver(renderer);
      if (!driver) throw new Error('Field stage unavailable');
      const rect = () => canvas.getBoundingClientRect();
      const options = createStageOptions(canvas, view, reduced());
      const stage = await openStage(
        await driver(),
        canvas,
        arenaStageSpec(
          game,
          game.players.map((p) => heroModelSource(p.hero)),
        ),
        options.current,
        lifetime,
        rect,
      );
      const scene = createArenaScene(game, slot, stage.report);
      return {
        runtime: stage,
        stage: {
          present(input) {
            options.refresh(stage, reduced());
            stage.present(scene(input, reduced()));
          },
          crosshair(caster, range) {
            const bounds = rect(),
              ray = stage.viewport.rayAt({
                clientX: bounds.left + bounds.width / 2,
                clientY: bounds.top + bounds.height / 2,
              });
            const bodies = stage.nodeCandidates(),
              body = stage.frame?.nodes.find((n) => n.id === caster.slot);
            if (!body || !ray) return;
            return traceCrosshair(
              ray,
              caster,
              body.position,
              range,
              arenaLens.far,
              bodies.filter(
                (b) => b.target !== caster.slot && !game.match.runners[b.target]?.respawn,
              ),
              game.terrain.rayBlocked,
              game.terrain.groundAt,
            );
          },
          fogOnScreen: () => null,
          projectHealthChange(change) {
            return visibleProjectedPoint(
              stage.viewport.project({ x: change.x, y: change.elevation + 2.2, z: change.z }),
            );
          },
          showAim() {},
          aimAt: () => undefined,
          placement: () => undefined,
          pickTarget: () => undefined,
        },
      };
    },
  );
}
