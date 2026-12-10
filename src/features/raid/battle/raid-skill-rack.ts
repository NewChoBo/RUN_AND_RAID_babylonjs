import { t } from '#content/locales/locale.ts';
import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { RAID_SHORTCUTS } from '#content/raid/battle/controls.ts';
import { keyLabel } from '../../../platform/browser/device/preferences.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { heroSkillAimKind } from '#game/heroes/hero-catalog.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { RaidView } from '#game/raid/raid-match.ts';
import type { AimPad } from '../../combat/aim/aim-pad.ts';
import type { SkillDragAim } from '../../combat/aim/skill-drag-aim.ts';
import { battleIconIndex, setSkillIcon } from '../../combat/skill-icon.ts';
import { kitSkillName, skillSlots } from '../../combat/skill-names.ts';
import { raidSkillIndicator } from './raid-skill-indicator.ts';
import { element } from '../../../ui/elements.ts';
import {
  createCombatSkillButton,
  paintSkillAimKind,
  paintSkillCooldown,
} from '../../../ui/combat-skill-button.ts';
import {
  createCombatSkillGestures,
  createSkillAimCancelZone,
} from '../../../ui/combat-skill-gestures.ts';
interface SkillActions {
  repeatCast(slot: Skill): void;
  skill(slot: Skill): void;
  beginPadAim(slot: Skill): boolean;
  readonly dragAim: SkillDragAim;
}
export function createSkillRack(deck: HTMLElement, aimPad: AimPad, actions: SkillActions) {
  const rack = element('div', deck);
  rack.className = 'raid-skills combat-skill-rack';
  const rageMeter = document.createElement('span');
  rageMeter.className = 'raid-rage-meter';
  rageMeter.setAttribute('aria-hidden', 'true');

  const gestures = createCombatSkillGestures<Skill>(
    AIM_CONTROLS.skillDragThresholdPx,
    () => aimPad.skill === null,
    {
      travel: AIM_CONTROLS.dragAimTravel,
      cancelZone: createSkillAimCancelZone(
        deck,
        t('aim', 'cancelAim'),
        AIM_CONTROLS.dragCancelZonePx,
      ),
    },
  );
  const { dragAim } = actions;
  let displayedRunner: RaidView['combatants'][number] | undefined;
  const buttons = skillSlots.map((key, i) => {
    const slot = i as Skill;
    const { button: b, art, charge, name } = createCombatSkillButton(rack, t('raid', key));
    b.dataset.skill = key;
    name.className = 'raid-skill-name';
    if (slot === 3) b.append(rageMeter);
    gestures.bind(b, slot, {
      tap() {
        if (!displayedRunner) return;
        if (dragAim.enabled()) return dragAim.tap(slot);
        const kind = heroSkillAimKind(displayedRunner.hero, slot);
        if (kind === 'pulse') actions.skill(slot);
        else if (actions.beginPadAim(slot)) aimPad.open(slot, name.textContent ?? '', kind);
      },
      // In drag aim only an instant skill has no stick, and leaving its button still casts it.
      dragOut: () => (dragAim.enabled() ? dragAim.tap(slot) : actions.repeatCast(slot)),
      activate: () => actions.skill(slot),
      stick: () => (dragAim.enabled() ? dragAim.stick(slot) : undefined),
    });
    return { slot, b, art, charge, name };
  });
  function update(
    runner: RaidView['combatants'][number],
    aiming: Skill | null,
    allowed: Skill | 'all' | null,
  ) {
    displayedRunner = runner;
    buttons.forEach(({ slot, b, art, charge, name }) => {
      setSkillIcon(
        art,
        runner.hero,
        battleIconIndex(runner.hero, slot, runner.heroView.shieldMode),
      );
      const status = raidSkillIndicator(runner, slot);
      if (b.dataset.kind !== status.kind) {
        const key = keyLabel(RAID_SHORTCUTS.skills[slot]);
        b.setAttribute(
          'aria-keyshortcuts',
          status.kind === 'pulse' ? key : key + ' ' + RAID_SHORTCUTS.repeatModifier + '+' + key,
        );
      }
      const typeLabel = paintSkillAimKind(b, status.kind);
      const skillName = kitSkillName(heroKit(runner.hero), slot);
      let label = skillName;
      if (status.land) label = t('combat', 'valletLand');
      else if (status.cancelActive) label = t('raid', 'cancelSkill');
      else if (runner.heroView.shieldMode)
        label = t(
          'combat',
          (['magnusCharge', 'magnusTaunt', 'magnusCry', 'magnusBattle'] as const)[slot],
        );
      if (name.textContent !== label) name.textContent = label;
      const disabled =
        (allowed !== 'all' && allowed !== slot) ||
        !(dragAim.enabled() ? status.pressable : status.ready);
      if (b.disabled !== disabled) b.disabled = disabled;
      if (b.disabled && gestures.isActive(slot)) gestures.end();
      b.toggleAttribute('data-cancel-active', status.cancelActive);
      paintSkillCooldown(b, status.ticks > 0, status.degrees);
      if (slot === 3) b.toggleAttribute('data-rage', status.usesRage);
      if (status.usesRage) {
        const fill = runner.rage + '%';
        if (rageMeter.style.getPropertyValue('--rage-fill') !== fill)
          rageMeter.style.setProperty('--rage-fill', fill);
      }
      if (charge.textContent !== status.value) charge.textContent = status.value;
      const title = status.cancelActive ? skillName + ' · ' + label : label + ' · ' + typeLabel;
      if (b.title !== title) b.title = title;
      const detail = status.ticks
        ? t('raid', 'cooldownRemaining', { seconds: status.value })
        : status.value;
      const accessible = [
        title,
        detail,
        status.usesRage && t('raid', 'rage') + ' ' + Math.floor(runner.rage) + '%',
        status.usesRage && status.ready && t('aim', 'ready'),
      ]
        .filter(Boolean)
        .join(' · ');
      if (b.getAttribute('aria-label') !== accessible) b.setAttribute('aria-label', accessible);
      b.classList.toggle('armed', slot === aiming);
      const pressed =
        status.kind === 'pulse' ? null : String(slot === aiming || aimPad.skill === slot);
      if (b.ariaPressed !== pressed) b.ariaPressed = pressed;
    });
  }
  return { update, endGesture: gestures.end };
}
