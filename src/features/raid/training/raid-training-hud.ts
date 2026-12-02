import { translate } from '#content/locales/locale.ts';
import { ORIGINAL_HERO_IDS, isOriginalRaidHero, type RaidHero } from '#game/raid/heroes/hero-id.ts';
import type { RaidView } from '#game/raid/raid-view.ts';
import { button, element } from '../../../ui/elements.ts';
import { uiIcon } from '../../../ui/icons.ts';
import './raid-training.css';

export function createRaidTrainingHud(
  root: HTMLElement,
  changeHero: (hero: RaidHero) => void,
  leave: () => void,
) {
  const panel = element('section', root);
  panel.className = 'raid-training-tools';
  panel.setAttribute('aria-label', translate('ui', 'trainingGround'));
  const label = element('label', panel);
  element('span', label, translate('raid', 'trainingChangeHero'));
  const select = element('select', label);
  for (const hero of ORIGINAL_HERO_IDS)
    element('option', select, translate('raid', hero)).value = hero;
  select.onchange = () => {
    if (isOriginalRaidHero(select.value)) changeHero(select.value);
    select.blur();
  };
  // Keep directional keys and Space available to the native select and the exit button.
  panel.onkeydown = (event) => event.stopPropagation();
  const stats = element('dl', panel);
  stats.setAttribute('aria-label', translate('raid', 'trainingDummy'));
  const meter = (name: 'trainingLastDamage' | 'trainingTotalDamage') => {
    const row = element('div', stats);
    element('dt', row, translate('raid', name));
    return element('dd', row);
  };
  const last = meter('trainingLastDamage');
  const total = meter('trainingTotalDamage');
  const exit = button(panel, '', leave);
  exit.append(uiIcon('back'), translate('raid', 'trainingLeave'));
  const gallery = element('p', panel);
  gallery.className = 'raid-training-gallery-hint';
  element('strong', gallery, translate('raid', 'trainingFxGallery'));
  element('span', gallery, translate('raid', 'trainingFxDirections'));
  const number = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 });
  return (state: NonNullable<RaidView['training']>, hero: RaidHero) => {
    if (select.value !== hero) select.value = hero;
    const recent = number.format(state.lastDamage);
    const sum = number.format(state.totalDamage);
    if (last.textContent !== recent) last.textContent = recent;
    if (total.textContent !== sum) total.textContent = sum;
  };
}
