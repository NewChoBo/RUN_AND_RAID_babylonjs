import { t } from '#content/locales/locale.ts';
import { ORIGINAL_HERO_IDS, type HeroId } from '#game/heroes/hero-id.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import { element, uiButton } from '../../ui/elements.ts';

export interface FieldEntry {
  readonly exitLabel?: string;
  readonly hero: HeroId;
  readonly signal: AbortSignal;
  changeHero(): void;
  restart(): void;
  status(text: string): void;
}
export type FieldLaunch = (entry: FieldEntry) => Promise<() => void>;

export function fieldMapChoice(menu: HTMLElement) {
  let map: 'village' | undefined;
  const maps = element('div', menu);
  maps.className = 'survival-mode-choice';
  maps.setAttribute('role', 'group');
  maps.setAttribute('aria-label', t('survivors', 'map'));
  const mapButtons = ([undefined, 'village'] as const).map((id) => {
    const control = uiButton(t('survivors', id ? 'mapVillage' : 'mapMeadow'), {
      action: () => chooseMap(id),
      variant: 'compact',
    });
    maps.append(control);
    return { id, control };
  });
  function chooseMap(id: typeof map) {
    map = id;
    for (const { id: own, control } of mapButtons)
      control.setAttribute('aria-pressed', String(own === id));
  }
  chooseMap(undefined);
  return { group: maps, selected: () => map };
}

export function openFieldPicker(
  signal: AbortSignal,
  exit: () => void,
  title: string,
  configure: (menu: HTMLElement) => FieldLaunch,
  exitLabel = t('survivors', 'exit'),
  heroes: readonly HeroId[] = ORIGINAL_HERO_IDS,
) {
  const picker = element('main', document.body);
  picker.className = 'survival-field';
  const menu = element('section', picker);
  menu.className = 'survival-hero-picker ui-surface';
  const heading = element('header', menu);
  heading.append(uiButton(exitLabel, { action: exit, variant: 'compact' }));
  element('h1', heading, title);
  const options = element('div', menu);
  options.className = 'field-picker-options';
  const launch = configure(options);
  const roster = element('div', menu);
  roster.className = 'survival-hero-roster';
  const status = element('output', menu);
  status.setAttribute('aria-live', 'polite');
  let session: AbortController | undefined;
  /** Open the field for `hero` in the chosen mode. */
  async function start(hero: HeroId, button: HTMLButtonElement) {
    if (session || signal.aborted) return;
    const controller = new AbortController();
    session = controller;
    options.inert = roster.inert = true;
    status.textContent = t('survivors', 'loading');
    try {
      const showField = await launch({
        hero,
        exitLabel,
        status(text) {
          if (!controller.signal.aborted) status.textContent = text;
        },
        signal: controller.signal,
        changeHero() {
          controller.abort();
          session = undefined;
          picker.hidden = options.inert = roster.inert = false;
          status.textContent = '';
          button.focus({ preventScroll: true });
        },
        restart() {
          controller.abort();
          session = undefined;
          void start(hero, button);
        },
      });
      controller.signal.throwIfAborted();
      picker.hidden = true;
      showField();
    } catch (error) {
      if (controller.signal.aborted) return;
      controller.abort();
      if (!(error instanceof FieldLaunchError)) console.error(error);
      session = undefined;
      picker.hidden = options.inert = roster.inert = false;
      status.textContent =
        error instanceof FieldLaunchError ? error.message : t('survivors', 'error');
    }
  }
  for (const hero of heroes) {
    const button: HTMLButtonElement = uiButton(t('raid', hero), {
      action: () => void start(hero, button),
    });
    const face = document.createElement('img');
    face.alt = '';
    face.loading = 'lazy';
    face.src = characterFace(hero);
    button.prepend(face);
    roster.append(button);
  }
  signal.addEventListener(
    'abort',
    () => {
      session?.abort();
      picker.remove();
    },
    { once: true },
  );
}

/** A localized launch failure the picker can show directly. */
export class FieldLaunchError extends Error {}
