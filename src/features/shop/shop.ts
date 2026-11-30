import { uiText } from '#content/locales/ui.ts';
import type { AnimationGroup, AssetContainer } from '@babylonjs/core';
import type { createView } from '../../platform/babylon/model-preview.ts';
import { choiceCard, touchPicker } from '../../ui/touch-picker.ts';

interface GalleryItem {
  group: string;
  title: string;
  url: string;
  srcset?: string;
  isDefault?: boolean;
  outfitId?: string;
}

export type GalleryTab = 'characters' | 'skins' | 'gallery';
type ShopTab = 'main' | 'items' | 'account-items' | GalleryTab;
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
  const lastCharacter = new Map<ShopTab, string>([
    ['characters', catalog.initialHero],
    ['skins', catalog.initialHero],
  ]);
  let tab: ShopTab = 'main';
  let section = catalog.sections.characters;
  let character: string | undefined;
  let mode: 'art' | 'model' = 'art';
  let rows: readonly GalleryItem[] = [];
  let selected: GalleryItem | undefined;
  let request = 0;
  let model: AssetContainer | undefined;
  let playing: AnimationGroup | undefined;
  let modelFailed = false;
  let view: ReturnType<typeof createView> | undefined;
  const picker = touchPicker(outfit, uiText('shopOutfits'), (value) => {
    void preview(rows[Number(value)]);
  });
  const animationPicker = touchPicker(animation, uiText('shopAnimation'), (value) => {
    playAnimation(Number(value));
  });

  function playAnimation(index: number) {
    const next = model?.animationGroups[index];
    if (!next) return;
    // Restore tracks that the next clip does not animate before starting it.
    playing?.reset();
    playing?.stop(true);
    playing = next;
    playing.start(true);
  }

  async function preview(item: GalleryItem | undefined) {
    if (selected === item && item && !modelFailed) return;
    selected = item;
    modelFailed = false;
    const id = ++request;
    model?.dispose();
    model = undefined;
    playing = undefined;
    animationPicker.close();
    animation.hidden = true;
    caption.textContent = item?.title ?? '';
    caption.lang = mode === 'art' && !item?.outfitId ? 'ko' : document.documentElement.lang;
    image.hidden = !item || mode !== 'art';
    canvas.hidden = !item || mode !== 'model';
    stage.style.removeProperty('--gallery-backdrop');
    status.textContent = '';
    if (!item) {
      status.textContent = uiText('noResults');
      return;
    }
    if (mode === 'art') {
      image.lang = caption.lang;
      image.alt = item.title;
      image.sizes = '(max-width: 600px) 70vw, 75vw';
      image.srcset = item.srcset ?? '';
      image.src = item.url;
      return;
    }
    status.textContent = uiText('modelLoading');
    try {
      const { createView, frameModel, LoadAssetContainerAsync } =
        await import('../../platform/babylon/model-preview.ts');
      if (id !== request) return;
      const v = (view ??= createView(canvas, () => !root.hidden && !canvas.hidden));
      v.engine.resize();
      const loaded = await LoadAssetContainerAsync(catalog.modelUrl(item.url), v.scene, {
        pluginOptions: { gltf: { animationStartMode: 0 } },
      });
      if (id !== request) {
        loaded.dispose();
        return;
      }
      model = loaded;
      model.addAllToScene();
      frameModel(v, model);
      const clips = loaded.animationGroups.flatMap((group, index) =>
        group.targetedAnimations.length
          ? [{ label: catalog.animationLabel(group.name), value: String(index) }]
          : [],
      );
      const initial =
        clips.find((clip) => loaded.animationGroups[Number(clip.value)]!.name === 'idle') ??
        clips[0];
      if (initial) {
        playAnimation(Number(initial.value));
        animationPicker.set(clips, initial.value);
        animation.hidden = false;
      }
      status.textContent = uiText('modelControls');
    } catch {
      if (id === request) {
        modelFailed = true;
        status.textContent = uiText('modelError');
      }
    }
  }
  image.onerror = () => {
    if (!image.hidden) status.textContent = uiText('artError');
  };
  image.onload = () => {
    if (!image.hidden)
      stage.style.setProperty('--gallery-backdrop', `url(${JSON.stringify(image.currentSrc)})`);
  };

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
      rows.map((row, index) => ({
        label: row.title,
        value: String(index),
        image: mode === 'art' ? row.url : artwork.find((a) => a.outfitId === row.outfitId)?.url,
      })),
      item ? String(rows.indexOf(item)) : '',
    );
    void preview(item);
  }

  function showSkills(entries: readonly GallerySkill[]) {
    profile.hidden = !entries.length;
    const buttons = entries.map((entry) => {
      const button = document.createElement('button');
      button.type = 'button';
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
    for (const button of tabs)
      button.setAttribute('aria-pressed', String(button.dataset.shopTab === tab));
    overview.hidden = tab !== 'main';
    unavailable.hidden = tab !== 'items' && tab !== 'account-items';
    if (tab === 'main' || tab === 'items' || tab === 'account-items') {
      content.hidden = true;
      void preview(undefined);
      return;
    }
    content.hidden = false;
    section = catalog.sections[tab];
    const { art, models } = section;
    const groups = [...new Set([...art, ...models].map((item) => item.group))];
    const cards = groups.map((group) => {
      const card = choiceCard(
        {
          label: catalog.characterLabel(group),
          value: group,
          image: catalog.characterPortrait(group) ?? art.find((item) => item.group === group)?.url,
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

  for (const button of tabs) button.onclick = () => showTab(button.dataset.shopTab as ShopTab);
  for (const shortcut of root.querySelectorAll<HTMLButtonElement>('[data-shop-shortcut]')) {
    const target = shortcut.dataset.shopShortcut === 'characters' ? 'characters' : 'skins';
    const { art } = catalog.sections[target];
    const cover = art.find((item) => item.group === catalog.initialHero) ?? art[0];
    const picture = shortcut.querySelector('img')!;
    if (cover) {
      picture.sizes = '50vw';
      picture.srcset = cover.srcset ?? '';
      picture.src = cover.url;
    }
    shortcut.onclick = () => showTab(target);
  }
  for (const button of modes)
    button.onclick = () => {
      const next = button.dataset.mode === 'model' ? 'model' : 'art';
      if (mode === next && !modelFailed) return;
      mode = next;
      updatePreview(selected?.outfitId);
    };
  return () => {
    picker.close();
    animationPicker.close();
  };
}
