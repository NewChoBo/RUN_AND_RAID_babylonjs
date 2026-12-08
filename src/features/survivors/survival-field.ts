import './survival-field.css';
import '../../ui/styles/combat-numbers.css';
import '../combat/aim/aim-pad.css';
import { t } from '#content/locales/locale.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { fieldMapChoice, openFieldPicker, type FieldEntry } from '../combat/field-picker.ts';
import type { FieldMapId } from '#content/terrain/field-maps.ts';
import { skillAimKind } from '#game/combat/skills/skill-input.ts';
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
import type { FieldCombatMode, FieldScenario } from '../combat/field-combat-mode.ts';
import { bindSurvivalFieldKeys } from './survival-field-keys.ts';

export function createFieldEncounters(
  signal: AbortSignal,
  exit: () => void,
  setRunMusic: (running: boolean) => void,
) {
  const audio = createSurvivalAudio(signal);
  async function play(
    entry: FieldEntry,
    encounter: PracticeEncounter,
    map?: FieldMapId,
    combatMode?: FieldCombatMode,
  ) {
    audio.begin(entry.signal);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const practice = await createHeroPractice(
      entry.hero,
      encounter,
      seed,
      map,
      combatMode?.attacks ?? 'assisted',
    );
    entry.signal.throwIfAborted();
    const show = await mountField(
      entry.signal,
      exit,
      practice,
      audio.combat(practice.tickRate),
      entry.changeHero,
      entry.restart,
      combatMode,
    );
    entry.signal.throwIfAborted();
    if (practice.run) {
      setRunMusic(true);
      entry.signal.addEventListener(
        'abort',
        () => {
          if (!signal.aborted) setRunMusic(false);
        },
        { once: true },
      );
    }
    return show;
  }
  return {
    survival: {
      title: () => t('survivors', 'modeRun'),
      play: (entry, map, mode) => play(entry, 'run', map, mode),
    } satisfies FieldScenario,
    training: {
      title: () => t('ui', 'trainingGround'),
      play: (entry, map, mode) => play(entry, 'practice', map, mode),
    } satisfies FieldScenario,
    openSurvival() {
      openFieldPicker(signal, exit, t('survivors', 'selectHero'), (menu) => {
        // The run is the mode; the practice field with one slime stays for trying skills.
        let encounter: PracticeEncounter = 'run';
        const modes = element('div', menu);
        modes.className = 'survival-mode-choice';
        modes.setAttribute('role', 'group');
        modes.setAttribute('aria-label', t('survivors', 'mode'));
        const modeInfo = element('p', menu);
        modeInfo.className = 'survival-mode-info';
        const modeNames = {
          run: 'modeRun',
          slime: 'modePractice',
          terrain: 'modeTerrain',
        } as const;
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
          map.group.hidden = mode === 'terrain';
        }
        const map = fieldMapChoice(menu);
        choose('run');
        return (entry) =>
          play(entry, encounter, encounter === 'terrain' ? undefined : map.selected());
      });
    },
  };
}

