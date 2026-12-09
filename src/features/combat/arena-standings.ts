import { getLocale, t } from '#content/locales/locale.ts';
import type { ArenaStanding } from '#game/arena/arena-match.ts';
import {
  arenaHistoryLimit,
  listArenaRecords,
} from '../../platform/browser/storage/arena-history.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createHeroStatDialog } from './hero-stat-sheet.ts';

const stats = ['kills', 'deaths', 'assists'] as const;

function standingsDialog(parent: HTMLElement, title: string) {
  const dialog = element('dialog', parent);
  dialog.className = 'ui-dialog arena-kda-dialog';
  dialogHeader(dialog, title, { autofocusClose: true });
  // Keep keyboard navigation, Escape and scrolling inside the dialog.
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  const body = element('div', dialog);
  body.className = 'ui-dialog-body arena-kda-body';
  return { dialog, body };
}

function standingsTable(
  parent: HTMLElement,
  players: readonly ArenaStanding[],
  ownSlot: number,
  onInspectHero?: (hero: ArenaStanding['hero']) => void,
) {
  const table = element('table', parent);
  table.className = 'arena-kda-table';
  table.setAttribute('aria-label', t('teamArena', 'standings'));
  const columns = table.createTHead().insertRow();
  for (const label of ['player', ...stats] as const)
    element('th', columns, t('teamArena', label)).scope = 'col';
  const cells: HTMLTableCellElement[][] = [];
  for (const team of [0, 1]) {
    const group = table.createTBody();
    const side = element('th', group.insertRow(), t('teamArena', team === 0 ? 'blue' : 'red'));
    side.scope = 'rowgroup';
    side.colSpan = 4;
    for (const p of players.filter((p) => p.team === team)) {
      const row = group.insertRow();
      row.dataset.slot = String(p.slot);
      const name = element('th', row);
      name.scope = 'row';
      const labelText = 'P' + (p.slot + 1) + ' · ' + t('combat', p.hero);
      if (onInspectHero) {
        const inspect = element('button', name);
        inspect.type = 'button';
        inspect.className = 'ui-table-row-button';
        inspect.setAttribute(
          'aria-label',
          t('heroStats', 'inspectHero', { hero: t('combat', p.hero) }),
        );
        inspect.setAttribute('aria-haspopup', 'dialog');
        inspect.append(labelText);
        if (p.slot === ownSlot) element('strong', inspect, ' · ' + t('combat', 'you'));
        inspect.onclick = () => onInspectHero(p.hero);
      } else {
        name.textContent = labelText;
        if (p.slot === ownSlot) element('strong', name, ' · ' + t('combat', 'you'));
      }
      cells[p.slot] = stats.map((stat) => element('td', row, String(p[stat])));
    }
  }
  return (combatants: readonly ArenaStanding[]) => {
    for (const p of combatants)
      stats.forEach((stat, index) => {
        const cell = cells[p.slot]![index]!,
          value = String(p[stat]);
        if (cell.textContent !== value) cell.textContent = value;
      });
  };
}

export function mountArenaStandings(
  parent: HTMLElement,
  board: HTMLElement,
  players: readonly ArenaStanding[],
  ownSlot: number,
  changed: () => void,
) {
  const { dialog, body } = standingsDialog(parent, t('teamArena', 'standings'));
  const heroDialog = createHeroStatDialog(parent);
  const updateTable = standingsTable(body, players, ownSlot, (hero) => {
    heroDialog.open(hero, t('combat', hero) + ' · ' + t('heroStats', 'statsHeading'));
  });
  const button = uiButton('', { variant: 'compact', action: open });
  button.classList.add('arena-kda-button');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-keyshortcuts', 'Tab');
  board.append(button);
  function open() {
    if (dialog.open) return;
    updateTable(players);
    dialog.showModal();
    changed();
  }
  dialog.addEventListener('close', changed);
  return {
    open,
    get showing() {
      return dialog.open;
    },
    paint() {
      const local = players[ownSlot]!;
      const value = stats.map((k) => local[k]).join('/');
      const text = 'KDA ' + value;
      if (button.textContent !== text) {
        button.textContent = text;
        button.title = t('teamArena', 'standings') + ' (Tab)';
        button.setAttribute('aria-label', button.title + ' · ' + t('combat', 'kda') + ' ' + value);
      }
      if (dialog.open) updateTable(players);
    },
  };
}

export function mountArenaHistory(panel: HTMLElement) {
  const { dialog, body } = standingsDialog(panel, t('teamArena', 'history'));
  const open = uiButton(t('teamArena', 'history'), {
    variant: 'compact',
    action: () => {
      body.replaceChildren();
      try {
        const records = listArenaRecords();
        if (records.length) {
          const label = element(
            'label',
            body,
            t('ui', 'historyRetention', { count: arenaHistoryLimit }),
          );
          const select = element('select', label);
          select.className = 'ui-field';
          const show = element('div', body);
          const dates = new Intl.DateTimeFormat(getLocale(), {
            dateStyle: 'short',
            timeStyle: 'medium',
          });
          for (const [i, r] of records.entries()) {
            const outcome =
              r.winner === 'draw'
                ? 'draw'
                : r.winner === r.players[r.ownSlot]!.team
                  ? 'win'
                  : 'lose';
            element(
              'option',
              select,
              dates.format(r.endedAt) +
                ' · ' +
                t('teamArena', outcome) +
                ' · ' +
                r.scores.join('–'),
            ).value = String(i);
          }
          function display() {
            const r = records[select.selectedIndex]!;
            show.replaceChildren();
            standingsTable(show, r.players, r.ownSlot);
          }
          select.onchange = display;
          display();
        } else element('p', body, t('ui', 'historyEmpty'));
      } catch {
        element('p', body, t('ui', 'historyLoadError'));
      }
      dialog.showModal();
    },
  });
  open.setAttribute('aria-haspopup', 'dialog');
  panel.append(open);
}
