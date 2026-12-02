import { translate } from '#content/locales/locale.ts';
import {
  raidChatText,
  raidChatTextLimit,
  type RaidChatChannel,
} from '#game/raid/session/raid-chat.ts';
import { button, element } from '../../../ui/elements.ts';

export function createRaidChatComposer(
  parent: HTMLElement,
  send: (text: string, channel: RaidChatChannel) => boolean | void,
) {
  const form = element('form', parent);
  const channel = element('select', form);
  channel.setAttribute('aria-label', translate('ui', 'chatChannel'));
  channel.add(new Option(translate('ui', 'teamChat'), 'team'));
  channel.add(new Option(translate('ui', 'allChat'), 'all'));
  const input = element('input', form);
  input.maxLength = raidChatTextLimit;
  input.autocomplete = 'off';
  const label = () => {
    input.placeholder = translate('ui', channel.value === 'all' ? 'chatAllInput' : 'chatInput');
    input.setAttribute('aria-label', input.placeholder);
  };
  channel.onchange = label;
  label();
  button(form, translate('ui', 'chatSend')).type = 'submit';
  form.onsubmit = (event) => {
    event.preventDefault();
    const text = raidChatText(input.value);
    if (text && send(text, channel.value === 'all' ? 'all' : 'team') !== false) input.value = '';
  };
  input.onkeydown = (event) => {
    if (event.isComposing && event.key === 'Enter') event.preventDefault();
  };
  return {
    focus: () => input.focus(),
    teamOnly(only: boolean) {
      channel.hidden = only;
      if (only) channel.value = 'team';
      label();
    },
    reset() {
      channel.value = 'team';
      input.value = '';
      label();
    },
  };
}

export function appendRaidChat(
  log: HTMLElement,
  sender: string,
  text: string,
  channel: RaidChatChannel,
  own = false,
) {
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 4;
  const line = element('p', log);
  line.dataset.channel = channel;
  element('small', line, translate('ui', channel === 'all' ? 'allChat' : 'teamChat'));
  element('b', line, sender);
  line.append(' · ', text);
  if (log.childElementCount > 50) log.firstElementChild?.remove();
  if (own || atBottom) log.scrollTop = log.scrollHeight;
}
