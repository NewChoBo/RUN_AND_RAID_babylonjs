import { button, element } from '../../../ui/elements.ts';
import { createCombatCastGauge } from '../../../ui/combat-cast-gauge.ts';
import { createCombatJumpButton } from '../../../ui/combat-jump-button.ts';
import { bindCombatTap } from '../../../ui/combat-skill-button.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { createRaidScoreboard } from './raid-scoreboard.ts';
import { raidRespawnSeconds } from './raid-battle-activity.ts';
import { createRaidMenu } from './raid-menu.ts';
import { createRaidResult } from '../results/raid-result.ts';
import { createSkillRack } from './raid-skill-rack.ts';
import { createCombatStatus } from '../../combat/combat-status.ts';
import { canPressJump, hasAirJump } from '#game/combat/movement/air-movement.ts';
import type { MovementInput } from '#game/combat/movement/movement-input.ts';
import { t } from '#content/locales/locale.ts';
import { castGauge } from '#presentation/combat/hud/cast-gauge.ts';
import { jetFuelShare } from '#presentation/combat/hud/fuel-gauge.ts';
import { battleIconIndex, setSkillIcon } from '../../combat/skill-icon.ts';
import type { Skill, CombatantView } from '#game/combat/combat-state.ts';
import type { RaidView } from '#game/raid/raid-match.ts';
import { createRaidPing } from '../ping/raid-ping.ts';
import { createRaidTrainingHud } from '../training/raid-training-hud.ts';
import { createRaidTutorialHud } from '../tutorial/raid-tutorial-hud.ts';
import { raidTutorialControls, type RaidTutorialStep } from '#game/raid/tutorial/raid-tutorial.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { RaidPing } from '#game/raid/raid-view.ts';
import { createMovementStick } from '../../../ui/touch-pad.ts';
import { createCombatNumbers } from '../../../ui/combat-numbers.ts';
import { combatNumberRules } from '#presentation/combat/hud/health-display.ts';
import {
  AimPad,
  aimFeedback,
  type AimActions,
  type AimFeedback,
} from '../../combat/aim/aim-pad.ts';
import type { SkillDragAim } from '../../combat/aim/skill-drag-aim.ts';
import './raid.css';
import '../../../ui/styles/combat-numbers.css';
import '../../combat/aim/aim-pad.css';
import './raid-touch.css';
import '../../../ui/styles/kill-feed.css';
import '../../../ui/styles/kill-callout.css';
import './raid-scoreboard.css';

interface RaidActions extends AimActions {
  changeTrainingHero(hero: HeroId): void;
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
  steer(input: MovementInput): void;
  beginPadAim(slot: Skill): boolean;
  readonly dragAim: SkillDragAim;
}

