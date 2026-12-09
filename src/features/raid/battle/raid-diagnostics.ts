import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { RaidMatch } from '#game/raid/raid-match.ts';
import type { RaidStage } from '../../../platform/browser/rendering/raid/raid-stage.ts';

interface RaidDiagnosticsView {
  started: boolean;
  paused: boolean;
  settingsOpen: boolean;
  reconnecting: boolean;
  match?: RaidMatch;
  slot: number;
  online: boolean;
  host: boolean;
  replay: boolean;
  course?: RaidStage;
}

export function installRaidDiagnostics(read: () => RaidDiagnosticsView) {
  Object.defineProperty(window, '__ROOM_DEMO__', {
    value: Object.freeze({
      snapshot: () => {
        const {
          started,
          paused,
          settingsOpen,
          reconnecting,
          match,
          slot,
          online,
          host,
          replay,
          course,
        } = read();
        const runner = match?.combatants[slot];
        return {
          ready: true,
          started,
          paused,
          settingsOpen,
          reconnecting,
          raid: started &&
            match &&
            runner && {
              tick: match.tick,
              slot,
              online,
              host,
              replay,
              hero: runner.hero,
              ...(match.training && { training: { ...match.training } }),
              health: match.combatants.map((r) => r.hp),
              deaths: match.combatants.map((r) => r.deaths),
              camera: course?.cameraPosition(),
              damage: [...match.damage],
              position: { x: runner.x, z: runner.z, height: combatantHeight(runner) },
              movement: {
                side: runner.side,
                brake: runner.brake,
                yaw: runner.yaw,
                steeringStrength: runner.steeringStrength,
              },
            },
        };
      },
    }),
  });
}
