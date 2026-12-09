import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import { getLocale, t } from '#content/locales/locale.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  loadHeroComparisonRows,
  sortHeroComparison,
  type HeroComparisonRow,
  type HeroComparisonSortKey,
  type SortDirection,
} from '#presentation/combat/hero-sheet.ts';
import { element } from '../../ui/elements.ts';
import { createSortableTable, type TableColumn } from '../../ui/table.ts';
import './hero-comparison-table.css';

export interface HeroComparisonTableOptions {
  readonly onSelectHero?: (hero: HeroId) => void;
}

export function createHeroComparisonTable(
  parent: HTMLElement,
  options: HeroComparisonTableOptions = {},
) {
  const root = element('section', parent);
  root.className = 'hero-comparison';
  root.setAttribute('aria-label', t('heroStats', 'compareTitle'));

  const intro = element('header', root);
  intro.className = 'hero-comparison-header';
  element('h3', intro, t('heroStats', 'compareTitle'));
  element('p', intro, t('heroStats', 'compareHint'));

  const fmt1 = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });
  const fmt2 = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 });

  const renderValueWithGrade = (
    cell: HTMLElement,
    valueText: string,
    grade: number | undefined,
  ) => {
    element('span', cell, valueText);
    if (grade !== undefined) {
      const badge = element('small', cell, t('heroStats', 'gradeShort', { grade }));
      badge.className = 'hero-comparison-grade';
    }
  };

  const columns: readonly TableColumn<HeroComparisonRow, HeroComparisonSortKey>[] = [
    {
      key: 'hero',
      label: t('heroStats', 'colHero'),
      sortable: true,
      render(row, cell) {
        const face = characterFace(row.hero);
        if (face) {
          const img = element('img', cell);
          img.className = 'hero-comparison-face';
          img.alt = '';
          img.decoding = 'async';
          img.src = face;
        }
        element('span', cell, t('combat', row.hero));
      },
    },
    {
      key: 'hp',
      label: t('heroStats', 'colHp'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'maxHp'),
      render(row, cell) {
        renderValueWithGrade(cell, fmt1.format(row.hp), row.hpGrade);
      },
    },
    {
      key: 'basicDps',
      label: t('heroStats', 'colDps'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'basicDps'),
      render(row, cell) {
        element('span', cell, fmt1.format(row.basicDps));
      },
    },
    {
      key: 'basicAttack',
      label: t('heroStats', 'colAttack'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'basicAttack'),
      render(row, cell) {
        renderValueWithGrade(cell, fmt1.format(row.basicAttack), row.attackGrade);
      },
    },
    {
      key: 'attacksPerSecond',
      label: t('heroStats', 'colSpeed'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'attacksPerSecond'),
      render(row, cell) {
        renderValueWithGrade(cell, fmt2.format(row.attacksPerSecond), row.speedGrade);
      },
    },
    {
      key: 'basicRange',
      label: t('heroStats', 'colRange'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'basicRange'),
      render(row, cell) {
        renderValueWithGrade(
          cell,
          t('heroStats', 'metresShort', { value: fmt1.format(row.basicRange) }),
          row.rangeGrade,
        );
      },
    },
    {
      key: 'armorPercent',
      label: t('heroStats', 'colArmor'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'armor'),
      render(row, cell) {
        renderValueWithGrade(
          cell,
          t('heroStats', 'percentValue', { value: fmt1.format(row.armorPercent) }),
          row.armorGrade,
        );
      },
    },
    {
      key: 'magicResistPercent',
      label: t('heroStats', 'colMr'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'magicResist'),
      render(row, cell) {
        renderValueWithGrade(
          cell,
          t('heroStats', 'percentValue', { value: fmt1.format(row.magicResistPercent) }),
          row.magicResistGrade,
        );
      },
    },
    {
      key: 'regenPercentPerSecond',
      label: t('heroStats', 'colRegen'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'hpRegen'),
      render(row, cell) {
        renderValueWithGrade(
          cell,
          t('heroStats', 'perSecond', {
            value: t('heroStats', 'percentValue', {
              value: fmt1.format(row.regenPercentPerSecond),
            }),
          }),
          row.regenGrade,
        );
      },
    },
    {
      key: 'rageToFull',
      label: t('heroStats', 'colRage'),
      sortable: true,
      numeric: true,
      headerTitle: t('heroStats', 'rageNeeded'),
      render(row, cell) {
        element('span', cell, row.rageToFull === null ? '—' : fmt1.format(row.rageToFull));
      },
    },
  ];

  let rows: HeroComparisonRow[] = [];
  let sortKey: HeroComparisonSortKey = 'hp';
  let sortDir: SortDirection = 'desc';

  const heroName = (hero: HeroComparisonRow['hero']) => t('combat', hero);

  const table = createSortableTable<HeroComparisonRow, HeroComparisonSortKey>(root, {
    label: t('heroStats', 'compareTitle'),
    columns,
    initialSort: { key: sortKey, direction: sortDir },
    onSort(key, direction) {
      sortKey = key;
      sortDir = direction;
      paint();
    },
    onRowClick: options.onSelectHero ? (row) => options.onSelectHero!(row.hero) : undefined,
    rowLabel: (row) => t('heroStats', 'inspectHero', { hero: heroName(row.hero) }),
  });

  function paint() {
    table.update(sortHeroComparison(rows, sortKey, sortDir, heroName));
  }

  let loaded = false;
  async function load() {
    if (loaded) return;
    rows = await loadHeroComparisonRows();
    loaded = true;
    paint();
  }

  return {
    element: root,
    load,
    table,
  };
}
