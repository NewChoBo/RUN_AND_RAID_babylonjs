import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { createRaidScoreboard } from './raid-scoreboard.ts';
import { raidRespawnSeconds } from './raid-battle-activity.ts';
import { createRaidMenu } from './raid-menu.ts';
import type { RaidHudSettings } from '../../../platform/browser/device/preferences.ts';
import { createRaidResult } from '../results/raid-result.ts';
import { createSkillRack } from './raid-skill-rack.ts';
import { healthMeter } from '../combat-feedback/raid-health-meter.ts';
import { raidPawnConditions } from '../../../game/raid/combat/raid-pawn-feedback.ts';
import {
  canPressJump,
  hasAirJump,
  JET_CAPACITY,
} from '../../../game/raid/movement/air-movement.ts';
import { raidText as t } from '../../../content/locales/run-and-raid.ts';
import { uiText } from '../../../content/locales/ui.ts';
import type { RaidView, Skill } from '../../../game/raid/raid-match.ts';
import { createRaidPing } from '../ping/raid-ping.ts';
import { createRaidTrainingHud } from '../training/raid-training-hud.ts';
import { createRaidTutorialHud } from '../tutorial/raid-tutorial-hud.ts';
import {
  raidTutorialControls,
  type RaidTutorialStep,
} from '../../../game/raid/tutorial/raid-tutorial.ts';
import type { RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import type { RaidPing, RaidRunner } from '../../../game/raid/raid-view.ts';
import { createTouchPad } from '../../../ui/touch-pad.ts';
import { createRaidCombatNumbers } from '../combat-feedback/raid-combat-numbers.ts';
import {
  RaidAimPad,
  aimFeedback,
  type RaidAimActions,
  type RaidAimFeedback,
} from '../aim/raid-aim-pad.ts';
import './raid.css';
import '../combat-feedback/raid-combat-numbers.css';
import '../aim/raid-aim-pad.css';
import './raid-touch.css';
import './raid-scoreboard.css';

interface RaidActions extends RaidAimActions {
  changeTrainingHero(hero: RaidHero): void;
  repeatCast(slot: Skill): void;
  ping(intent: RaidPing): void;
  skill(slot: Skill): void;
  openSettings(): void;
  openChat(): void;
  closeSettings(): void;
  toggleMatchPause(): void;
  retry(): void;
  retryTutorial(): void;
  leave(): void;
  jump(held?: boolean): void;
  steer(side: number, brake: number): void;
  beginPadAim(slot: Skill): boolean;
  setHudPreference(key: keyof RaidHudSettings, value: number): void;
}

// A second thumb or a preceding aim drag can suppress the browser's compatibility click.
function hudButton(parent: HTMLElement, label: string, action: () => void) {
  const control = button(parent, label);
  control.onpointerdown = (event) => {
    if (event.button === 0) control.setPointerCapture(event.pointerId);
  };
  control.onpointerup = (event) => {
    if (
      event.button === 0 &&
      control.hasPointerCapture(event.pointerId) &&
      control.contains(document.elementFromPoint(event.clientX, event.clientY))
    )
      action();
  };
  control.onclick = (event) => {
    if (event.detail === 0) action();
  };
  return control;
}
export function createRaidHud(
  actions: RaidActions,
  course: HTMLCanvasElement,
  settings: RaidHudSettings,
) {
  const root = element('section', document.body);
  root.className = 'raid-hud';
  root.hidden = true;
  const drawCombatNumbers = createRaidCombatNumbers(root);
  const {
    update: updateScore,
    updateActivity,
    hint,
    showPerformance,
    hidePerformance,
  } = createRaidScoreboard(root);
  const settingsButton = hudButton(root, '', actions.openSettings);
  settingsButton.className = 'raid-pause';
  setButtonIcon(settingsButton, 'settings', uiText('settings'));
  settingsButton.setAttribute('aria-haspopup', 'dialog');
  settingsButton.setAttribute('aria-controls', 'raid-match-settings');
  settingsButton.setAttribute('aria-keyshortcuts', 'Escape');
  const chatButton = hudButton(root, '', actions.openChat);
  chatButton.className = 'raid-chat-toggle';
  setButtonIcon(chatButton, 'chat', uiText('matchChat'));
  chatButton.setAttribute('aria-haspopup', 'dialog');
  chatButton.setAttribute('aria-keyshortcuts', 'Enter');
  chatButton.hidden = true;
  let feedbackUntil = 0;
  const respawn = element('div', root);
  respawn.className = 'raid-respawn';
  respawn.hidden = true;
  respawn.setAttribute('role', 'status');
  element('strong', respawn, t('defeated'));
  const countdown = element('span', respawn);
  const startCountdown = element('output', root);
  startCountdown.className = 'raid-start-countdown';
  startCountdown.setAttribute('aria-label', t('startCountdown'));
  startCountdown.hidden = true;
  const pausedNotice = element('p', root, t('customMatchPaused'));
  pausedNotice.className = 'raid-match-paused';
  pausedNotice.setAttribute('role', 'status');
  pausedNotice.hidden = true;
  const stick = createTouchPad(
    t('steer'),
    { shape: 'semicircle', surface: course, moveLabel: t('movePad'), walkLabel: t('walkPad') },
    actions.steer,
  );
  root.append(stick.pad);
  const deck = element('div', root);
  deck.className = 'raid-deck';
  const statusReadout = element('div', deck);
  statusReadout.className = 'raid-runner-status';
  statusReadout.hidden = true;
  const protection = element('small', statusReadout);
  protection.className = 'raid-protection';
  protection.hidden = true;
  const heroResources = element('span', statusReadout);
  heroResources.className = 'raid-runner-resource';
  heroResources.hidden = true;
  const condition = element('output', statusReadout);
  condition.className = 'raid-condition';
  condition.hidden = true;
  const ping = createRaidPing(deck, actions.ping);
  const jump = button(deck, '');
  const jumpLabel = element('span', jump, t('jump'));
  const fuel = element('progress', jump);
  fuel.max = JET_CAPACITY;
  fuel.hidden = true;
  fuel.setAttribute('aria-label', t('jetFuel'));
  let jumpPointer: number | null = null;
  let jetHeld = false;
  let tutorialInput = raidTutorialControls();
  // A second thumb does not always produce a compatibility click while steering.
  jump.onpointerdown = (e) => {
    if (e.button !== 0 || jump.hidden || jump.disabled || jumpPointer !== null) return;
    jumpPointer = e.pointerId;
    jump.setPointerCapture(e.pointerId);
    if (!fuel.hidden) {
      jetHeld = true;
      actions.jump(true);
    }
  };
  function releaseJump() {
    const id = jumpPointer;
    jumpPointer = null;
    if (id !== null && jump.hasPointerCapture(id)) jump.releasePointerCapture(id);
    if (jetHeld) {
      jetHeld = false;
      actions.jump(false);
    }
  }
  function setAiming(active: boolean) {
    jump.hidden = active;
    if (active && jumpPointer !== null) releaseJump();
  }
  jump.onpointercancel = jump.onlostpointercapture = (e) => {
    if (jumpPointer === e.pointerId) releaseJump();
  };
  jump.onpointerup = (e) => {
    if (jumpPointer !== e.pointerId) return;
    const tapped =
      !jetHeld &&
      !jump.disabled &&
      e.button === 0 &&
      jump.contains(document.elementFromPoint(e.clientX, e.clientY));
    releaseJump();
    if (tapped) actions.jump();
  };
  jump.onclick = (e) => {
    if (e.detail === 0 && !jump.hidden && !jump.disabled) actions.jump();
  };
  jump.className = 'raid-jump';
  const aimPad = new RaidAimPad(root, actions, setAiming);
  const skills = createSkillRack(deck, aimPad, actions);
  const menu = createRaidMenu(root, actions, settings);
  const result = createRaidResult(actions);
  let trainingPanel: ReturnType<typeof createRaidTrainingHud> | undefined;
  let tutorialPanel: ReturnType<typeof createRaidTutorialHud> | undefined;
  function updateRespawn(ticks: number, elapsedTicks = 0) {
    const seconds = raidRespawnSeconds(ticks, elapsedTicks);
    respawn.hidden = seconds === 0;
    if (!seconds) return;
    const remaining = t('respawn', { seconds });
    if (countdown.textContent !== remaining) countdown.textContent = remaining;
  }
  function updateCombatControls(runner: RaidRunner, tick: number, aiming: Skill | null) {
    jump.disabled = !tutorialInput.jump || (!jetHeld && !canPressJump(runner));
    skills.update(runner, aiming, tutorialInput.skill);
    const vitals = healthMeter(runner, tick);
    const status = [
      vitals.invulnerable && t('respawnInvulnerable'),
      vitals.barrier && t('barrierPoints', { n: vitals.barrier }),
      vitals.reducedDamage && t('damageWard'),
      vitals.guarding && t('guardActive'),
    ]
      .filter(Boolean)
      .join(' · ');
    if (protection.textContent !== status) protection.textContent = status;
    protection.hidden = !status;
    statusReadout.hidden = protection.hidden && heroResources.hidden && condition.hidden;
  }
  function update(view: RaidView, aiming: Skill | null, slot = 0) {
    // A keyboard-armed skill can point to either half of the screen.
    if (aiming !== null && !stick.pad.hidden) stick.reset();
    stick.pad.hidden = aiming !== null;
    const runner = view.runners[slot]!;
    root.toggleAttribute('data-training', !!view.training);
    if (view.training) {
      trainingPanel ??= createRaidTrainingHud(root, actions.changeTrainingHero, actions.leave);
      trainingPanel(view.training, runner.hero);
    } else updateScore(view, runner);
    setAiming(aiming !== null || aimPad.skill !== null);
    fuel.hidden = runner.jetFuel === undefined;
    const nextLabel = t(
      runner.jetFuel !== undefined ? 'jet' : hasAirJump(runner) ? 'airJump' : 'jump',
    );
    if (jumpLabel.textContent !== nextLabel) jumpLabel.textContent = nextLabel;
    if (runner.jetFuel !== undefined) {
      fuel.value = runner.jetFuel;
      jump.setAttribute(
        'aria-label',
        t('jetHold') + ' · ' + t('jetFuel') + ' ' + Math.round((100 * fuel.value) / fuel.max) + '%',
      );
    } else jump.setAttribute('aria-label', nextLabel);
    ping.update(
      view,
      runner.team,
      tutorialInput.skill !== 'all' || aiming !== null || aimPad.skill !== null,
    );
    const status = raidPawnConditions(view, runner);
    const conditions = [
      status.stun ? t('stun') : status.stagger && t('stagger'),
      status.knockUp && t('knockedUp'),
      status.slow && t('slow', { percent: status.slow.percent }),
      status.silence && t('silence'),
      status.taunt && t('taunted'),
      status.blind && t('blind'),
      status.frostbite && t('frostbite'),
      status.poison && t('poisoned'),
      status.burn && t('burning'),
      status.haste && t('haste'),
    ]
      .filter(Boolean)
      .join(' · ');
    if (condition.textContent !== conditions) condition.textContent = conditions;
    condition.hidden = !conditions || !!runner.respawn;
    const resources: string[] = [];
    if (runner.heroView.comboPoints !== undefined)
      resources.push(t('shadowCombo', { count: runner.heroView.comboPoints }));
    if (runner.heroView.poisonArmed) resources.push(t('poisonArmed'));
    if (runner.heroView.firingStacks)
      resources.push(t('firingStacks', { count: runner.heroView.firingStacks }));
    if (runner.heroView.iceCrystals !== undefined)
      resources.push(t('iceCrystals', { count: runner.heroView.iceCrystals }));
    if (runner.heroView.shieldMode !== undefined)
      resources.push(t(runner.heroView.shieldMode ? 'magnusFury' : 'magnusBattle'));
    heroResources.hidden = !resources.length;
    heroResources.textContent = resources.join(' · ');
    updateCombatControls(runner, view.tick, aiming);
    updateRespawn(runner.respawn);
    if (aiming !== null || performance.now() >= feedbackUntil)
      hint.textContent = aiming !== null ? t('aim') : '';
    hint.hidden = !!runner.respawn || !hint.textContent;
  }
  function releaseControls(keepAim = false) {
    releaseJump();
    jump.hidden = false;
    stick.reset();
    ping.close();
    if (keepAim) aimPad.releaseContact();
    else aimPad.close();
    skills.endGesture();
  }
  function setTutorialInput(step?: RaidTutorialStep) {
    const input = raidTutorialControls(step);
    if (input === tutorialInput) return;
    tutorialInput = input;
    releaseControls();
    settingsButton.disabled = !input.pause;
    stick.pad.inert = !input.move || !pausedNotice.hidden;
  }
  function showEnding(
    view: RaidView,
    slot: number,
    online: boolean,
    outfits: readonly (string | undefined)[],
    onSkip: () => void,
  ) {
    if (!view.result) return;
    releaseControls();
    actions.clearPreview();
    menu.hide();
    setMatchPause(false, false);
    showStartCountdown(0);
    feedbackUntil = 0;
    root.inert = true;
    root.hidden = false;
    update(view, null, slot);
    result.show(view, view.result, slot, online, outfits, onSkip);
  }
  function updateEnding(view: RaidView, slot: number, elapsedTicks: number) {
    const runner = view.runners[slot]!;
    updateRespawn(runner.respawn, elapsedTicks);
    updateActivity(view, runner, elapsedTicks);
  }
  function showSettings(online: boolean) {
    releaseControls(true);
    actions.clearPreview();
    result.hide();
    root.hidden = false;
    root.inert = !online;
    menu.show(online);
  }
  function setMatchPause(paused: boolean, canPause: boolean) {
    if (paused && pausedNotice.hidden) releaseControls(true);
    pausedNotice.hidden = !paused;
    stick.pad.inert = paused || !tutorialInput.move;
    deck.inert = paused || !startCountdown.hidden;
    menu.setMatchPause(paused, canPause);
  }
  function showResult(
    view: RaidView,
    slot: number,
    online: boolean,
    outfits: readonly (string | undefined)[],
  ) {
    if (!view.result) return;
    releaseControls();
    actions.clearPreview();
    setMatchPause(false, false);
    menu.hide();
    root.hidden = root.inert = true;
    result.show(view, view.result, slot, online, outfits);
  }
  function showStartCountdown(seconds: number) {
    const text = seconds > 0 ? String(seconds) : '';
    if (startCountdown.textContent === text) return;
    startCountdown.hidden = seconds === 0;
    startCountdown.textContent = text;
    deck.inert = seconds > 0 || !pausedNotice.hidden;
  }
  return {
    setChatAvailable(available: boolean) {
      chatButton.hidden = !available;
    },
    aimPad,
    showPerformance,
    hidePerformance,
    togglePingMenu: ping.toggleKeyboardMenu,
    updateCombatControls,
    drawCombatNumbers,
    setTutorial(step: RaidTutorialStep) {
      setTutorialInput(step);
      tutorialPanel ??= createRaidTutorialHud(root, actions.leave, actions.retryTutorial);
      tutorialPanel(step);
    },
    reset() {
      releaseControls();
      setTutorialInput();
      tutorialPanel?.();
      root.removeAttribute('data-training');
      menu.hide();
      setMatchPause(false, false);
      result.hide();
      result.setRecord();
      stick.pad.hidden = deck.hidden = settingsButton.hidden = false;
      root.hidden = true;
    },
    setRecord: result.setRecord,
    spectate() {
      root.removeAttribute('data-training');
      root.hidden = root.inert = false;
      stick.pad.hidden = deck.hidden = settingsButton.hidden = true;
      showStartCountdown(0);
      hidePerformance();
    },
    updateSpectator(view: RaidView, slot: number) {
      const runner = view.runners[slot]!;
      updateScore(view, runner);
      updateRespawn(runner.respawn);
    },
    update,
    showStartCountdown,
    showSettings,
    hideSettings: menu.hide,
    settingsOpen: menu.isOpen,
    releaseControls,
    setMatchPause,
    showResult,
    showEnding,
    hideEndingBanner: result.hideEndingBanner,
    updateEnding,
    showSkillAim(aim: RaidAimFeedback) {
      hint.hidden = false;
      const { state, metrics } = aimFeedback(aim);
      const text = state + ' · ' + metrics;
      if (hint.textContent !== text) hint.textContent = text;
    },
    play(seconds: number) {
      feedbackUntil = 0;
      menu.hide();
      result.hide();
      root.inert = false;
      root.hidden = false;
      showStartCountdown(seconds);
    },
    showFeedback(text: string) {
      hint.textContent = text;
      hint.hidden = false;
      feedbackUntil = performance.now() + 1500;
    },
  };
}
