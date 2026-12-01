import { uiText } from '#content/locales/ui.ts';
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
  dialogHeader(dialog, uiText('matchChat'));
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
