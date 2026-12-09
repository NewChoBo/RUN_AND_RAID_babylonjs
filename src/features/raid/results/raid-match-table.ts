import { getLocale, t } from '#content/locales/locale.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { element } from '../../../ui/elements.ts';
import { createHeroStatDialog } from '../../combat/hero-stat-sheet.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';
import './raid-match-table.css';

type MatchMember = Pick<
  CombatantView,
  'slot' | 'team' | 'hero' | 'kills' | 'deaths' | 'assists' | 'objectiveDamage'
>;

export function createRaidMatchTable(parent: HTMLElement) {
  const table = element('table', parent);
  table.className = 'raid-match-table';
  table.setAttribute('aria-label', t('raid', 'resultRecords'));
  const scaleFmt = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });
  const heroDialog = createHeroStatDialog(parent, {
    objectiveDamageLabel: (scale) =>
      t('heroStats', 'wagonDamageScale', { percent: scaleFmt.format(scale * 100) }),
  });
  const columns = element('tr', table.createTHead());
  for (const label of [
    t('raid', 'resultTeamDamage'),
    t('raid', 'runner'),
    t('combat', 'kda'),
    t('raid', 'boss'),
  ])
    element('th', columns, label).scope = 'col';

  return (combatants: readonly MatchMember[], damage: readonly number[], slot: number) => {
    const format = new Intl.NumberFormat(getLocale());
    for (const group of Array.from(table.tBodies)) group.remove();
    const ownTeam = combatants[slot]!.team;
    for (const team of [ownTeam, ownTeam ^ 1]) {
      const group = table.createTBody();
      group.dataset.team = team === ownTeam ? 'blue' : 'red';
      const members = combatants.filter((runner) => runner.team === team);
      for (const [index, runner] of members.entries()) {
        const row = group.insertRow();
        if (index === 0) {
          const side = element('th', row);
          side.scope = 'rowgroup';
          side.rowSpan = members.length;
          element('span', side, t('raid', team === ownTeam ? 'blue' : 'red'));
          element('strong', side, format.format(damage[team]!));
          const totals = (['kills', 'deaths', 'assists'] as const).map((stat) =>
            members.reduce((sum, member) => sum + member[stat], 0),
          );
          const teamKda = element('small', side, 'KDA ' + totals.join('/'));
          teamKda.title = t('combat', 'kda');
        }
        const identity = element('th', row);
        identity.scope = 'row';
        const label = element('button', identity);
        label.type = 'button';
        label.className = 'ui-table-row-button';
        label.setAttribute('aria-haspopup', 'dialog');
        label.setAttribute(
          'aria-label',
          t('heroStats', 'inspectHero', { hero: t('combat', runner.hero) }),
        );
        label.onclick = () =>
          heroDialog.open(
            runner.hero,
            t('combat', runner.hero) + ' · ' + t('heroStats', 'statsHeading'),
          );
        const face = element('span', label);
        face.className = 'raid-result-face';
        addPickFace(face, runner.hero);
        element('span', label, t('combat', runner.hero));
        if (runner.slot === slot) element('small', label, t('combat', 'you'));
        element('td', row, [runner.kills, runner.deaths, runner.assists].join(' / '));
        element('td', row, format.format(runner.objectiveDamage));
      }
    }
  };
}
