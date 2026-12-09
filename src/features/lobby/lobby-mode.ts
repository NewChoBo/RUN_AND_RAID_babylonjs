import type { MusicPlayer } from '../../platform/browser/audio/music-player.ts';

/** What the lobby lends a mode that runs its matches from it. */
export interface LobbyHost {
  readonly music: MusicPlayer;
  /** Goes to the mode's room as a player would, which enters the mode. */
  openRoom(): void;
  /** Shows the room's screen for a mode that is already running. */
  showRoom(): void;
  /** The player closed the mode's menu. */
  menuDismissed(): void;
  /** Goes to the replay the mode keeps under this id. */
  openReplay(id: string): void;
}

/**
 * A mode with a room in the lobby: it queues and plays matches there, replays its records, and
 * fills the lobby's history and shop panels. The routes reach it only through this contract.
 */
export interface LobbyMatchMode {
  /** Whether a queue or a room is open, which leaving the room's screen must not close. */
  readonly matchmaking: boolean;
  /**
   * Opens the room, or the replay with this id. `isCurrent` turns false once the player has
   * moved to another screen.
   */
  enter(replayId: string | null, isCurrent: () => boolean): Promise<void>;
  /** Leaves the match or the room, when one is open. */
  exit(): void;
  closeMenu(): void;
  /** Lists the mode's past matches in the lobby's history panel. */
  showHistory(panel: HTMLElement): void;
  /** Loads the mode's shop screen. */
  openShop(): void;
  /** The match the player dropped out of, if one is stored: `offer` asks whether to rejoin it. */
  storedResume(): { offer(): void } | undefined;
}