// A second thumb or a preceding aim drag can suppress the browser's compatibility click.
function hudButton(parent: HTMLElement, label: string, action: () => void) {
  const control = button(parent, label);
  bindCombatTap(control, action);
  return control;
}
export function createRaidHud(actions: RaidActions, course: HTMLCanvasElement) {
  const root = element('section', document.body);
  root.className = 'raid-hud';
  root.hidden = true;
  const drawCombatNumbers = createCombatNumbers(root, combatNumberRules);
  const {
    update: updateScore,
    updateActivity,
    resetCallouts,
    skipCallouts,
    hint,
    showPerformance,
    hidePerformance,
  } = createRaidScoreboard(root);
  const updateRunnerStatus = createCombatStatus(root);
  let castHero: HeroId | undefined;
  let castShield = false;
  const castBar = createCombatCastGauge<Skill>(root, t('combat', 'casting'), (image, skill) => {
    if (castHero) setSkillIcon(image, castHero, battleIconIndex(castHero, skill, castShield));
  });
  const settingsButton = hudButton(root, '', actions.openSettings);
  settingsButton.className = 'raid-pause';
  setButtonIcon(settingsButton, 'settings', t('ui', 'settings'));
  settingsButton.setAttribute('aria-haspopup', 'dialog');
  settingsButton.setAttribute('aria-controls', 'game-settings');
  settingsButton.setAttribute('aria-keyshortcuts', 'Escape');
  const chatButton = hudButton(root, '', actions.openChat);
  chatButton.className = 'raid-chat-toggle';
  setButtonIcon(chatButton, 'chat', t('ui', 'matchChat'));
  chatButton.setAttribute('aria-haspopup', 'dialog');
  chatButton.setAttribute('aria-keyshortcuts', 'Enter');
  chatButton.hidden = true;
  let feedbackUntil = 0;
  const respawn = element('div', root);
  respawn.className = 'raid-respawn';
  respawn.hidden = true;
  respawn.setAttribute('role', 'status');
  element('strong', respawn, t('raid', 'defeated'));
  const countdown = element('span', respawn);
  const startCountdown = element('output', root);
  startCountdown.className = 'raid-start-countdown';
  startCountdown.setAttribute('aria-label', t('raid', 'startCountdown'));
  startCountdown.hidden = true;
  const pausedNotice = element('p', root, t('raid', 'customMatchPaused'));
  pausedNotice.className = 'raid-match-paused';
  pausedNotice.setAttribute('role', 'status');
  pausedNotice.hidden = true;
  const stick = createMovementStick(
    t('raid', 'steer'),
    course,
    {
      shape: 'semicircle',
      response: 'steering',
      puckLabel: t('raid', 'movePad'),
      legend: t('raid', 'walkPad'),
      allowMouse: true,
      enabled: () => !root.hidden && !root.inert,
    },
    (side, brake, yaw, steeringStrength) => actions.steer({ side, brake, yaw, steeringStrength }),
  );
  root.append(stick.pad);
  const deck = element('div', root);
  deck.className = 'raid-deck';
  const ping = createRaidPing(deck, actions.ping);
  const jumpControl = createCombatJumpButton(deck, t('combat', 'jump'), actions.jump);
  const { button: jump, release: releaseJump, setHidden: setAiming } = jumpControl;
  jump.classList.add('raid-jump');
  let tutorialInput = raidTutorialControls();
  const aimPad = new AimPad(root, actions, setAiming);
  const skills = createSkillRack(deck, aimPad, actions);
  const menu = createRaidMenu(root, actions);
  const result = createRaidResult(actions);
  let trainingPanel: ReturnType<typeof createRaidTrainingHud> | undefined;
  let tutorialPanel: ReturnType<typeof createRaidTutorialHud> | undefined;
  function updateRespawn(ticks: number, elapsedTicks = 0) {
    const seconds = raidRespawnSeconds(ticks, elapsedTicks);
    respawn.hidden = seconds === 0;
    if (!seconds) return;
    const remaining = t('raid', 'respawn', { seconds });
    if (countdown.textContent !== remaining) countdown.textContent = remaining;
  }
  function updateCombatControls(runner: CombatantView, aiming: Skill | null) {
    jump.disabled = !tutorialInput.jump || (!jumpControl.held && !canPressJump(runner));
    skills.update(runner, aiming, tutorialInput.skill);
  }
  function update(view: RaidView, aiming: Skill | null, slot = 0) {
    // A keyboard-armed skill can point to either half of the screen.
    if (aiming !== null && !stick.pad.hidden) stick.reset();
    stick.pad.hidden = aiming !== null;
    const runner = view.combatants[slot]!;
    root.toggleAttribute('data-training', !!view.training);
    if (view.training) {
      trainingPanel ??= createRaidTrainingHud(root, actions.changeTrainingHero, actions.leave);
      trainingPanel(view.training, runner.hero);
    } else updateScore(view, runner);
    setAiming(aiming !== null || aimPad.skill !== null);
    jumpControl.setHoldControl(runner.jetFuel !== undefined);
    const nextLabel = t(
      'combat',
      runner.jetFuel !== undefined ? 'jet' : hasAirJump(runner) ? 'airJump' : 'jump',
    );
    jumpControl.show(nextLabel, jetFuelShare(runner));
    ping.update(
      view,
      runner.team,
      tutorialInput.skill !== 'all' || aiming !== null || aimPad.skill !== null,
    );
    updateRunnerStatus(view, runner);
    castHero = runner.hero;
    castShield = !!runner.heroView.shieldMode;
    castBar.update(castGauge(view, slot));
    updateCombatControls(runner, aiming);
    updateRespawn(runner.respawn);
    // A held skill stick writes its own aim into the hint each frame.
    if (aiming !== null || (performance.now() >= feedbackUntil && !actions.dragAim.aiming))
      hint.textContent = aiming !== null ? t('raid', 'aim') : '';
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
    const runner = view.combatants[slot]!;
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
      jumpControl.setHoldControl(false);
      setTutorialInput();
      tutorialPanel?.();
      root.removeAttribute('data-training');
      menu.hide();
      setMatchPause(false, false);
      result.hide();
      result.setRecord();
      resetCallouts();
      stick.pad.hidden = deck.hidden = settingsButton.hidden = false;
      root.hidden = true;
    },
    resetCallouts,
    skipCallouts,
    setRecord: result.setRecord,
    spectate() {
      root.removeAttribute('data-training');
      root.hidden = root.inert = false;
      resetCallouts();
      stick.pad.hidden = deck.hidden = settingsButton.hidden = true;
      showStartCountdown(0);
      hidePerformance();
    },
    updateSpectator(view: RaidView, slot: number) {
      const runner = view.combatants[slot]!;
      updateScore(view, runner);
      updateRunnerStatus(view, runner);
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
    showSkillAim(aim: AimFeedback) {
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
