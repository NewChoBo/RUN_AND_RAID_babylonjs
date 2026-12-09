import { element } from './elements.ts';

export type TableSortDirection = 'asc' | 'desc';

export interface TableColumn<Row, Key extends string = string> {
  readonly key: Key;
  readonly label: string;
  readonly sortable?: boolean;
  readonly numeric?: boolean;
  readonly headerTitle?: string;
  render(row: Row, cell: HTMLElement): void;
}

export interface SortableTableOptions<Row, Key extends string> {
  readonly label: string;
  readonly columns: readonly TableColumn<Row, Key>[];
  readonly initialSort?: { readonly key: Key; readonly direction: TableSortDirection };
  readonly onSort: (key: Key, direction: TableSortDirection) => void;
  readonly onRowClick?: (row: Row) => void;
  readonly rowLabel?: (row: Row) => string;
}

export function nextSortDirection(
  currentKey: string | undefined,
  currentDirection: TableSortDirection,
  nextKey: string,
  defaultDirection: TableSortDirection = 'desc',
): TableSortDirection {
  if (currentKey === nextKey) return currentDirection === 'desc' ? 'asc' : 'desc';
  return defaultDirection;
}

export function createSortableTable<Row, Key extends string>(
  parent: HTMLElement,
  { label, columns, initialSort, onSort, onRowClick, rowLabel }: SortableTableOptions<Row, Key>,
) {
  const wrap = element('div', parent);
  wrap.className = 'ui-table-wrap';
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', label);

  const table = element('table', wrap);
  table.className = 'ui-table';
  const thead = table.createTHead();
  const headerRow = thead.insertRow();
  const tbody = table.createTBody();

  let sortKey: Key | undefined = initialSort?.key;
  let sortDirection: TableSortDirection = initialSort?.direction ?? 'desc';
  const headerCells = new Map<Key, { th: HTMLTableCellElement; button?: HTMLButtonElement }>();

  for (const col of columns) {
    const th = element('th', headerRow);
    th.scope = 'col';
    if (col.numeric) th.classList.add('ui-table-num');
    if (col.headerTitle) th.title = col.headerTitle;
    if (col.sortable) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-table-sort';
      const text = element('span', btn, col.label);
      text.className = 'ui-table-sort-label';
      const indicator = element('span', btn);
      indicator.className = 'ui-table-sort-arrow';
      indicator.setAttribute('aria-hidden', 'true');
      btn.onclick = () => {
        const nextDir = nextSortDirection(
          sortKey,
          sortDirection,
          col.key,
          col.numeric ? 'desc' : 'asc',
        );
        sortKey = col.key;
        sortDirection = nextDir;
        syncSortHeaders();
        onSort(col.key, nextDir);
      };
      th.append(btn);
      headerCells.set(col.key, { th, button: btn });
    } else {
      th.textContent = col.label;
      headerCells.set(col.key, { th });
    }
  }

  function syncSortHeaders() {
    for (const [key, { th, button }] of headerCells) {
      if (!button) continue;
      if (key === sortKey) {
        th.setAttribute('aria-sort', sortDirection === 'asc' ? 'ascending' : 'descending');
        button.dataset.dir = sortDirection;
      } else {
        th.setAttribute('aria-sort', 'none');
        delete button.dataset.dir;
      }
    }
  }
  syncSortHeaders();

  function update(rows: readonly Row[]) {
    tbody.replaceChildren();
    for (const row of rows) {
      const tr = tbody.insertRow();
      if (onRowClick) {
        tr.classList.add('ui-table-row--interactive');
        tr.onclick = (event) => {
          if (event.target instanceof HTMLElement && event.target.closest('button, a')) return;
          onRowClick(row);
        };
      }
      for (const [index, col] of columns.entries()) {
        const cell = index === 0 ? (element('th', tr) as HTMLTableCellElement) : tr.insertCell();
        if (index === 0) cell.setAttribute('scope', 'row');
        if (col.numeric) cell.classList.add('ui-table-num');
        if (index === 0 && onRowClick) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ui-table-row-button';
          if (rowLabel) btn.setAttribute('aria-label', rowLabel(row));
          btn.onclick = () => onRowClick(row);
          col.render(row, btn);
          cell.append(btn);
        } else {
          col.render(row, cell);
        }
      }
    }
  }

  return {
    element: wrap,
    table,
    update,
    setSort(key: Key, direction: TableSortDirection) {
      sortKey = key;
      sortDirection = direction;
      syncSortHeaders();
    },
    get sort() {
      return { key: sortKey, direction: sortDirection };
    },
  };
}
