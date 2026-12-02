import { translate } from '#content/locales/locale.ts';
import type { AnimationGroup } from '@babylonjs/core';
import { createModelPreview } from '../../platform/babylon/model-preview-loader.ts';
import { clearImagePreview, loadImagePreview } from '../../ui/image-preview.ts';
import { choiceCard, touchPicker } from '../../ui/touch-picker.ts';
import { mountTabs } from '../../ui/tabs.ts';
import { uiButton } from '../../ui/elements.ts';

interface GalleryItem {
  group: string;
  title: string;
  url: string;
  srcset?: string;
  isDefault?: boolean;
  outfitId?: string;
}

export type GalleryTab = 'characters' | 'gallery';
type ShopTab = 'main' | 'items' | 'account-items' | 'fx-review' | GalleryTab;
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
  skills(group: string): readonly GallerySkill[];
  animationLabel(clip: string): string;
  modelUrl(path: string): string;
}

export function mountShopGallery(root: HTMLElement, catalog: ShopCatalog) {
  const overview = root.querySelector<HTMLElement>('.shop-overview')!;
  const content = root.querySelector<HTMLElement>('.shop-content')!;
  const unavailable = root.querySelector<HTMLElement>('.shop-unavailable')!;
  const fxPanel = root.querySelector<HTMLElement>('#shop-fx-review')!;
  const characters = root.querySelector<HTMLElement>('#gallery-characters')!;
  const outfit = root.querySelector<HTMLButtonElement>('#gallery-outfit')!;
  const animation = root.querySelector<HTMLButtonElement>('#gallery-animation')!;
  const image = root.querySelector<HTMLImageElement>('#gallery-art')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#gallery-model')!;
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
    items: unavailable,
    'account-items': unavailable,
    characters: content,
    gallery: content,
    'fx-review': fxPanel,
  };
  let closeFxDialog: (() => void) | undefined;
  const lastCharacter = new Map<ShopTab, string>([['characters', catalog.initialHero]]);
  let tab: ShopTab = 'main';
  let section = catalog.sections.characters;
  let character: string | undefined;
  let mode: 'art' | 'model' = 'art';
  let rows: readonly GalleryItem[] = [];
  let selected: GalleryItem | undefined;
  let animations: readonly AnimationGroup[] = [];
  let playing: AnimationGroup | undefined;
  let previewFailed = false;
  const modelPreview = createModelPreview(
    canvas,
    () => !root.hidden && !canvas.hidden,
    [0.17, 0.15, 0.13],
  );
  const picker = touchPicker(
    outfit,
    translate('ui', 'shopOutfits'),
    (value) => preview(rows[Number(value)]),
    {
      showSelection: false,
    },
  );
  const animationPicker = touchPicker(animation, translate('ui', 'shopAnimation'), (value) => {
    playAnimation(Number(value));
  });

  function playAnimation(index: number) {
    const next = animations[index];
    if (!next) return;
    // Restore tracks that the next clip does not animate before starting it.
    playing?.reset();
    playing?.stop(true);
    playing = next;
    playing.start(true);
  }

  function preview(item: GalleryItem | undefined) {
    if (selected === item && item && !previewFailed) return;
    selected = item;
    previewFailed = false;
    animations = [];
    playing = undefined;
    animationPicker.close();
    animation.hidden = true;
    caption.textContent = item?.title ?? '';
    caption.lang = mode === 'art' && !item?.outfitId ? 'ko' : document.documentElement.lang;
    image.hidden = !item || mode !== 'art';
    canvas.hidden = !item || mode !== 'model';
    stage.style.removeProperty('--gallery-backdrop');
    status.textContent = '';
    if (image.hidden) clearImagePreview(image);
    if (!item) {
      modelPreview.clear();
      status.textContent = translate('ui', 'noResults');
      return;
    }
    if (mode === 'art') {
      modelPreview.clear();
      image.lang = caption.lang;
      image.alt = item.title;
      status.textContent = translate('ui', 'artLoading');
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
          status.textContent = translate('ui', 'artError');
        },
      });
      return;
    }
    status.textContent = translate('ui', 'modelLoading');
    void modelPreview.load(catalog.modelUrl(item.url), {
      options: { pluginOptions: { gltf: { animationStartMode: 0 } } },
      ready(groups) {
        animations = groups.filter((group) => group.targetedAnimations.length);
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
        status.textContent = translate('ui', 'modelControls');
      },
      failed() {
        animations = [];
        playing = undefined;
        previewFailed = true;
        status.textContent = translate('ui', 'modelError');
      },
    });
  }

  function updatePreview(preferredOutfit?: string) {
    const artwork = section.art.filter((item) => item.group === character);
    const models = section.models.filter((item) => item.group === character);
    rows = mode === 'art' ? artwork : models;
    for (const button of modes) {
      const isArt = button.dataset.mode === 'art';
      const active = isArt === (mode === 'art');
      button.disabled = !(isArt ? artwork.length : models.length);
      button.setAttribute('aria-pressed', String(active));
    }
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
    const buttons = entries.map((entry) => {
      const button = uiButton('');
      button.setAttribute('aria-label', entry.name);
      if (entry.icon) {
        const icon = document.createElement('img');
        icon.alt = '';
        icon.src = entry.icon;
        button.append(icon);
      }
      const key = document.createElement('span');
      key.textContent = entry.key;
      button.append(key);
      button.onclick = () => {
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
        skillName.textContent = entry.name;
        skillDetail.textContent = entry.description;
        skillDetail.parentElement!.scrollTop = 0;
      };
      return button;
    });
    skills.replaceChildren(...buttons);
    buttons[0]?.click();
  }

  function showCharacter(group: string | undefined) {
    character = group;
    if (group !== undefined) lastCharacter.set(tab, group);
    mode = section.art.some((item) => item.group === group) ? 'art' : 'model';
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
      if (tab === 'fx-review' && !closeFxDialog) {
        void import('./fx-review/fx-review.ts').then(({ mountFxReview }) => {
          closeFxDialog ??= mountFxReview(fxPanel);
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
      const next = button.dataset.mode === 'model' ? 'model' : 'art';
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
