import { startDelayMs } from '../../../content/raid/session/match-format.ts';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import type { RaidRound } from '../../../game/raid/session/raid-round.ts';
import type { RaidRoom } from '../../../platform/photon/raid-room.ts';

const frameMs = 1000 / RAID_HZ;
const peerFrameTimeoutMs = 20_000;

/** The Photon host advances whole ticks independently of rendering and local menus. */
export function createRaidOnlineClock(
  room: Pick<RaidRoom, 'host' | 'fail' | 'frames'>,
  round: RaidRound,
  events: { paused(): boolean; advanced(now: number): void; finished(): void },
) {
  const match = round.match;
  let startsAt = performance.now() + startDelayMs;
  let lastFrameAt = startsAt;
  const timer = setInterval(() => {
    if (events.paused()) return;
    const now = performance.now();
    if (!room.host) {
      if (now - lastFrameAt > peerFrameTimeoutMs) room.fail('connectError');
      return;
    }
    const due = Math.floor(((now - startsAt) * RAID_HZ) / 1000) - match.tick;
    let ticks = Math.min(due, RAID_HZ * 2);
    if (ticks > 0) events.advanced(now);
    while (ticks > 0 && !match.result) {
      const batch = Math.min(6, ticks);
      room.frames(round.advance(batch));
      ticks -= batch;
    }
    lastFrameAt = startsAt + (match.tick * 1000) / RAID_HZ;
    if (match.result) events.finished();
  }, frameMs);

  return {
    get startsAt() {
      return startsAt;
    },
    stop() {
      clearInterval(timer);
    },
    resume(now: number) {
      // Time spent paused never creates simulation debt.
      startsAt = now - (match.tick * 1000) / RAID_HZ;
      lastFrameAt = now;
    },
    handoff(now: number) {
      lastFrameAt = now;
      if (room.host)
        startsAt = match.tick ? now - (match.tick * 1000) / RAID_HZ : Math.max(startsAt, now);
    },
    receive(data: unknown) {
      lastFrameAt = performance.now();
      if (!round.replay(data)) room.fail('syncError');
      else {
        events.advanced(lastFrameAt);
        if (match.result) events.finished();
      }
    },
    subtick(now: number) {
      return Math.min(1, Math.max(0, ((now - lastFrameAt) * RAID_HZ) / 1000));
    },
  };
}
