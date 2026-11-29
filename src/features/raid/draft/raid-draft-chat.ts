import { uiText } from '../../../content/locales/ui.ts';
import type { RaidChatChannel } from '../../../game/raid/session/raid-chat.ts';
import { appendRaidChat, createRaidChatComposer } from '../chat/raid-chat.ts';
import { setButtonIcon } from '../../../ui/icons.ts';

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
  log.setAttribute('aria-label', uiText('matchChat'));
  messages.append(heading, log);
  const composer = createRaidChatComposer(messages, send);
  const expand = document.createElement('button');
  expand.type = 'button';
  expand.className = 'draft-chat-expand';
  expand.textContent = uiText('viewChat');
  expand.setAttribute('aria-haspopup', 'dialog');
  messages.append(expand);
  const quick = document.createElement('div');
  quick.className = 'draft-quick-chat';
  quick.setAttribute('role', 'group');
  quick.setAttribute('aria-label', uiText('quickChat'));
  const quickMessages = [
    'chatFront',
    'chatSupport',
    'chatHello',
    'chatGoodLuck',
    'chatGoodPick',
    'chatOtherPick',
  ] as const;
  const phrases = [
    ...quickMessages.map((key) => uiText(key)),
    ...[1, 2, 3, 4].map((n) => uiText('chatFocusPick', { n })),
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
  dialog.setAttribute('aria-label', uiText('matchChat'));
  const header = document.createElement('header');
  header.className = 'ui-dialog-header';
  const title = document.createElement('h2');
  title.textContent = uiText('matchChat');
  const close = document.createElement('button');
  close.type = 'button';
  setButtonIcon(close, 'close', uiText('close'));
  close.onclick = () => dialog.close();
  header.append(title, close);
  const body = document.createElement('div');
  body.className = 'ui-dialog-body draft-chat-dialog-body';
  dialog.append(header, body);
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
      heading.textContent = title.textContent = uiText(offline ? 'practiceChat' : 'matchChat');
      composer.teamOnly(offline);
    },
    append(sender: string, text: string, channel: RaidChatChannel, own: boolean) {
      appendRaidChat(log, sender, text, channel, own);
    },
  };
}
