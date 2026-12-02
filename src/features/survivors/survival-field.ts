import './survival-field.css';
import '../../ui/styles/combat-numbers.css';
import '../raid/aim/raid-aim-pad.css';
import { survivalText as t } from '#content/locales/survivors.ts';
import { raidText } from '#content/locales/run-and-raid.ts';
import { HERO_IDS, PRACTICE_HERO_IDS, heroKit } from '#game/heroes/hero-id.ts';
import { uiText } from '#content/locales/ui.ts';
import { combatSoundDirectory, combatSoundIds } from '#content/combat/sound-assets.ts';
import { combatSoundRecordings } from '#content/combat/sound-recordings.ts';
import { type SurvivalPosition } from '#game/survivors/field-movement.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import {
  createHeroPractice,
  type HeroPractice,
  survivalSkills,
  type SurvivalSkill,
} from '#game/survivors/hero-practice.ts';
import { FixedTickStepper } from '#game/session/fixed-tick-stepper.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import { canUseCombatSkill } from '#game/combat/skill-availability.ts';
import { RAID_TOUCH } from '#content/raid/battle/controls.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import {
  RaidAimPad,
  missedAimTarget,
  type RaidAimFeedback,
  type RaidAimInput,
} from '../raid/aim/raid-aim-pad.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { battleIconIndex, setSkillIcon } from '../combat/skill-icon.ts';
import type { createSurvivalView } from '../../platform/babylon/survivors/field-view.ts';
import { createCombatNumbers } from '../../ui/combat-numbers.ts';
import { element, uiButton } from '../../ui/elements.ts';
import {
  bindCombatTap,
  createCombatSkillButton,
  createCombatSkillGestures,
  paintSkillAimKind,
  paintSkillCooldown,
} from '../../ui/combat-skill-button.ts';
import { createAimStick, createMovementStick } from '../../ui/touch-pad.ts';
import { formatSkillCooldown } from '../../ui/skill-cooldown.ts';
import { createCombatAudio } from '../../platform/browser/audio/combat-audio.ts';
import { createEffectPlayer } from '../../platform/browser/audio/effect-player.ts';
import { setButtonIcon } from '../../ui/icons.ts';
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
type View = Awaited<ReturnType<typeof createSurvivalView>>;

