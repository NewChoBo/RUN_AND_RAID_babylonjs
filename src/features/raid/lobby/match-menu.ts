import { flushSync, mount } from 'svelte';
import { t } from '#content/locales/locale.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import MatchMenu from './MatchMenu.svelte';

export function mountMatchMenu(dialog: HTMLDialogElement, dismiss: () => void) {
  const { heading } = dialogHeader(dialog, t('ui', 'chooseMode'), {
    titleId: 'match-heading',
    onClose: dismiss,
  });
  heading.tabIndex = -1;
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  const component = flushSync(() =>
    mount(MatchMenu, { target: dialog, props: { dialog, heading } }),
  );
  return { ...component, close: () => dialog.close() };
}
