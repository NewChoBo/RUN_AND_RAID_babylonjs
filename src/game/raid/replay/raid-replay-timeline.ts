import { RAID_ROOM_CAPACITY } from '../../../content/raid/session/match-format.ts';
import { RAID_HZ } from '../raid-rules.ts';
import { isHero, pickNumber, type DraftSeat } from '../session/raid-draft.ts';
import { isRaidChatChannel, raidChatText, type RaidChatChannel } from '../session/raid-chat.ts';
import type { RaidHero } from '../heroes/hero-id.ts';

interface ReplayDraftSeat {
  pick: number;
  hero: RaidHero | null;
  locked: boolean;
  outfit?: string;
}
interface ReplayDraftFrame {
  tick: number;
  turn: number;
  seats: ReplayDraftSeat[];
}
export interface RaidReplayChatLine {
  tick: number;
  pick: number;
  channel: RaidChatChannel;
  text: string;
}
export interface RaidReplayTimeline {
  battleAt: number;
  loadingAt: number;
  draft: ReplayDraftFrame[];
  chat: RaidReplayChatLine[];
}

const maxPrepTicks = 30 * 60 * RAID_HZ;
const maxDraftFrames = 512;
const maxChatLines = 1000;
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const integer = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isPick = (v: unknown) => integer(v, 1, RAID_ROOM_CAPACITY);

export function isRaidReplayTimeline(
  value: unknown,
  duration: number,
): value is RaidReplayTimeline {
  if (!record(value)) return false;
  const { battleAt, loadingAt, draft, chat } = value;
  if (
    !integer(battleAt, 0, maxPrepTicks) ||
    !integer(loadingAt, 0, battleAt) ||
    !Array.isArray(draft) ||
    draft.length > maxDraftFrames ||
    !Array.isArray(chat) ||
    chat.length > maxChatLines
  )
    return false;
  let previous = 0;
  for (const frame of draft) {
    if (
      !record(frame) ||
      !integer(frame.tick, previous, loadingAt) ||
      !integer(frame.turn, 0, RAID_ROOM_CAPACITY) ||
      !Array.isArray(frame.seats) ||
      frame.seats.length > RAID_ROOM_CAPACITY ||
      ![...frame.seats].every(
        (seat) =>
          record(seat) &&
          isPick(seat.pick) &&
          (seat.hero === null || isHero(seat.hero)) &&
          typeof seat.locked === 'boolean' &&
          (!seat.locked || seat.hero !== null) &&
          (seat.outfit === undefined ||
            (typeof seat.outfit === 'string' && seat.outfit.length <= 128)),
      ) ||
      new Set(frame.seats.map((seat) => seat.pick)).size !== frame.seats.length
    )
      return false;
    previous = frame.tick;
  }
  previous = 0;
  for (const line of chat) {
    if (
      !record(line) ||
      !integer(line.tick, previous, battleAt + duration) ||
      !isPick(line.pick) ||
      !isRaidChatChannel(line.channel) ||
      !raidChatText(line.text) ||
      line.text !== raidChatText(line.text)
    )
      return false;
    previous = line.tick;
  }
  return true;
}

/** Preparation uses elapsed time. Battle chat follows the shared simulation clock. */
export class RaidReplayTimelineRecorder {
  readonly #draft: ReplayDraftFrame[] = [];
  readonly #chat: RaidReplayChatLine[] = [];
  #loadingAt?: number;
  #battleAt?: number;
  readonly #startedAt: number;

  constructor(startedAt: number) {
    this.#startedAt = startedAt;
  }

  #elapsed(now: number) {
    return Math.min(
      maxPrepTicks,
      Math.max(0, Math.floor(((now - this.#startedAt) * RAID_HZ) / 1000)),
    );
  }

  draft(seats: readonly DraftSeat[], actor: number | null, now: number) {
    if (this.#loadingAt !== undefined) return;
    const frame = {
      tick: this.#elapsed(now),
      turn: pickNumber(seats.findIndex((seat) => seat.actor === actor)),
      seats: seats.map((seat, i) => ({
        pick: pickNumber(i),
        hero: seat.hero ?? seat.preferred ?? null,
        locked: !!seat.hero,
        ...(seat.outfit && { outfit: seat.outfit }),
      })),
    };
    const last = this.#draft.at(-1);
    if (
      last &&
      last.turn === frame.turn &&
      JSON.stringify(last.seats) === JSON.stringify(frame.seats)
    )
      return;
    if (this.#draft.length === maxDraftFrames) this.#draft.splice(1, 1);
    this.#draft.push(frame);
  }

  loading(now: number) {
    this.#loadingAt ??= this.#elapsed(now);
  }

  battle(now: number) {
    this.#battleAt ??= this.#elapsed(now);
  }

  chat(now: number, battleTick: number, pick: number, channel: RaidChatChannel, text: string) {
    const tick = this.#battleAt === undefined ? this.#elapsed(now) : this.#battleAt + battleTick;
    if (this.#chat.length === maxChatLines) this.#chat.shift();
    this.#chat.push({ tick, pick, channel, text });
  }

  finish(): RaidReplayTimeline | undefined {
    if (this.#battleAt === undefined || this.#loadingAt === undefined) return;
    return {
      battleAt: this.#battleAt,
      loadingAt: this.#loadingAt,
      draft: [...this.#draft],
      chat: [...this.#chat],
    };
  }
}
