import {
  isRaidResumeTicket,
  raidResumeKey,
  type RaidResumeTicket,
} from '#game/raid/session/raid-resume.ts';

export function readRaidResume(): RaidResumeTicket | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(raidResumeKey) ?? 'null');
    if (isRaidResumeTicket(saved) && saved.expiresAt > Date.now()) return saved;
  } catch {
    // The browser can restrict persistent storage.
  }
}

export function saveRaidResume(ticket: RaidResumeTicket) {
  try {
    localStorage.setItem(raidResumeKey, JSON.stringify(ticket));
  } catch {
    // The live match is independent of persistent storage.
  }
}

export function clearRaidResume(ticket: RaidResumeTicket) {
  try {
    const saved = readRaidResume();
    if (saved?.user === ticket.user && saved.room === ticket.room)
      localStorage.removeItem(raidResumeKey);
  } catch {
    // Storage can be disabled while the match is open.
  }
}
