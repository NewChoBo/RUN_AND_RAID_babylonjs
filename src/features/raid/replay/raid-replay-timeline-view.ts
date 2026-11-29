import { getLocale } from '../../../content/locales/locale.ts';
import { raidText } from '../../../content/locales/run-and-raid.ts';
import { uiText } from '../../../content/locales/ui.ts';
import { RAID_ROOM_CAPACITY } from '../../../content/raid/session/match-format.ts';
import { battleOutfit, outfitName } from '../../../content/raid/catalogs/battle-outfits.ts';
import type { RaidReplayTimeline } from '../../../game/raid/replay/raid-replay-timeline.ts';
import { element } from '../../../ui/elements.ts';
import { setRunnerArt } from '../characters/presentation/raid-runner-art.ts';
import { appendRaidChat } from '../chat/raid-chat.ts';

export function createRaidReplayTimelineView(timeline: RaidReplayTimeline) {
  const panel = element('section', document.body);
  panel.className = 'raid-replay-preparation';
  const heading = element('h2', panel);
  const seats = element('ol', panel);
  const log = element('section', document.body);
  log.className = 'raid-replay-chat raid-chat-log';
  log.setAttribute('aria-label', uiText('replayChat'));
  log.hidden = true;
  let shown = true;
  let chatCount = 0;
  let lastFrame: RaidReplayTimeline['draft'][number] | undefined;
  let loading: boolean | undefined;

  function update(tick: number) {
    panel.hidden = tick >= timeline.battleAt;
    if (!panel.hidden) {
      const preparing = tick >= timeline.loadingAt;
      const nextFrame = timeline.draft.findIndex((snapshot) => snapshot.tick > tick);
      const frame = nextFrame < 0 ? timeline.draft.at(-1) : timeline.draft[nextFrame - 1];
      if (frame !== lastFrame || loading !== preparing) {
        lastFrame = frame;
        loading = preparing;
        heading.textContent = uiText(preparing ? 'replayPreparation' : 'replayDraft');
        seats.replaceChildren();
        for (let pick = 1; pick <= RAID_ROOM_CAPACITY; pick++) {
          const seat = frame?.seats.find((member) => member.pick === pick);
          const item = element('li', seats);
          if (seat?.hero) {
            const image = element('img', item);
            image.alt = '';
            const outfit = battleOutfit(seat.hero, seat.outfit);
            setRunnerArt(image, seat.hero, true, outfit);
            image.classList.toggle('tentative-art', !seat.locked);
            element(
              'strong',
              item,
              outfit && outfit.skin !== 'default'
                ? outfitName(outfit, getLocale())
                : raidText(seat.hero),
            );
          }
          element('span', item, uiText('pickSeat', { n: pick }));
          if (!preparing && frame?.turn === pick) item.setAttribute('aria-current', 'step');
        }
      }
    }
    const firstFuture = timeline.chat.findIndex((line) => line.tick > tick);
    const count = firstFuture === -1 ? timeline.chat.length : firstFuture;
    if (count < chatCount || count - chatCount > 50) {
      log.replaceChildren();
      chatCount = Math.max(0, count - 50);
    }
    while (chatCount < count) {
      const { pick, text, channel } = timeline.chat[chatCount++]!;
      appendRaidChat(log, uiText('pickSeat', { n: pick }), text, channel);
    }
    log.hidden = !shown || !count;
  }

  return {
    update,
    toggle() {
      shown = !shown;
      log.hidden = !shown || !chatCount;
      return shown;
    },
    dispose() {
      panel.remove();
      log.remove();
    },
  };
}
