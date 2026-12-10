/**
 * Words the shared UI writes by itself. The parts read no locale: the app hands them its words
 * once at start-up with `provideUiText`, and the English below stands in until it does.
 */
export interface UiText {
  readonly close: string;
  /** Names the group list of a character picker for assistive technology. */
  readonly character: string;
  /** Spoken label of a jump button held as a jet, with the fuel left as a whole percent. */
  jetHeld(fuelPercent: number): string;
  readonly aim: Readonly<Record<'instant' | 'direction' | 'ground' | 'target', string>>;
  /** Banner title for a kill (`streak` counts the run, 1 for a single kill) or an assist. */
  killTitle(kind: 'kill' | 'assist', streak: number): string;
  /** What a screen reader announces for the banner. */
  killAnnouncement(kind: 'kill' | 'assist', title: string, victim: string): string;
}

const english: UiText = {
  close: 'Close',
  character: 'Character',
  jetHeld: (fuel) => `Hold to fly · Jet fuel ${fuel}%`,
  aim: { instant: 'Instant', direction: 'Dir', ground: 'Point', target: 'Unit' },
  killTitle(kind, streak) {
    if (kind === 'assist') return 'Assist';
    if (streak === 2) return 'Double Kill!';
    if (streak === 3) return 'Triple Kill!';
    if (streak === 4) return 'Quadra Kill!';
    return streak >= 5 ? `${streak}x Kill!` : 'Kill!';
  },
  killAnnouncement: (kind, title, victim) =>
    kind === 'kill' ? `${title} ${victim}` : `${title} · ${victim}`,
};

let current = english;

/** Give the shared UI its words. Getters keep them current when the language changes. */
export function provideUiText(text: UiText) {
  current = text;
}

export const uiText = () => current;
