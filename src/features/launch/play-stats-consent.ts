import { t } from '#content/locales/locale.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import type { PlayStats } from '../../platform/browser/stats/play-stats.ts';

/**
 * Asks once whether anonymous play counts may be sent. Closing without an answer asks again on the
 * next visit. Resolves when the question is gone, at once when there is nothing to ask.
 */
export function askPlayStatsConsent(stats: PlayStats | undefined): Promise<void> {
  if (!stats?.needsConsent()) return Promise.resolve();
  const dialog = element('dialog', document.body);
  dialog.className = 'ui-dialog play-stats-consent';
  dialog.setAttribute('aria-describedby', 'play-stats-consent-question');
  dialogHeader(dialog, t('ui', 'playStatsConsentTitle'), {
    titleId: 'play-stats-consent-heading',
    dismissible: false,
  });

  const body = element('div', dialog);
  body.className = 'ui-dialog-body ui-dialog-message';
  const question = element('p', body, t('ui', 'playStatsConsentPrompt'));
  question.id = 'play-stats-consent-question';

  const answer = (granted: boolean) => () => {
    stats.setEnabled(granted);
    dialog.close();
  };
  const footer = element('footer', dialog);
  footer.className = 'ui-actions ui-dialog-actions';
  footer.append(
    uiButton(t('ui', 'playStatsDecline'), { action: answer(false) }),
    uiButton(t('ui', 'playStatsAgree'), { variant: 'raised', action: answer(true) }),
  );
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener(
      'close',
      () => {
        dialog.remove();
        resolve();
      },
      { once: true },
    ),
  );
}
