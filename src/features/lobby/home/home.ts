import { getLocale, t } from '#content/locales/locale.ts';
import type { devLog } from './dev-log.ts';
import { installCarousel } from '../../../ui/carousel.ts';
import { uiBanner } from '../../../ui/banner.ts';
import { BANNERS_URL, readBannerDeck } from './banners.ts';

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
/** The log is the longest text in the lobby, so it is fetched after the lobby is shown. */
async function installDevLog() {
  const { devLog } = await import('./dev-log.ts');
  for (const entry of devLog) items.append(devLogButton(entry));
  const first = items.querySelector('button')!;
  first.click();
  document.querySelector('[data-home]')!.addEventListener('click', () => {
    first.click();
    items.scrollTop = 0;
  });
}
function devLogButton(entry: (typeof devLog)[number]) {
  const button = document.createElement('button');
  const tag = document.createElement('span');
  const summary = document.createElement('span');
  const time = document.createElement('time');
  const timestamp = entry.updatedAt.replace('T', ' ').replace('+09:00', ' KST');
  button.lang = 'ko';
  tag.lang = document.documentElement.lang;
  tag.textContent = t('ui', entry.tag);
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
  return button;
}
/** Slides come from a file beside the page, so they change without rebuilding the game. */
async function installBanner() {
  const root = document.querySelector<HTMLElement>('.banner')!;
  let intervalMs: number | undefined;
  try {
    const response = await fetch(BANNERS_URL, { cache: 'no-cache' });
    if (!response.ok) throw new Error(String(response.status));
    const deck = readBannerDeck(await response.json(), getLocale());
    if (deck.banners.length) {
      intervalMs = deck.intervalMs;
      root
        .querySelector('.ui-carousel-track')!
        .replaceChildren(
          ...deck.banners.map((banner, index) =>
            uiBanner(banner, index ? { lazy: true } : { heading: 'h1' }),
          ),
        );
    }
  } catch (error) {
    console.warn('Lobby banners could not be read; the built-in banner stays.', error);
  }
  installCarousel(root, {
    slideLabel: (page, count) => t('ui', 'bannerSlide', { page, count }),
    intervalMs,
  });
}
void installBanner();
void installDevLog();
for (const button of document.querySelectorAll('[data-wip]')) {
  button.addEventListener('click', () => notify(t('ui', 'notAvailable')));
}
document
  .querySelector('#details')!
  .addEventListener('click', () =>
    notify(subject.textContent + '\n' + date.textContent + '\n\n' + body.textContent, 'ko'),
  );
