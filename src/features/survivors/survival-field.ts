import './survival-field.css';
import '../../ui/styles/combat-numbers.css';
import '../combat/aim/aim-pad.css';
import { t } from '#content/locales/locale.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { combatSoundDirectory, combatSoundIds } from '#content/combat/sound-assets.ts';
import { combatSoundRecordings } from '#content/combat/sound-recordings.ts';
import { type SurvivalPosition } from '#game/survivors/field-movement.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import { createHeroPractice, type HeroPractice } from '#game/survivors/hero-practice.ts';
import { survivalSkills, type SurvivalSkill } from '#game/survivors/practice-session.ts';
import { FixedTickStepper } from '#game/session/fixed-tick-stepper.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { AimPad, missedAimTarget, type AimFeedback, type AimInput } from '../combat/aim/aim-pad.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { battleIconIndex, setSkillIcon } from '../combat/skill-icon.ts';
import type { SurvivalStage } from '../../platform/browser/rendering/survival-view.ts';
import { createSurvivalRenderHost } from '../../platform/browser/rendering/survival-renderer.ts';
import { survivalRenderers } from '../../platform/browser/rendering/battle-renderer.ts';
import { survivalFieldDirection } from '#presentation/survivors/survival-camera.ts';
import {
  battleRenderer,
  type BattleRenderer,
} from '../../platform/browser/device/battle-settings.ts';
import { createCombatNumbers } from '../../ui/combat-numbers.ts';
import { element, uiButton } from '../../ui/elements.ts';
import {
  createCombatSkillButton,
  createCombatSkillGestures,
  paintSkillAimKind,
  paintSkillCooldown,
} from '../../ui/combat-skill-button.ts';
import { createMovementStick } from '../../ui/touch-pad.ts';
import { createCombatJumpButton } from '../../ui/combat-jump-button.ts';
import { formatSkillCooldown, skillCooldownDegrees } from '../../ui/skill-cooldown.ts';
import { createCombatAudio } from '../../platform/browser/audio/combat-audio.ts';
import { createEffectPlayer } from '../../platform/browser/audio/effect-player.ts';
import { setButtonIcon } from '../../ui/icons.ts';
import { playableViewport } from '../launch/viewport-limit.ts';
import { closeSessionSettings, openSettings } from '../settings/settings.ts';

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
const skillKeys = new Map<string, SurvivalSkill>([
  ['KeyQ', 'q'],
  ['ShiftLeft', 'w'],
  ['ShiftRight', 'w'],
  ['KeyE', 'e'],
  ['KeyR', 'r'],
]);
const skillLabels = ['Q', 'Shift', 'E', 'R'];
const skillSlots = ['pulse', 'bolt', 'field', 'fury'];
const skillNameKeys = ['Pulse', 'Bolt', 'Field', 'Fury'] as const;
const arrowDelta = new Map<string, readonly [number, number]>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);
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
  const keys = new Set<string>();
  const aimKeys = new Set<string>();
  let touchX = 0;
  let touchY = 0;
  let auto = true;
  let queuedJump: boolean | 'hold' | 'release' = false;
  let queuedCast:
    { skill: SurvivalSkill; target?: SurvivalPosition; index?: number; repeat?: true } | undefined;
  let settingsOpen = false;
  let switching = false;
  const skills = practice.definition.skills;
  const skillName = (slot: Skill) => t('raid', `${heroKit(practice.hero)}${skillNameKeys[slot]}`);
  const touch = createMovementStick(
    t('survivors', 'movement'),
    surface,
    {
      shape: 'disc',
      response: 'linear',
      signal,
      enabled: () => !screen.inert && active(),
    },
    (x, y) => {
      touchX = x;
      touchY = y;
    },
  );
  touch.pad.hidden = true;
  screen.append(touch.pad);
  const actions = element('div', screen);
  actions.className = 'survival-field-actions';
  actions.hidden = true;
  const rack = element('div', actions);
  rack.className = 'combat-skill-rack';
  const cancelAim = uiButton('', { action: () => skillAim.close() });
  setButtonIcon(cancelAim, 'close', t('ui', 'close'));
  cancelAim.classList.add('survival-cancel-aim');
  cancelAim.hidden = true;
  screen.append(cancelAim);
  const aimHelp = element('p', screen, t('survivors', 'skillAim'));
  aimHelp.className = 'survival-aim-help survival-field-keys ui-surface';
  aimHelp.hidden = true;
  function inspectAim(slot: Skill, input: AimInput): AimFeedback {
    const { stage } = renderHost;
    const rule = skills[slot];
    const origin = practice.position;
    const range = practice.skillRange(slot);
    const cursor = 'clientX' in input ? input : undefined;
    const placement =
      cursor && (rule.kind === 'field' || rule.kind === 'leap')
        ? stage?.placement(cursor, origin, range)
        : undefined;
    const direction =
      'dx' in input && (input.dx || input.dz)
        ? survivalFieldDirection(input.dx, input.dz)
        : undefined;
    const targeted = rule.kind === 'target' || rule.kind === 'ward';
    const picked =
      cursor && targeted
        ? stage?.pickTarget(
            cursor,
            AIM_CONTROLS.targetRadiusPx,
            (index) => practice.previewSkill(slot, null, index).status === 'ready',
          )
        : undefined;
    const target = typeof picked === 'number' ? picked : undefined;
    const ground = direction
      ? { x: origin.x + direction.x * range, z: origin.z + direction.z * range }
      : rule.kind === 'direction' && cursor
        ? stage?.aimAt(cursor)
        : placement?.point;
    const preview = practice.previewSkill(slot, ground ?? null, target);
    return {
      ...preview,
      targetLabel:
        target === 0
          ? t('raid', practice.hero)
          : target === undefined
            ? undefined
            : t('raid', 'survivalSlime'),
      limitedCursor: placement?.limitedCursor,
    };
  }

  const skillAim = new AimPad(
    screen,
    {
      aimSensitivity: () => devicePreferences.get().sensitivity,
      preview(slot, input) {
        const preview = inspectAim(slot, input);
        renderHost.stage?.showAim(preview);
        return preview;
      },
      clearPreview: () => renderHost.stage?.showAim(null),
      drop(slot, input) {
        const preview = inspectAim(slot, input);
        if (preview.status !== 'ready' || !preview.point) {
          if (missedAimTarget(preview)) skillAim.close();
          return false;
        }
        queuedCast = {
          skill: survivalSkills[slot],
          target: preview.point,
          index: typeof preview.target === 'number' ? preview.target : undefined,
        };
        return true;
      },
    },
    (open) => {
      cancelAim.hidden = aimHelp.hidden = !open;
      rack.hidden = open;
      jumpControl.setHidden(open);
      aimKeys.clear();
      if (open) {
        for (const key of arrowDelta.keys()) keys.delete(key);
      }
    },
  );

  function selectSkill(skill: SurvivalSkill) {
    if (!renderHost.stage || !active()) return;
    const slot = survivalSkills.indexOf(skill) as Skill;
    if (!practice.canUseSkill(slot)) return;
    if (skillAim.skill === slot) return;
    skillAim.close();
    const kind = skillAimKind(skills[slot]);
    if (kind === 'pulse') queuedCast = { skill };
    else skillAim.open(slot, skillName(slot), kind);
  }
  const automatic = uiButton(t('survivors', 'auto'), {
    action: () => {
      auto = !auto;
      automatic.setAttribute('aria-pressed', String(auto));
    },
  });
  automatic.setAttribute('aria-pressed', 'true');
  toolbar.append(automatic);
  const score = element('span', toolbar);
  score.className = 'survival-field-score';
  const feedback = element('output', toolbar);
  feedback.hidden = true;
  let feedbackUntil = 0;
  const gestures = createCombatSkillGestures<SurvivalSkill>(
    AIM_CONTROLS.skillDragThresholdPx,
    () => !actions.hidden && skillAim.skill === null && active(),
  );
  const abilityButtons = survivalSkills.map((skill, index) => {
    const slot = index as Skill;
    const label = skillName(slot);
    const { button, art, charge: countdown, name } = createCombatSkillButton(rack, label);
    name.hidden = true;
    const kind = skillAimKind(skills[slot]);
    const aimLabel = paintSkillAimKind(button, kind);
    const select = () => selectSkill(skill);
    gestures.bind(button, skill, {
      tap: select,
      activate: select,
      dragOut() {
        if (kind === 'pulse') return;
        const aim = practice.previewRepeat(slot);
        if (aim?.status === 'ready') {
          feedback.hidden = true;
          queuedCast = { skill, repeat: true };
        } else {
          feedback.textContent = t('raid', aim ? 'repeatUnavailable' : 'repeatMissing');
          feedback.hidden = false;
          feedbackUntil = performance.now() + 2000;
        }
      },
    });
    button.dataset.skill = skillSlots[index];
    button.title = label + ' · ' + aimLabel;
    button.setAttribute('aria-label', skill.toUpperCase() + ' · ' + button.title);
    setSkillIcon(art, practice.hero, battleIconIndex(practice.hero, slot));
    const key = element('kbd', button, skillLabels[index]);
    key.dataset.touchLabel = skill.toUpperCase();
    return { slot, button, art, countdown };
  });
  const jet = practice.usesJet;
  function releaseJump() {
    if (jet) queuedJump = queuedJump === 'hold' ? true : 'release';
  }
  const jumpControl = createCombatJumpButton(actions, t('survivors', 'jump'), (held) => {
    if (held === false) releaseJump();
    else if (active()) queuedJump = held ? 'hold' : true;
  });
  jumpControl.setHoldControl(jet);
  jumpControl.button.classList.add('survival-field-jump');
  jumpControl.button.setAttribute('aria-keyshortcuts', 'Space');
  back.focus({ preventScroll: true });

  function clearInput() {
    keys.clear();
    touch.reset();
    jumpControl.release();
    queuedJump = false;
    practice.releaseControls();
    queuedCast = undefined;
    skillAim.close();
    gestures.end();
  }
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', clearInput, { signal });
  playableViewport.addEventListener('change', clearInput, { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (!active() || event.ctrlKey || event.altKey || event.metaKey || actions.hidden) return;
      if (skillAim.skill !== null) {
        const delta = arrowDelta.get(event.code);
        if (delta || event.code === 'Enter' || event.code === 'Escape') {
          event.preventDefault();
          if (delta) {
            aimKeys.add(event.code);
            let x = 0;
            let y = 0;
            for (const key of aimKeys) {
              const [dx, dy] = arrowDelta.get(key)!;
              x += dx;
              y += dy;
            }
            skillAim.adjust(x, y);
          } else if (!event.repeat && event.code === 'Enter') skillAim.confirm();
          else if (event.code === 'Escape') skillAim.close();
          return;
        }
      }
      if (event.code === 'Escape' && !event.repeat) {
        event.preventDefault();
        showSettings();
        return;
      }
      if (controls.has(event.code)) {
        event.preventDefault();
        keys.add(event.code);
        return;
      }
      const skill = skillKeys.get(event.code);
      if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) queuedJump = jet ? 'hold' : true;
      }
      if (skill && !event.repeat) {
        event.preventDefault();
        selectSkill(skill);
      }
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (event) => {
      keys.delete(event.code);
      aimKeys.delete(event.code);
      if (event.code === 'Space') releaseJump();
    },
    { signal },
  );
  const clock = new FixedTickStepper();
  let previousTime: number | undefined;
  let motionTime = 0;
  let hudTick = -1;
  let previous = practice.position;
  let previousHeight = 0;
  const active = () => !settingsOpen && !switching && playableViewport.matches && !document.hidden;
  const pressed = (first: string, second: string) => Number(keys.has(first) || keys.has(second));
  signal.addEventListener(
    'abort',
    () => {
      clearInput();
      closeSessionSettings(dismissSettings);
    },
    { once: true },
  );
  function paintHud() {
    const hud = practice.readHud();
    const jump = jumpControl.button;
    jump.disabled = !jumpControl.held && !hud.canJump;
    const jumpLabel = t('raid', jet ? 'jet' : hud.airJump ? 'airJump' : 'jump');
    if (jumpControl.label.textContent !== jumpLabel) jumpControl.label.textContent = jumpLabel;
    if (!feedback.hidden && performance.now() >= feedbackUntil) feedback.hidden = true;
    for (const { slot, button, art, countdown } of abilityButtons) {
      const { cooldown: ticks, duration, available } = hud.skills[slot]!;
      const unavailable = !available;
      setSkillIcon(art, practice.hero, battleIconIndex(practice.hero, slot, hud.shieldMode));
      if (button.disabled !== unavailable) button.disabled = unavailable;
      paintSkillCooldown(button, ticks > 0, skillCooldownDegrees(ticks, duration));
      const label = formatSkillCooldown(ticks, practice.tickRate);
      if (countdown.textContent !== label) countdown.textContent = label;
    }
    const health = hud.respawnTicks
      ? t('survivors', 'reviving', {
          seconds: Math.ceil(hud.respawnTicks / practice.tickRate),
        })
      : t('survivors', 'health', { current: hud.hp, max: hud.maxHp });
    const status = `${health} · ${t('survivors', 'kills', { value: hud.kills })}`;
    if (score.textContent !== status) score.textContent = status;
  }
  function render(field: SurvivalStage) {
    const now = performance.now();
    const dt = active() ? Math.min(0.1, (now - (previousTime ?? now)) / 1000) : 0;
    previousTime = now;
    if (!active()) return;
    motionTime += dt;
    const direction = survivalFieldDirection(
      touchX + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
      -touchY + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'),
    );
    const blend = clock.advance(dt * practice.tickRate, active, () => {
      previous = practice.position;
      previousHeight = practice.height;
      practice.step({
        move: direction,
        target: queuedCast?.target,
        auto,
        shoot: false,
        jump: queuedJump,
        skill: queuedCast?.skill,
        skillTarget: queuedCast?.index,
        repeat: queuedCast?.repeat,
      });
      queuedCast = undefined;
      queuedJump = false;
    });
    const position = practice.position;
    const delta = { x: position.x - previous.x, z: position.z - previous.z };
    if (hudTick !== practice.tick) {
      hudTick = practice.tick;
      paintHud();
      audio.update(practice.combatView, practice.playerSlot);
    }
    skillAim.refresh();
    field.present({
      position: { x: previous.x + delta.x * blend, z: previous.z + delta.z * blend },
      delta,
      height: previousHeight + (practice.height - previousHeight) * blend,
      seconds: motionTime,
      dt,
      subtick: blend,
    });
    drawCombatNumbers(
      practice.combatView.healthChanges,
      practice.tick + blend,
      practice.playerSlot,
      practice.tickRate,
      field.projectHealthChange,
    );
  }

  async function switchRenderer(renderer: BattleRenderer) {
    switching = true;
    previousTime = undefined;
    try {
      await renderHost.switchTo(
        renderer,
        (field) =>
          field.present({
            position: practice.position,
            delta: { x: 0, z: 0 },
            height: practice.height,
            seconds: motionTime,
            dt: 0,
            subtick: 0,
          }),
        render,
      );
    } finally {
      previousTime = undefined;
      switching = false;
    }
  }

  function dismissSettings() {
    closeSessionSettings(dismissSettings);
    settingsOpen = false;
    previousTime = undefined;
    settingsButton.focus({ preventScroll: true });
  }

  function showSettings() {
    if (settingsOpen || switching || !renderHost.stage) return;
    settingsOpen = true;
    previousTime = undefined;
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
