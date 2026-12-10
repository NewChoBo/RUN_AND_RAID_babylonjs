import { castGauge } from '#presentation/combat/hud/cast-gauge.ts';
import { jetFuelShare } from '#presentation/combat/hud/fuel-gauge.ts';
import { createCombatCastGauge } from '../../ui/combat-cast-gauge.ts';
import { createCombatStatus } from './combat-status.ts';
import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { t } from '#content/locales/locale.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { skillAimKind } from '#game/combat/skills/skill-input.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import type { PlayableFieldSession } from './field-combat-mode.ts';
import { fieldSkills, type FieldSkill } from '#game/session/field-session.ts';
import { createCombatJumpButton } from '../../ui/combat-jump-button.ts';
import {
  addSkillRageMeter,
  createCombatSkillButton,
  paintSkillAimKind,
  paintSkillCooldown,
} from '../../ui/combat-skill-button.ts';
import {
  createCombatSkillGestures,
  createSkillAimCancelZone,
} from '../../ui/combat-skill-gestures.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { setButtonIconLabel } from '../../ui/icons.ts';
import { formatSkillCooldown, skillCooldownDegrees } from '../../ui/skill-cooldown.ts';
import { canPressSkill } from '#presentation/combat/aim/drag-aim.ts';
import { skillRageFill } from '#presentation/combat/hud/rage-meter.ts';
import type { SkillDragAim } from './aim/skill-drag-aim.ts';
import { battleIconIndex, setSkillIcon } from './skill-icon.ts';
import { kitSkillName, skillSlots } from './skill-names.ts';

const keyLabels = ['Q', 'Shift', 'E', 'R'];

interface HudActions {
  /** Whether the skill buttons take gestures now. */
  enabled(): boolean;
  select(skill: FieldSkill): void;
  /** Cast the skill again with its previous aim. */
  repeat?: (skill: FieldSkill) => void;
  /** Skill buttons dragged as sticks, where the field aims its skills from the buttons. */
  drag?: SkillDragAim;
  /** Flip automatic attacks. Returns whether they are on now. */
  basic: { toggleAuto(): boolean } | { attack(): void };
  /** The jump button: a press without `held`, or the start and the end of a hold. */
  jump(held?: boolean): void;
}

/**
 * The controls and readouts of the field: the basic attack control, health and kills
 * in the toolbar, and the skill rack and jump button in the action corner.
 */
