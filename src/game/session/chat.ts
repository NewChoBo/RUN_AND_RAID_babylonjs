export type ChatChannel = 'team' | 'all';

export const chatTextLimit = 140;

export function isChatChannel(value: unknown): value is ChatChannel {
  return value === 'team' || value === 'all';
}

export function chatText(value: unknown): string {
  return typeof value === 'string' && value.length <= chatTextLimit
    ? value.replace(/\s+/gu, ' ').trim()
    : '';
}
