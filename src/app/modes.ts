import { createRaidLobbyMode } from '../features/raid/raid-lobby-mode.ts';
import { createSurvivalField } from '../features/survivors/survival-field.ts';
import {
  openThirdPersonCombat,
  thirdPersonCombat,
  thirdPersonDeathmatch,
} from '../features/third-person/third-person-combat.ts';
import type { LobbyHost, LobbyMatchMode } from '../features/lobby/lobby-mode.ts';

/**
 * The modes this build ships. It is the one place the application names them; the routes take
 * each through what it registers here.
 */
export const modes = {
  /** The mode that owns the lobby's room, replays, match history and shop. */
  match: createRaidLobbyMode satisfies (host: LobbyHost) => LobbyMatchMode,
  /** Runs opened on the shared practice fields. */
  survivors: {
    createField: createSurvivalField,
    track: './assets/music/survivors/wasteland-overdrive.mp3',
  },
  /** The third-person view of field combat, also used to playtest an edited map. */
  thirdPerson: {
    open: openThirdPersonCombat,
    combat: thirdPersonCombat,
    deathmatch: thirdPersonDeathmatch,
  },
};
