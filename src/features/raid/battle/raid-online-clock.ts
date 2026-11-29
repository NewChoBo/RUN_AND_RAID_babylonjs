import { startDelayMs } from '../../../content/raid/session/match-format.ts';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import { RaidAuthority } from '../../../game/raid/session/raid-authority.ts';
import type { RaidRound } from '../../../game/raid/session/raid-round.ts';
import type { RaidRoom } from '../../../platform/photon/raid-room.ts';

const frameMs = 1000 / RAID_HZ;
const peerFrameTimeoutMs = 20_000;

/** Adapt the current Photon host and the browser timer to the match authority. */
export function createRaidOnlineClock(
  room: Pick<RaidRoom, 'host' | 'fail' | 'frames'>,
  round: RaidRound,
  events: { advanced(now: number): void; finished(): void },
) {
  const match = round.match;
  let startsAt = performance.now() + startDelayMs;
  let lastFrameAt = startsAt;
  let paused = false;
  let authority = room.host ? new RaidAuthority(round, startsAt) : undefined;
  const timer = setInterval(() => {
    if (paused) return;
    const now = performance.now();
    if (!authority) {
      if (now - lastFrameAt > peerFrameTimeoutMs) room.fail('connectError');
      return;
    }
    const batches = authority.advance(now);
    if (batches.length) events.advanced(now);
    for (const batch of batches) room.frames(batch);
    lastFrameAt = authority.lastTickAt;
    if (match.result) events.finished();
  }, frameMs);

  return {
    get startsAt() {
      return authority?.startsAt ?? startsAt;
    },
    get paused() {
      return paused;
    },
    stop() {
      clearInterval(timer);
    },
    setPaused(next: boolean, now: number) {
      if (next === paused || match.result) return false;
      paused = next;
      authority?.setPaused(next, now);
      if (!next) {
        startsAt = authority?.startsAt ?? now - (match.tick * 1000) / RAID_HZ;
        lastFrameAt = now;
      }
      return true;
    },
    enqueue(sender: number, data: unknown) {
      return authority?.enqueue(sender, data, performance.now()) ?? false;
    },
    membership(departed: readonly number[], hostChanged: boolean, now: number) {
      if (hostChanged) {
        lastFrameAt = now;
        if (room.host) {
          startsAt = match.tick ? now - (match.tick * 1000) / RAID_HZ : Math.max(startsAt, now);
          authority = new RaidAuthority(round, startsAt);
          if (paused) authority.setPaused(true, now);
        } else authority = undefined;
      }
      authority?.removeParticipants(departed);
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
