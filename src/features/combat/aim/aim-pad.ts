import { t } from '#content/locales/locale.ts';
import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import type { CombatAim, Skill } from '#game/combat/combat-state.ts';
import type { ShotDirection } from '#game/combat/projectiles/projectile-contact.ts';
import { uiButton } from '../../../ui/elements.ts';

export type AimPoint = Pick<PointerEvent, 'clientX' | 'clientY'>;
export type AimInput = AimPoint | ShotDirection;
export type AimFeedback = CombatAim & {
  targetLabel?: string;
  limitedCursor?: AimPoint;
};
/** Whether the aim found nothing to cast at: no target picked, or none near an instant chain. */
export function missedAimTarget({ kind, status }: Pick<CombatAim, 'kind' | 'status'>) {
  return (
    ((kind === 'target' || kind === 'ward') &&
      (status === 'needTarget' || status === 'outOfRange')) ||
    (kind === 'pulse' && status === 'needTarget')
  );
}
export function aimFeedback(aim: AimFeedback) {
  const { status, distance, range, radius, kind } = aim;
  const state =
    status === 'invalidGround' && aim.leapPath
      ? t('aim', 'aimLeapBlocked')
      : aim.dash && status === 'needDirection'
        ? t('aim', 'needDashDirection')
        : kind === 'leap' && status === 'ready'
          ? t('aim', aim.landingImpact ? 'aimLeapLanding' : 'aimLeap')
          : kind === 'direction' && status === 'ready'
            ? t('aim', aim.dash ? 'aimDash' : 'aimDirection')
            : aim.allies !== undefined
              ? t('aim', 'aimGrove', { count: aim.count ?? 0, allies: aim.allies })
              : status === 'ready' && aim.count !== undefined
                ? t('aim', aim.count ? 'aimHits' : 'aimEmpty', { count: aim.count })
                : status === 'ready' && aim.targetLabel
                  ? t('aim', 'aimTarget', { target: aim.targetLabel })
                  : t('aim', status);
  const reach =
    distance === null || kind === 'pulse' || kind === 'direction'
      ? t('aim', 'aimRange', { range })
      : t('aim', 'aimDistance', {
          distance: (status === 'outOfRange' ? Math.ceil(distance * 10) / 10 : distance).toFixed(1),
          range,
        });
  let travel = reach;
  if (aim.flightDistances?.length) {
    const shortest = Math.min(...aim.flightDistances).toFixed(1);
    const longest = Math.max(...aim.flightDistances).toFixed(1);
    if (shortest !== range.toFixed(1) || longest !== shortest)
      travel +=
        ' · ' +
        t('aim', 'aimFlightDistance', {
          distance: shortest === longest ? shortest : shortest + '–' + longest,
        });
  }
  const metrics =
    radius && kind !== 'pulse'
      ? travel + ' · ' + t('aim', 'aimRadius', { radius: radius.toFixed(1) })
      : travel;
  return { state, metrics };
}
export interface AimActions {
  aimSensitivity(): number;
  preview(skill: Skill, input: AimInput): AimFeedback;
  clearPreview(): void;
  drop(skill: Skill, input: AimInput): boolean;
}

/** Start on the pad and follow its captured contact through release anywhere on screen. */
export class AimPad {
  readonly #layer = document.createElement('div');
  readonly #surface = uiButton('');
  readonly #stick = document.createElement('span');
  readonly #instruction = document.createElement('span');
  readonly #feedback = document.createElement('strong');
  readonly #metrics = document.createElement('span');
  readonly #cursor = document.createElement('i');
  readonly #actions: AimActions;
  readonly #onToggle: (open: boolean) => void;
  #slot: Skill | null = null;
  #name = '';
  #input: AimInput = { clientX: 0, clientY: 0 };
  #contact: { id: number; x: number; y: number; gain: number } | null = null;