export function createFieldHud(
  toolbar: HTMLElement,
  actions: HTMLElement,
  practice: PlayableFieldSession,
  handlers: HudActions,
  progress?: { readonly kills?: number; readonly finalDeath?: boolean },
) {
  const skills = practice.definition.skills;
  const rack = element('div', actions);
  rack.className = 'combat-skill-rack';
  let castShield = false;
  // The gauge sits over the field, not in the action corner.
  const castBar = createCombatCastGauge<Skill>(
    toolbar.parentElement ?? actions,
    t('combat', 'casting'),
    (image, skill) =>
      setSkillIcon(image, practice.hero, battleIconIndex(practice.hero, skill, castShield)),
  );
  // What the player is under, below the toolbar, as in the wagon chase.
  const updateStatus = createCombatStatus(toolbar.parentElement ?? actions);
  const { basic } = handlers;
  let attackButton: HTMLButtonElement | undefined;
  if ('attack' in basic) {
    attackButton = uiButton('', { action: basic.attack });
    setButtonIconLabel(attackButton, 'kill', t('animation', 'basic'));
    attackButton.classList.add('field-basic-attack');
    attackButton.setAttribute('aria-keyshortcuts', 'F');
    actions.append(attackButton);
  } else {
    const automatic = uiButton('', {
      action: () => automatic.setAttribute('aria-pressed', String(basic.toggleAuto())),
    });
    setButtonIconLabel(automatic, 'kill', t('field', 'auto'));
    automatic.setAttribute('aria-pressed', 'true');
    toolbar.append(automatic);
  }
  // A practice field can show the fog of war; it is off until switched on.
  const fieldVision = practice.fieldVision;
  if (fieldVision) {
    const fog = uiButton('', {
      action: () => {
        practice.vision = practice.vision ? undefined : fieldVision;
        fog.setAttribute('aria-pressed', String(!!practice.vision));
      },
    });
    setButtonIconLabel(fog, 'sight', t('field', 'fog'));
    fog.setAttribute('aria-pressed', 'false');
    toolbar.append(fog);
  }
  const score = element('span', toolbar);
  score.className = 'field-score';
  const feedback = element('output', toolbar);
  feedback.hidden = true;
  let feedbackUntil = 0;
  const gestures = createCombatSkillGestures<FieldSkill>(
    AIM_CONTROLS.skillDragThresholdPx,
    () => !actions.hidden && handlers.enabled(),
    {
      travel: AIM_CONTROLS.dragAimTravel,
      cancelZone: createSkillAimCancelZone(
        actions,
        t('aim', 'cancelAim'),
        AIM_CONTROLS.dragCancelZonePx,
      ),
    },
  );
  const { drag } = handlers;
  const dragging = () => !!drag?.enabled();
  const buttons = fieldSkills.map((skill, index) => {
    const slot = index as Skill;
    const label = kitSkillName(heroKit(practice.hero), slot);
    const { button, art, charge: countdown, name } = createCombatSkillButton(rack, label);
    name.hidden = true;
    const kind = skillAimKind(skills[slot]);
    const aimLabel = paintSkillAimKind(button, kind);
    const select = () => handlers.select(skill);
    gestures.bind(button, skill, {
      tap: () => (dragging() ? drag!.tap(slot) : select()),
      activate: select,
      stick: () => (dragging() ? drag!.stick(slot) : undefined),
      dragOut() {
        // In drag aim only an instant skill has no stick, and leaving its button still casts it.
        if (dragging()) return drag!.tap(slot);
        if (!handlers.repeat) return select();
        if (kind === 'pulse') return;
        const aim = practice.previewRepeat(slot);
        if (aim?.status === 'ready') {
          feedback.hidden = true;
          handlers.repeat(skill);
        } else {
          feedback.textContent = t('combat', aim ? 'repeatUnavailable' : 'repeatMissing');
          feedback.hidden = false;
          feedbackUntil = performance.now() + 2000;
        }
      },
    });
    button.dataset.skill = skillSlots[index];
    button.title = label + ' · ' + aimLabel;
    const accessible = skill.toUpperCase() + ' · ' + button.title;
    button.setAttribute('aria-label', accessible);
    setSkillIcon(art, practice.hero, battleIconIndex(practice.hero, slot));
    const key = element('kbd', button, keyLabels[index]);
    key.dataset.touchLabel = skill.toUpperCase();
    // The ultimate shows its rage filling, as in the wagon chase.
    const rage = slot === 3 ? addSkillRageMeter(button) : undefined;
    return { slot, skill, button, art, countdown, accessible, rage };
  });
  const jet = practice.usesJet;
  const jumpControl = createCombatJumpButton(actions, t('combat', 'jump'), handlers.jump);
  jumpControl.setHoldControl(jet);
  jumpControl.button.classList.add('field-jump');
  jumpControl.button.setAttribute('aria-keyshortcuts', 'Space');

  return {
    /** Show the rack and the jump button, or hide them while a skill is being aimed. */
    setAiming(aiming: boolean) {
      if (attackButton) attackButton.hidden = aiming;
      rack.hidden = aiming;
      jumpControl.setHidden(aiming);
    },
    /** Let go of the jump button and of a skill button being dragged. */
    release() {
      jumpControl.release();
      gestures.end();
    },
    /** Tell the player why a skill was not cast. */
    showFeedback(text: string) {
      feedback.textContent = text;
      feedback.hidden = false;
      feedbackUntil = performance.now() + 1500;
    },
    /** Read the practice and repaint what changed. */
    paint() {
      const hud = practice.readHud();
      castShield = !!hud.shieldMode;
      const view = practice.combatView;
      castBar.update(castGauge(view, practice.playerSlot));
      const player = view.combatants[practice.playerSlot];
      if (attackButton && player) {
        const unavailable = !!(player.respawn || player.basic || player.stunned || player.confused);
        if (attackButton.disabled !== unavailable) attackButton.disabled = unavailable;
      }
      if (player) updateStatus(view, player);
      const jump = jumpControl.button;
      jump.disabled = !jumpControl.held && !hud.canJump;
      const jumpLabel = t('combat', jet ? 'jet' : hud.airJump ? 'airJump' : 'jump');
      jumpControl.show(jumpLabel, player && jetFuelShare(player));
      if (!feedback.hidden && performance.now() >= feedbackUntil) feedback.hidden = true;
      for (const { slot, skill, button, art, countdown, accessible, rage } of buttons) {
        const { cooldown: ticks, duration, available } = hud.skills[slot]!;
        // Drag aim takes a press the match would hold until a short cooldown ends.
        const unavailable = !(dragging() && player
          ? canPressSkill(player, slot, practice.skillRule(slot), practice.tickRate)
          : available);
        setSkillIcon(art, practice.hero, battleIconIndex(practice.hero, slot, hud.shieldMode));
        if (button.disabled !== unavailable) button.disabled = unavailable;
        if (unavailable && gestures.isActive(skill)) gestures.end();
        paintSkillCooldown(button, ticks > 0, skillCooldownDegrees(ticks, duration));
        const label = formatSkillCooldown(ticks, practice.tickRate);
        if (countdown.textContent !== label) countdown.textContent = label;
        if (rage && player) {
          const words = rage.paint(
            skillRageFill(player, slot, practice.skillRule(slot)),
            available,
          );
          const text = words ? accessible + ' · ' + words : accessible;
          if (button.getAttribute('aria-label') !== text) button.setAttribute('aria-label', text);
        }
      }
      // A run has no coming back: a fallen player has lost it.
      const health =
        hud.respawnTicks && progress?.finalDeath
          ? t('field', 'defeat')
          : hud.respawnTicks && !view.result
            ? t('field', 'reviving', {
                seconds: Math.ceil(hud.respawnTicks / practice.tickRate),
              })
            : t('field', 'health', { current: hud.hp, max: hud.maxHp });
      // A run counts every fall, including those its lightning and augments cause.
      const kills = progress?.kills ?? hud.kills;
      const status = `${health} · ${t('field', 'kills', { value: kills })}`;
      if (score.textContent !== status) score.textContent = status;
    },
  };
}
