import { t } from '#content/locales/locale.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  createModelPreview,
  type PreviewClip,
} from '../../platform/browser/rendering/model-preview.ts';
import { clearImagePreview, loadImagePreview } from '../../ui/image-preview.ts';
import { choiceCard, touchPicker } from '../../ui/touch-picker.ts';
import { mountTabs } from '../../ui/tabs.ts';
import { createHeroComparisonTable } from '../combat/hero-comparison-table.ts';
import { createHeroStatSheet } from '../combat/hero-stat-sheet.ts';
import type { LoadFxArena } from './fx-review/fx-arena.ts';
import { shopSkillButton } from './shop-skill-button.ts';

interface GalleryItem {
  group: string;
  title: string;
  url: string;
  srcset?: string;
  isDefault?: boolean;
  outfitId?: string;
}

export type GalleryTab = 'characters' | 'gallery';
type ShopTab = 'main' | 'compare' | 'items' | 'account-items' | 'fx-review' | GalleryTab;
type PreviewMode = 'art' | 'model' | 'stats';
export interface GallerySection {
  art: GalleryItem[];
  models: GalleryItem[];
}

export interface GallerySkill {
  key: string;
  name: string;
  icon?: string;
  description: string;
}

interface ShopCatalog {
  readonly sections: Record<GalleryTab, GallerySection>;
  readonly initialHero: string;
  characterLabel(group: string): string;
  characterPortrait(group: string): string | undefined;
  heroId?(group: string): HeroId | undefined;
  objectiveDamageLabel?: (scale: number) => string;
  /** The match the FX review measures skills in, lent by the mode that opens the shop. */
  fxArena: LoadFxArena;
  skills(group: string): readonly GallerySkill[];
  animationLabel(clip: string): string;
  modelUrl(path: string): string;
}