  constructor(root: HTMLElement, actions: AimActions, onToggle: (open: boolean) => void) {
    this.#actions = actions;
    this.#onToggle = onToggle;
    this.#layer.className = 'combat-aim';
    this.#layer.hidden = true;
    this.#surface.className += ' combat-aim-pad';
    const readout = document.createElement('span');
    readout.className = 'combat-aim-readout';
    readout.append(this.#instruction, this.#feedback, this.#metrics);
    this.#stick.className = 'combat-aim-stick';
    this.#stick.hidden = true;
    this.#stick.setAttribute('aria-hidden', 'true');
    this.#surface.append(readout, this.#stick);
    this.#cursor.className = 'combat-aim-cursor';
    this.#cursor.style.setProperty('--aim-diameter', 2 * AIM_CONTROLS.targetRadiusPx + 'px');
    this.#cursor.setAttribute('aria-hidden', 'true');
    this.#layer.append(this.#surface, this.#cursor);
    root.append(this.#layer);
    this.#surface.onpointerdown = (e) => this.#start(e);
    this.#surface.onpointermove = (e) => this.#move(e);
    this.#surface.onpointerup = (e) => {
      const contact = this.#contact;
      if (contact?.id !== e.pointerId) return;
      this.#move(e);
      if (!this.confirm()) this.releaseContact();
    };
    this.#surface.onpointercancel = this.#surface.onlostpointercapture = (e) => {
      if (this.#contact?.id === e.pointerId) this.releaseContact();
    };
  }

  get skill() {
    return this.#slot;
  }

  confirm() {
    if (this.#slot === null || !this.#actions.drop(this.#slot, this.#input)) return false;
    this.close();
    return true;
  }

  adjust(x: number, y: number) {
    if (this.#slot === null || this.#contact) return;
    if ('dx' in this.#input) {
      const length = Math.hypot(x, y);
      if (!length) return;
      this.#input = { dx: x / length, dz: -y / length };
    } else {
      const bounds = this.#layer.getBoundingClientRect();
      this.#input = {
        clientX: Math.max(bounds.left, Math.min(bounds.right - 1, this.#input.clientX + x * 14)),
        clientY: Math.max(bounds.top, Math.min(bounds.bottom - 1, this.#input.clientY + y * 14)),
      };
    }
    this.refresh();
  }

  open(slot: Skill, name: string, kind: Exclude<CombatAim['kind'], 'pulse'>) {
    if (this.#slot !== null) return;
    this.#slot = slot;
    this.#name = name;
    this.#layer.dataset.kind = kind;
    this.#layer.hidden = false;
    this.#onToggle(true);
    const bounds = this.#layer.getBoundingClientRect();
    this.#input =
      kind === 'direction'
        ? { dx: 0, dz: 0 }
        : {
            clientX: bounds.left + bounds.width / 2,
            clientY: bounds.top + bounds.height / 2,
          };
    this.refresh();
  }

  #start(event: PointerEvent) {
    if (this.#slot === null || this.#contact || event.button !== 0) return;
    event.preventDefault();
    // Scale short thumb strokes equally on both axes to preserve their direction.
    const bounds = this.#layer.getBoundingClientRect();
    const pad = this.#surface.getBoundingClientRect();
    this.#contact = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      gain:
        Math.min(bounds.width / pad.width, bounds.height / pad.height) *
        this.#actions.aimSensitivity(),
    };
    this.#surface.setPointerCapture(event.pointerId);
    if ('dx' in this.#input) {
      this.#stick.style.left = event.clientX - pad.left + 'px';
      this.#stick.style.top = event.clientY - pad.top + 'px';
      this.#stick.hidden = false;
      this.#move(event);
    }
  }

  #move(e: PointerEvent) {
    const c = this.#contact;
    if (!c || c.id !== e.pointerId) return;
    if ('dx' in this.#input) {
      // Keep the initiating contact as the origin, even if the thumb leaves the right half.
      const width = this.#stick.offsetWidth;
      const x = e.clientX - c.x;
      const y = e.clientY - c.y;
      const distance = Math.hypot(x, y);
      const scale =
        distance <= width * AIM_CONTROLS.directionDeadZone
          ? 0
          : Math.min(1, (width * AIM_CONTROLS.directionThumbTravel) / distance);
      this.#stick.style.setProperty('--thumb-x', x * scale + 'px');
      this.#stick.style.setProperty('--thumb-y', y * scale + 'px');
      this.#input = scale ? { dx: x / distance, dz: -y / distance } : { dx: 0, dz: 0 };
      this.refresh();
      return;
    }
    const dx = e.clientX - c.x,
      dy = e.clientY - c.y;
    if (!dx && !dy) return;
    c.x = e.clientX;
    c.y = e.clientY;
    const bounds = this.#layer.getBoundingClientRect();
    const clientX = Math.max(
      bounds.left,
      Math.min(bounds.right - 1, this.#input.clientX + dx * c.gain),
    );
    const clientY = Math.max(
      bounds.top,
      Math.min(bounds.bottom - 1, this.#input.clientY + dy * c.gain),
    );
    this.#input = { clientX, clientY };
    this.refresh();
  }

  refresh() {
    if (this.#slot === null) return;
    const aim = this.#actions.preview(this.#slot, this.#input);
    // Resume a relative stroke from the visible rim, without accumulating overshoot.
    if (aim.limitedCursor) this.#input = aim.limitedCursor;
    const instruction = t(
      'aim',
      aim.dash ? 'touchDash' : aim.kind === 'direction' ? 'touchStick' : 'touchAim',
      {
        skill: this.#name,
      },
    );
    if (this.#instruction.textContent !== instruction) this.#instruction.textContent = instruction;
    this.#layer.dataset.kind = aim.kind;
    this.#layer.dataset.state = aim.status;
    this.#layer.classList.toggle('empty', aim.count === 0 && !aim.allies);
    const { state, metrics } = aimFeedback(aim);
    if (this.#feedback.textContent !== state) this.#feedback.textContent = state;
    if (this.#metrics.textContent !== metrics) this.#metrics.textContent = metrics;
    this.#cursor.hidden = aim.kind === 'direction';
    this.#cursor.classList.toggle('valid', aim.kind !== 'direction' && aim.status === 'ready');
    if ('clientX' in this.#input) {
      this.#cursor.style.left = this.#input.clientX + 'px';
      this.#cursor.style.top = this.#input.clientY + 'px';
    }
  }

  releaseContact() {
    const id = this.#contact?.id;
    this.#contact = null;
    if (id !== undefined && this.#surface.hasPointerCapture(id))
      this.#surface.releasePointerCapture(id);
    this.#stick.hidden = true;
  }

  close() {
    if (this.#slot === null) return;
    this.#slot = null;
    this.releaseContact();
    this.#layer.hidden = true;
    this.#onToggle(false);
    this.#actions.clearPreview();
  }
}
