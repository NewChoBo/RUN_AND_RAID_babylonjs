import { t } from '#content/locales/locale.ts';
import { provideUiText } from '../ui/text.ts';

/** Hand the shared UI the game's words. Each getter reads the current language when it is used. */
export function installUiText() {
  provideUiText({
    get close() {
      return t('ui', 'close');
    },
    get character() {
      return t('ui', 'character');
    },
    jetHeld: (fuel) => `${t('combat', 'jetHold')} · ${t('combat', 'jetFuel')} ${fuel}%`,
    aim: {
      get instant() {
        return t('ui', 'typeInstant');
      },
      get direction() {
        return t('ui', 'typeDirection');
      },
      get ground() {
        return t('ui', 'typeGround');
      },
      get target() {
        return t('ui', 'typeTarget');
      },
    },
    killTitle(kind, streak) {
      if (kind === 'assist') return t('ui', 'assistCallout');
      if (streak === 2) return t('ui', 'doubleKillCallout');
      if (streak === 3) return t('ui', 'tripleKillCallout');
      if (streak === 4) return t('ui', 'quadraKillCallout');
      if (streak >= 5) return t('ui', 'multiKillCallout', { count: streak });
      return t('ui', 'killCallout');
    },
    killAnnouncement: (kind, title, victim) =>
      t('ui', kind === 'kill' ? 'killCalloutAnnouncement' : 'assistCalloutAnnouncement', {
        title,
        victim,
      }),
  });
}
