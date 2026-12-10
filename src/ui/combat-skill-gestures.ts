// Styled by combat-skill-button.css, which the buttons these gestures are bound to bring in.

/** A skill button held as a stick. Distances are CSS pixels from where the contact began. */
export interface SkillStickActions {
  /**
   * The contact moved. Returns where the thumb is drawn, or null while it rests in the dead
   * zone. `width` is the button's.
   */
  move(dx: number, dy: number, width: number): { x: number; y: number } | null;
  /** Lifted after it had left the dead zone. */
  release(dx: number, dy: number, width: number): void;
  /** Ended without a cast: interrupted, or the button turned off under the thumb. */
  cancel(): void;
}

/**
 * Taps and drags on skill buttons, one contact at a time. A button whose `stick` answers is held
 * as a stick: it follows the thumb inside a ring `stickView.travel` button widths around its
 * place. Once it has left the dead zone, lifting it casts: there is no zone to drop it on.
 */
export function createCombatSkillGestures<Slot>(
  dragThreshold: number,
  canStart: () => boolean,
  stickView?: { travel: number },
) {
  let gesture: {
    id: number;
    slot: Slot;
    x: number;
    y: number;
    dragged: boolean;
    button: HTMLButtonElement;
    stick?: SkillStickActions;
  } | null = null;
  let ring: HTMLElement | undefined;

  function paintStick(button: HTMLButtonElement, thumb: { x: number; y: number } | null) {
    if (!stickView) return;
    if (!ring) {
      ring = document.createElement('i');
      ring.className = 'combat-skill-stick';
      ring.setAttribute('aria-hidden', 'true');
      ring.hidden = true;
    }
    if (ring.hidden) {
      const reach = button.offsetWidth * stickView.travel;
      ring.style.left = button.offsetLeft - reach + 'px';
      ring.style.top = button.offsetTop - reach + 'px';
      ring.style.width = button.offsetWidth + 2 * reach + 'px';
      button.before(ring);
      ring.hidden = false;
    }
    const state = thumb ? 'aim' : 'cancel';
    if (button.dataset.stick !== state) button.dataset.stick = state;
    button.style.setProperty('--thumb-x', (thumb?.x ?? 0) + 'px');
    button.style.setProperty('--thumb-y', (thumb?.y ?? 0) + 'px');
  }

  /** Let go of the contact and put the button back. Returns the gesture that ended. */
  function finish() {
    const contact = gesture;
    gesture = null;
    if (!contact) return null;
    if (contact.button.hasPointerCapture(contact.id))
      contact.button.releasePointerCapture(contact.id);
    if (contact.stick && contact.dragged) {
      delete contact.button.dataset.stick;
      contact.button.style.removeProperty('--thumb-x');
      contact.button.style.removeProperty('--thumb-y');
      if (ring) ring.hidden = true;
    }
    return contact;
  }

  function end() {
    const contact = finish();
    if (contact?.dragged) contact.stick?.cancel();
  }

  function bind(
    button: HTMLButtonElement,
    slot: Slot,
    actions: {
      tap(): void;
      dragOut(event: PointerEvent): void;
      activate(): void;
      /** The stick this button is held as now. Absent for a button that is only tapped. */
      stick?(): SkillStickActions | undefined;
    },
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
        stick: actions.stick?.(),
      };
      button.setPointerCapture(event.pointerId);
    };
    function track(event: PointerEvent) {
      if (gesture?.id !== event.pointerId || gesture.slot !== slot) return;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!gesture.stick) {
        if (Math.hypot(dx, dy) > dragThreshold) gesture.dragged = true;
        return;
      }
      const thumb = gesture.stick.move(dx, dy, button.offsetWidth);
      if (thumb) gesture.dragged = true;
      if (gesture.dragged) paintStick(button, thumb);
    }
    button.onpointermove = track;
    button.onpointerup = (event) => {
      if (gesture?.id !== event.pointerId || gesture.slot !== slot) return;
      track(event);
      const { dragged, stick, x, y } = finish()!;
      if (stick) {
        if (dragged && button.disabled) stick.cancel();
        else if (dragged) stick.release(event.clientX - x, event.clientY - y, button.offsetWidth);
        else if (!button.disabled) actions.tap();
        return;
      }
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
  return {
    bind,
    end,
    isActive: (slot: Slot) => gesture?.slot === slot,
    /** Whether a button is held as a stick out of its dead zone. */
    aiming: () => !!gesture?.stick && gesture.dragged,
  };
}
