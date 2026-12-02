import { translate } from '#content/locales/locale.ts';
import type { RaidChatChannel } from '#game/raid/session/raid-chat.ts';
import { appendRaidChat, createRaidChatComposer } from '../chat/raid-chat.ts';
import { dialogHeader } from '../../../ui/dialog.ts';

export function createDraftChat(send: (text: string, channel: RaidChatChannel) => boolean | void) {
  const dock = document.createElement('section');
  dock.className = 'draft-chat-dock';
  const pane = document.createElement('div');
  pane.className = 'draft-chat';
  const messages = document.createElement('div');
  messages.className = 'draft-messages';
  const heading = document.createElement('strong');
  const log = document.createElement('div');
  log.className = 'draft-chat-log';
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', translate('ui', 'matchChat'));
  messages.append(heading, log);
  const composer = createRaidChatComposer(messages, send);
  const expand = document.createElement('button');
  expand.type = 'button';
  expand.className = 'draft-chat-expand';
  expand.textContent = translate('ui', 'viewChat');
  expand.setAttribute('aria-haspopup', 'dialog');
  messages.append(expand);
  const quick = document.createElement('div');
  quick.className = 'draft-quick-chat';
  quick.setAttribute('role', 'group');
  quick.setAttribute('aria-label', translate('ui', 'quickChat'));
  const quickMessages = [
    'chatFront',
    'chatSupport',
    'chatHello',
    'chatGoodLuck',
    'chatGoodPick',
    'chatOtherPick',
  ] as const;
  const phrases = [
    ...quickMessages.map((key) => translate('ui', key)),
    ...[1, 2, 3, 4].map((n) => translate('ui', 'chatFocusPick', { n })),
  ];
  for (const text of phrases) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.onclick = () => send(text, 'team');
    quick.append(button);
  }
  pane.append(messages, quick);
  dock.append(pane);

  const dialog = document.createElement('dialog');
  dialog.className = 'ui-dialog draft-chat-dialog';
  const { heading: title } = dialogHeader(dialog, translate('ui', 'matchChat'));
  const body = document.createElement('div');
  body.className = 'ui-dialog-body draft-chat-dialog-body';
  dialog.append(body);
  dialog.onclose = () => {
    if (!dialog.open) dock.append(pane);
  };
  function open() {
    body.append(pane);
    dialog.showModal();
  }
  expand.onclick = open;
  function reset() {
    dialog.close();
    dock.append(pane);
    log.replaceChildren();
    composer.reset();
  }
  return {
    dock,
    dialog,
    open,
    reset,
    mode(offline: boolean) {
      heading.textContent = title.textContent = translate(
        'ui',
        offline ? 'practiceChat' : 'matchChat',
      );
      composer.teamOnly(offline);
    },
    append(sender: string, text: string, channel: RaidChatChannel, own: boolean) {
      appendRaidChat(log, sender, text, channel, own);
    },
  };
}
