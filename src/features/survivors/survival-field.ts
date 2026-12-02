import './survival-field.css';
import { survivalText as t } from '#content/locales/survivors.ts';
import { uiText } from '#content/locales/ui.ts';
import { moveSurvivor, SURVIVAL_TICK_RATE } from '#game/survivors/field-movement.ts';
import { FixedTickStepper } from '#game/session/fixed-tick-stepper.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createTouchPad } from '../../ui/touch-pad.ts';
import { playableViewport } from '../launch/viewport-limit.ts';

const controls = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowLeft',
  'ArrowDown',
  'ArrowRight',
]);

export function openSurvivalField(signal: AbortSignal, exit: () => void) {
  const screen = element('main', document.body);
  screen.className = 'survival-field';
  const title = uiText('experimentOpenField');
  screen.setAttribute('aria-label', title);
  const canvas = element('canvas', screen);
  canvas.setAttribute('aria-label', t('field'));
  const toolbar = element('header', screen);
  toolbar.className = 'survival-field-toolbar ui-surface';
  const back = uiButton(t('exit'), { action: exit, variant: 'compact' });
  toolbar.append(back);
  element('strong', toolbar, title);
  element('span', toolbar, t('keyboard')).className = 'survival-field-keys';
  const status = element('output', screen, t('loading'));
  status.className = 'survival-field-status ui-surface';
  const keys = new Set<string>();
  let touchX = 0;
  let touchY = 0;
  const touch = createTouchPad(t('movement'), { shape: 'disc' }, (x, y) => {
    touchX = x;
    touchY = y;
  });
  touch.pad.hidden = true;
  screen.append(touch.pad);
  back.focus({ preventScroll: true });

  function clearInput() {
    keys.clear();
    touch.reset();
  }
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', clearInput, { signal });
  playableViewport.addEventListener('change', clearInput, { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (!controls.has(event.code) || !playableViewport.matches) return;
      event.preventDefault();
      keys.add(event.code);
    },
    { signal },
  );
  window.addEventListener('keyup', (event) => keys.delete(event.code), { signal });

  const clock = new FixedTickStepper();
  let previousTime: number | undefined;
  let motionTime = 0;
  let current = { x: 0, z: 0 };
  let previous = current;
  const active = () => playableViewport.matches && !document.hidden;
  const pressed = (first: string, second: string) => Number(keys.has(first) || keys.has(second));
  signal.addEventListener(
    'abort',
    () => {
      clearInput();
      screen.remove();
    },
    { once: true },
  );
  void import('../../platform/babylon/survivors/field-view.ts')
    .then(async ({ createSurvivalView, fieldDirection }) => {
      if (signal.aborted) return;
      const view = await createSurvivalView(canvas, signal);
      if (signal.aborted) return;
      status.hidden = true;
      touch.pad.hidden = false;
      const resize = new ResizeObserver(view.resize);
      resize.observe(canvas);
      signal.addEventListener('abort', () => resize.disconnect(), { once: true });
      view.start(() => {
        const now = performance.now();
        const dt = active() ? Math.min(0.1, (now - (previousTime ?? now)) / 1000) : 0;
        previousTime = now;
        if (!active()) return;
        motionTime += dt;
        const direction = fieldDirection(
          touchX + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
          -touchY + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'),
        );
        const blend = clock.advance(dt * SURVIVAL_TICK_RATE, active, () => {
          previous = current;
          current = moveSurvivor(current, direction);
        });
        const delta = { x: current.x - previous.x, z: current.z - previous.z };
        view.draw(
          { x: previous.x + delta.x * blend, z: previous.z + delta.z * blend },
          delta,
          motionTime,
          dt,
        );
      });
    })
    .catch((error: unknown) => {
      if (signal.aborted) return;
      console.error(error);
      status.textContent = t('error');
      status.setAttribute('role', 'alert');
    });
}
