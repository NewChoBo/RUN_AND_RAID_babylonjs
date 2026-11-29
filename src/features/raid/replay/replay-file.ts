import { battleOutfit } from '../../../content/raid/catalogs/battle-outfits.ts';
import { isRaidReplayTape, type RaidReplaySource } from '../../../game/raid/replay/raid-replay.ts';
import { isSupportedRaidReplayVersion } from '../../../game/raid/replay/legacy/versions.ts';

export const RAID_REPLAY_FILE_BYTES = 16 * 1024 * 1024;
const format = 'run-and-raid.replay';
const fileVersion = 1;

export function encodeRaidReplayFile({ tape, slot, outfits }: RaidReplaySource) {
  const timeline = tape.timeline && {
    ...tape.timeline,
    chat: tape.timeline.chat.filter(({ channel }) => channel === 'all'),
  };
  return JSON.stringify({ format, fileVersion, slot, outfits, tape: { ...tape, timeline } });
}

type DecodedReplay = { replay: RaidReplaySource } | { error: 'format' | 'version' };

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function decodeRaidReplayFile(text: string): DecodedReplay {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'format' };
  }
  if (!record(data) || data.format !== format || typeof data.fileVersion !== 'number')
    return { error: 'format' };
  if (data.fileVersion !== fileVersion) return { error: 'version' };
  const { tape, slot, outfits } = data;
  if (
    record(tape) &&
    typeof tape.version === 'number' &&
    !isSupportedRaidReplayVersion(tape.version)
  )
    return { error: 'version' };
  if (
    !isRaidReplayTape(tape) ||
    typeof slot !== 'number' ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= tape.heroes.length ||
    !Array.isArray(outfits) ||
    outfits.length !== tape.heroes.length ||
    !outfits.every((id) => id === null || typeof id === 'string')
  )
    return { error: 'format' };
  return {
    replay: {
      tape,
      slot,
      outfits: tape.heroes.map((hero, i) => battleOutfit(hero, outfits[i])?.id),
    },
  };
}
