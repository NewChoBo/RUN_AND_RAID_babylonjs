import './styles/combat-skill-button.css';
import { t } from '#content/locales/locale.ts';
import { element, uiButton } from './elements.ts';

export function createCombatJumpButton(
  parent: HTMLElement,
  text: string,
  jump: (held?: boolean) => void,
) {
  const button = uiButton('');
  button.classList.add('combat-jump-button');
  const label = element('span', button, text);
  parent.append(button);
  let pointer: number | undefined;
  let holdControl = false;
  let held = false;

  function release() {
    const id = pointer;
    pointer = undefined;
    if (id !== undefined && button.hasPointerCapture(id)) button.releasePointerCapture(id);
    if (held) {
      held = false;
      jump(false);
    }
  }

  button.onpointerdown = (event) => {
    if (event.button !== 0 || button.hidden || button.disabled || pointer !== undefined) return;
    button.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    if (holdControl) {
      held = true;
      jump(true);
    }
  };
  button.onpointercancel = button.onlostpointercapture = (event) => {
    if (pointer === event.pointerId) release();
  };
  button.onpointerup = (event) => {
    if (pointer !== event.pointerId) return;
    const tapped =
      !held &&
      !button.disabled &&
      event.button === 0 &&
      button.contains(document.elementFromPoint(event.clientX, event.clientY));
    release();
    if (tapped) jump();
  };
  button.onclick = (event) => {
    if (event.detail === 0 && !button.hidden && !button.disabled) jump();
  };

  return {
    button,
    label,
    get held() {
      return held;
    },
    setHoldControl(enabled: boolean) {
      holdControl = enabled;
    },
    /**
     * Name the button. A jet is held rather than tapped: with `fuel`, from 0 to 1, the button is
     * read out as held and says how much fuel is left.
     */
    show(text: string, fuel?: number) {
      if (label.textContent !== text) label.textContent = text;
      const spoken =
        fuel === undefined
          ? text
          : `${t('combat', 'jetHold')} · ${t('combat', 'jetFuel')} ${Math.round(100 * fuel)}%`;
      if (button.getAttribute('aria-label') !== spoken) button.setAttribute('aria-label', spoken);
    },
    setHidden(hidden: boolean) {
      button.hidden = hidden;
      if (hidden) release();
    },
    release,
  };
}
