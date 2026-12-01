import { raidText as t } from '#content/locales/run-and-raid.ts';

export function createRaidMatchQueue(queue: HTMLElement, cancel: () => void) {
  const clock = queue.querySelector('time')!;
  const button = queue.querySelector('button')!;
  queue.querySelector('span')!.textContent = t('quickSearching');
  button.title = t('cancelMatch');
  button.setAttribute('aria-label', button.title);
  button.onclick = cancel;
  let timer: number | undefined;

  return {
    get active() {
      return timer !== undefined;
    },
    show() {
      if (timer !== undefined) return;
      const startedAt = performance.now();
      const paint = () => {
        const seconds = Math.floor((performance.now() - startedAt) / 1000);
        clock.dateTime = `PT${seconds}S`;
        clock.textContent = t('quickElapsed', { seconds });
      };
      paint();
      queue.hidden = false;
      timer = window.setInterval(paint, 1000);
    },
    hide() {
      window.clearInterval(timer);
      timer = undefined;
      queue.hidden = true;
    },
    focus() {
      button.focus({ preventScroll: true });
    },
  };
}