export function mountShopGallery(root: HTMLElement, catalog: ShopCatalog) {
  const overview = root.querySelector<HTMLElement>('.shop-overview')!;
  const content = root.querySelector<HTMLElement>('.shop-content')!;
  const unavailable = root.querySelector<HTMLElement>('.shop-unavailable')!;
  const fxPanel = root.querySelector<HTMLElement>('#shop-fx-review')!;
  const comparePanel = root.querySelector<HTMLElement>('#shop-compare')!;
  const characters = root.querySelector<HTMLElement>('#gallery-characters')!;
  const outfit = root.querySelector<HTMLButtonElement>('#gallery-outfit')!;
  const animation = root.querySelector<HTMLButtonElement>('#gallery-animation')!;
  const image = root.querySelector<HTMLImageElement>('#gallery-art')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#gallery-model')!;
  const statsPane = root.querySelector<HTMLElement>('#gallery-stats')!;
  const name = root.querySelector<HTMLElement>('#gallery-name')!;
  const caption = root.querySelector<HTMLElement>('#gallery-caption')!;
  const status = root.querySelector<HTMLElement>('#gallery-status')!;
  const stage = status.parentElement!;
  const profile = root.querySelector<HTMLElement>('#gallery-profile')!;
  const skills = root.querySelector<HTMLElement>('#gallery-skills')!;
  const skillName = root.querySelector<HTMLElement>('#gallery-skill-name')!;
  const skillDetail = root.querySelector<HTMLElement>('#gallery-skill-detail')!;
  const modes = root.querySelectorAll<HTMLButtonElement>('[data-mode]');
  const tabs = root.querySelectorAll<HTMLButtonElement>('[data-shop-tab]');
  const panes: Record<ShopTab, HTMLElement> = {
    main: overview,
    compare: comparePanel,
    items: unavailable,
    'account-items': unavailable,
    characters: content,
    gallery: content,
    'fx-review': fxPanel,
  };
  let closeFxDialog: (() => void) | undefined;
  const statSheet = createHeroStatSheet(statsPane, {
    compact: false,
    objectiveDamageLabel: catalog.objectiveDamageLabel,
  });
  const comparison = createHeroComparisonTable(comparePanel, {
    onSelectHero(hero) {
      const { art, models } = catalog.sections.characters;
      const groups = [...new Set([...art, ...models].map((item) => item.group))];
      const group = groups.find((g) => catalog.heroId?.(g) === hero);
      if (!group) return;
      lastCharacter.set('characters', group);
      preferredStatsOnOpen = true;
      selectTab(characterTab, true);
    },
  });
  let preferredStatsOnOpen = false;
  const lastCharacter = new Map<ShopTab, string>([['characters', catalog.initialHero]]);
  let tab: ShopTab = 'main';
  let section = catalog.sections.characters;
  let character: string | undefined;
  let mode: PreviewMode = 'art';
  let rows: readonly GalleryItem[] = [];
  let selected: GalleryItem | undefined;
  let animations: readonly PreviewClip[] = [];
  let previewFailed = false;
  const modelPreview = createModelPreview(
    canvas,
    () => !root.hidden && !canvas.hidden,
    [0.17, 0.15, 0.13],
  );
  const picker = touchPicker(
    outfit,
    t('ui', 'shopOutfits'),
    (value) => preview(rows[Number(value)]),
    {
      showSelection: false,
    },
  );
  const animationPicker = touchPicker(animation, t('ui', 'shopAnimation'), (value) => {
    playAnimation(Number(value));
  });

  function playAnimation(index: number) {
    animations[index]?.playLoop();
  }

  function preview(item: GalleryItem | undefined) {
    if (selected === item && item && !previewFailed) return;
    selected = item;
    previewFailed = false;
    animations = [];
    animationPicker.close();
    animation.hidden = true;
    caption.textContent = item?.title ?? '';
    caption.lang = mode === 'art' && !item?.outfitId ? 'ko' : document.documentElement.lang;
    statsPane.hidden = mode !== 'stats';
    image.hidden = !item || mode !== 'art';
    canvas.hidden = !item || mode !== 'model';
    stage.style.removeProperty('--gallery-backdrop');
    status.textContent = '';
    if (image.hidden) clearImagePreview(image);
    if (mode === 'stats') {
      modelPreview.clear();
      return;
    }
    if (!item) {
      modelPreview.clear();
      status.textContent = t('ui', 'noResults');
      return;
    }
    if (mode === 'art') {
      modelPreview.clear();
      image.lang = caption.lang;
      image.alt = item.title;
      status.textContent = t('ui', 'artLoading');
      void loadImagePreview(image, {
        src: item.url,
        srcset: item.srcset,
        sizes: '(max-width: 600px) 70vw, 75vw',
        ready(src) {
          status.textContent = '';
          stage.style.setProperty('--gallery-backdrop', `url(${JSON.stringify(src)})`);
        },
        failed() {
          previewFailed = true;
          status.textContent = t('ui', 'artError');
        },
      });
      return;
    }
    status.textContent = t('ui', 'modelLoading');
    void modelPreview.load(catalog.modelUrl(item.url), {
      manualAnimation: true,
      ready(groups) {
        animations = groups;
        if (animations.length) {
          const idle = animations.findIndex((group) => group.name === 'idle');
          const initial = Math.max(0, idle);
          playAnimation(initial);
          animationPicker.set(
            animations.map((group, index) => ({
              label: catalog.animationLabel(group.name),
              value: String(index),
            })),
            String(initial),
          );
          animation.hidden = false;
        }
        status.textContent = t('ui', 'modelControls');
      },
      failed() {
        animations = [];
        previewFailed = true;
        status.textContent = t('ui', 'modelError');
      },
    });
  }

  function updatePreview(preferredOutfit?: string) {
    const artwork = section.art.filter((item) => item.group === character);
    const models = section.models.filter((item) => item.group === character);
    const hero = character !== undefined ? catalog.heroId?.(character) : undefined;
    const hasStats = tab === 'characters' && hero !== undefined;
    if (mode === 'stats' && !hasStats) mode = artwork.length ? 'art' : 'model';
    rows = mode === 'art' ? artwork : models;
    for (const button of modes) {
      const target = button.dataset.mode as PreviewMode;
      const active = target === mode;
      button.disabled =
        target === 'art' ? !artwork.length : target === 'model' ? !models.length : !hasStats;
      button.setAttribute('aria-pressed', String(active));
    }
    if (mode === 'stats' && hero !== undefined) {
      outfit.hidden = true;
      profile.hidden = true;
      picker.close();
      selected = undefined;
      preview(undefined);
      caption.textContent = t('heroStats', 'statsHeading');
      caption.lang = document.documentElement.lang;
      void statSheet.show(hero);
      return;
    }
    profile.hidden = !skills.childElementCount;
    const item =
      (preferredOutfit && rows.find((row) => row.outfitId === preferredOutfit)) ||
      rows.find((row) => row.isDefault) ||
      rows[0];
    outfit.hidden = rows.length < 2;
    picker.set(
      rows.map((row, index) => {
        const thumbnail = mode === 'art' ? row : artwork.find((a) => a.outfitId === row.outfitId);
        return {
          label: row.title,
          value: String(index),
          image: thumbnail?.url,
          srcset: thumbnail?.srcset,
        };
      }),
      item ? String(rows.indexOf(item)) : '',
    );
    preview(item);
  }

  function showSkills(entries: readonly GallerySkill[]) {
    profile.hidden = !entries.length;
    const buttons = entries.map((entry, index) =>
      shopSkillButton(entry, () => {
        const button = buttons[index]!;
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
        skillName.textContent = entry.name;
        skillDetail.textContent = entry.description;
        skillDetail.parentElement!.scrollTop = 0;
      }),
    );
    skills.replaceChildren(...buttons);
    buttons[0]?.click();
  }

  function showCharacter(group: string | undefined) {
    character = group;
    if (group !== undefined) lastCharacter.set(tab, group);
    const keepStats =
      (mode === 'stats' || preferredStatsOnOpen) &&
      tab === 'characters' &&
      group !== undefined &&
      catalog.heroId?.(group) !== undefined;
    preferredStatsOnOpen = false;
    mode = keepStats ? 'stats' : section.art.some((item) => item.group === group) ? 'art' : 'model';
    for (const card of characters.querySelectorAll('button'))
      card.setAttribute('aria-pressed', String(card.value === group));
    name.textContent = group === undefined ? '' : catalog.characterLabel(group);
    showSkills(tab !== 'gallery' && group !== undefined ? catalog.skills(group) : []);
    updatePreview();
  }

  function showTab(next: ShopTab) {
    if (tab === next) return;
    tab = next;
    closeFxDialog?.();
    if (tab !== 'characters' && tab !== 'gallery') {
      preview(undefined);
      if (tab === 'compare') void comparison.load();
      if (tab === 'fx-review' && !closeFxDialog) {
        void import('./fx-review/fx-review.ts').then(({ mountFxReview }) => {
          closeFxDialog ??= mountFxReview(fxPanel, catalog.fxArena);
        });
      }
      return;
    }
    section = catalog.sections[tab];
    const { art, models } = section;
    const groups = [...new Set([...art, ...models].map((item) => item.group))];
    const cards = groups.map((group) => {
      const portrait = catalog.characterPortrait(group);
      const cover = art.find((item) => item.group === group);
      const card = choiceCard(
        {
          label: catalog.characterLabel(group),
          value: group,
          image: portrait ?? cover?.url,
          srcset: portrait ? undefined : cover?.srcset,
        },
        false,
        () => {
          if (character !== group) showCharacter(group);
        },
      );
      card.classList.add('shop-character');
      card.value = group;
      return card;
    });
    const previous = lastCharacter.get(tab);
    const initial = previous && groups.includes(previous) ? previous : groups[0];
    characters.replaceChildren(...cards);
    showCharacter(initial);
    characters.scrollTop = 0;
    if (initial !== undefined) cards[groups.indexOf(initial)]?.scrollIntoView({ block: 'nearest' });
  }

  const selectTab = mountTabs(
    root.querySelector<HTMLElement>('.shop-tabs')!,
    [...tabs].map((control) => {
      const tab = control.dataset.shopTab as ShopTab;
      control.id = 'shop-tab-' + tab;
      return { control, panel: panes[tab] };
    }),
    (control) => showTab(control.dataset.shopTab as ShopTab),
  );
  if (import.meta.hot) {
    const key = 'raid-dev-shop-reload-tab';
    const previous = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const previousTab = [...tabs].find((control) => control.dataset.shopTab === previous);
    if (previousTab) selectTab(previousTab);
    import.meta.hot.on('vite:beforeFullReload', () => {
      if (!root.hidden) sessionStorage.setItem(key, tab);
    });
  }
  const shortcut = root.querySelector<HTMLButtonElement>('[data-shop-shortcut]')!;
  const characterTab = root.querySelector<HTMLButtonElement>('[data-shop-tab="characters"]')!;
  const { art } = catalog.sections.characters;
  const cover = art.find((item) => item.group === catalog.initialHero && item.isDefault) ?? art[0];
  if (cover) {
    const picture = shortcut.querySelector('img')!;
    picture.sizes = '100vw';
    picture.srcset = cover.srcset ?? '';
    picture.src = cover.url;
  }
  shortcut.onclick = () => selectTab(characterTab, true);
  for (const button of modes)
    button.onclick = () => {
      const next: PreviewMode =
        button.dataset.mode === 'stats'
          ? 'stats'
          : button.dataset.mode === 'model'
            ? 'model'
            : 'art';
      if (mode === next && !previewFailed) return;
      mode = next;
      updatePreview(selected?.outfitId);
    };
  return () => {
    picker.close();
    animationPicker.close();
    closeFxDialog?.();
  };
}
