import './field.css';
import '../../ui/styles/combat-numbers.css';
import './aim/aim-pad.css';
import { t } from '#content/locales/locale.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { skillAimKind } from '#game/combat/skills/skill-input.ts';
import { fieldSkills, type FieldSkill } from '#game/session/field-session.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import type { Skill, CombatPoint } from '#game/combat/combat-state.ts';
import { AimPad, missedAimTarget } from './aim/aim-pad.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { kitSkillName } from './skill-names.ts';
import type { FieldStage } from '../../platform/browser/rendering/field-stage.ts';
import type { BattleRenderer } from '../../platform/browser/device/battle-settings.ts';
import { createCombatNumbers } from '../../ui/combat-numbers.ts';
import { combatNumberRules } from '#presentation/combat/hud/health-display.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createMovementStick } from '../../ui/touch-pad.ts';
import { setButtonIcon, setButtonIconLabel } from '../../ui/icons.ts';
import { playableViewport } from '../launch/viewport-limit.ts';
import { closeSessionSettings, openSettings } from '../settings/settings.ts';
import { inspectFieldAim } from './field-aim.ts';
import { createSkillDragAim } from './aim/skill-drag-aim.ts';
import { aimCandidates, canPressSkill } from '#presentation/combat/aim/drag-aim.ts';
import { createFieldFrames } from './field-frames.ts';
import { createFieldHud } from './field-hud.ts';
import { createFieldInput } from './field-input.ts';
import type { FieldCombatMode, FieldEncounter } from './field-combat-mode.ts';
import { bindFieldKeys } from './field-keys.ts';
import type { FieldEntry } from './field-picker.ts';

