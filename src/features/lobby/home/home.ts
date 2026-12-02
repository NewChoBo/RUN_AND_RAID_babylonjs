import { devLog } from './dev-log.ts';
import { translate } from '#content/locales/locale.ts';

const items = document.querySelector<HTMLElement>('#items')!;
const subject = document.querySelector<HTMLElement>('#subject')!;
const date = document.querySelector<HTMLTimeElement>('#post-date')!;
const body = document.querySelector<HTMLElement>('#body')!;
const message = document.querySelector<HTMLDialogElement>('#message')!;
function notify(text: string, lang = document.documentElement.lang) {
  const label = document.querySelector<HTMLElement>('#message-text')!;
  label.lang = lang;
  label.textContent = text;
  message.showModal();
}
for (const entry of devLog) {
  const button = document.createElement('button');
  const tag = document.createElement('span');
  const summary = document.createElement('span');
  const time = document.createElement('time');
  const timestamp = entry.updatedAt.replace('T', ' ').replace('+09:00', ' KST');
  button.lang = 'ko';
  tag.lang = document.documentElement.lang;
  tag.textContent = translate('ui', entry.tag);
  tag.dataset.kind = entry.tag;
  time.dateTime = entry.updatedAt;
  time.textContent = timestamp;
  summary.append(entry.title, time);
  button.append(tag, summary);
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    items.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    subject.textContent = entry.title;
    date.dateTime = entry.updatedAt;
    date.textContent = timestamp;
    body.textContent = entry.body;
    body.parentElement!.scrollTop = 0;
  };
  items.append(button);
}
const first = items.querySelector('button')!;
first.click();
document.querySelector('[data-home]')!.addEventListener('click', () => {
  first.click();
  items.scrollTop = 0;
});
for (const button of document.querySelectorAll('[data-wip]')) {
  button.addEventListener('click', () => notify(translate('ui', 'notAvailable')));
}
document
  .querySelector('#details')!
  .addEventListener('click', () =>
    notify(subject.textContent + '\n' + date.textContent + '\n\n' + body.textContent, 'ko'),
  );
