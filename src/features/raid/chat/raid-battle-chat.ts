import { translate } from '#content/locales/locale.ts';
import type { RaidChatChannel } from '#game/raid/session/raid-chat.ts';
import { element } from '../../../ui/elements.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import { appendRaidChat, createRaidChatComposer } from './raid-chat.ts';
import './raid-chat.css';

export function createRaidBattleChat(
  send: (text: string, channel: RaidChatChannel) => boolean,
  changed: () => void,
) {
  const dialog = element('dialog', document.body);
  dialog.className = 'ui-dialog ui-dialog--bounded raid-battle-chat';
  dialogHeader(dialog, translate('ui', 'matchChat'));
  const log = element('div', dialog);
  log.className = 'ui-dialog-body raid-chat-log';
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', translate('ui', 'matchChat'));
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
      appendRaidChat(log, translate('ui', 'pickSeat', { n: pick }), text, channel, own);
    },
  };
}
