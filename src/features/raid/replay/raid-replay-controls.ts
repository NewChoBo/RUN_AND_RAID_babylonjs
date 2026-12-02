import { translate } from '#content/locales/locale.ts';
import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import { setButtonIcon, uiIcon } from '../../../ui/icons.ts';
import { matchClock } from '../battle/raid-scoreboard.ts';
import './raid-replay.css';

export function showReplayError() {
  const panel = element('section', document.body);
  panel.className = 'raid-replay-bar';
  element('span', panel, translate('raid', 'replayUnavailable')).setAttribute('role', 'status');
  const back = element('a', panel, translate('raid', 'replayHistory'));
  back.href = '#/history';
  back.focus({ preventScroll: true });
  return panel;
}

export function createReplayControls(
  duration: number,
  tickRate: number,
  heroes: readonly RaidHero[],
  initialSlot: number,
  actions: {
    toggle(): void;
    seek(tick: number): void;
    speed(value: number): void;
    view(slot: number): void;
    toggleChat?: () => boolean;
  },
) {
  const panel = element('section', document.body);
  panel.className = 'raid-replay-bar raid-replay-controls';
  panel.setAttribute('aria-label', translate('raid', 'replay'));
  const title = element('strong', panel, translate('raid', 'replay'));
  title.className = 'raid-replay-title';
  const view = element('select', panel);
  view.className = 'ui-field raid-replay-view';
  view.setAttribute('aria-label', translate('raid', 'replayView'));
  for (const [slot, hero] of heroes.entries()) {
    const relation =
      slot === initialSlot
        ? translate('raid', 'replayRecordedView')
        : translate('raid', 'replayViewTeam', { n: slot < 2 ? 1 : 2 });
    view.add(
      new Option(
        translate('raid', hero) + ' · ' + relation,
        String(slot),
        false,
        slot === initialSlot,
      ),
    );
  }
  view.onchange = () => actions.view(view.selectedIndex);
  const toggle = uiButton('', { action: actions.toggle });
  toggle.classList.add('raid-replay-toggle');
  setButtonIcon(toggle, 'pause', translate('raid', 'replayPause'));
  panel.append(toggle);
  const timeline = element('div', panel);
  timeline.className = 'raid-replay-timeline';
  const slider = element('input', timeline);
  slider.type = 'range';
  slider.min = '0';
  slider.max = String(duration);
  slider.value = '0';
  slider.setAttribute('aria-label', translate('raid', 'replayPosition'));
  const clock = element('span', timeline);
  const total = matchClock(Math.floor(duration / tickRate));
  function showTime(tick: number) {
    const time = matchClock(Math.floor(tick / tickRate));
    const text = time + ' / ' + total;
    if (clock.textContent !== text) {
      clock.textContent = text;
      slider.setAttribute('aria-valuetext', text);
    }
  }
  let scrubbing = false;
  slider.oninput = () => {
    scrubbing = true;
    showTime(slider.valueAsNumber);
  };
  slider.onchange = () => {
    scrubbing = false;
    actions.seek(slider.valueAsNumber);
  };
  slider.onpointercancel = slider.onblur = () => {
    scrubbing = false;
  };
  const speed = element('select', panel);
  speed.className = 'ui-field raid-replay-speed';
  speed.setAttribute('aria-label', translate('raid', 'replaySpeed'));
  for (const value of [0.5, 1, 2])
    speed.add(new Option(value + '×', String(value), false, value === 1));
  speed.onchange = () => actions.speed(Number(speed.value));
  if (actions.toggleChat) {
    const chat = uiButton('', {
      action: () => chat.setAttribute('aria-pressed', String(actions.toggleChat?.())),
    });
    chat.classList.add('raid-replay-chat-toggle');
    setButtonIcon(chat, 'chat', translate('ui', 'replayChat'));
    chat.setAttribute('aria-pressed', 'true');
    panel.append(chat);
  }
  const back = element('a', panel);
  back.className = 'ui-button ui-icon-button raid-replay-back';
  back.href = '#/history';
  back.title = translate('raid', 'replayHistory');
  back.setAttribute('aria-label', back.title);
  back.append(uiIcon('back'));
  return {
    update(tick: number, playing: boolean, verdict?: string) {
      if (!scrubbing) {
        slider.value = String(tick);
        showTime(tick);
      }
      const ended = tick >= duration;
      const label = translate(
        'raid',
        playing ? 'replayPause' : ended ? 'replayRestart' : 'replayPlay',
      );
      if (toggle.title !== label)
        setButtonIcon(toggle, playing ? 'pause' : ended ? 'restart' : 'next', label);
      const heading = verdict ?? translate('raid', 'replay');
      if (title.textContent !== heading) title.textContent = heading;
    },
    focus: () => toggle.focus({ preventScroll: true }),
    dispose: () => panel.remove(),
  };
}
