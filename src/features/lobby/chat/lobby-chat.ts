import { translate } from '#content/locales/locale.ts';
import { raidChatTextLimit } from '#game/raid/session/raid-chat.ts';
import type { connectLobbyChat } from '../../../platform/photon/lobby-chat.ts';
import { button, element, uiButton } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import './lobby-chat.css';

export function installLobbyChat(lobby: HTMLElement, overlay: HTMLElement) {
  const trigger = lobby.querySelector<HTMLButtonElement>('[data-lobby-chat]')!;
  trigger.setAttribute('aria-expanded', 'false');
  const dialog = element('dialog', lobby);
  dialog.id = 'lobby-chat';
  dialog.className = 'ui-dialog lobby-chat-sheet';
  const { header, heading } = dialogHeader(dialog, translate('ui', 'lobbyChat'), {
    titleId: 'lobby-chat-title',
  });
  const resize = button(header, '', () => updateSize(dialog.toggleAttribute('data-expanded')));
  heading.after(resize);
  resize.classList.add('lobby-chat-size');
  function updateSize(expanded: boolean) {
    setButtonIcon(
      resize,
      expanded ? 'down' : 'up',
      translate('ui', expanded ? 'chatCollapse' : 'chatExpand'),
    );
    resize.setAttribute('aria-expanded', String(expanded));
  }
  updateSize(false);
  const body = element('div', dialog);
  body.className = 'ui-dialog-body lobby-chat-body';
  const connectionBar = element('div', body);
  connectionBar.className = 'ui-actions lobby-chat-connection';
  const status = element('output', connectionBar);
  status.setAttribute('role', 'status');
  const retry = uiButton(translate('ui', 'historyRetry'), {
    action: () => void join(),
    variant: 'compact',
  });
  connectionBar.append(retry);
  retry.hidden = true;
  const transcript = element('div', body);
  transcript.className = 'lobby-chat-transcript';
  const log = element('div', transcript);
  log.className = 'lobby-chat-log';
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', translate('ui', 'lobbyChat'));
  log.tabIndex = 0;
  const messages = element('div', log);
  const empty = element('p', log, translate('ui', 'chatEmpty'));
  empty.className = 'lobby-chat-empty';
  const latest = uiButton('', {
    variant: 'compact',
    action: () => {
      log.focus({ preventScroll: true });
      scrollToLatest();
    },
  });
  transcript.append(latest);
  latest.classList.add('lobby-chat-latest');
  setButtonIcon(latest, 'down', translate('ui', 'chatLatest'));
  latest.hidden = true;
  const form = element('form', body);
  form.className = 'ui-actions lobby-chat-compose';
  const input = element('input', form);
  input.className = 'ui-field';
  input.maxLength = raidChatTextLimit;
  input.autocomplete = 'off';
  input.placeholder = translate('ui', 'lobbyChatInput');
  input.setAttribute('aria-label', input.placeholder);
  const send = uiButton(translate('ui', 'chatSend'), { variant: 'raised' });
  send.type = 'submit';
  form.append(send);

  let generation = 0;
  let connection: ReturnType<typeof connectLobbyChat> | undefined;
  let following = true;
  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 8;

  function scrollToLatest() {
    following = true;
    log.scrollTop = log.scrollHeight;
    latest.hidden = true;
  }

  log.addEventListener('scroll', () => {
    if (!log.clientHeight) return;
    following = atBottom();
    latest.hidden = following;
  });
  new ResizeObserver(() => {
    if (!log.clientHeight) return;
    if (following) scrollToLatest();
    else latest.hidden = atBottom();
  }).observe(log);

  function append(actor: number, text: string, own: boolean) {
    const follow = own || atBottom();
    const line = element('p', messages);
    if (own) line.dataset.own = '';
    element(
      'b',
      line,
      own ? translate('ui', 'lobbyChatYou') : translate('ui', 'chatPlayer', { actor }),
    );
    line.append(' ', text);
    empty.hidden = true;
    if (messages.childElementCount > 50) messages.firstElementChild?.remove();
    if (follow) scrollToLatest();
    else latest.hidden = atBottom();
  }

  function disconnect() {
    generation++;
    connection?.close();
    connection = undefined;
    input.disabled = send.disabled = true;
  }

  async function join() {
    disconnect();
    const request = generation;
    const appId = import.meta.env.VITE_PHOTON_APP_ID;
    retry.hidden = true;
    if (!appId) {
      status.textContent = translate('ui', 'lobbyChatUnavailable');
      return;
    }
    const failed = () => {
      if (request !== generation) return;
      input.disabled = send.disabled = true;
      status.textContent = translate('ui', 'lobbyChatError');
      retry.hidden = false;
    };
    status.textContent = translate('ui', 'lobbyChatConnecting');
    try {
      const { connectLobbyChat } = await import('../../../platform/photon/lobby-chat.ts');
      if (request !== generation || !dialog.open) return;
      connection = connectLobbyChat(appId, {
        online(count) {
          if (request !== generation) return;
          input.disabled = send.disabled = false;
          status.textContent = translate('ui', 'lobbyChatOnline', { count });
        },
        message(actor, text, own) {
          if (request === generation) append(actor, text, own);
        },
        failed,
      });
    } catch {
      failed();
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    if (!connection?.send(input.value)) return;
    input.value = '';
    input.focus({ preventScroll: true });
  };
  input.onkeydown = (event) => {
    if (event.isComposing && event.key === 'Enter') event.preventDefault();
  };
  trigger.onclick = () => {
    if (dialog.open) return;
    dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    scrollToLatest();
    void join();
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    trigger.setAttribute('aria-expanded', 'false');
    disconnect();
  };
  window.addEventListener('hashchange', () => dialog.close());
  window.addEventListener('pagehide', () => {
    dialog.close();
    disconnect();
  });
  new MutationObserver(() => {
    if (overlay.hidden && location.hash === '#/ready') dialog.close();
  }).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
}
