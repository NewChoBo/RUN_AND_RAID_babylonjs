const svgNamespace = 'http://www.w3.org/2000/svg';

export type UiIconName =
  | 'settings'
  | 'close'
  | 'more'
  | 'up'
  | 'down'
  | 'previous'
  | 'next'
  | 'pause'
  | 'restart'
  | 'download'
  | 'plus'
  | 'minus'
  | 'check'
  | 'chat'
  | 'external'
  | 'back'
  | 'sound'
  | 'muted'
  | 'kill'
  | 'sight'
  | 'death'
  | 'assist'
  | 'damage-magic'
  | 'damage-fire'
  | 'damage-ice'
  | 'damage-poison'
  | 'damage-lightning'
  | 'sword'
  | 'shield'
  | 'haste'
  | 'hourglass'
  | 'boot'
  | 'drop'
  | 'pierce'
  | 'magnet'
  | 'book'
  | 'heart'
  | 'aura';

export const uiIconHref = (name: UiIconName) => '#ui-' + name;

/** The surrounding control owns the accessible name, language and touch area. */
export function uiIcon(name: UiIconName) {
  const icon = document.createElementNS(svgNamespace, 'svg');
  icon.setAttribute('class', 'ui-icon');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const use = document.createElementNS(svgNamespace, 'use');
  use.setAttribute('href', uiIconHref(name));
  icon.append(use);
  return icon;
}

/**
 * An icon with its words beside it. A screen short of room may hide the words
 * (`.ui-button-label`); the button keeps its name either way. `icon` is a named icon or an
 * element such as a portrait.
 */
export function setButtonIconLabel(
  button: HTMLButtonElement,
  icon: UiIconName | Element,
  label: string,
) {
  button.classList.add('ui-icon-label-button');
  button.setAttribute('aria-label', label);
  const words = document.createElement('span');
  words.className = 'ui-button-label';
  words.textContent = label;
  button.replaceChildren(typeof icon === 'string' ? uiIcon(icon) : icon, words);
  return words;
}

export function setButtonIcon(button: HTMLButtonElement, name: UiIconName, label: string) {
  button.classList.add('ui-icon-button');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.replaceChildren(uiIcon(name));
}
