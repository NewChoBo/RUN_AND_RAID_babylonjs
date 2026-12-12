import { createRaidLobbyMode } from '../features/raid/raid-lobby-mode.ts';
import type { LobbyHost, LobbyMatchMode } from '../features/lobby/lobby-mode.ts';

/**
 * The modes this build ships. It is the one place the application names them; the routes take
 * each through what it registers here. Modes played on the practice fields load with the field
 * screens, so the lobby does not download them.
 */
export const modes = {
  /** The mode that owns the lobby's room, replays, match history and shop. */
  match: createRaidLobbyMode satisfies (host: LobbyHost) => LobbyMatchMode,
  /** Runs opened on the shared practice fields. */
  survivors: {
    load: async () => (await import('../features/survivors/survival-field.ts')).createSurvivalField,
    track: './assets/music/survivors/wasteland-overdrive.mp3',
  },
  /** The third-person view of field combat, also used to playtest an edited map. */
  thirdPerson: {
    async load() {
      const mode = await import('../features/third-person/third-person-combat.ts');
      return {
        open: mode.openThirdPersonCombat,
        combat: mode.thirdPersonCombat,
        deathmatch: mode.thirdPersonDeathmatch,
      };
    },
  },
};
