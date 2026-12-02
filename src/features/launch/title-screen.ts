import { translate } from '#content/locales/locale.ts';

export const launchScreen = document.querySelector<HTMLDialogElement>('#launch-splash')!;
const start = launchScreen.querySelector<HTMLButtonElement>('#title-start')!;
const status = launchScreen.querySelector<HTMLElement>('#launch-status')!;
const progress = launchScreen.querySelector<HTMLProgressElement>('#launch-progress')!;
const loading = launchScreen.querySelector<HTMLElement>('#launch-loading')!;

async function decodeArtwork(image: HTMLImageElement) {
  try {
    await image.decode();
    return true;
  } catch {
    return image.complete && image.naturalWidth > 0;
  }
}

export async function showTitleScreen(enter: () => void) {
  const illustration = launchScreen.querySelector<HTMLImageElement>('#title-illustration')!;
  // Both images already download from the initial HTML. Count completed work, independent of
  // download speed or cache hits. A missing decorative asset must not lock the lobby.
  launchScreen.dataset.stage = 'art';
  progress.value = 1;
  status.textContent = translate('startup', 'loadingTitleArt');
  if (!(await decodeArtwork(illustration))) {
    illustration.hidden = true;
    launchScreen.querySelector<HTMLElement>('#title-art-fallback')!.hidden = false;
  }
  if (!launchScreen.open || document.documentElement.classList.contains('launch-error')) return;
  launchScreen.dataset.stage = 'lobby';
  progress.value = 2;
  status.textContent = translate('startup', 'loadingLobbyArt');
  await decodeArtwork(document.querySelector<HTMLImageElement>('.banner-art')!);
  if (!launchScreen.open || document.documentElement.classList.contains('launch-error')) return;
  progress.value = 3;
  launchScreen.dataset.stage = 'ready';
  loading.hidden = true;
  start.hidden = false;
  start.addEventListener('keydown', (event) => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      return;
    }
    if (event.key === 'Tab' && !start.hasAttribute('data-keyboard-focus')) {
      // The button is already focused for Enter/Space. Let the first Tab reveal
      // that focus, then allow subsequent Tab presses to navigate normally.
      event.preventDefault();
      start.dataset.keyboardFocus = '';
    }
  });
  start.addEventListener(
    'click',
    (event) => {
      if (!launchScreen.open || launchScreen.dataset.stage !== 'ready' || start.disabled) return;
      start.disabled = true;
      if (event.detail > 0) {
        // A double tap can land on a lobby control revealed by the first tap.
        const finishTap = (next: MouseEvent) => {
          if (next.detail > 1) {
            next.preventDefault();
            next.stopImmediatePropagation();
          } else {
            document.removeEventListener('click', finishTap, true);
          }
        };
        document.addEventListener('click', finishTap, true);
      }
      enter();
    },
    { once: true },
  );
  start.focus({ preventScroll: true });
}

export function showLaunchError() {
  document.documentElement.classList.add('launch-error');
  launchScreen.dataset.stage = 'error';
  if (!launchScreen.open) launchScreen.showModal();
  launchScreen.querySelector<HTMLButtonElement>('.loading-recovery button')!.focus();
}
