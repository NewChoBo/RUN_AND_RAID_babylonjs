import { translate } from '#content/locales/locale.ts';
import type { EliminationEvent } from '#game/combat/elimination-log.ts';
import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import { RAID_HZ, RAID_KNOCKOUT_VISIBLE_TICKS } from '#game/raid/raid-rules.ts';
import type { RaidRunner, RaidView, Team } from '#game/raid/raid-view.ts';
import { element } from '../../../ui/elements.ts';
import { uiIcon } from '../../../ui/icons.ts';
import { createKillFeed, type KillFeedEntry } from '../../../ui/kill-feed.ts';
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

function raidKillEntry(
  view: RaidView,
  team: Team,
  knockout: EliminationEvent,
): KillFeedEntry<RaidHero> {
  const { attacker, victim, assists } = knockout;
  const killer = attacker === null ? undefined : view.runners[attacker];
  const helper = assists[0];
  const victimHero = view.runners[victim]!.hero;
  const event = translate('raid', 'knockoutFeedEntry', {
    attacker: killer ? translate('raid', killer.hero) : translate('raid', 'knockoutBoss'),
    victim: translate('raid', victimHero),
  });
  const support = assists.length
    ? translate('raid', 'knockoutFeedAssists', {
        names: assists.map((slot) => translate('raid', view.runners[slot]!.hero)).join(', '),
      })
    : '';
  return {
    attacker: killer?.hero,
    assist: helper === undefined ? undefined : view.runners[helper]!.hero,
    victim: victimHero,
    tone: killer ? (killer.team === team ? 'ally' : 'enemy') : 'neutral',
    label: support ? event + ' · ' + support : event,
  };
}

export function createRaidBattleActivity(root: HTMLElement) {
  const activity = element('aside', root);
  activity.className = 'raid-battle-activity';
  activity.hidden = true;
  const respawns = element('ol', activity);
  respawns.className = 'raid-respawn-rosters';
  respawns.setAttribute(
    'aria-label',
    translate('raid', 'allyRespawns') + ' / ' + translate('raid', 'enemyRespawns'),
  );
  const showKills = createKillFeed<RaidHero>(activity, {
    label: translate('raid', 'killFeed'),
    renderPortrait: portrait,
    announcementRoot: root,
  });
  const cards = new Map<number, ReturnType<typeof respawnCard>>();
  let shown: RaidView['knockouts'] = [];
  let viewedTeam: Team | undefined;

  function respawnCard(hero: RaidHero) {
    const item = element('li', respawns);
    const face = portrait(item, hero);
    face.classList.add('raid-respawn-face');
    const timer = element('strong', face);
    timer.setAttribute('aria-hidden', 'true');
    return { item, face, timer, hero };
  }

  function update(view: RaidView, observer: RaidRunner, elapsedTicks = 0) {
    const now = view.tick + elapsedTicks;
    const recent = view.knockouts
      .filter((event) => event.tick <= now && now - event.tick < RAID_KNOCKOUT_VISIBLE_TICKS)
      .slice(-feedLimit);
    const feedChanged =
      viewedTeam !== observer.team ||
      recent.length !== shown.length ||
      recent.some((e, i) => e !== shown[i]);
    let cardsChanged = false;
    for (const runner of view.runners) {
      const seconds = raidRespawnSeconds(runner.respawn, elapsedTicks);
      let card = cards.get(runner.slot);
      if (card && (!seconds || runner.slot === observer.slot || card.hero !== runner.hero)) {
        card.item.remove();
        cards.delete(runner.slot);
        card = undefined;
        cardsChanged = true;
      }
      if (!seconds || runner.slot === observer.slot) continue;
      if (!card) {
        card = respawnCard(runner.hero);
        cards.set(runner.slot, card);
        cardsChanged = true;
      }
      const side = runner.team === observer.team ? 'ally' : 'enemy';
      const text = String(seconds);
      if (card.item.dataset.side === side && card.timer.textContent === text) continue;
      card.item.dataset.side = side;
      card.timer.textContent = text;
      card.item.setAttribute(
        'aria-label',
        translate('raid', side === 'ally' ? 'allyRespawns' : 'enemyRespawns') +
          ' · ' +
          translate('raid', 'runnerRespawn', { name: translate('raid', runner.hero), seconds }),
      );
    }
    for (const [slot, card] of cards) {
      if (view.runners[slot]) continue;
      card.item.remove();
      cards.delete(slot);
      cardsChanged = true;
    }
    if (feedChanged || cardsChanged) {
      showKills(
        [...recent].reverse().map((knockout) => ({
          ...raidKillEntry(view, observer.team, knockout),
          anchor: cards.get(knockout.victim)?.face,
          announce: !shown.includes(knockout),
        })),
      );
      shown = recent;
      viewedTeam = observer.team;
    }
    activity.hidden = !shown.length && !cards.size;
  }
  return update;
}
