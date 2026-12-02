import { getLocale, translate } from '#content/locales/locale.ts';
import type { RaidRunner } from '#game/raid/raid-view.ts';
import { element } from '../../../ui/elements.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';
import './raid-match-table.css';

type MatchMember = Pick<
  RaidRunner,
  'slot' | 'team' | 'hero' | 'kills' | 'deaths' | 'assists' | 'wagonDamage'
>;

export function createRaidMatchTable(parent: HTMLElement) {
  const table = element('table', parent);
  table.className = 'raid-match-table';
  table.setAttribute('aria-label', translate('raid', 'resultRecords'));
  const columns = element('tr', table.createTHead());
  for (const label of ['resultTeamDamage', 'runner', 'kda', 'boss'] as const)
    element('th', columns, translate('raid', label)).scope = 'col';

  return (runners: readonly MatchMember[], damage: readonly number[], slot: number) => {
    const format = new Intl.NumberFormat(getLocale());
    for (const group of Array.from(table.tBodies)) group.remove();
    const ownTeam = runners[slot]!.team;
    for (const team of [ownTeam, ownTeam ^ 1]) {
      const group = table.createTBody();
      group.dataset.team = team === ownTeam ? 'blue' : 'red';
      const members = runners.filter((runner) => runner.team === team);
      for (const [index, runner] of members.entries()) {
        const row = group.insertRow();
        if (index === 0) {
          const side = element('th', row);
          side.scope = 'rowgroup';
          side.rowSpan = members.length;
          element('span', side, translate('raid', team === ownTeam ? 'blue' : 'red'));
          element('strong', side, format.format(damage[team]!));
          const totals = (['kills', 'deaths', 'assists'] as const).map((stat) =>
            members.reduce((sum, member) => sum + member[stat], 0),
          );
          const teamKda = element('small', side, 'KDA ' + totals.join('/'));
          teamKda.title = translate('raid', 'kda');
        }
        const identity = element('th', row);
        identity.scope = 'row';
        const label = element('div', identity);
        const face = element('span', label);
        face.className = 'raid-result-face';
        addPickFace(face, runner.hero);
        element('span', label, translate('raid', runner.hero));
        if (runner.slot === slot) element('small', label, translate('raid', 'you'));
        element('td', row, [runner.kills, runner.deaths, runner.assists].join(' / '));
        element('td', row, format.format(runner.wagonDamage));
      }
    }
  };
}
