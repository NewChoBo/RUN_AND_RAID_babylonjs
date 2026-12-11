/** A slide number wrapped into `0..count-1`, so stepping past either end comes round. */
export function wrapSlide(index: number, count: number) {
  return ((index % count) + count) % count;
}

/**
 * The slide a drag that began on `from` settles on: a pull past `threshold` of the width turns
 * one slide against the pull, and a drag stops at the ends instead of coming round.
 */
export function slideAfterDrag(
  from: number,
  count: number,
  dx: number,
  width: number,
  threshold = 0.15,
) {
  const step = Math.abs(dx) > width * threshold ? -Math.sign(dx) : 0;
  return Math.min(Math.max(0, from + step), count - 1);
}

export interface CarouselOptions {
  /** Spoken name of the dot that shows slide `slide` (one-based) of `count`. */
  slideLabel(slide: number, count: number): string;
  /** How long a slide stays before the next one comes by itself. Zero keeps it still. */
  intervalMs?: number;
}

const SETTLE_MS = 120;
const DRAG_START_PX = 6;

/**
 * Turn `root` into a carousel: each child of its `.ui-carousel-track` is one slide. Touch swipes
 * scroll the track natively, a mouse drags it, the dots and arrow keys jump, and slides rotate by
 * themselves while nobody is holding, hovering or focusing the carousel.
 */
export function installCarousel(
  root: HTMLElement,
  { slideLabel, intervalMs = 6000 }: CarouselOptions,
) {
  const track = root.querySelector<HTMLElement>('.ui-carousel-track')!;
  const slides = [...track.children] as HTMLElement[];
  const count = slides.length;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const dots = document.createElement('div');
  dots.className = 'ui-carousel-dots';
  const buttons = slides.map((_, index) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.setAttribute('aria-label', slideLabel(index + 1, count));
    dot.addEventListener('click', () => show(index));
    dots.append(dot);
    return dot;
  });
  if (count > 1) root.append(dots);

  let current = -1;
  /** The slide a jump is scrolling to; scroll positions on the way there do not move the dots. */
  let target: number | null = null;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let rotation: ReturnType<typeof setTimeout> | undefined;
  let hovered = false;
  let held = false;
  let dragging = false;

  function mark(index: number) {
    if (index === current) return;
    current = index;
    slides.forEach((slide, at) => {
      // Links on slides out of view stay out of the tab order.
      slide.inert = at !== index;
    });
    buttons.forEach((dot, at) => {
      if (at === index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    rotate();
  }

  function show(index: number) {
    const next = wrapSlide(index, count);
    target = next;
    track.scrollTo({
      left: next * track.clientWidth,
      behavior: reducedMotion.matches ? 'instant' : 'smooth',
    });
    mark(next);
    rotate();
    settled();
  }

  function settled() {
    clearTimeout(settle);
    settle = setTimeout(() => {
      target = null;
      if (!dragging) delete track.dataset.dragging;
    }, SETTLE_MS);
  }

  function rotate() {
    clearTimeout(rotation);
    if (count < 2 || intervalMs <= 0 || reducedMotion.matches) return;
    rotation = setTimeout(() => {
      const idle =
        !hovered &&
        !held &&
        !document.hidden &&
        track.clientWidth > 0 &&
        !root.closest('[inert]') &&
        !root.contains(document.activeElement);
      if (idle) show(current + 1);
      rotate();
    }, intervalMs);
  }

  track.addEventListener(
    'scroll',
    () => {
      if (target === null && track.clientWidth > 0) {
        mark(Math.min(Math.round(track.scrollLeft / track.clientWidth), count - 1));
        // A swipe by hand starts the wait for the next turn over, even back onto the same slide.
        rotate();
      }
      settled();
    },
    { passive: true },
  );

  root.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') hovered = true;
  });
  root.addEventListener('pointerleave', () => {
    hovered = false;
  });
  root.addEventListener('pointerdown', () => {
    held = true;
    // A swipe takes over from a jump that is still scrolling.
    target = null;
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    addEventListener(type, () => {
      if (!held) return;
      held = false;
      rotate();
    });
  }

  // Touch scrolls the track by itself; a mouse has to drag it.
  let suppressClick = false;
  track.addEventListener('pointerdown', (press) => {
    if (press.pointerType !== 'mouse' || press.button !== 0) return;
    const from = current;
    const startLeft = track.scrollLeft;
    const move = (event: PointerEvent) => {
      const dx = event.clientX - press.clientX;
      if (!dragging) {
        if (Math.abs(dx) < DRAG_START_PX) return;
        dragging = true;
        clearTimeout(settle);
        track.dataset.dragging = '';
        track.setPointerCapture(press.pointerId);
      }
      track.scrollLeft = startLeft - dx;
    };
    const end = (event: PointerEvent) => {
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', end);
      track.removeEventListener('pointercancel', end);
      if (!dragging) return;
      dragging = false;
      suppressClick = true;
      setTimeout(() => (suppressClick = false));
      const dx = event.type === 'pointerup' ? event.clientX - press.clientX : 0;
      show(slideAfterDrag(from, count, dx, track.clientWidth));
    };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
  });
  track.addEventListener('dragstart', (event) => event.preventDefault());
  // Letting go of a drag over a link must not follow it.
  track.addEventListener(
    'click',
    (event) => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );

  dots.addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    show(current + step);
    buttons[current]!.focus({ preventScroll: true });
  });

  // A resized track keeps showing the slide it was on.
  new ResizeObserver(() => {
    if (track.clientWidth > 0 && current >= 0) track.scrollLeft = current * track.clientWidth;
  }).observe(track);
  reducedMotion.addEventListener('change', rotate);

  mark(0);
  return { show };
}
