import { translate } from '#content/locales/locale.ts';
import { canRequestLandscape, requestLandscape } from '../../platform/browser/device/landscape.ts';
import {
  isRaidScreenHash,
  landscapeFrame,
} from '../../platform/browser/navigation/game-navigation.ts';

const needsPlayableViewport = () =>
  isRaidScreenHash(location.hash) || location.hash === '#/survival';

const regular = { width: 568, height: 320 };
const compact = { width: 480, height: 216 };
const mobile = document.documentElement.hasAttribute('data-mobile');
const portrait = matchMedia('(orientation: portrait)');
const sizeQuery = ({ width, height }: typeof regular) =>
  `(min-width: ${width}px) and (min-height: ${height}px)`;

// Browser chrome can leave landscape phones with less than 320 CSS pixels of height.
// Gate gameplay on the layout viewport, the same space used by the canvas and HUD.
export const playableViewport = matchMedia(
  `(pointer: fine) and ${sizeQuery(regular)}, (orientation: landscape) and ${sizeQuery(regular)}, (any-pointer: coarse) and (orientation: landscape) and ${sizeQuery(compact)}`,
);

export function installViewportLimit(dialog: HTMLDialogElement) {
  const display = landscapeFrame()?.ownerDocument ?? document;
  const minimum = dialog.querySelector<HTMLElement>('#viewport-minimum');
  const rotate = dialog.querySelector<HTMLButtonElement>('#viewport-rotate');
  const expand = dialog.querySelector<HTMLButtonElement>('#viewport-expand');
  const instructions = dialog.querySelector<HTMLElement>('#viewport-instructions');
  const heading = dialog.querySelector<HTMLElement>('#viewport-heading');
  const message = dialog.querySelector<HTMLElement>('#viewport-orientation-status');
  if (!minimum || !rotate || !expand || !message || !heading || !instructions)
    throw new Error('Missing viewport controls');
  const regularHeading = heading.textContent;
  const portraitHelp = instructions.textContent;

  const update = () => {
    if (!needsPlayableViewport() || playableViewport.matches) {
      if (dialog.open) dialog.close();
      message.textContent = '';
      return;
    }
    const mobilePortrait = mobile && portrait.matches;
    const target = mobile ? compact : regular;
    minimum.textContent = translate('startup', 'viewportMinimum', {
      width: innerWidth,
      height: innerHeight,
      minWidth: target.width,
      minHeight: target.height,
    });
    heading.textContent = mobilePortrait ? translate('startup', 'turnToPlay') : regularHeading;
    instructions.textContent = mobilePortrait
      ? portraitHelp
      : translate('startup', mobile ? 'landscapeRoom' : 'windowRoom');
    rotate.hidden = !mobilePortrait || !canRequestLandscape();
    expand.hidden = !display.fullscreenEnabled || !!display.fullscreenElement;
    if (!dialog.open) dialog.showModal();
  };

  rotate.onclick = async () => {
    rotate.disabled = true;
    message.textContent = '';
    const accepted = await requestLandscape();
    rotate.disabled = false;
    if (!accepted && dialog.open && portrait.matches)
      message.textContent = translate('startup', 'rotateManually');
  };
  expand.onclick = async () => {
    expand.disabled = true;
    message.textContent = '';
    try {
      await display.documentElement.requestFullscreen();
    } catch {
      message.textContent = translate('startup', 'fullscreenUnavailable');
    } finally {
      expand.disabled = false;
      update();
    }
  };

  dialog.addEventListener('cancel', (event) => event.preventDefault());
  playableViewport.addEventListener('change', update);
  portrait.addEventListener('change', () => {
    message.textContent = '';
    update();
  });

  // The outer document outlives this game. Release its listener when the frame navigates.
  window.addEventListener('pageshow', () => {
    display.addEventListener('fullscreenchange', update);
    update();
  });
  display.addEventListener('fullscreenchange', update);
  window.addEventListener('pagehide', () =>
    display.removeEventListener('fullscreenchange', update),
  );
  window.addEventListener('resize', update);
  window.addEventListener('hashchange', update);
  update();
  // Installed apps and some tabs can rotate on launch without a fullscreen gesture.
  if (needsPlayableViewport() && portrait.matches && mobile) void requestLandscape();
}