export function mountCombatField(
  { signal, changeHero, exitLabel }: FieldEntry,
  exit: () => void,
  encounter: FieldEncounter,
  mode:
    | FieldCombatMode
    | { attacks: 'assisted'; direction: (right: number, forward: number) => CombatPoint },
) {
  const practice = encounter.session;
  const combatMode = mode.attacks === 'direct' ? mode : undefined;
  const screen = element('main', document.body);
  screen.className = 'field-screen';
  screen.inert = true;
  screen.style.visibility = 'hidden';
  signal.addEventListener('abort', () => screen.remove(), { once: true });
  const title = combatMode?.title() ?? t('ui', 'experimentOpenField');
  screen.setAttribute('aria-label', title);
  const surface = element('div', screen);
  surface.className = 'field-surface';
  const renderHost = encounter.renderer(surface, combatMode?.title() ?? t('field', 'field'));
  const drawCombatNumbers = createCombatNumbers(screen, combatNumberRules);
  // The fog of war: darkness over the field beyond what the player's side sees, under the HUD.
  const fog = document.createElement('div');
  fog.className = 'field-fog';
  fog.hidden = true;
  surface.after(fog);
  function drawFog(field: FieldStage) {
    const seen = field.fogOnScreen();
    fog.hidden = !seen;
    if (!seen) return;
    const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
    const gradient = `radial-gradient(ellipse ${pct(seen.rx)} ${pct(seen.ry)} at ${pct(seen.x)} ${pct(seen.y)}, transparent 78%, var(--field-fog) 100%)`;
    if (fog.style.backgroundImage !== gradient) fog.style.backgroundImage = gradient;
  }
  const toolbar = element('header', screen);
  toolbar.className = 'field-toolbar ui-surface';
  // Icons with their words: a short screen keeps only the icons.
  const back = uiButton('', { action: exit, variant: 'compact' });
  setButtonIconLabel(back, 'back', exitLabel ?? t('field', 'exit'));
  toolbar.append(back);
  const heroButton = uiButton('', { action: changeHero, variant: 'compact' });
  const face = document.createElement('img');
  face.alt = '';
  face.src = characterFace(practice.hero);
  setButtonIconLabel(heroButton, face, t('combat', practice.hero));
  toolbar.append(heroButton);
  const settingsButton = uiButton('', { action: showSettings, variant: 'compact' });
  setButtonIcon(settingsButton, 'settings', t('ui', 'settings'));
  settingsButton.setAttribute('aria-haspopup', 'dialog');
  settingsButton.setAttribute('aria-controls', 'game-settings');
  settingsButton.setAttribute('aria-keyshortcuts', 'Escape');
  toolbar.append(settingsButton);
  element('span', toolbar, combatMode?.keyboardHint() ?? t('field', 'keyboard')).className =
    'field-keys';
  let settingsOpen = false;
  let switching = false;
  const active = () => !settingsOpen && !switching && playableViewport.matches && !document.hidden;
  const blocked = () => encounter.progress?.blocked ?? false;
  const fieldAvailable = () => !screen.inert && active() && !blocked();
  const view = combatMode?.controls(
    surface,
    signal,
    fieldAvailable,
    () => {
      const hit = renderHost.stage?.crosshair(
        { ...practice.position, height: practice.height, slot: practice.playerSlot },
        Infinity,
      );
      return hit && { facing: hit.facing, slope: hit.slope, at: hit.at };
    },
    releaseOrders,
    encounter.online?.initialHeading ?? practice.facing,
    practice.tickRate,
  );
  const canPlay = () => fieldAvailable() && (view?.playing() ?? true);
  const direction = mode.attacks === 'assisted' ? mode.direction : view!.direction;
  const controls = createFieldInput(direction, view);
  const touch = createMovementStick(
    t('field', 'movement'),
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
  actions.className = 'field-actions';
  actions.hidden = true;
  const jet = practice.usesJet;
  let dragAim: ReturnType<typeof createSkillDragAim<number>> | undefined;
  function releaseJump() {
    if (jet) controls.releaseJump();
  }
  const hud = createFieldHud(
    toolbar,
    actions,
    practice,
    {
      enabled: () => skillAim?.skill == null && canPlay(),
      select: selectSkill,
      repeat: view ? undefined : (skill) => controls.cast({ skill, repeat: true }),
      drag: view ? undefined : createDragAim(),
      basic: view ? { attack: view.attack } : { toggleAuto: controls.toggleAuto },
      jump(held) {
        if (held === false) releaseJump();
        else if (canPlay()) controls.jump(!!held);
      },
    },
    encounter.progress,
  );
  const skillAim = combatMode ? undefined : createClassicAim();
  /** Skill buttons dragged as sticks, for the field that aims from its buttons. */
  function createDragAim() {
    const kind = (slot: Skill) => skillAimKind(practice.definition.skills[slot]);
    const player = () => practice.combatView.combatants[practice.playerSlot];
    const drag = createSkillDragAim<number>({
      enabled: () => devicePreferences.get().skillAim === 'drag',
      kind,
      origin: () => practice.position,
      facing: () => practice.facing,
      range: (slot) => practice.skillRange(slot),
      candidates(slot) {
        const self = player();
        if (!self) return [];
        return aimCandidates(
          kind(slot),
          practice.position,
          practice.skillRange(slot),
          practice.combatView.combatants
            .filter((body) => !body.respawn)
            .map(({ slot: id, x, z, team }) => ({ id, x, z, enemy: team !== self.team })),
          practice.canUseSkill(slot)
            ? (id) => practice.previewSkill(slot, null, id).status === 'ready'
            : undefined,
        );
      },
      direction,
      canPress(slot) {
        const self = player();
        return (
          !!self &&
          !!renderHost.stage &&
          canPlay() &&
          canPressSkill(self, slot, practice.skillRule(slot), practice.tickRate)
        );
      },
      inspect: (slot, { point, target }) => practice.previewSkill(slot, point, target),
      show: (aim) => renderHost.stage?.showAim(aim),
      cast(slot, { point, target }) {
        const skill = fieldSkills[slot];
        if (kind(slot) === 'pulse') controls.cast({ skill });
        else if (target !== undefined) controls.cast({ skill, index: target });
        else if (point) controls.cast({ skill, target: point });
        else return false;
        return true;
      },
      feedback: (text) => hud.showFeedback(text),
    });
    signal.addEventListener('abort', () => drag.forget(), { once: true });
    dragAim = drag;
    return drag;
  }
  function createClassicAim() {
    const cancelAim = uiButton('', { action: () => pad.close() });
    setButtonIcon(cancelAim, 'close', t('ui', 'close'));
    cancelAim.classList.add('field-cancel-aim');
    cancelAim.hidden = true;
    screen.append(cancelAim);
    const aimHelp = element('p', screen, t('field', 'skillAim'));
    aimHelp.className = 'field-aim-help field-keys ui-surface';
    aimHelp.hidden = true;

    const pad = new AimPad(
      screen,
      {
        aimSensitivity: () => devicePreferences.get().sensitivity,
        preview(slot, input) {
          const preview = inspectFieldAim(practice, renderHost.stage, slot, input, direction);
          renderHost.stage?.showAim(preview);
          return preview;
        },
        clearPreview: () => renderHost.stage?.showAim(null),
        drop(slot, input) {
          const preview = inspectFieldAim(practice, renderHost.stage, slot, input, direction);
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

  function releaseOrders(keepMovement = false) {
    touch.reset();
    controls.clear(keepMovement);
    if (encounter.online) encounter.online.release();
    else practice.releaseControls();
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
  const keys = bindFieldKeys(signal, {
    enabled: () => canPlay() && !actions.hidden,
    trackMovement: view && fieldAvailable,
    aim: skillAim,
    settingsEnabled: () => active() && !screen.inert,
    settings: showSettings,
    standings: encounter.progress?.standings,
    attack: view?.attack,
    pressMove: controls.press,
    releaseMove: controls.lift,
    jump: () => controls.jump(jet),
    releaseJump,
    skill: selectSkill,
    upgrade: encounter.progress?.upgrade,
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
  function paintField() {
    if (view && encounterBlocked !== blocked()) {
      encounterBlocked = blocked();
      if (encounterBlocked) view.clear();
      else view.refresh();
    }
    hud.paint();
    encounter.progress?.paint();
  }
  encounter.progress?.mount(screen, paintField);
  const frames = createFieldFrames(practice, controls, {
    afterStep: encounter.afterStep,
    externalClock: !!encounter.online,
    active: () => active() && (!!encounter.online || ((!view || view.playing()) && !blocked())),
    ticked() {
      paintField();
      encounter.ticked();
    },
    refreshAim() {
      if (dragAim?.aiming) dragAim.refresh();
      else skillAim?.refresh();
    },
    drawCombatNumbers,
    drawFog,
    look: () => view?.look(),
  });

  window.addEventListener(
    'resize',
    () => {
      if (!canPlay() && renderHost.stage) frames.still(renderHost.stage);
    },
    { signal },
  );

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

  // A renderer that comes up after the field opened, as a desktop host still starting does, takes
  // over the way a change in the settings does.
  return whileSwitching(() =>
    renderHost.open(frames.still, frames.render, (renderer) =>
      switching ? Promise.resolve() : switchRenderer(renderer),
    ),
  ).then(() => {
    signal.throwIfAborted();
    touch.pad.hidden = false;
    actions.hidden = false;
    return () => {
      screen.inert = false;
      screen.style.removeProperty('visibility');
      paintField();
      encounter.start(() =>
        canPlay()
          ? controls.take()
          : { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false },
      );
      view?.refresh();
      renderHost.focus();
    };
  });
}
