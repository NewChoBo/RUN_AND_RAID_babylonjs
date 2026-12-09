import { t } from '#content/locales/locale.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { loadRaidHeroes } from '#game/raid/heroes/hero-catalog.ts';
import type { RaidHero } from '#game/raid/raid-match.ts';
import { RaidReplayRecorder } from '#game/raid/replay/raid-replay-recorder.ts';
import { RaidReplayTimelineRecorder } from '#game/raid/replay/raid-replay-timeline.ts';
import type { RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import { RaidRound, raidRoundHeroes } from '#game/raid/session/raid-round.ts';
import { saveRaidResume } from '../../../platform/browser/storage/raid/raid-resume.ts';
import type {
  RaidEntry,
  RaidRoomCallbacks,
  RoomError,
} from '../../../platform/photon/raid/raid-room.ts';
import type { createRaidBattleChat } from '../chat/raid-battle-chat.ts';
import { matchLoadingRoster } from '../loading/match-loading-roster.ts';
import type { createRaidLobby } from '../lobby/raid-lobby.ts';
import type { RaidBattleFrames } from './raid-battle-frames.ts';
import type { PrepareRaidCourse, RaidBattleScreen } from './raid-battle-screen.ts';
import type { RaidBattle } from './raid-battle-state.ts';
import { createRaidOnlineClock } from './raid-online-clock.ts';

interface OnlineFlow {
  lobby: ReturnType<typeof createRaidLobby>;
  battleChat: ReturnType<typeof createRaidBattleChat>;
  frames: RaidBattleFrames;
  prepareCourse: PrepareRaidCourse;
  showRoom(): void;
  resetLobby(reason: RoomError): void;
  syncCanvasInput(): void;
  launchSolo(hero: RaidHero, outfit?: string, loadout?: RaidBattleLoadout): void;
}

export function createRaidOnlineSession(
  battle: RaidBattle,
  { audio, aim, hud, input }: RaidBattleScreen,
  {
    lobby,
    battleChat,
    frames,
    prepareCourse,
    showRoom,
    resetLobby,
    syncCanvasInput,
    launchSolo,
  }: OnlineFlow,
) {
  async function connect(code: string, entry: RaidEntry, saved?: RaidResumeTicket) {
    if (battle.phase !== 'setup' || battle.room) return;
    if (entry !== 'quick' || saved) showRoom();
    const token = ++battle.attempt;
    battle.resumeTicket = saved;
    lobby.pending(saved ? 'join' : entry);
    try {
      const [arena] = await Promise.all([
        prepareCourse({ background: entry === 'quick' || !!saved }),
        saved ? loadRaidHeroes(raidRoundHeroes(saved.seats)) : undefined,
      ]);
      if (!arena || token !== battle.attempt) return;
      const id = import.meta.env.VITE_PHOTON_APP_ID;
      if (!id) throw new Error('Missing Photon App ID');
      const { RaidRoom } = await import('../../../platform/photon/raid/raid-room.ts');
      if (token !== battle.attempt) return;
      const callbacks: RaidRoomCallbacks = {
        waiting() {
          battle.timeline = undefined;
          audio.music.stop();
          lobby.waiting();
        },
        chat(actor, text, channel, pick) {
          if (battle.currentMatch?.result && battle.round) return;
          battle.timeline?.chat(
            performance.now(),
            battle.round?.match.tick ?? 0,
            pick,
            channel,
            text,
          );
          if (battle.round) battleChat.append(pick, text, channel, actor === battle.room?.self);
          else lobby.chat(actor, text, channel);
        },
        lobby(seats, self, host, clock) {
          showRoom();
          const now = performance.now();
          if (seats.length > 1) battle.timeline ??= new RaidReplayTimelineRecorder(now);
          battle.timeline?.draft(seats, clock?.actor ?? null, now);
          audio.music.play('draft');
          for (const seat of seats) if (seat.hero) arena.prepareRunner(seat.hero, seat.outfit);
          lobby.room(code, seats, self, host, clock);
        },
        solo(hero, outfit, rageLoadout) {
          battle.room = undefined;
          battle.timeline = undefined;
          launchSolo(hero, outfit, rageLoadout);
        },
        prepareRound: (seats) => loadRaidHeroes(raidRoundHeroes(seats)),
        ticket(ticket) {
          battle.resumeTicket = ticket;
          saveRaidResume(ticket);
        },
        reconnecting() {
          battle.reconnecting = true;
          battle.clock?.stop();
          input.release();
          hud.setChatAvailable(false);
          battleChat.hide();
          syncCanvasInput();
          hud.showFeedback(t('raid', 'reconnecting'));
        },
        resumeState(actor) {
          if (!battle.round) return;
          return {
            batches: battle.round.history,
            tick: battle.round.match.tick,
            paused: battle.paused,
            ...battle.round.inputCursor(actor),
          };
        },
        start(seats, self, _host, resumeState) {
          const now = performance.now();
          const recovering = !!resumeState;
          battle.timeline ??= new RaidReplayTimelineRecorder(now);
          if (!recovering) {
            battle.timeline.draft(seats, null, now);
            battle.timeline.loading(now);
          }
          battle.recorder = new RaidReplayRecorder();
          battle.round = new RaidRound(seats, battle.recorder, aim.confirm);
          if (resumeState) {
            aim.clear();
            for (const batch of resumeState.batches) {
              if (!battle.round.replay(batch)) throw new Error('Invalid raid resume history');
            }
            if (battle.round.match.tick !== resumeState.tick)
              throw new Error('Incomplete raid resume');
            aim.resumeCursor(resumeState.aimId);
            lobby.close();
          }
          const players = seats.map((seat) => ({
            ...seat,
            slot: battle.round!.slot(seat.actor)!,
            name: battle.room?.playerName(seat.actor),
          }));
          battle.slot = battle.round.slot(self)!;
          battle.currentMatch = battle.round.match;
          const roster = matchLoadingRoster(
            battle.match.combatants.map((r) => r.hero),
            players,
            battle.slot,
          );
          battle.outfits = roster.map((seat) => seat.outfit?.id);
          battle.reconnecting = false;
          battle.clock = createRaidOnlineClock(battle.room!, battle.round, {
            advanced: (now) => battle.timeline?.battle(now),
            finished: frames.finishMatch,
          });
          if (resumeState) {
            battle.clock.setPaused(resumeState.paused, now);
            battle.clock.membership(resumeState.departed, false, now);
          }
          void prepareCourse({ roster }).then((ready) => {
            if (!ready) return;
            if (battle.match.result) frames.finishMatch();
            else frames.launch();
          });
        },
        intent(sender, data) {
          battle.clock?.enqueue(sender, data);
        },
        frames(data) {
          battle.clock?.receive(data);
        },
        pause: frames.applyMatchPause,
        membership(departed, hostChanged) {
          if (!battle.round || !battle.room || battle.match.result) return;
          battle.clock?.membership(departed, hostChanged, performance.now());
          if (!hostChanged) return;
          frames.updatePauseControls();
          if (battle.phase === 'playing' || battle.phase === 'countdown') input.move();
          if (battle.room.host && battle.phase === 'playing')
            hud.showFeedback(t('raid', 'hostTransferred'));
        },
        closed(reason) {
          if (battle.round?.match.result) frames.finishMatch();
          else resetLobby(reason);
        },
      };
      battle.room = new RaidRoom(id, code, entry, callbacks, saved);
    } catch {
      if (token === battle.attempt) resetLobby('connectError');
    }
  }
  return connect;
}
