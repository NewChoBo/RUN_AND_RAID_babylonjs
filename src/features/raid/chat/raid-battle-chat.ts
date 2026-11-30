import { uiText } from '#content/locales/ui.ts';
import type { RaidChatChannel } from '#game/raid/session/raid-chat.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { appendRaidChat, createRaidChatComposer } from './raid-chat.ts';
import './raid-chat.css';

export function createRaidBattleChat(
  send: (text: string, channel: RaidChatChannel) => boolean,
  changed: () => void,
) {
  const dialog = element('dialog', document.body);
  dialog.className = 'ui-dialog ui-dialog--bounded raid-battle-chat';
  dialog.setAttribute('aria-label', uiText('matchChat'));
  const header = element('header', dialog);
  header.className = 'ui-dialog-header';
  element('h2', header, uiText('matchChat'));
  setButtonIcon(
    button(header, '', () => dialog.close()),
    'close',
    uiText('close'),
  );
  const log = element('div', dialog);
  log.className = 'ui-dialog-body raid-chat-log';
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', uiText('matchChat'));
  const composer = createRaidChatComposer(element('footer', dialog), send);
  dialog.onclose = () => {
    if (!dialog.open) changed();
  };
  return {
    get open() {
      return dialog.open;
    },
    show() {
      if (dialog.open) return;
      dialog.showModal();
      changed();
      composer.focus();
      log.scrollTop = log.scrollHeight;
    },
    hide() {
      if (dialog.open) dialog.close();
    },
    reset() {
      dialog.close();
      log.replaceChildren();
      composer.reset();
    },
    append(pick: number, text: string, channel: RaidChatChannel, own: boolean) {
      appendRaidChat(log, uiText('pickSeat', { n: pick }), text, channel, own);
    },
  };
}
