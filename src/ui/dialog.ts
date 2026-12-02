import { t } from '#content/locales/locale.ts';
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
    onClose = () => dialog.close(),
  }: {
    titleId?: string;
    dismissible?: boolean;
    autofocusClose?: boolean;
    onClose?: () => void;
  } = {},
) {
  const header = element('header', dialog);
  header.className = 'ui-dialog-header';
  const heading = element('h2', header, title);
  heading.id = titleId;
  dialog.setAttribute('aria-labelledby', titleId);
  if (dismissible) {
    const close = button(header, '', onClose);
    close.autofocus = autofocusClose;
    setButtonIcon(close, 'close', t('ui', 'close'));
  }
  return { header, heading };
}