export function openSurvivalField(signal: AbortSignal, exit: () => void) {
  const effects = createEffectPlayer(combatSoundIds, combatSoundDirectory, combatSoundRecordings);
  const picker = element('main', document.body);
  picker.className = 'survival-field';
  const menu = element('section', picker);
  menu.className = 'survival-hero-picker ui-surface';
  const heading = element('header', menu);
  heading.append(uiButton(t('exit'), { action: exit, variant: 'compact' }));
  element('h1', heading, t('selectHero'));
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
  for (const hero of HERO_IDS) {
    const button = uiButton(raidText(hero), {
      action: async () => {
        if (session || signal.aborted) return;
        const controller = new AbortController();
        session = controller;
        controller.signal.addEventListener('abort', effects.stop, { once: true });
        unlockEffects();
        roster.inert = true;
        status.textContent = t('loading');
        try {
          const practice = await createHeroPractice(hero);
          controller.signal.throwIfAborted();
          const showField = await mountField(
            controller.signal,
            exit,
            practice,
            createCombatAudio(effects.play, practice.match.tickRate),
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
          status.textContent = t('error');
        }
      },
    });
    if (!PRACTICE_HERO_IDS.some((id) => id === hero)) {
      const face = document.createElement('img');
      face.alt = '';
      face.loading = 'lazy';
      face.src = characterFace(hero);
      button.prepend(face);
    }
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
  const title = uiText('experimentOpenField');
  screen.setAttribute('aria-label', title);
  const canvas = element('canvas', screen);
  const drawCombatNumbers = createCombatNumbers(screen);
  canvas.setAttribute('aria-label', t('field'));
  const toolbar = element('header', screen);
  toolbar.className = 'survival-field-toolbar ui-surface';
  const back = uiButton(t('exit'), { action: exit, variant: 'compact' });
  toolbar.append(back);
  toolbar.append(uiButton(raidText(practice.hero), { action: changeHero, variant: 'compact' }));
  element('span', toolbar, t('keyboard')).className = 'survival-field-keys';
  element('span', toolbar, t('mouse')).className = 'survival-field-keys';
  const keys = new Set<string>();
  const aimKeys = new Set<string>();
  let touchX = 0;
  let touchY = 0;
  let aimX = 0;
  let aimY = 0;
  let manual = false;
  let auto = true;
  let queuedJump: boolean | 'hold' | 'release' = false;
  let queuedCast: { skill: SurvivalSkill; target?: SurvivalPosition; index?: number } | undefined;
  let view: View | undefined;
  let pointer: PointerEvent | undefined;
  const skills = practice.definition.skills;
  const skillName = (slot: Skill) => raidText(`${heroKit(practice.hero)}${skillNameKeys[slot]}`);
  const touch = createMovementStick(
    t('movement'),
    canvas,
    {
      shape: 'disc',
      response: 'linear',
      signal,
      enabled: () => !screen.inert && playableViewport.matches,
    },
    (x, y) => {
      touchX = x;
      touchY = y;
    },
  );
  touch.pad.hidden = true;
  screen.append(touch.pad);
  const aim = createAimStick(
    t('aim'),
    (x, y) => {
      aimX = x;
      aimY = y;
    },
    signal,
  );
  aim.pad.classList.add('survival-field-aim');
  aim.pad.hidden = true;
  screen.append(aim.pad);
  const actions = element('div', screen);
  actions.className = 'survival-field-actions';
  actions.hidden = true;
  const rack = element('div', actions);
  rack.className = 'combat-skill-rack';
  const cancelAim = uiButton('', { action: () => skillAim.close() });
  setButtonIcon(cancelAim, 'close', uiText('close'));
  cancelAim.classList.add('survival-cancel-aim');
  cancelAim.hidden = true;
  screen.append(cancelAim);
  const aimHelp = element('p', screen, t('skillAim'));
  aimHelp.className = 'survival-aim-help survival-field-keys ui-surface';
  aimHelp.hidden = true;
  function inspectAim(slot: Skill, input: RaidAimInput): RaidAimFeedback {
    const rule = skills[slot];
    const origin = practice.position;
    const { range } = practice.match.skillRange(0, slot);
    const cursor = 'clientX' in input ? input : undefined;
    const placement =
      cursor && (rule.kind === 'field' || rule.kind === 'leap')
        ? view?.placement(cursor, origin, range)
        : undefined;
    const direction =
      'dx' in input && (input.dx || input.dz)
        ? view?.fieldDirection(input.dx, input.dz)
        : undefined;
    const targeted = rule.kind === 'target' || rule.kind === 'ward';
    const picked =
      cursor && targeted
        ? view?.pickTarget(
            cursor,
            RAID_TOUCH.targetRadiusPx,
            (index) => practice.match.previewSkill(0, slot, null, index).status === 'ready',
          )
        : undefined;
    const target = typeof picked === 'number' ? picked : undefined;
    const ground = direction
      ? { x: origin.x + direction.x * range, z: origin.z + direction.z * range }
      : rule.kind === 'direction' && cursor
        ? view?.aimAt(cursor.clientX, cursor.clientY)
        : placement?.point;
    const preview = practice.match.previewSkill(0, slot, ground ?? null, target);
    return {
      ...preview,
      targetName: target === 0 ? practice.hero : target === undefined ? undefined : 'trainingDummy',
      limitedCursor: placement?.limitedCursor,
    };
  }

  const skillAim = new RaidAimPad(
    screen,
    {
      aimSensitivity: () => devicePreferences.get().sensitivity,
      preview(slot, input) {
        const preview = inspectAim(slot, input);
        view?.showAim(preview);
        return preview;
      },
      clearPreview: () => view?.showAim(null),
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
      aim.pad.hidden = rack.hidden = jump.hidden = open;
      aimKeys.clear();
      if (open) {
        aim.reset();
        manual = false;
        for (const key of arrowDelta.keys()) keys.delete(key);
      }
    },
  );

  function selectSkill(skill: SurvivalSkill) {
    if (!view) return;
    const slot = survivalSkills.indexOf(skill) as Skill;
    if (!canUseCombatSkill(practice.runner, slot, practice.definition.skills[slot])) return;
    if (skillAim.skill === slot) return;
    skillAim.close();
    const kind = skillAimKind(skills[slot]);
    if (kind === 'pulse') queuedCast = { skill };
    else skillAim.open(slot, skillName(slot), kind);
  }
  const automatic = uiButton(t('auto'), {
    action: () => {
      auto = !auto;
      automatic.setAttribute('aria-pressed', String(auto));
    },
  });
  automatic.setAttribute('aria-pressed', 'true');
  toolbar.append(automatic);
  const score = element('span', toolbar, t('damage', { value: 0 }));
  score.className = 'survival-field-score';
  const gestures = createCombatSkillGestures<SurvivalSkill>(
    RAID_TOUCH.skillDragThresholdPx,
    () => !actions.hidden && skillAim.skill === null,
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
        if (kind !== 'pulse') select();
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
  const jump = uiButton(t('jump'));
  bindCombatTap(jump, () => (queuedJump = true));
  const jet = practice.runner.jetFuel !== undefined;
  let jumpPointer: number | undefined;
  function releaseJump() {
    if (jet) queuedJump = queuedJump === 'hold' ? true : 'release';
  }
  if (jet) {
    jump.onpointerdown = (event) => {
      if (event.button !== 0 || jump.disabled || jumpPointer !== undefined) return;
      jumpPointer = event.pointerId;
      jump.setPointerCapture(event.pointerId);
      queuedJump = 'hold';
    };
    jump.onpointerup =
      jump.onpointercancel =
      jump.onlostpointercapture =
        (event) => {
          if (event.pointerId !== jumpPointer) return;
          jumpPointer = undefined;
          releaseJump();
        };
  }
  jump.classList.add('survival-field-jump', 'combat-jump-button');
  element('kbd', jump, 'Space');
  actions.append(jump);
  back.focus({ preventScroll: true });

  function clearInput() {
    keys.clear();
    touch.reset();
    aim.reset();
    manual = false;
    pointer = undefined;
    queuedJump = false;
    jumpPointer = undefined;
    if (jet) practice.match.jump(0, false);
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
      if (
        !playableViewport.matches ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        actions.hidden
      )
        return;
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
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') pointer = event;
  });
  canvas.addEventListener('pointerleave', () => {
    if (!manual) pointer = undefined;
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || skillAim.skill !== null) return;
    pointer = event;
    manual = true;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('lostpointercapture', (event) => {
    if (event.pointerType === 'mouse') manual = false;
  });

  const clock = new FixedTickStepper();
  let previousTime: number | undefined;
  let motionTime = 0;
  let hudTick = -1;
  let previous = practice.position;
  let previousHeight = 0;
  const active = () => playableViewport.matches && !document.hidden;
  const pressed = (first: string, second: string) => Number(keys.has(first) || keys.has(second));
  signal.addEventListener(
    'abort',
    () => {
      clearInput();
    },
    { once: true },
  );
  function paintHud() {
    const runner = practice.runner;
    for (const { slot, button, art, countdown } of abilityButtons) {
      const ticks = runner.cooldowns[slot]!;
      const unavailable = !canUseCombatSkill(runner, slot, skills[slot]);
      setSkillIcon(
        art,
        practice.hero,
        battleIconIndex(practice.hero, slot, runner.heroView.shieldMode),
      );
      if (button.disabled !== unavailable) button.disabled = unavailable;
      paintSkillCooldown(
        button,
        ticks > 0,
        (360 * ticks) / Math.max(1, runner.cooldownDurations[slot]!),
      );
      const label = formatSkillCooldown(ticks, practice.match.tickRate);
      if (countdown.textContent !== label) countdown.textContent = label;
    }
    const damage = t('damage', { value: practice.damage });
    if (score.textContent !== damage) score.textContent = damage;
  }
  return import('../../platform/babylon/survivors/field-view.ts').then(
    async ({ createSurvivalView, fieldDirection }) => {
      signal.throwIfAborted();
      const field = await createSurvivalView(canvas, signal, practice);
      signal.throwIfAborted();
      view = field;
      touch.pad.hidden = false;
      aim.pad.hidden = false;
      actions.hidden = false;
      field.start(() => {
        const now = performance.now();
        const dt = active() ? Math.min(0.1, (now - (previousTime ?? now)) / 1000) : 0;
        previousTime = now;
        if (!active()) return;
        motionTime += dt;
        const direction = fieldDirection(
          touchX + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
          -touchY + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'),
        );
        const stickAim = aimX || aimY ? fieldDirection(aimX, -aimY) : undefined;
        const pointerAim =
          manual && pointer ? field.aimAt(pointer.clientX, pointer.clientY) : undefined;
        const blend = clock.advance(dt * practice.match.tickRate, active, () => {
          previous = practice.position;
          previousHeight = practice.height;
          practice.step({
            move: direction,
            aim: queuedCast ? undefined : stickAim,
            target: queuedCast?.target ?? pointerAim,
            auto,
            shoot: !!stickAim || manual,
            jump: queuedJump,
            skill: queuedCast?.skill,
            skillTarget: queuedCast?.index,
          });
          queuedCast = undefined;
          queuedJump = false;
        });
        const position = practice.position;
        const delta = { x: position.x - previous.x, z: position.z - previous.z };
        const aim =
          stickAim ??
          (pointerAim && { x: pointerAim.x - position.x, z: pointerAim.z - position.z });
        if (hudTick !== practice.tick) {
          hudTick = practice.tick;
          paintHud();
          audio.update(practice.match, practice.runner.slot);
        }
        skillAim.refresh();
        field.draw(
          { x: previous.x + delta.x * blend, z: previous.z + delta.z * blend },
          delta,
          previousHeight + (practice.height - previousHeight) * blend,
          motionTime,
          dt,
          blend,
          aim && (aim.x || aim.z) ? Math.atan2(aim.x, aim.z) : undefined,
        );
        drawCombatNumbers(
          practice.match.healthChanges,
          practice.tick + blend,
          practice.runner.slot,
          practice.match.tickRate,
          field.projectHealthChange,
        );
      });
      field.draw(previous, { x: 0, z: 0 }, previousHeight, 0, 0, 0);
      return () => {
        screen.inert = false;
        screen.style.removeProperty('visibility');
        canvas.focus({ preventScroll: true });
      };
    },
  );
}
