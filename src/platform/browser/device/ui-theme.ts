/**
 * The look of the menus and dialogs. `classic` follows the original game's lobby; `modern`
 * is the flat, translucent look. `index.html` applies the stored choice before the first paint, and
 * the stylesheets read it from `data-ui-theme` on the root element.
 */
export const uiThemes = ['classic', 'modern'] as const;
export type UiTheme = (typeof uiThemes)[number];

const storageKey = 'run-and-raid.ui-theme';

const known = (value: unknown): UiTheme | undefined => uiThemes.find((theme) => theme === value);

/** The theme the page shows. */
export function uiTheme(): UiTheme {
  return known(document.documentElement.dataset.uiTheme) ?? 'classic';
}

/** Show `next` and keep it for later visits. */
export function setUiTheme(next: string): UiTheme {
  const theme = known(next) ?? 'classic';
  document.documentElement.dataset.uiTheme = theme;
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    // The game runs with browser storage disabled; the choice lasts for this page.
  }
  return theme;
}
