export type RaidChatChannel = 'team' | 'all';

export const raidChatTextLimit = 140;

export function isRaidChatChannel(value: unknown): value is RaidChatChannel {
  return value === 'team' || value === 'all';
}

export function raidChatText(value: unknown): string {
  return typeof value === 'string' && value.length <= raidChatTextLimit
    ? value.replace(/\s+/gu, ' ').trim()
    : '';
}
