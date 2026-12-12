import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { stageRequirements } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { createArenaAim } from '#presentation/combat/aim/arena-aim.ts';
import { arenaLens, arenaStageSpec, createArenaScene } from '#presentation/combat/arena-scene.ts';
import type { ArenaMatch } from '#game/arena/arena-match.ts';
import { heroModelSource } from '../assets/hero-model-source.ts';
import { combatWarmSpec } from '#presentation/combat/effects/fx-preload.ts';
import { createFieldRenderHost } from './field-render-host.ts';
import { createStageOptions } from './stage-options.ts';
import { showActiveStage } from './active-stage.ts';

import type { FieldLook } from '#presentation/actors/field-look.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
export function arenaRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  label: string,
  game: ArenaMatch,
  slot: number,
  defaultLook: (yaw: number) => FieldLook,
) {
  return createFieldRenderHost(
    surface,
    signal,
    label,
    () => stageRequirements(arenaStageSpec(game, heroModelSource)),
    async (driver, canvas, lifetime, view, reduced) => {
      const rect = () => canvas.getBoundingClientRect();
      const options = createStageOptions(canvas, view, reduced());
      const stage = await openStage(
        driver,
        canvas,
        arenaStageSpec(game, heroModelSource),
        options.current,
        lifetime,
        rect,
      );
      // The masks of every hero's lights bake before the match is shown.
      await stage.warm(combatWarmSpec(game.players.map(({ hero }) => ({ hero }))));
      lifetime.throwIfAborted();
      showActiveStage(stage, lifetime);
      const scene = createArenaScene(game, slot, stage.report, defaultLook);
      let preview: CombatAim | null = null;
      return {
        runtime: stage,
        stage: {
          present(input) {
            options.refresh(stage, reduced());
            stage.present(scene(input, reduced(), preview));
          },
          ...createArenaAim(stage, rect, game.terrain, arenaLens.far),
          fogOnScreen: () => null,
          showAim(next) {
            preview = next;
          },
        },
      };
    },
  );
}
