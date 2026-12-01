import { uiText } from '#content/locales/ui.ts';
import { raidChatTextLimit } from '#game/raid/session/raid-chat.ts';
import type { connectLobbyChat } from '../../../platform/photon/lobby-chat.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import './lobby-chat.css';

export function installLobbyChat(lobby: HTMLElement, overlay: HTMLElement) {
  const trigger = lobby.querySelector<HTMLButtonElement>('[data-lobby-chat]')!;
  trigger.setAttribute('aria-expanded', 'false');
  const dialog = element('dialog', lobby);
  dialog.id = 'lobby-chat';
  dialog.className = 'ui-dialog lobby-chat-sheet';
  const header = element('header', dialog);
  header.className = 'ui-dialog-header';
  const heading = element('h2', header, uiText('lobbyChat'));
  heading.id = 'lobby-chat-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const resize = button(header, '', () => updateSize(dialog.toggleAttribute('data-expanded')));
  resize.classList.add('lobby-chat-size');
  function updateSize(expanded: boolean) {
    setButtonIcon(
      resize,
      expanded ? 'down' : 'up',
      uiText(expanded ? 'chatCollapse' : 'chatExpand'),
    );
    resize.setAttribute('aria-expanded', String(expanded));
  }
  updateSize(false);
  setButtonIcon(
    button(header, '', () => dialog.close()),
    'close',
    uiText('close'),
  );
  const body = element('div', dialog);
  body.className = 'ui-dialog-body lobby-chat-body';
  const connectionBar = element('div', body);
  connectionBar.className = 'ui-actions lobby-chat-connection';
  const status = element('output', connectionBar);
  status.setAttribute('role', 'status');
  const retry = button(connectionBar, uiText('historyRetry'), () => void join());
  retry.className = 'ui-button ui-button--compact';
  retry.hidden = true;
  const transcript = element('div', body);
  transcript.className = 'lobby-chat-transcript';
  const log = element('div', transcript);
  log.className = 'lobby-chat-log';
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', uiText('lobbyChat'));
  log.tabIndex = 0;
  const messages = element('div', log);
  const empty = element('p', log, uiText('chatEmpty'));
  empty.className = 'lobby-chat-empty';
  const latest = button(transcript, '', () => {
    log.focus({ preventScroll: true });
    scrollToLatest();
  });
  latest.className = 'ui-button ui-button--compact lobby-chat-latest';
  setButtonIcon(latest, 'down', uiText('chatLatest'));
  latest.hidden = true;
  const form = element('form', body);
  form.className = 'ui-actions lobby-chat-compose';
  const input = element('input', form);
  input.className = 'ui-field';
  input.maxLength = raidChatTextLimit;
  input.autocomplete = 'off';
  input.placeholder = uiText('lobbyChatInput');
  input.setAttribute('aria-label', input.placeholder);
  const send = button(form, uiText('chatSend'));
  send.className = 'ui-button ui-button--raised';
  send.type = 'submit';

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
    element('b', line, own ? uiText('lobbyChatYou') : uiText('chatPlayer', { actor }));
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
      status.textContent = uiText('lobbyChatUnavailable');
      return;
    }
    const failed = () => {
      if (request !== generation) return;
      input.disabled = send.disabled = true;
      status.textContent = uiText('lobbyChatError');
      retry.hidden = false;
    };
    status.textContent = uiText('lobbyChatConnecting');
    try {
      const { connectLobbyChat } = await import('../../../platform/photon/lobby-chat.ts');
      if (request !== generation || !dialog.open) return;
      connection = connectLobbyChat(appId, {
        online(count) {
          if (request !== generation) return;
          input.disabled = send.disabled = false;
          status.textContent = uiText('lobbyChatOnline', { count });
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
