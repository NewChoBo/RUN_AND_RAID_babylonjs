import { t } from '#content/locales/locale.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import type { PlayStats } from '../../platform/browser/stats/play-stats.ts';
import './play-stats-consent.css';

/** What is sent, in the order the dialog lists it. Keep in step with docs/SERVER.md#이용-통계. */
const items = [
  ['playStatsItemVisit', 'playStatsItemVisitValue'],
  ['playStatsItemScreen', 'playStatsItemScreenValue'],
  ['playStatsItemTime', 'playStatsItemTimeValue'],
  ['playStatsItemDevice', 'playStatsItemDeviceValue'],
  ['playStatsItemCountry', 'playStatsItemCountryValue'],
  ['playStatsItemVisitor', 'playStatsItemVisitorValue'],
  ['playStatsItemNotSent', 'playStatsItemNotSentValue'],
] as const;

/**
 * Shows what anonymous play counts contain and asks whether they may be sent. Closing without an
 * answer keeps the current one. Resolves when the dialog is gone.
 */
export function showPlayStatsConsent(stats: PlayStats): Promise<void> {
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
  const wrap = element('div', body);
  wrap.className = 'ui-table-wrap';
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', t('ui', 'playStatsItems'));
  const table = element('table', wrap);
  table.className = 'ui-table play-stats-items';
  const rows = table.createTBody();
  for (const [label, value] of items) {
    const row = rows.insertRow();
    const heading = element('th', row, t('ui', label));
    heading.scope = 'row';
    element('td', row, t('ui', value));
  }
  element('p', body, t('ui', 'playStatsConsentChange'));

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

/**
 * Whether new players are asked on arrival. Off until the question is ready; counting stays off
 * for anyone who has not agreed in Settings.
 */
const askOnArrival = false;

/** Asks once per browser; resolves at once when there is nothing to ask. */
export function askPlayStatsConsent(stats: PlayStats | undefined): Promise<void> {
  return askOnArrival && stats?.needsConsent() ? showPlayStatsConsent(stats) : Promise.resolve();
}
