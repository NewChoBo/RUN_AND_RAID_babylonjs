import { translate } from '#content/locales/locale.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import { dialogHeader } from '../../../ui/dialog.ts';

export function showRaidResumePrompt(rejoin: () => void) {
  const dialog = element('dialog', document.body);
  dialog.className = 'ui-dialog raid-resume-prompt';
  dialog.setAttribute('aria-describedby', 'raid-resume-question');
  dialogHeader(dialog, translate('raid', 'resumeTitle'), {
    titleId: 'raid-resume-heading',
    dismissible: false,
  });

  const body = element('div', dialog);
  body.className = 'ui-dialog-body ui-dialog-message';
  const question = element('p', body, translate('raid', 'resumePrompt'));
  question.id = 'raid-resume-question';

  const footer = element('footer', dialog);
  footer.className = 'ui-actions ui-dialog-actions';
  footer.append(
    uiButton(translate('raid', 'resumeSkip'), { action: () => dialog.close() }),
    uiButton(translate('raid', 'resumeJoin'), {
      variant: 'raised',
      action: () => {
        dialog.close();
        rejoin();
      },
    }),
  );
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}