function mountField(
  signal: AbortSignal,
  exit: () => void,
  practice: HeroPractice,
  audio: SurvivalCombatAudio,
  changeHero: () => void,
  restart: () => void,
  combatMode?: FieldCombatMode,
) {
  const screen = element('main', document.body);
  screen.className = 'survival-field';
  screen.inert = true;
  screen.style.visibility = 'hidden';
  signal.addEventListener('abort', () => screen.remove(), { once: true });
  const title = combatMode?.title() ?? t('ui', 'experimentOpenField');
  screen.setAttribute('aria-label', title);
  const surface = element('div', screen);
  surface.className = 'survival-field-surface';
  const renderHost = createSurvivalRenderHost(
    surface,
    signal,
    practice,
    combatMode?.title() ?? t('survivors', 'field'),
  );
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
  element('span', toolbar, combatMode?.keyboardHint() ?? t('survivors', 'keyboard')).className =
    'survival-field-keys';
  let settingsOpen = false;
  let switching = false;
  const active = () => !settingsOpen && !switching && playableViewport.matches && !document.hidden;
  const blocked = () => !!(practice.run?.choices || practice.run?.outcome);
  const fieldAvailable = () => !screen.inert && active() && !blocked();
  const view = combatMode?.controls(
    surface,
    signal,
    fieldAvailable,
    () => {
      const hit = renderHost.stage?.crosshair(
        { ...practice.position, slot: practice.playerSlot },
        Infinity,
      );
      return hit && { facing: hit.facing, slope: hit.slope };
    },
    releaseOrders,
  );
  const canPlay = () => fieldAvailable() && (view?.playing() ?? true);
  const controls = createSurvivalFieldInput(view?.direction, view);
  const touch = createMovementStick(
    t('survivors', 'movement'),
    surface,
    {
      shape: 'disc',
      response: 'linear',
      signal,
      enabled: canPlay,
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
    enabled: () => skillAim?.skill == null && canPlay(),
    select: selectSkill,
    repeat: view ? undefined : (skill) => controls.cast({ skill, repeat: true }),
    basic: view ? { attack: view.attack } : { toggleAuto: controls.toggleAuto },
    jump(held) {
      if (held === false) releaseJump();
      else if (canPlay()) controls.jump(!!held);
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
  const skillAim = combatMode ? undefined : createClassicAim();
  function createClassicAim() {
    const cancelAim = uiButton('', { action: () => pad.close() });
    setButtonIcon(cancelAim, 'close', t('ui', 'close'));
    cancelAim.classList.add('survival-cancel-aim');
    cancelAim.hidden = true;
    screen.append(cancelAim);
    const aimHelp = element('p', screen, t('survivors', 'skillAim'));
    aimHelp.className = 'survival-aim-help survival-field-keys ui-surface';
    aimHelp.hidden = true;

    const pad = new AimPad(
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
            if (missedAimTarget(preview)) pad.close();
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
    return pad;
  }

  function selectSkill(skill: FieldSkill) {
    const stage = renderHost.stage;
    if (!stage || !canPlay()) return;
    const slot = fieldSkills.indexOf(skill) as Skill;
    if (!practice.canUseSkill(slot)) return;
    if (combatMode) {
      const order = combatMode.quickCast(practice, stage, slot);
      if (order) controls.cast(order);
      return;
    }
    if (!skillAim || skillAim.skill === slot) return;
    skillAim.close();
    const kind = skillAimKind(practice.definition.skills[slot]);
    if (kind === 'pulse') controls.cast({ skill });
    else skillAim.open(slot, kitSkillName(heroKit(practice.hero), slot), kind);
  }
  back.focus({ preventScroll: true });

  function releaseOrders() {
    touch.reset();
    controls.clear();
    practice.releaseControls();
    skillAim?.close();
    hud.release();
  }
  function clearInput() {
    if (view) view.clear();
    else releaseOrders();
  }
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', clearInput, { signal });
  playableViewport.addEventListener('change', clearInput, { signal });
  const keys = bindSurvivalFieldKeys(signal, {
    enabled: () => canPlay() && !actions.hidden,
    aim: skillAim,
    settingsEnabled: () => active() && !screen.inert,
    settings: showSettings,
    attack: view?.attack,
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
  let encounterBlocked = false;
  const frames = createSurvivalFieldFrames(practice, controls, {
    active: () => active() && (!view || view.playing() || blocked()),
    ticked() {
      if (view && encounterBlocked !== blocked()) {
        encounterBlocked = blocked();
        if (encounterBlocked) view.clear();
        else view.refresh();
      }
      hud.paint();
      runHud?.paint(practice.combatView);
      audio.update(practice.combatView, practice.playerSlot);
    },
    refreshAim: () => skillAim?.refresh(),
    drawCombatNumbers,
    drawFog,
    look: () => view?.look(),
  });

  /** Hold the session still while the render host changes renderers. */
  async function whileSwitching(change: () => Promise<void>) {
    switching = true;
    frames.rest();
    try {
      clearInput();
      await change();
    } finally {
      frames.rest();
      switching = false;
      view?.refresh();
    }
  }
  const switchRenderer = (renderer: BattleRenderer) =>
    whileSwitching(() => renderHost.switchTo(renderer, frames.still, frames.render));

  function dismissSettings() {
    closeSessionSettings(dismissSettings);
    settingsOpen = false;
    view?.refresh();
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
      hud.paint();
      runHud?.paint(practice.combatView);
      view?.refresh();
      renderHost.focus();
    };
  });
}
