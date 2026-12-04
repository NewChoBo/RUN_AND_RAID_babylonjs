import './survival-field.css';
import '../../ui/styles/combat-numbers.css';
import '../combat/aim/aim-pad.css';
import { t } from '#content/locales/locale.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { combatSoundDirectory, combatSoundIds } from '#content/combat/sound-assets.ts';
import { combatSoundRecordings } from '#content/combat/sound-recordings.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import { createHeroPractice, type HeroPractice } from '#game/survivors/hero-practice.ts';
import { survivalSkills, type SurvivalSkill } from '#game/survivors/practice-session.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { AimPad, missedAimTarget } from '../combat/aim/aim-pad.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { kitSkillName } from '../combat/skill-names.ts';
import { createSurvivalRenderHost } from '../../platform/browser/rendering/survival-render-host.ts';
import { survivalRenderers } from '../../platform/browser/rendering/battle-renderer.ts';
import {
  battleRenderer,
  type BattleRenderer,
} from '../../platform/browser/device/battle-settings.ts';
import { createCombatNumbers } from '../../ui/combat-numbers.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createMovementStick } from '../../ui/touch-pad.ts';
import { createCombatAudio } from '../../platform/browser/audio/combat-audio.ts';
import { createEffectPlayer } from '../../platform/browser/audio/effect-player.ts';
import { setButtonIcon } from '../../ui/icons.ts';
import { playableViewport } from '../launch/viewport-limit.ts';
import { closeSessionSettings, openSettings } from '../settings/settings.ts';
import { inspectSurvivalAim } from './survival-field-aim.ts';
import { createSurvivalFieldFrames } from './survival-field-frames.ts';
import { createSurvivalFieldHud } from './survival-field-hud.ts';
import { createSurvivalFieldInput } from './survival-field-input.ts';
import { bindSurvivalFieldKeys } from './survival-field-keys.ts';

const survivalHeroIds = ['hammer', 'longshot'] as const satisfies readonly HeroId[];

export function openSurvivalField(signal: AbortSignal, exit: () => void) {
  const effects = createEffectPlayer(combatSoundIds, combatSoundDirectory, combatSoundRecordings);
  const picker = element('main', document.body);
  picker.className = 'survival-field';
  const menu = element('section', picker);
  menu.className = 'survival-hero-picker ui-surface';
  const heading = element('header', menu);
  heading.append(uiButton(t('survivors', 'exit'), { action: exit, variant: 'compact' }));
  element('h1', heading, t('survivors', 'selectHero'));
  const roster = element('div', menu);
  roster.className = 'survival-hero-roster';
  const status = element('output', menu);
  status.setAttribute('aria-live', 'polite');
  let session: AbortController | undefined;
  function unlockEffects() {
    if (session && !document.hidden) effects.unlock();
  }
  document.addEventListener('pointerup', unlockEffects, { signal, capture: true });
  document.addEventListener('keydown', unlockEffects, { signal, capture: true });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) effects.suspend();
      else unlockEffects();
    },
    { signal },
  );
  for (const hero of survivalHeroIds) {
    const button = uiButton(t('raid', hero), {
      action: async () => {
        if (session || signal.aborted) return;
        const controller = new AbortController();
        session = controller;
        controller.signal.addEventListener('abort', effects.stop, { once: true });
        unlockEffects();
        roster.inert = true;
        status.textContent = t('survivors', 'loading');
        try {
          const practice = await createHeroPractice(hero, 'slime');
          controller.signal.throwIfAborted();
          const showField = await mountField(
            controller.signal,
            exit,
            practice,
            createCombatAudio(effects.play, practice.tickRate),
            () => {
              controller.abort();
              session = undefined;
              picker.hidden = roster.inert = false;
              status.textContent = '';
              button.focus({ preventScroll: true });
            },
          );
          controller.signal.throwIfAborted();
          picker.hidden = true;
          showField();
        } catch (error) {
          if (controller.signal.aborted) return;
          controller.abort();
          console.error(error);
          session = undefined;
          picker.hidden = roster.inert = false;
          status.textContent = t('survivors', 'error');
        }
      },
    });
    const face = document.createElement('img');
    face.alt = '';
    face.loading = 'lazy';
    face.src = characterFace(hero);
    button.prepend(face);
    roster.append(button);
  }
  signal.addEventListener(
    'abort',
    () => {
      session?.abort();
      effects.dispose();
      picker.remove();
    },
    { once: true },
  );
}

