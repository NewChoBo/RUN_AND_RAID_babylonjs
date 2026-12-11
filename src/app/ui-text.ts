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
    rage: (percent, ready) =>
      `${t('ui', 'rage')} ${percent}%` + (ready ? ` · ${t('aim', 'ready')}` : ''),
    killTitle: (kind, count) =>
      kind === 'assist' ? t('ui', 'assistCallout') : t('ui', 'killCallout', { count }),
    get critical() {
      return t('ui', 'criticalCallout');
    },
    killAnnouncement: (kind, title, victim) =>
      t('ui', kind === 'kill' ? 'killCalloutAnnouncement' : 'assistCalloutAnnouncement', {
        title,
        victim,
      }),
  });
}
