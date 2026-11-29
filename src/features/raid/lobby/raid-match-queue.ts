import { raidText as t } from '../../../content/locales/run-and-raid.ts';

export function createRaidMatchQueue(button: HTMLButtonElement, cancel: () => void) {
  const clock = button.querySelector('time')!;
  const label = t('quickSearching');
  button.querySelector('span')!.textContent = label;
  button.title = t('cancelMatch');
  button.setAttribute('aria-label', `${label} · ${button.title}`);
  button.onclick = cancel;
  let timer: number | undefined;

  return {
    show() {
      if (timer !== undefined) return;
      const startedAt = performance.now();
      const paint = () => {
        const seconds = Math.floor((performance.now() - startedAt) / 1000);
        clock.dateTime = `PT${seconds}S`;
        clock.textContent = t('quickElapsed', { seconds });
      };
      paint();
      button.hidden = false;
      timer = window.setInterval(paint, 1000);
    },
    hide() {
      window.clearInterval(timer);
      timer = undefined;
      button.hidden = true;
    },
    focus() {
      button.focus({ preventScroll: true });
    },
  };
}
