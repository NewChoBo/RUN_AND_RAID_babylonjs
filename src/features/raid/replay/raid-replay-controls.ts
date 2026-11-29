import { raidText as t } from '../../../content/locales/run-and-raid.ts';
import { uiText } from '../../../content/locales/ui.ts';
import type { RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import { button, element } from '../../../ui/elements.ts';
import { matchClock } from '../battle/raid-scoreboard.ts';
import './raid-replay.css';

export function showReplayError() {
  const panel = element('section', document.body);
  panel.className = 'raid-replay-bar';
  element('span', panel, t('replayUnavailable')).setAttribute('role', 'status');
  const back = element('a', panel, t('replayHistory'));
  back.href = '#/history';
  back.focus({ preventScroll: true });
  return panel;
}

export function createReplayControls(
  duration: number,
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
  panel.className = 'raid-replay-bar';
  panel.setAttribute('aria-label', t('replay'));
  const title = element('strong', panel, t('replay'));
  const view = element('select', panel);
  view.className = 'raid-replay-view';
  view.setAttribute('aria-label', t('replayView'));
  for (const [slot, hero] of heroes.entries()) {
    const relation =
      slot === initialSlot ? t('replayRecordedView') : t('replayViewTeam', { n: slot < 2 ? 1 : 2 });
    view.add(new Option(t(hero) + ' · ' + relation, String(slot), false, slot === initialSlot));
  }
  view.onchange = () => actions.view(view.selectedIndex);
  const toggle = button(panel, t('replayPause'), actions.toggle);
  const timeline = element('div', panel);
  timeline.className = 'raid-replay-timeline';
  const slider = element('input', timeline);
  slider.type = 'range';
  slider.min = '0';
  slider.max = String(duration);
  slider.value = '0';
  slider.setAttribute('aria-label', t('replayPosition'));
  const clock = element('span', timeline);
  const total = matchClock(Math.floor(duration / RAID_HZ));
  function showTime(tick: number) {
    const time = matchClock(Math.floor(tick / RAID_HZ));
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
  speed.setAttribute('aria-label', t('replaySpeed'));
  for (const value of [0.5, 1, 2])
    speed.add(new Option(value + '×', String(value), false, value === 1));
  speed.onchange = () => actions.speed(Number(speed.value));
  if (actions.toggleChat) {
    const chat = button(panel, uiText('matchChat'), () =>
      chat.setAttribute('aria-pressed', String(actions.toggleChat?.())),
    );
    chat.setAttribute('aria-label', uiText('replayChat'));
    chat.setAttribute('aria-pressed', 'true');
  }
  const back = element('a', panel, t('replayHistory'));
  back.href = '#/history';
  return {
    update(tick: number, playing: boolean, verdict?: string) {
      if (!scrubbing) {
        slider.value = String(tick);
        showTime(tick);
      }
      const label = t(playing ? 'replayPause' : tick >= duration ? 'replayRestart' : 'replayPlay');
      if (toggle.textContent !== label) toggle.textContent = label;
      const heading = verdict ?? t('replay');
      if (title.textContent !== heading) title.textContent = heading;
    },
    focus: () => toggle.focus({ preventScroll: true }),
    dispose: () => panel.remove(),
  };
}
