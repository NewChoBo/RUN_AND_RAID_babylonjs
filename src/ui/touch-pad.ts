import './styles/touch-pad.css';

interface StickOptions {
  shape: 'disc' | 'semicircle';
  response: 'linear' | 'steering';
  legend?: string;
  puckLabel?: string;
  signal?: AbortSignal;
}

interface MovementStickOptions extends StickOptions {
  allowMouse?: boolean;
  enabled?: () => boolean;
}

type Move = (x: number, y: number, yaw: number, strength: number) => void;

// Movement starts at the first contact on the left half of the play surface.
export function createMovementStick(
  label: string,
  surface: HTMLElement,
  options: MovementStickOptions,
  move: Move,
) {
  return createStick(label, options, move, {
    surface,
    canStart(event) {
      if (!options.allowMouse && event.pointerType !== 'touch') return false;
      if (options.enabled?.() === false) return false;
      const bounds = surface.getBoundingClientRect();
      return event.clientX < bounds.left + bounds.width / 2;
    },
  });
}

export function createAimStick(label: string, move: Move, signal: AbortSignal) {
  return createStick(label, { shape: 'disc', response: 'linear', legend: label, signal }, move);
}

function createStick(
  label: string,
  options: StickOptions,
  move: Move,
  contact?: { surface: HTMLElement; canStart(event: PointerEvent): boolean },
) {
  const pad = document.createElement('div');
  pad.className = 'touch-pad';
  pad.dataset.shape = options.shape;
  if (contact) pad.dataset.anchor = 'contact';
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', label);
  const puck = document.createElement('i');
  const legend = document.createElement('span');
  puck.textContent = options.puckLabel ?? '';
  puck.setAttribute('aria-hidden', 'true');
  legend.textContent = options.legend ?? '⌄';
  legend.setAttribute('aria-hidden', 'true');
  pad.append(puck, legend);
  const surface = contact?.surface ?? pad;
  const semicircle = options.shape === 'semicircle';
  const listeners = { signal: options.signal };
  let active: { id: number; x: number; y: number; width: number; height: number } | undefined;
  let lastX = 0;
  let lastY = 0;
  let lastYaw = 0;
  let lastStrength = 0;
  function axes(x: number, y: number, yaw = 0, strength = 0) {
    if (x === lastX && y === lastY && yaw === lastYaw && strength === lastStrength) return;
    lastX = x;
    lastY = y;
    lastYaw = yaw;
    lastStrength = strength;
    move(x, y, yaw, strength);
  }
  function track(e: PointerEvent) {
    if (!active || e.pointerId !== active.id) return;
    const travelX = active.width * (semicircle ? 0.38 : 0.31);
    const travelY = active.height * (semicircle ? 0.54 : 0.31);
    const x = (e.clientX - active.x) / (semicircle ? travelX : active.width * 0.39);
    const y = (e.clientY - active.y) / (semicircle ? travelX : active.height * 0.39);
    const distance = Math.hypot(x, y);
    const length = Math.max(1, distance);
    const displayY = semicircle ? Math.max(0, y) : y;
    puck.style.transform = `translate(calc(-50% + ${(x / length) * travelX}px), calc(-50% + ${(displayY / length) * travelY}px))`;
    if (options.response === 'steering') {
      const yaw = distance < 0.08 ? 0 : Math.atan2(x, -y);
      const brake = Math.min(1, (Math.max(0, y) * travelX) / (length * travelY));
      axes(x / length, brake, yaw, distance < 0.08 ? 0 : Math.min(1, distance));
    } else if (distance >= 0.2) axes(x / length, y / length);
    else axes(0, 0);
  }
  function reset() {
    const previous = active;
    active = undefined;
    if (previous && surface.hasPointerCapture(previous.id))
      surface.releasePointerCapture(previous.id);
    puck.style.transform = '';
    if (contact) {
      pad.style.removeProperty('--contact-x');
      pad.style.removeProperty('--contact-y');
    }
    pad.classList.remove('held');
    axes(0, 0);
  }
  surface.addEventListener(
    'pointerdown',
    (e) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        pad.hidden ||
        pad.inert ||
        (contact && !contact.canStart(e))
      )
        return;
      if (active) {
        if (contact) e.preventDefault();
        return;
      }
      const rect = pad.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        return;
      }
      active = {
        id: e.pointerId,
        x: contact ? e.clientX : rect.left + rect.width / 2,
        y: contact ? e.clientY : rect.top + rect.height / 2,
        width: rect.width,
        height: rect.height,
      };
      if (contact) {
        // Edge clamping may move the artwork while movement still uses the first contact.
        pad.style.setProperty('--contact-x', active.x + 'px');
        pad.style.setProperty('--contact-y', active.y + 'px');
      }
      pad.classList.add('held');
      e.preventDefault();
      if (!contact) track(e);
    },
    listeners,
  );
  surface.addEventListener('pointermove', track, listeners);
  function release(e: PointerEvent) {
    if (e.pointerId === active?.id) reset();
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    surface.addEventListener(event, release, listeners);
  options.signal?.addEventListener('abort', reset, { once: true });
  return { pad, reset };
}
