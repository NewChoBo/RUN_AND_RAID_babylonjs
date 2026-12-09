import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import type { RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import { readRaidResume } from '../../platform/browser/storage/raid/raid-resume.ts';
import type { LobbyHost, LobbyMatchMode } from '../lobby/lobby-mode.ts';
import type { prepareRaid } from './battle/run-and-raid.ts';
import { mountMatchMenu } from './lobby/match-menu.ts';
import { showRaidResumePrompt } from './lobby/raid-resume-prompt.ts';

/** The raid as the lobby sees it: its room and menu, replays, match history, shop and resume. */
export function createRaidLobbyMode(host: LobbyHost): LobbyMatchMode {
  const matchMenu = mountMatchMenu(
    document.querySelector<HTMLDialogElement>('#match-menu')!,
    () => {
      matchMenu.close();
      host.menuDismissed();
    },
  );
  let raid: ReturnType<typeof prepareRaid> | undefined;
  let pendingResume: RaidResumeTicket | undefined;
  let fileReplay: { id: string; source: RaidReplaySource } | undefined;

  function openReplayFile(source: RaidReplaySource) {
    const id = 'file-' + crypto.getRandomValues(new Uint32Array(4)).join('-');
    fileReplay = { id, source };
    host.openReplay(id);
  }

  function reportStartupError(error: unknown) {
    console.error(error);
    matchMenu.showStartupError();
  }

  return {
    get matchmaking() {
      return raid?.matchmaking ?? false;
    },
    async enter(replayId, isCurrent) {
      try {
        if (!raid) {
          const { prepareRaid } = await import('./battle/run-and-raid.ts');
          if (!isCurrent()) return;
          raid ??= prepareRaid(reportStartupError, host.showRoom, matchMenu, host.music);
        }
        if (replayId === null && pendingResume) {
          const ticket = pendingResume;
          pendingResume = undefined;
          raid.resume(ticket);
        } else if (replayId === null) raid.enter();
        else await raid.enterReplay(fileReplay?.id === replayId ? fileReplay.source : replayId);
      } catch (error) {
        if (isCurrent()) reportStartupError(error);
      }
    },
    exit: () => raid?.exit(),
    closeMenu: () => matchMenu.close(),
    showHistory(panel) {
      void import('./replay/match-history.ts').then(({ showMatchHistory }) => {
        if (!panel.hidden) void showMatchHistory(openReplayFile);
      });
    },
    openShop() {
      void import('./shop/raid-shop.ts');
    },
    storedResume() {
      const ticket = readRaidResume();
      if (!ticket) return undefined;
      return {
        offer() {
          if (ticket.expiresAt <= Date.now()) return;
          showRaidResumePrompt(() => {
            pendingResume = ticket;
            host.openRoom();
          });
        },
      };
    },
  };
}
