import './styles/combat-skill-button.css';
import { t } from '#content/locales/locale.ts';
import { element, uiButton } from './elements.ts';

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

const aimLabels = {
  pulse: 'typeInstant',
  direction: 'typeDirection',
  field: 'typeGround',
  leap: 'typeGround',
  target: 'typeTarget',
  ward: 'typeTarget',
} as const;
/** How a skill is aimed. The caller passes the kind the game gives the skill. */
type SkillAimKind = keyof typeof aimLabels;

export function paintSkillAimKind(button: HTMLButtonElement, kind: SkillAimKind) {
  if (button.dataset.kind !== kind) button.dataset.kind = kind;
  return t('ui', aimLabels[kind]);
}

export function createCombatSkillGestures<Slot>(dragThreshold: number, canStart: () => boolean) {
  let gesture: {
    id: number;
    slot: Slot;
    x: number;
    y: number;
    dragged: boolean;
    button: HTMLButtonElement;
  } | null = null;

  function end() {
    const contact = gesture;
    gesture = null;
    if (contact?.button.hasPointerCapture(contact.id))
      contact.button.releasePointerCapture(contact.id);
  }

  function bind(
    button: HTMLButtonElement,
    slot: Slot,
    actions: { tap(): void; dragOut(event: PointerEvent): void; activate(): void },
  ) {
    button.onpointerdown = (event) => {
      if (gesture || !canStart() || event.button !== 0 || button.disabled) return;
      event.preventDefault();
      gesture = {
        id: event.pointerId,
        slot,
        x: event.clientX,
        y: event.clientY,
        dragged: false,
        button,
      };
      button.setPointerCapture(event.pointerId);
    };
    function track(event: PointerEvent) {
      if (gesture?.id !== event.pointerId || gesture.slot !== slot) return;
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > dragThreshold)
        gesture.dragged = true;
    }
    button.onpointermove = track;
    button.onpointerup = (event) => {
      if (gesture?.id !== event.pointerId || gesture.slot !== slot) return;
      track(event);
      const dragged = gesture.dragged;
      end();
      if (button.disabled) return;
      if (!button.contains(document.elementFromPoint(event.clientX, event.clientY)))
        actions.dragOut(event);
      else if (!dragged) actions.tap();
    };
    button.onpointercancel = button.onlostpointercapture = (event) => {
      if (gesture?.id === event.pointerId) end();
    };
    button.onclick = (event) => {
      if (event.detail === 0 && !gesture && canStart()) actions.activate();
    };
  }
  return { bind, end, isActive: (slot: Slot) => gesture?.slot === slot };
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
