import './survival-field.css';
import '../../ui/styles/combat-numbers.css';
import '../raid/aim/raid-aim-pad.css';
import { translate } from '#content/locales/locale.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { combatSoundDirectory, combatSoundIds } from '#content/combat/sound-assets.ts';
import { combatSoundRecordings } from '#content/combat/sound-recordings.ts';
import { type SurvivalPosition } from '#game/survivors/field-movement.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import { canPressJump, hasAirJump } from '#game/raid/movement/air-movement.ts';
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
const survivalHeroIds = ['hammer', 'longshot'] as const satisfies readonly HeroId[];

export function openSurvivalField(signal: AbortSignal, exit: () => void) {
  const effects = createEffectPlayer(combatSoundIds, combatSoundDirectory, combatSoundRecordings);
  const picker = element('main', document.body);
  picker.className = 'survival-field';
  const menu = element('section', picker);
  menu.className = 'survival-hero-picker ui-surface';
  const heading = element('header', menu);
  heading.append(uiButton(translate('survivors', 'exit'), { action: exit, variant: 'compact' }));
  element('h1', heading, translate('survivors', 'selectHero'));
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
    const button = uiButton(translate('raid', hero), {
      action: async () => {
        if (session || signal.aborted) return;
        const controller = new AbortController();
        session = controller;
        controller.signal.addEventListener('abort', effects.stop, { once: true });
        unlockEffects();
        roster.inert = true;
        status.textContent = translate('survivors', 'loading');
        try {
          const practice = await createHeroPractice(hero, 'slime');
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
          status.textContent = translate('survivors', 'error');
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
  const title = translate('ui', 'experimentOpenField');
  screen.setAttribute('aria-label', title);
  const canvas = element('canvas', screen);
  const drawCombatNumbers = createCombatNumbers(screen);
  canvas.setAttribute('aria-label', translate('survivors', 'field'));
  const toolbar = element('header', screen);
  toolbar.className = 'survival-field-toolbar ui-surface';
  const back = uiButton(translate('survivors', 'exit'), { action: exit, variant: 'compact' });
  toolbar.append(back);
  toolbar.append(
    uiButton(translate('raid', practice.hero), { action: changeHero, variant: 'compact' }),
  );
  element('span', toolbar, translate('survivors', 'keyboard')).className = 'survival-field-keys';
  const keys = new Set<string>();
  const aimKeys = new Set<string>();
  let touchX = 0;
  let touchY = 0;
  let auto = true;
  let queuedJump: boolean | 'hold' | 'release' = false;
  let queuedCast:
    { skill: SurvivalSkill; target?: SurvivalPosition; index?: number; repeat?: true } | undefined;
  let view: View | undefined;
  const skills = practice.definition.skills;
  const skillName = (slot: Skill) =>
    translate('raid', `${heroKit(practice.hero)}${skillNameKeys[slot]}`);
  const touch = createMovementStick(
    translate('survivors', 'movement'),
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
  const actions = element('div', screen);
  actions.className = 'survival-field-actions';
  actions.hidden = true;
  const rack = element('div', actions);
  rack.className = 'combat-skill-rack';
  const cancelAim = uiButton('', { action: () => skillAim.close() });
  setButtonIcon(cancelAim, 'close', translate('ui', 'close'));
  cancelAim.classList.add('survival-cancel-aim');
  cancelAim.hidden = true;
  screen.append(cancelAim);
  const aimHelp = element('p', screen, translate('survivors', 'skillAim'));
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
      targetName: target === 0 ? practice.hero : target === undefined ? undefined : 'survivalSlime',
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
      rack.hidden = open;
      jumpControl.setHidden(open);
      aimKeys.clear();
      if (open) {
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
  const automatic = uiButton(translate('survivors', 'auto'), {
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
        if (kind === 'pulse') return;
        const aim = practice.match.previewRepeat(0, slot);
        if (aim?.status === 'ready') {
          feedback.hidden = true;
          queuedCast = { skill, repeat: true };
        } else {
          feedback.textContent = translate('raid', aim ? 'repeatUnavailable' : 'repeatMissing');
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
  const jet = practice.runner.jetFuel !== undefined;
  function releaseJump() {
    if (jet) queuedJump = queuedJump === 'hold' ? true : 'release';
  }
  const jumpControl = createCombatJumpButton(actions, translate('survivors', 'jump'), (held) => {
    if (held === false) releaseJump();
    else queuedJump = held ? 'hold' : true;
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
    const jump = jumpControl.button;
    jump.disabled = !jumpControl.held && !canPressJump(runner);
    const jumpLabel = translate('raid', jet ? 'jet' : hasAirJump(runner) ? 'airJump' : 'jump');
    if (jumpControl.label.textContent !== jumpLabel) jumpControl.label.textContent = jumpLabel;
    if (!feedback.hidden && performance.now() >= feedbackUntil) feedback.hidden = true;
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
        skillCooldownDegrees(ticks, runner.cooldownDurations[slot]!),
      );
      const label = formatSkillCooldown(ticks, practice.match.tickRate);
      if (countdown.textContent !== label) countdown.textContent = label;
    }
    const health = runner.respawn
      ? translate('survivors', 'reviving', {
          seconds: Math.ceil(runner.respawn / practice.match.tickRate),
        })
      : translate('survivors', 'health', { current: runner.hp, max: runner.stats.hp });
    const status = `${health} · ${translate('survivors', 'kills', { value: runner.kills })}`;
    if (score.textContent !== status) score.textContent = status;
  }
  return import('../../platform/babylon/survivors/field-view.ts').then(
    async ({ createSurvivalView, fieldDirection }) => {
      signal.throwIfAborted();
      const field = await createSurvivalView(canvas, signal, practice);
      signal.throwIfAborted();
      view = field;
      touch.pad.hidden = false;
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
        const blend = clock.advance(dt * practice.match.tickRate, active, () => {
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
