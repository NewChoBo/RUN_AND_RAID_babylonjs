import { translate } from '#content/locales/locale.ts';
import { button, element } from './elements.ts';
import { setButtonIcon } from './icons.ts';

let nextHeading = 0;

export function dialogHeader(
  dialog: HTMLDialogElement,
  title: string,
  {
    titleId = `ui-dialog-title-${++nextHeading}`,
    dismissible = true,
    autofocusClose = false,
  }: { titleId?: string; dismissible?: boolean; autofocusClose?: boolean } = {},
) {
  const header = element('header', dialog);
  header.className = 'ui-dialog-header';
  const heading = element('h2', header, title);
  heading.id = titleId;
  dialog.setAttribute('aria-labelledby', titleId);
  if (dismissible) {
    const close = button(header, '', () => dialog.close());
    close.autofocus = autofocusClose;
    setButtonIcon(close, 'close', translate('ui', 'close'));
  }
  return { header, heading };
}