function mountField(
  signal: AbortSignal,
  exit: () => void,
  practice: HeroPractice,
  audio: ReturnType<typeof createCombatAudio>,
  changeHero: () => void,
) {
  const screen = element('main', document.body);
  screen.className = 'survival-field';
  screen.inert = true;
  screen.style.visibility = 'hidden';
  signal.addEventListener('abort', () => screen.remove(), { once: true });
  const title = t('ui', 'experimentOpenField');
  screen.setAttribute('aria-label', title);
  const surface = element('div', screen);
  surface.className = 'survival-field-surface';
  const renderHost = createSurvivalRenderHost(surface, signal, practice, t('survivors', 'field'));
  const drawCombatNumbers = createCombatNumbers(screen);
  const toolbar = element('header', screen);
  toolbar.className = 'survival-field-toolbar ui-surface';
  const back = uiButton(t('survivors', 'exit'), { action: exit, variant: 'compact' });
  toolbar.append(back);
  toolbar.append(uiButton(t('raid', practice.hero), { action: changeHero, variant: 'compact' }));
  const settingsButton = uiButton('', { action: showSettings, variant: 'compact' });
  setButtonIcon(settingsButton, 'settings', t('ui', 'settings'));
  settingsButton.setAttribute('aria-haspopup', 'dialog');
  settingsButton.setAttribute('aria-controls', 'game-settings');
  settingsButton.setAttribute('aria-keyshortcuts', 'Escape');
  toolbar.append(settingsButton);
  element('span', toolbar, t('survivors', 'keyboard')).className = 'survival-field-keys';
  const controls = createSurvivalFieldInput();
  let settingsOpen = false;
  let switching = false;
  const active = () => !settingsOpen && !switching && playableViewport.matches && !document.hidden;
  const touch = createMovementStick(
    t('survivors', 'movement'),
    surface,
    {
      shape: 'disc',
      response: 'linear',
      signal,
      enabled: () => !screen.inert && active(),
    },
    controls.steer,
  );
  touch.pad.hidden = true;
  screen.append(touch.pad);
  const actions = element('div', screen);
  actions.className = 'survival-field-actions';
  actions.hidden = true;
  const jet = practice.usesJet;
  function releaseJump() {
    if (jet) controls.releaseJump();
  }
  const hud = createSurvivalFieldHud(toolbar, actions, practice, {
    enabled: () => skillAim.skill === null && active(),
    select: selectSkill,
    repeat: (skill) => controls.cast({ skill, repeat: true }),
    toggleAuto: controls.toggleAuto,
    jump(held) {
      if (held === false) releaseJump();
      else if (active()) controls.jump(!!held);
    },
  });
  const cancelAim = uiButton('', { action: () => skillAim.close() });
  setButtonIcon(cancelAim, 'close', t('ui', 'close'));
  cancelAim.classList.add('survival-cancel-aim');
  cancelAim.hidden = true;
  screen.append(cancelAim);
  const aimHelp = element('p', screen, t('survivors', 'skillAim'));
  aimHelp.className = 'survival-aim-help survival-field-keys ui-surface';
  aimHelp.hidden = true;

  const skillAim = new AimPad(
    screen,
    {
      aimSensitivity: () => devicePreferences.get().sensitivity,
      preview(slot, input) {
        const preview = inspectSurvivalAim(practice, renderHost.stage, slot, input);
        renderHost.stage?.showAim(preview);
        return preview;
      },
      clearPreview: () => renderHost.stage?.showAim(null),
      drop(slot, input) {
        const preview = inspectSurvivalAim(practice, renderHost.stage, slot, input);
        if (preview.status !== 'ready' || !preview.point) {
          if (missedAimTarget(preview)) skillAim.close();
          return false;
        }
        controls.cast({
          skill: survivalSkills[slot],
          target: preview.point,
          index: typeof preview.target === 'number' ? preview.target : undefined,
        });
        return true;
      },
    },
    (open) => {
      cancelAim.hidden = aimHelp.hidden = !open;
      hud.setAiming(open);
      keys.aimToggled(open);
    },
  );

  function selectSkill(skill: SurvivalSkill) {
    if (!renderHost.stage || !active()) return;
    const slot = survivalSkills.indexOf(skill) as Skill;
    if (!practice.canUseSkill(slot)) return;
    if (skillAim.skill === slot) return;
    skillAim.close();
    const kind = skillAimKind(practice.definition.skills[slot]);
    if (kind === 'pulse') controls.cast({ skill });
    else skillAim.open(slot, kitSkillName(heroKit(practice.hero), slot), kind);
  }
  back.focus({ preventScroll: true });

  function clearInput() {
    touch.reset();
    controls.clear();
    practice.releaseControls();
    skillAim.close();
    hud.release();
  }
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', clearInput, { signal });
  playableViewport.addEventListener('change', clearInput, { signal });
  const keys = bindSurvivalFieldKeys(signal, {
    enabled: () => active() && !actions.hidden,
    aim: skillAim,
    settings: showSettings,
    pressMove: controls.press,
    releaseMove: controls.lift,
    jump: () => controls.jump(jet),
    releaseJump,
    skill: selectSkill,
  });
  signal.addEventListener(
    'abort',
    () => {
      clearInput();
      closeSessionSettings(dismissSettings);
    },
    { once: true },
  );
  const frames = createSurvivalFieldFrames(practice, controls, {
    active,
    ticked() {
      hud.paint();
      audio.update(practice.combatView, practice.playerSlot);
    },
    refreshAim: () => skillAim.refresh(),
    drawCombatNumbers,
  });

  async function switchRenderer(renderer: BattleRenderer) {
    switching = true;
    frames.rest();
    try {
      await renderHost.switchTo(renderer, frames.still, frames.render);
    } finally {
      frames.rest();
      switching = false;
    }
  }

  function dismissSettings() {
    closeSessionSettings(dismissSettings);
    settingsOpen = false;
    frames.rest();
    settingsButton.focus({ preventScroll: true });
  }

  function showSettings() {
    if (settingsOpen || switching || !renderHost.stage) return;
    settingsOpen = true;
    frames.rest();
    clearInput();
    openSettings({
      dismiss: dismissSettings,
      closeLabel: t('ui', 'close'),
      actions: [],
      changeBattleRenderer: switchRenderer,
      currentBattleRenderer: () => renderHost.renderer,
      battleRenderers: offered,
    });
  }

  let offered: readonly BattleRenderer[] = ['babylon', 'three'];
  return survivalRenderers(practice.hero, practice.encounter)
    .then(async (renderers) => {
      offered = renderers;
      const preferred = battleRenderer();
      if (!renderers.includes(preferred)) return switchRenderer('babylon');
      // A missing or failing engine build keeps the session on the web default.
      return switchRenderer(preferred).catch((error: unknown) => {
        if (signal.aborted || preferred === 'babylon') throw error;
        console.warn('Falling back to Babylon.js', error);
        return switchRenderer('babylon');
      });
    })
    .then(() => {
      signal.throwIfAborted();
      touch.pad.hidden = false;
      actions.hidden = false;
      return () => {
        screen.inert = false;
        screen.style.removeProperty('visibility');
        renderHost.focus();
      };
    });
}
