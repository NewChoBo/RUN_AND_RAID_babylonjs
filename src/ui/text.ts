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
  /** Banner title for a kill (`count` is the killer's kills this match) or an assist. */
  killTitle(kind: 'kill' | 'assist', count: number): string;
  /** Spoken rage of an ultimate's meter as a whole percent, and whether it can be cast now. */
  rage(percent: number, ready: boolean): string;
  /** The word over a critical hit's number. */
  readonly critical: string;
  /** What a screen reader announces for the banner. */
  killAnnouncement(kind: 'kill' | 'assist', title: string, victim: string): string;
}

const english: UiText = {
  close: 'Close',
  character: 'Character',
  jetHeld: (fuel) => `Hold to fly · Jet fuel ${fuel}%`,
  aim: { instant: 'Instant', direction: 'Dir', ground: 'Point', target: 'Unit' },
  rage: (percent, ready) => `Rage ${percent}%` + (ready ? ' · Ready' : ''),
  killTitle: (kind, count) => (kind === 'assist' ? 'Assist' : `${count} KILL`),
  critical: 'Critical',
  killAnnouncement: (kind, title, victim) =>
    kind === 'kill' ? `${title} ${victim}` : `${title} · ${victim}`,
};

let current = english;

/** Give the shared UI its words. Getters keep them current when the language changes. */
export function provideUiText(text: UiText) {
  current = text;
}

export const uiText = () => current;
