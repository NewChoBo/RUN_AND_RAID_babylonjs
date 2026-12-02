import './styles/touch-pad.css';

type PadLayout =
  | { shape: 'disc'; analog?: boolean }
  | { shape: 'semicircle'; surface: HTMLElement; moveLabel: string; walkLabel: string };

// Capture one thumb independently of any look or skill gesture on the other side.
export function createTouchPad(
  label: string,
  layout: PadLayout,
  move: (x: number, y: number, sprint: boolean, yaw: number) => void,
) {
  const pad = document.createElement('div');
  pad.className = 'touch-pad';
  pad.dataset.shape = layout.shape;
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', label);
  const puck = document.createElement('i');
  const legend = document.createElement('span');
  if (layout.shape === 'semicircle') {
    puck.textContent = layout.moveLabel;
    puck.setAttribute('aria-hidden', 'true');
  }
  legend.textContent = layout.shape === 'semicircle' ? layout.walkLabel : '⌄';
  legend.setAttribute('aria-hidden', 'true');
  pad.append(puck, legend);
  const surface = layout.shape === 'semicircle' ? layout.surface : pad;
  let pointer: number | null = null;
  let rect: DOMRect,
    neutralX = 0,
    neutralY = 0,
    lastX = 0,
    lastY = 0,
    lastSprint = false,
    lastYaw = 0;
  function axes(x: number, y: number, sprint = false, yaw = 0) {
    if (x === lastX && y === lastY && sprint === lastSprint && yaw === lastYaw) return;
    lastSprint = sprint;
    lastX = x;
    lastY = y;
    lastYaw = yaw;
    move(x, y, sprint, yaw);
  }
  function track(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    // Both input axes share a circular radius. Only the chase puck's display is clipped at the top.
    const semicircle = layout.shape === 'semicircle';
    const travelX = rect.width * (semicircle ? 0.38 : 0.31);
    const travelY = rect.height * (semicircle ? 0.54 : 0.31);
    const x = (e.clientX - neutralX) / (semicircle ? travelX : rect.width * 0.39);
    const y = (e.clientY - neutralY) / (semicircle ? travelX : rect.height * 0.39);
    const distance = Math.hypot(x, y);
    const length = Math.max(1, distance);
    const displayY = semicircle ? Math.max(0, y) : y;
    puck.style.transform = `translate(calc(-50% + ${(x / length) * travelX}px), calc(-50% + ${(displayY / length) * travelY}px))`;
    if (semicircle) {
      const yaw = distance < 0.08 ? 0 : Math.atan2(x, -y);
      const brake = Math.min(1, (displayY * travelX) / (length * travelY));
      axes(x / length, brake, false, yaw);
    } else {
      // The disc drives the same directional actions as the chapter and arena keys.
      const axis = (v: number) => (v < -0.3 ? -1 : v > 0.3 ? 1 : 0);
      if (layout.analog && distance >= 0.2) axes(x / length, y / length);
      else if (layout.analog) axes(0, 0);
      else axes(axis(x), axis(y), y < -0.9);
    }
  }
  function reset() {
    const id = pointer;
    pointer = null;
    if (id !== null && surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    puck.style.transform = '';
    if (layout.shape === 'semicircle') {
      pad.style.removeProperty('--contact-x');
      pad.style.removeProperty('--contact-y');
    }
    pad.classList.remove('held');
    axes(0, 0);
  }
  surface.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pad.hidden) return;
    if (layout.shape === 'semicircle') {
      const bounds = surface.getBoundingClientRect();
      if (e.clientX >= bounds.left + bounds.width / 2) return;
      e.preventDefault();
      if (pointer !== null) return;
      // The pad can sit inside the screen edge while steering stays relative to the touch.
      pad.style.setProperty('--contact-x', e.clientX + 'px');
      pad.style.setProperty('--contact-y', e.clientY + 'px');
    } else {
      if (pointer !== null) return;
      e.preventDefault();
    }
    pad.classList.add('held');
    rect = pad.getBoundingClientRect();
    if (layout.shape === 'semicircle') {
      neutralX = e.clientX;
      neutralY = e.clientY;
    } else {
      neutralX = rect.left + rect.width / 2;
      neutralY = rect.top + rect.height / 2;
    }
    pointer = e.pointerId;
    surface.setPointerCapture(pointer);
    track(e);
  });
  surface.addEventListener('pointermove', track);
  function release(e: PointerEvent) {
    if (e.pointerId === pointer) reset();
  }
  surface.addEventListener('pointerup', release);
  surface.addEventListener('pointercancel', release);
  surface.addEventListener('lostpointercapture', release);
  return { pad, reset };
}
