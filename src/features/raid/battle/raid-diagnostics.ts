import { raidRunnerHeight, type RaidMatch } from '#game/raid/raid-match.ts';
import type { openRaidCourse } from '../../../platform/browser/babylon/raid/raid-course.ts';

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
  course?: Awaited<ReturnType<typeof openRaidCourse>>;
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
        const runner = match?.runners[slot];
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
              health: match.runners.map((r) => r.hp),
              deaths: match.runners.map((r) => r.deaths),
              camera: course?.cameraPosition(),
              damage: [...match.damage],
              position: { x: runner.x, z: runner.z, height: raidRunnerHeight(runner) },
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
