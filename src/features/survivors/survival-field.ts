import './survival-field.css';
import '../../ui/styles/combat-numbers.css';
import '../combat/aim/aim-pad.css';
import { t } from '#content/locales/locale.ts';
import { ORIGINAL_HERO_IDS, heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import { createHeroPractice, type HeroPractice } from '#game/survivors/hero-practice.ts';
import type { PracticeEncounter } from '#game/survivors/practice-session.ts';
import { fieldSkills, type FieldSkill } from '#game/session/field-session.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { AimPad, missedAimTarget } from '../combat/aim/aim-pad.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { kitSkillName } from '../combat/skill-names.ts';
import { createSurvivalRenderHost } from '../../platform/browser/rendering/survivors/survival-render-host.ts';
import type { SurvivalStage } from '../../platform/browser/rendering/survivors/survival-view.ts';
import type { BattleRenderer } from '../../platform/browser/device/battle-settings.ts';
import { createCombatNumbers } from '../../ui/combat-numbers.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createMovementStick } from '../../ui/touch-pad.ts';
import {
  createSurvivalAudio,
  type SurvivalCombatAudio,
} from '../../platform/browser/audio/survivors/survival-audio.ts';
import { setButtonIcon, setButtonIconLabel } from '../../ui/icons.ts';
import { playableViewport } from '../launch/viewport-limit.ts';
import { closeSessionSettings, openSettings } from '../settings/settings.ts';
import { inspectSurvivalAim } from './survival-field-aim.ts';
import { createSurvivalFieldFrames } from './survival-field-frames.ts';
import { createSurvivalFieldHud } from './survival-field-hud.ts';
import { createSurvivalRunHud } from './survival-run-hud.ts';
import { createSurvivalFieldInput } from './survival-field-input.ts';
import { createSurvivalFieldView } from './survival-field-view.ts';
import { bindSurvivalFieldKeys } from './survival-field-keys.ts';

export function openSurvivalField(signal: AbortSignal, exit: () => void) {
  const audio = createSurvivalAudio(signal);
  const picker = element('main', document.body);
  picker.className = 'survival-field';
  const menu = element('section', picker);
  menu.className = 'survival-hero-picker ui-surface';
  const heading = element('header', menu);
  heading.append(uiButton(t('survivors', 'exit'), { action: exit, variant: 'compact' }));
  element('h1', heading, t('survivors', 'selectHero'));
  // The run is the mode; the practice field with one slime stays for trying skills.
  let encounter: PracticeEncounter = 'run';
  const modes = element('div', menu);
  modes.className = 'survival-mode-choice';
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', t('survivors', 'mode'));
  const modeInfo = element('p', menu);
  modeInfo.className = 'survival-mode-info';
  const modeNames = { run: 'modeRun', slime: 'modePractice', terrain: 'modeTerrain' } as const;
  const modeInfos = {
    run: 'modeRunInfo',
    slime: 'modePracticeInfo',
    terrain: 'modeTerrainInfo',
  } as const;
  const modeButtons = (['run', 'slime', 'terrain'] as const).map((mode) => {
    const control = uiButton(t('survivors', modeNames[mode]), {
      action: () => choose(mode),
      variant: 'compact',
    });
    modes.append(control);
    return { mode, control };
  });
  function choose(mode: keyof typeof modeNames) {
    encounter = mode;
    for (const { mode: own, control } of modeButtons)
      control.setAttribute('aria-pressed', String(own === mode));
    modeInfo.textContent = t('survivors', modeInfos[mode]);
    maps.hidden = mode === 'terrain';
  }
  // Survival and the slime field are played on the open meadow or on a map; the proving ground
  // is a map of its own.
  let map: 'village' | undefined;
  const maps = element('div', menu);
  maps.className = 'survival-mode-choice';
  maps.setAttribute('role', 'group');
  maps.setAttribute('aria-label', t('survivors', 'map'));
  const mapButtons = ([undefined, 'village'] as const).map((id) => {
    const control = uiButton(t('survivors', id ? 'mapVillage' : 'mapMeadow'), {
      action: () => chooseMap(id),
      variant: 'compact',
    });
    maps.append(control);
    return { id, control };
  });
  function chooseMap(id: typeof map) {
    map = id;
    for (const { id: own, control } of mapButtons)
      control.setAttribute('aria-pressed', String(own === id));
  }
  chooseMap(undefined);
  choose('run');
  const roster = element('div', menu);
  roster.className = 'survival-hero-roster';
  const status = element('output', menu);
  status.setAttribute('aria-live', 'polite');
  let session: AbortController | undefined;
  /** Open the field for `hero` in the chosen mode. */
  async function start(hero: HeroId, button: HTMLButtonElement) {
    if (session || signal.aborted) return;
    const controller = new AbortController();
    session = controller;
    audio.begin(controller.signal);
    roster.inert = true;
    status.textContent = t('survivors', 'loading');
    try {
      // A fresh seed each run; the run replays the same from it.
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      const practice = await createHeroPractice(
        hero,
        encounter,
        seed,
        encounter === 'terrain' ? undefined : map,
      );
      controller.signal.throwIfAborted();
      const showField = await mountField(
        controller.signal,
        exit,
        practice,
        audio.combat(practice.tickRate),
        () => {
          controller.abort();
          session = undefined;
          picker.hidden = roster.inert = false;
          status.textContent = '';
          button.focus({ preventScroll: true });
        },
        () => {
          controller.abort();
          session = undefined;
          void start(hero, button);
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
  }
  for (const hero of ORIGINAL_HERO_IDS) {
    const button: HTMLButtonElement = uiButton(t('raid', hero), {
      action: () => void start(hero, button),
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
      picker.remove();
    },
    { once: true },
  );
}

function mountField(
  signal: AbortSignal,
  exit: () => void,
  practice: HeroPractice,
  audio: SurvivalCombatAudio,
  changeHero: () => void,
  restart: () => void,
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
  // The fog of war: darkness over the field beyond what the player's side sees, under the HUD.
  const fog = document.createElement('div');
  fog.className = 'survival-fog';
  fog.hidden = true;
  surface.after(fog);
  function drawFog(field: SurvivalStage) {
    const seen = field.fogOnScreen();
    fog.hidden = !seen;
    if (!seen) return;
    const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
    const gradient = `radial-gradient(ellipse ${pct(seen.rx)} ${pct(seen.ry)} at ${pct(seen.x)} ${pct(seen.y)}, transparent 78%, var(--survival-fog) 100%)`;
    if (fog.style.backgroundImage !== gradient) fog.style.backgroundImage = gradient;
  }
  const toolbar = element('header', screen);
  toolbar.className = 'survival-field-toolbar ui-surface';
  // Icons with their words: a short screen keeps only the icons.
  const back = uiButton('', { action: exit, variant: 'compact' });
  setButtonIconLabel(back, 'back', t('survivors', 'exit'));
  toolbar.append(back);
  const heroButton = uiButton('', { action: changeHero, variant: 'compact' });
  const face = document.createElement('img');
  face.alt = '';
  face.src = characterFace(practice.hero);
  setButtonIconLabel(heroButton, face, t('raid', practice.hero));
  toolbar.append(heroButton);
  const settingsButton = uiButton('', { action: showSettings, variant: 'compact' });
  setButtonIcon(settingsButton, 'settings', t('ui', 'settings'));
  settingsButton.setAttribute('aria-haspopup', 'dialog');
  settingsButton.setAttribute('aria-controls', 'game-settings');
  settingsButton.setAttribute('aria-keyshortcuts', 'Escape');
  toolbar.append(settingsButton);
  element('span', toolbar, t('survivors', 'keyboard')).className = 'survival-field-keys';
  // The camera: the quarter view, or over the hero's shoulder as the settings choose.
  const view = createSurvivalFieldView(surface, signal, () => active() && skillAim.skill === null);
  const controls = createSurvivalFieldInput(view.direction);
  const crosshair = element('div', screen);
  crosshair.className = 'survival-crosshair';
  crosshair.setAttribute('aria-hidden', 'true');
  crosshair.hidden = true;
  /** The middle of the field on screen: the third-person crosshair, where aims and shots go. */
  function centre() {
    const bounds = surface.getBoundingClientRect();
    return { clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 };
  }
  /** In the third-person view a cursor aim is taken at the crosshair. */
  const atCrosshair = <Input extends object>(input: Input): Input =>
    view.third && 'clientX' in input ? { ...input, ...centre() } : input;
  let firing = false;
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'mouse' && event.button === 0 && view.locked) firing = true;
    },
    { signal },
  );
  document.addEventListener(
    'pointerup',
    (event) => {
      if (event.button === 0) firing = false;
    },
    { signal },
  );
  /** Each frame: show the crosshair, and while the mouse is held attack toward it. */
  function refreshView() {
    crosshair.hidden = !view.third;
    const stage = renderHost.stage;
    const point =
      firing && view.third && skillAim.skill === null && stage
        ? stage.aimAt(centre(), { ...practice.position, slot: practice.playerSlot })
        : undefined;
    controls.shootToward(
      point && { x: point.x - practice.position.x, z: point.z - practice.position.z },
    );
  }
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
  const runHud =
    practice.run &&
    createSurvivalRunHud(screen, practice.hero, practice.run, practice.tickRate, {
      upgrade: (skill) => controls.upgrade(skill),
      choose: (index) => controls.choose(index),
      retry: restart,
      changeHero,
      exit,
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
        const preview = inspectSurvivalAim(
          practice,
          renderHost.stage,
          slot,
          atCrosshair(input),
          view.direction,
        );
        renderHost.stage?.showAim(preview);
        return preview;
      },
      clearPreview: () => renderHost.stage?.showAim(null),
      drop(slot, input) {
        const preview = inspectSurvivalAim(
          practice,
          renderHost.stage,
          slot,
          atCrosshair(input),
          view.direction,
        );
        if (preview.status !== 'ready' || !preview.point) {
          if (missedAimTarget(preview)) skillAim.close();
          return false;
        }
        controls.cast({
          skill: fieldSkills[slot],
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

  function selectSkill(skill: FieldSkill) {
    if (!renderHost.stage || !active()) return;
    const slot = fieldSkills.indexOf(skill) as Skill;
    if (!practice.canUseSkill(slot)) return;
    if (skillAim.skill === slot) return;
    skillAim.close();
    const kind = skillAimKind(practice.definition.skills[slot]);
    if (kind === 'pulse') controls.cast({ skill });
    else skillAim.open(slot, kitSkillName(heroKit(practice.hero), slot), kind);
  }
  back.focus({ preventScroll: true });

  function clearInput() {
    firing = false;
    view.release();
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
    ...(practice.run && { upgrade: (skill: FieldSkill) => controls.upgrade(skill) }),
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
      runHud?.paint(practice.combatView);
      audio.update(practice.combatView, practice.playerSlot);
    },
    refreshAim() {
      refreshView();
      skillAim.refresh();
    },
    drawCombatNumbers,
    drawFog,
    look: () => view.look(),
  });

  /** Hold the session still while the render host changes renderers. */
  async function whileSwitching(change: () => Promise<void>) {
    switching = true;
    frames.rest();
    try {
      await change();
    } finally {
      frames.rest();
      switching = false;
    }
  }
  const switchRenderer = (renderer: BattleRenderer) =>
    whileSwitching(() => renderHost.switchTo(renderer, frames.still, frames.render));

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
      battleRenderers: renderHost.offered,
    });
  }

  return whileSwitching(() => renderHost.open(frames.still, frames.render)).then(() => {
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
