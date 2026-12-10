import './styles/combat-skill-button.css';
import { element, uiButton } from './elements.ts';
import { uiText } from './text.ts';

export function createCombatSkillButton(parent: HTMLElement, label: string, action?: () => void) {
  const button = uiButton('', { action });
  button.classList.add('combat-skill-button');
  const art = element('img', button);
  art.className = 'combat-skill-art';
  art.alt = '';
  art.hidden = true;
  const charge = element('small', button);
  const name = element('span', button, label);
  parent.append(button);
  return { button, art, charge, name };
}

export function paintSkillCooldown(button: HTMLButtonElement, active: boolean, degrees: number) {
  button.toggleAttribute('data-cooling', active);
  const angle = degrees + 'deg';
  if (button.style.getPropertyValue('--cooldown') !== angle)
    button.style.setProperty('--cooldown', angle);
}

/**
 * A bar beside an ultimate's button that fills as rage gathers. `paint` takes the rage in
 * percent, or `null` for a skill that spends none, which hides the bar, and returns the words
 * a screen reader adds to the button's label.
 */
export function addSkillRageMeter(button: HTMLButtonElement) {
  const meter = element('span', button);
  meter.className = 'combat-skill-rage';
  meter.setAttribute('aria-hidden', 'true');
  return {
    paint(rage: number | null, ready: boolean) {
      button.toggleAttribute('data-rage', rage !== null);
      if (rage === null) return '';
      const fill = rage + '%';
      if (meter.style.getPropertyValue('--rage-fill') !== fill)
        meter.style.setProperty('--rage-fill', fill);
      const words = t('ui', 'rage') + ' ' + Math.floor(rage) + '%';
      return ready ? words + ' · ' + t('aim', 'ready') : words;
    },
  };
}

const aimLabels = {
  pulse: 'instant',
  direction: 'direction',
  field: 'ground',
  leap: 'ground',
  target: 'target',
  ward: 'target',
} as const;
/** How a skill is aimed. The caller passes the kind the game gives the skill. */
type SkillAimKind = keyof typeof aimLabels;

export function paintSkillAimKind(button: HTMLButtonElement, kind: SkillAimKind) {
  if (button.dataset.kind !== kind) button.dataset.kind = kind;
  return uiText().aim[aimLabels[kind]];
}

/** Captured pointer input still activates while another thumb is steering. */
export function bindCombatTap(button: HTMLButtonElement, action: () => void) {
  button.onpointerdown = (event) => {
    if (event.button === 0 && !button.disabled) button.setPointerCapture(event.pointerId);
  };
  button.onpointerup = (event) => {
    if (
      event.button === 0 &&
      !button.disabled &&
      button.hasPointerCapture(event.pointerId) &&
      button.contains(document.elementFromPoint(event.clientX, event.clientY))
    )
      action();
  };
  button.onclick = (event) => {
    if (event.detail === 0 && !button.disabled) action();
  };
}
