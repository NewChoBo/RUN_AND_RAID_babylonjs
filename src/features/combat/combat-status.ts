import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { getLocale, t } from '#content/locales/locale.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { combatStatusEntries } from '#presentation/combat/hud/combat-status.ts';
import { element } from '../../ui/elements.ts';
import { setSkillIcon } from './skill-icon.ts';
import './combat-status.css';

/**
 * The player's passive and the list of what they are under, as chips with the seconds left.
 * Every mode's HUD places it; the entries come from `combatStatusEntries`.
 */
export function createCombatStatus(parent: HTMLElement) {
  const root = element('section', parent);
  root.className = 'combat-status';
  root.setAttribute('aria-label', t('combat', 'combatantEffects'));
  root.hidden = true;
  const passive = element('div', root);
  passive.className = 'combat-passive';
  passive.setAttribute('role', 'group');
  const icon = element('img', passive);
  const name = element('strong', passive);
  const list = element('ul', root);
  let previous = '';

  return (view: Pick<CombatView, 'tick' | 'combatants'>, combatant: CombatantView) => {
    const hero = heroKit(combatant.hero);
    const guide = officialGuides[hero];
    const label = getLocale() === 'ko' ? guide?.passive : t('ui', 'passiveSlot');
    passive.hidden = !guide;
    if (guide && name.textContent !== label) {
      name.textContent = label ?? '';
      passive.setAttribute('aria-label', label ?? '');
    }
    if (guide) {
      setSkillIcon(icon, hero, 0);
      const description = t('combat', `${hero}Info`, {}, '');
      if (passive.getAttribute('aria-description') !== description)
        passive.setAttribute('aria-description', description);
    }
    const seconds = (ticks: number) =>
      ticks > 0
        ? t('combat', 'effectSeconds', { seconds: Math.ceil(ticks / combatant.tickRate) })
        : '';
    const effects = combatStatusEntries(view, combatant).map(
      ({ tone, label, params, ticks }) =>
        [tone, t('combat', label, params), seconds(ticks)] as const,
    );
    root.hidden = !guide && !effects.length;
    list.hidden = !effects.length;
    const key = JSON.stringify(effects);
    if (key === previous) return;
    previous = key;
    list.replaceChildren();
    for (const [tone, text, time] of effects) {
      const chip = element('li', list);
      chip.dataset.tone = tone;
      element('span', chip, text);
      if (time) element('small', chip, time);
    }
  };
}
