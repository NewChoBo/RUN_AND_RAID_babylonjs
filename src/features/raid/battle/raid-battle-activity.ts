import { raidText as t } from '../../../content/locales/run-and-raid.ts';
import type { RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import { RAID_HZ, RAID_KNOCKOUT_VISIBLE_TICKS } from '../../../game/raid/raid-rules.ts';
import type { RaidRunner, RaidView, Team } from '../../../game/raid/raid-view.ts';
import { element } from '../../../ui/elements.ts';
import { uiIcon } from '../../../ui/icons.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';

export function raidRespawnSeconds(ticks: number, elapsedTicks = 0) {
  return Math.ceil(Math.max(0, ticks - elapsedTicks) / RAID_HZ);
}

const feedLimit = 2;

function portrait(parent: HTMLElement, hero?: RaidHero) {
  const face = element('span', parent);
  face.className = 'raid-activity-portrait';
  if (hero) addPickFace(face, hero);
  else face.append(uiIcon('damage-lightning'));
  return face;
}

export function createRaidBattleActivity(root: HTMLElement) {
  const activity = element('aside', root);
  activity.className = 'raid-battle-activity';
  activity.hidden = true;
  const feed = element('ol', activity);
  feed.className = 'raid-kill-feed';
  feed.setAttribute('aria-label', t('killFeed'));
  feed.setAttribute('aria-live', 'polite');
  const respawns = element('div', activity);
  respawns.className = 'raid-respawn-rosters';
  const lists = (['allyRespawns', 'enemyRespawns'] as const).map((label, i) => {
    const list = element('ul', respawns);
    list.dataset.side = i === 0 ? 'ally' : 'enemy';
    list.setAttribute('aria-label', t(label));
    return list;
  });
  const cards = new Map<number, ReturnType<typeof respawnCard>>();
  let shown: RaidView['knockouts'] = [];
  let viewedTeam: Team | undefined;

  function respawnCard(list: HTMLElement, hero: RaidHero) {
    const item = element('li', list);
    portrait(item, hero);
    const timer = element('strong', item);
    timer.setAttribute('aria-hidden', 'true');
    return { item, timer, hero };
  }

  function update(view: RaidView, observer: RaidRunner, elapsedTicks = 0) {
    const now = view.tick + elapsedTicks;
    const recent = view.knockouts
      .filter((event) => event.tick <= now && now - event.tick < RAID_KNOCKOUT_VISIBLE_TICKS)
      .slice(-feedLimit);
    if (
      viewedTeam !== observer.team ||
      recent.length !== shown.length ||
      recent.some((e, i) => e !== shown[i])
    ) {
      viewedTeam = observer.team;
      shown = recent;
      feed.replaceChildren();
      for (const { attacker, victim, assists } of [...recent].reverse()) {
        const killer = attacker === null ? undefined : view.runners[attacker];
        const target = view.runners[victim]!;
        const row = element('li', feed);
        row.dataset.side = killer ? (killer.team === observer.team ? 'ally' : 'enemy') : 'boss';
        const helper = assists[0];
        if (helper !== undefined)
          portrait(row, view.runners[helper]!.hero).classList.add('raid-assist-face');
        portrait(row, killer?.hero);
        const arrow = element('span', row, '→');
        arrow.className = 'raid-kill-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        portrait(row, target.hero);
        const event = t('knockoutFeedEntry', {
          attacker: killer ? t(killer.hero) : t('knockoutBoss'),
          victim: t(target.hero),
        });
        const support = assists.length
          ? t('knockoutFeedAssists', {
              names: assists.map((slot) => t(view.runners[slot]!.hero)).join(', '),
            })
          : '';
        row.setAttribute('aria-label', [event, support].filter(Boolean).join(' · '));
      }
    }
    for (const runner of view.runners) {
      const seconds = raidRespawnSeconds(runner.respawn, elapsedTicks);
      let card = cards.get(runner.slot);
      if (!seconds || runner.slot === observer.slot || card?.hero !== runner.hero) {
        card?.item.remove();
        cards.delete(runner.slot);
        card = undefined;
      }
      if (!seconds || runner.slot === observer.slot) continue;
      const list = lists[runner.team === observer.team ? 0 : 1]!;
      if (!card) {
        card = respawnCard(list, runner.hero);
        cards.set(runner.slot, card);
      } else if (card.item.parentElement !== list) list.append(card.item);
      const text = String(seconds);
      if (card.timer.textContent === text) continue;
      card.timer.textContent = text;
      card.item.setAttribute('aria-label', t('runnerRespawn', { name: t(runner.hero), seconds }));
    }
    for (const [slot, card] of cards) {
      if (view.runners[slot]) continue;
      card.item.remove();
      cards.delete(slot);
    }
    activity.hidden = !shown.length && !cards.size;
  }
  return update;
}
