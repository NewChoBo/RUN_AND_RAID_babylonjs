import { raidText } from '#content/locales/run-and-raid.ts';
import { button, element } from '../../../ui/elements.ts';

export function showRaidResumePrompt(rejoin: () => void) {
  const dialog = element('dialog', document.body);
  dialog.className = 'ui-dialog raid-resume-prompt';
  dialog.setAttribute('aria-labelledby', 'raid-resume-heading');
  dialog.setAttribute('aria-describedby', 'raid-resume-question');

  const header = element('header', dialog);
  header.className = 'ui-dialog-header';
  const heading = element('h2', header, raidText('resumeTitle'));
  heading.id = 'raid-resume-heading';

  const body = element('div', dialog);
  body.className = 'ui-dialog-body ui-dialog-message';
  const question = element('p', body, raidText('resumePrompt'));
  question.id = 'raid-resume-question';

  const footer = element('footer', dialog);
  footer.className = 'ui-actions ui-dialog-actions';
  button(footer, raidText('resumeSkip'), () => dialog.close()).className = 'ui-button';
  button(footer, raidText('resumeJoin'), () => {
    dialog.close();
    rejoin();
  }).className = 'ui-button ui-button--raised';
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}
