import { getLocale, translate } from '#content/locales/locale.ts';
import { syncGameUrl } from '../../../platform/browser/navigation/game-navigation.ts';
import { createRaidMatchQueue } from './raid-match-queue.ts';
import { createDraftLoadout } from '../draft/raid-draft-loadout.ts';
import { draftModifiers, hasDraftCatalog } from '#content/raid/draft/draft-loadout.ts';
import { raidDisplayStats } from '#content/raid/balance/hero-display.ts';
import { raidDefensePercent } from '#content/raid/balance/defenses.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { raidRageDamageToFull } from '#content/raid/balance/rage.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';
import { setRunnerArt } from '../characters/presentation/raid-runner-art.ts';
import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { battleIconIndex } from '../../combat/skill-icon.ts';
import { skillLabel } from '../characters/presentation/raid-skill-icon.ts';
import { createDraftChat } from '../draft/raid-draft-chat.ts';
import { RAID_ROOM_CAPACITY, seatOrder } from '#content/raid/session/match-format.ts';
import { setButtonIcon, uiIcon } from '../../../ui/icons.ts';
import { element, menuButton, uiButton } from '../../../ui/elements.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import {
  isPlayableRaidRoster,
  pickNumber,
  practiceRoster,
  type DraftClock,
  type DraftSeat,
} from '#game/raid/session/raid-draft.ts';
import { RAID_HZ, type RaidHero, type Skill } from '#game/raid/raid-match.ts';
import {
  HERO_IDS,
  ORIGINAL_HERO_IDS,
  heroKit,
  isOriginalRaidHero,
} from '#game/raid/heroes/hero-id.ts';
import { adaptedSkills } from '#content/raid/draft/draft-profiles.ts';
import { battleOutfit, outfitName } from '#content/characters/catalogs/battle-outfits.ts';
import type { RaidEntry, RoomError } from '../../../platform/photon/raid-room.ts';
import type { RaidChatChannel } from '#game/raid/session/raid-chat.ts';

export function createRaidLobby(
  parent: HTMLElement,
  actions: {
    connect(code: string, entry: RaidEntry): void;
    start(botPicks?: readonly (RaidHero | undefined)[]): void;
    practice(): void;
    training(): void;
    tutorial(): void;
    cancelMatch(): void;
    chat(text: string, channel: RaidChatChannel): boolean | void;
    leave(): void;
    pick(hero: RaidHero | null, outfit?: string, rageLoadout?: RaidBattleLoadout): void;
    prefer(hero: RaidHero, outfit?: string, rageLoadout?: RaidBattleLoadout): void;
    selected(): RaidHero;
  },
) {
  const group = document.createElement('section');
  group.className = 'raid-lobby';
  parent.append(group);
  const dialog = document.querySelector<HTMLDialogElement>('#match-menu')!;
  const heading = dialog.querySelector('h2')!;
  const options = dialog.querySelector<HTMLElement>('.match-options')!;
  const message = dialog.querySelector('output')!;
  const overlay = parent.closest<HTMLElement>('#overlay')!;
  const play = document.querySelector<HTMLAnchorElement>('a.play')!;
  const queue = createRaidMatchQueue(
    document.querySelector<HTMLElement>('[data-match-queue]')!,
    actions.cancelMatch,
  );
  const chat = createDraftChat(actions.chat);
  const code = document.createElement('input');
  code.className = 'ui-field';
  code.placeholder = translate('raid', 'roomCode');
  code.setAttribute('aria-label', translate('raid', 'roomCode'));
  code.maxLength = 6;
  code.autocomplete = 'off';
  code.spellcheck = false;
  const status = document.createElement('output');
  status.setAttribute('aria-live', 'polite');
  const teams = document.createElement('ul');
  teams.className = 'team-seats';
  const botPicks: (RaidHero | undefined)[] = [];
  const seatViews = Array.from({ length: RAID_ROOM_CAPACITY }, (_, i) => {
    const item = document.createElement('li');
    item.className = i % 2 ? 'red-seat' : 'blue-seat';
    const pick = document.createElement('small');
    pick.className = 'seat-pick';
    pick.textContent = translate('ui', 'pickSeat', { n: pickNumber(i) });
    const team = translate('ui', i % 2 ? 'redTeam' : 'blueTeam') + ' ' + (Math.floor(i / 2) + 1);
    const name = document.createElement('span');
    const runner = document.createElement('strong');
    const image = document.createElement('img');
    image.alt = '';
    const state = document.createElement('div');
    const ready = document.createElement('b');
    ready.textContent = translate('ui', 'seatReady');
    item.append(pick, name, runner, state);
    const botIndex = seatOrder[i]! - 1;
    const bot = i === 0 ? undefined : document.createElement('select');
    if (bot) {
      bot.className = 'draft-bot-hero';
      bot.hidden = true;
      bot.setAttribute('aria-label', translate('raid', 'botRunnerForSeat', { seat: team }));
      bot.add(new Option(translate('raid', 'botAutoRunner'), ''));
      for (const hero of ORIGINAL_HERO_IDS) bot.add(new Option(translate('raid', hero), hero));
      bot.onchange = () => {
        botPicks[botIndex] = isOriginalRaidHero(bot.value) ? bot.value : undefined;
        paint();
      };
      item.append(bot);
    }
    teams.append(item);
    return { item, team, name, runner, image, state, ready, bot, botIndex };
  });
  const versus = document.createElement('div');
  versus.className = 'team-versus';
  versus.innerHTML = '<div><strong><b></b> <b></b></strong><span></span><time></time></div>';
  versus.querySelector('b:first-child')!.textContent = translate('ui', 'blueTeam');
  versus.querySelector('b:last-child')!.textContent = translate('ui', 'redTeam');
  const clockLabel = versus.querySelector('span')!;
  const roomTime = versus.querySelector('time')!;
  const picker = document.createElement('dialog');
  picker.id = 'runner-picker';
  picker.className = 'runner-picker';
  picker.setAttribute('aria-label', translate('ui', 'chooseCharacter'));
  const confirm = document.createElement('button');
  confirm.textContent = translate('ui', 'ok');
  confirm.onclick = () => {
    const own = seats.find((seat) => seat.actor === self);
    if (own && !own.hero && (own.preferred !== preview || own.outfit !== loadout.outfit()))
      changePreference();
    closePicker();
  };
  const draft = document.createElement('div');
  draft.className = 'raid-draft';
  const title = document.createElement('h3');
  title.textContent = translate('raid', 'pickHeading');
  const pickerClock = document.createElement('span');
  pickerClock.className = 'picker-clock';
  const pickerTime = document.createElement('time');
  pickerClock.append(translate('ui', 'timeLeft') + ' ', pickerTime);
  title.append(pickerClock);
  const cards = document.createElement('div');
  cards.className = 'raid-pick-grid';
  const profile = document.createElement('figure');
  profile.className = 'raid-pick-profile';
  const portrait = document.createElement('img');
  portrait.alt = '';
  portrait.width = portrait.height = 240;
  const portraitStatus = document.createElement('span');
  portraitStatus.className = 'draft-portrait-status';
  portraitStatus.setAttribute('role', 'status');
  const caption = document.createElement('figcaption');
  const heroName = document.createElement('strong');
  const baseStats = document.createElement('small');
  const detail = document.createElement('p');
  const skills = document.createElement('p');
  skills.className = 'raid-pick-skills';
  const kitPanel = document.createElement('section');
  kitPanel.className = 'draft-kit';
  const kitTitle = document.createElement('strong');
  kitPanel.append(kitTitle);
  const guide = document.createElement('details');
  guide.className = 'raid-original-guide';
  const guideTitle = document.createElement('summary');
  guideTitle.textContent = translate('raid', 'originalGuide');
  const originalSkills = document.createElement('div');
  originalSkills.lang = 'ko';
  const source = document.createElement('a');
  source.append(translate('raid', 'originalCafe'), ' ', uiIcon('external'));
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  guide.append(guideTitle, originalSkills, source);
  const loadout = createDraftLoadout(changePreference);
  const more = document.createElement('dialog');
  more.className = 'ui-dialog draft-character-details';
  const { heading: moreTitle } = dialogHeader(more, '', { titleId: 'draft-details-title' });
  const moreBody = document.createElement('div');
  moreBody.className = 'ui-dialog-body';
  moreBody.append(baseStats, detail, skills, loadout.notes, guide);
  more.append(moreBody);
  const detailsButton = document.createElement('button');
  setButtonIcon(detailsButton, 'more', translate('ui', 'championDetails'));
  detailsButton.classList.add('draft-details-button');
  detailsButton.setAttribute('aria-haspopup', 'dialog');
  detailsButton.onclick = () => more.showModal();
  function changePreference() {
    actions.prefer(preview, loadout.outfit(), loadout.rageLoadout());
    paint();
  }
  caption.append(heroName, detailsButton, loadout.appearance, loadout.rankInfo);
  profile.append(portrait, portraitStatus, caption);
  const notice = document.createElement('p');
  notice.className = 'draft-notice';
  notice.setAttribute('aria-live', 'polite');
  const lock = document.createElement('button');
  lock.type = 'button';
  let preview: RaidHero = actions.selected();
  let seats: DraftSeat[] = [];
  let self = 0;
  let soloRoom = false;
  let clock: DraftClock | null = null;
  let clockTimer: number | undefined;
  function paintClock() {
    window.clearTimeout(clockTimer);
    pickerClock.hidden = roomTime.hidden = !clock;
    clockLabel.textContent = translate('ui', clock ? 'timeLeft' : 'noTimeLimit');
    if (!clock) return;
    const ms = Math.max(0, clock.endsAt - performance.now());
    const seconds = Math.ceil(ms / 1000);
    roomTime.textContent = pickerTime.textContent = String(seconds);
    if (ms > 0) clockTimer = window.setTimeout(paintClock, Math.ceil(ms - (seconds - 1) * 1000));
  }
  const choices = HERO_IDS.map((hero) => {
    const card = document.createElement('button');
    card.type = 'button';
    addPickFace(card, hero);
    const available = isOriginalRaidHero(hero);
    const marker = document.createElement('small');
    marker.setAttribute('aria-hidden', 'true');
    if (available) {
      marker.append(uiIcon('check'));
      card.onclick = () => {
        if (card.disabled) return;
        preview = hero;
        loadout.show(hero, false);
        changePreference();
      };
    } else {
      card.disabled = true;
      card.classList.add('unavailable-runner');
      marker.textContent = translate('raid', 'pickUnavailable');
    }
    card.append(marker);
    cards.append(card);
    return { hero, card, marker, available };
  });
  function paint() {
    const own = seats.find((s) => s.actor === self);
    const mine = own?.hero;
    const active = clock?.actor;
    const n = pickNumber(seats.findIndex((seat) => seat.actor === active));
    notice.classList.toggle('own-turn', active === self);
    notice.textContent = n
      ? translate('ui', active === self ? 'yourDraftTurn' : 'draftTurn', { n })
      : clock
        ? translate('ui', 'matchStarting')
        : soloRoom && mine
          ? translate('ui', 'soloReady')
          : translate('raid', soloRoom ? 'pickSolo' : 'pickPlayers');
    if (mine) preview = mine;
    loadout.show(preview, !!mine, own?.outfit, own?.rageLoadout);
    const selectedOutfit = battleOutfit(preview, loadout.outfit());
    setRunnerArt(portrait, preview, false, selectedOutfit, portraitStatus);
    const locale = getLocale();
    const practice = soloRoom ? practiceRoster(preview, botPicks) : undefined;
    for (const [
      i,
      { item, team, name, runner, image, state, ready, bot, botIndex },
    ] of seatViews.entries()) {
      const seat = seats[i];
      const ownSeat = seat?.actor === self;
      const botHero = bot && practice?.[seatOrder[i]!];
      const hero = seat?.hero ?? (ownSeat ? preview : seat?.preferred) ?? botHero;
      const current = !!seat && (clock ? clock.actor === seat.actor : !seat.hero);
      const text = current
        ? translate('raid', 'picking')
        : seat
          ? translate('ui', 'seatWaiting')
          : translate('raid', 'bot');
      item.classList.toggle('own-seat', ownSeat);
      if (current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
      name.textContent = ownSeat
        ? team + ' · ' + translate('raid', 'you')
        : botHero
          ? team + ' · ' + translate('raid', 'bot')
          : team;
      runner.classList.toggle('seat-runner-name', !!hero);
      if (hero) {
        const outfit = ownSeat ? selectedOutfit : battleOutfit(hero, seat?.outfit);
        const skin = outfit && outfit.skin !== 'default' ? outfitName(outfit, locale) : '';
        const label = skin
          ? locale === 'ko'
            ? skin
            : skin + ' ' + translate('raid', hero)
          : translate('raid', hero);
        runner.textContent = runner.title = label;
        setRunnerArt(image, hero, true, outfit);
        image.classList.toggle('tentative-art', !seat?.hero && !botHero);
        if (!image.parentNode) item.prepend(image);
      } else {
        runner.textContent = text;
        runner.removeAttribute('title');
        image.remove();
      }
      if (seat?.hero) {
        if (state.firstChild !== ready) state.replaceChildren(ready);
      } else state.textContent = hero && !botHero ? text : '';
      if (bot) {
        bot.hidden = !botHero;
        if (botHero) {
          bot.value = botPicks[botIndex] ?? '';
          for (const option of bot.options) {
            if (!option.value) continue;
            option.disabled =
              option.value === preview ||
              botPicks.some((pick, index) => index !== botIndex && pick === option.value);
          }
        }
      }
    }
    for (const { hero, card, marker, available } of choices) {
      const occupied =
        seats.some((s) => s.hero === hero && s.actor !== self) ||
        (soloRoom && botPicks.includes(hero));
      card.disabled = !available || occupied || (!!mine && hero !== mine);
      marker.hidden = available && !occupied;
      const status = available
        ? occupied
          ? translate('raid', 'pickTaken')
          : ''
        : translate('raid', 'pickUnavailable');
      card.title = status ? translate('raid', hero) + ' · ' + status : translate('raid', hero);
      card.setAttribute('aria-label', card.title);
      card.setAttribute('aria-pressed', String(hero === preview));
    }
    const kit = heroKit(preview);
    const catalogued = hasDraftCatalog(preview);
    heroName.textContent = translate('raid', preview);
    moreTitle.textContent = translate('raid', preview) + ' · ' + translate('ui', 'championDetails');
    if (guide.dataset.hero !== preview) {
      guide.dataset.hero = preview;
      guide.open = false;
      const hero = preview;
      const original = officialGuides[hero];
      guide.hidden = !original;
      portrait.classList.toggle('archive-portrait', !catalogued);
      kitPanel.hidden = catalogued;
      if (catalogued) moreBody.insertBefore(skills, loadout.notes);
      else {
        kitTitle.textContent =
          kit !== hero
            ? translate('raid', 'borrowedKit') + ' · ' + translate('raid', kit)
            : translate('raid', 'practiceRunner') + ' · ' + translate('raid', hero);
        kitPanel.append(skills);
      }
      skills.replaceChildren();
      (['Pulse', 'Bolt', 'Field', 'Fury'] as const).forEach((suffix, i) => {
        const text =
          translate('raid', `${kit}${suffix}`) +
          (kit === hero && adaptedSkills[hero]?.includes(i) ? '*' : '');
        skills.append(skillLabel(kit, battleIconIndex(kit, i as Skill), text));
      });
      if (kit === hero && adaptedSkills[hero]?.length) {
        const note = document.createElement('small');
        note.textContent = '* ' + translate('raid', 'adaptedSkill');
        skills.append(note);
      }
      if (original) {
        originalSkills.replaceChildren(
          skillLabel(hero, 0, translate('raid', 'originalPassive', { name: original.passive })),
        );
        const guideRow = (names: readonly string[], start: number, mode?: string) => {
          const row = document.createElement('p');
          row.className = 'raid-pick-skills';
          if (mode) {
            const heading = document.createElement('strong');
            heading.textContent = mode;
            row.append(heading);
          }
          names.forEach((name, index) => row.append(skillLabel(hero, start + index, name)));
          originalSkills.append(row);
        };
        guideRow(original.skills, 1, original.shieldMode && translate('raid', 'magnusBattle'));
        if (original.shieldMode) {
          guideRow(original.shieldMode, 5, translate('raid', 'magnusFury'));
        }
        source.href = 'https://cafe.naver.com/runandraid/' + original.article;
      }
    }
    const modifiers = draftModifiers(preview, loadout.rageLoadout());
    const stats = raidDisplayStats(preview, modifiers);
    baseStats.textContent = translate('raid', 'baseCombatStats', {
      hp: stats.hp,
      attack: stats.basicAttack,
      seconds: (stats.cooldown / RAID_HZ).toFixed(2),
      range: stats.reach,
    });
    const threshold = raidRageDamageToFull(preview);
    if (threshold !== null)
      baseStats.textContent += ' · ' + translate('raid', 'rageThreshold', { hp: threshold });
    baseStats.append(
      document.createElement('br'),
      translate('raid', 'baseDefenses', {
        physical: Number(raidDefensePercent(preview, 'physical', modifiers).toFixed(1)),
        magic: Number(raidDefensePercent(preview, 'magic', modifiers).toFixed(1)),
      }),
    );
    detail.textContent =
      kit === preview
        ? translate('raid', `${kit}Info`)
        : translate('raid', 'borrowedKitFrom', { name: translate('raid', kit) }) +
          ' ' +
          translate('raid', `${kit}Info`);
    lock.textContent = translate('ui', mine ? 'cancelReady' : 'readyUp');
    lock.disabled =
      !mine && ((!!clock && active !== self) || seats.some((s) => s.hero === preview));
  }
  lock.onclick = () => {
    actions.pick(
      seats.find((s) => s.actor === self)?.hero ? null : preview,
      loadout.outfit(),
      loadout.rageLoadout(),
    );
  };
  const choose = document.createElement('button');
  choose.textContent = translate('ui', 'chooseCharacter');
  choose.onclick = () => picker.showModal();
  const selection = document.createElement('section');
  selection.className = 'picker-roster';
  const selectionBody = document.createElement('div');
  selectionBody.className = 'picker-roster-body';
  selectionBody.append(cards, loadout.skills, kitPanel);
  selection.append(title, selectionBody);
  const pickerTools = document.createElement('footer');
  pickerTools.append(loadout.gear, confirm);
  const selectionPreview = document.createElement('div');
  selectionPreview.className = 'picker-preview';
  const previewBody = document.createElement('div');
  previewBody.className = 'picker-preview-body';
  previewBody.append(profile, loadout.settings);
  selectionPreview.append(previewBody, pickerTools);
  picker.append(selection, selectionPreview, more);
  function closePicker() {
    more.close();
    picker.close();
  }
  draft.append(choose, lock);
  group.append(teams, versus, notice, chat.dock, draft, picker, chat.dialog);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const modes = document.createElement('div');
  modes.className = 'match-modes';
  for (const [name, action] of [
    ['normalGame', () => actions.connect('', 'quick')],
    ['rankedGame', undefined],
  ] as const) {
    const mode = translate('ui', name);
    menuButton(modes, mode, { action });
    const together = menuButton(modes, translate('ui', 'playTogether'));
    together.setAttribute('aria-label', translate('ui', 'playModeTogether', { mode }));
  }
  const custom = menuButton(modes, translate('ui', 'customGame'), {
    action: () => menu('private'),
  });
  menuButton(modes, translate('ui', 'tutorial'), { action: actions.tutorial });
  const host = uiButton(translate('raid', 'hostRoom'), {
    action: () =>
      actions.connect(
        Array.from(
          crypto.getRandomValues(new Uint8Array(6)),
          (v) => alphabet[v % alphabet.length],
        ).join(''),
        'host',
      ),
  });
  const enterCode = uiButton(translate('ui', 'joinByCode'), { action: () => menu('code') });
  const join = uiButton(translate('raid', 'joinRoom'), {
    action: () => actions.connect(code.value, 'join'),
  });
  code.oninput = () => {
    code.value = code.value.toUpperCase().replace(/[^A-Z2-9]/g, '');
    join.disabled = code.value.length !== 6;
  };
  code.onkeydown = (e) => {
    if (e.key === 'Enter' && !join.disabled) join.click();
  };
  const start = uiButton(translate('raid', 'startRound'), {
    action: () => actions.start(soloRoom ? botPicks : undefined),
  });
  const leave = uiButton(translate('raid', 'leaveRoom'), { action: actions.leave });
  const back = uiButton(translate('ui', 'back'), {
    action: () => menu(page === 'code' ? 'private' : 'entry'),
  });
  menuButton(modes, translate('ui', 'trainingGround'), {
    action: actions.training,
    variant: 'practice',
  });
  menuButton(modes, translate('ui', 'offlinePractice'), {
    action: actions.practice,
    variant: 'practice',
  });
  const experiments = menuButton(modes, translate('ui', 'aiSlop'), {
    action: () => menu('experiments'),
    variant: 'practice',
  });
  const storyButton = menuButton(modes, translate('ui', 'storyMode'), {
    action: () => menu('story'),
    variant: 'practice',
  });
  const story = document.createElement('ol');
  story.className = 'match-story';
  story.setAttribute('role', 'list');
  story.setAttribute('aria-labelledby', heading.id);
  for (const level of [1, 2, 3]) {
    const step = element('li', story);
    if (level === 1) step.setAttribute('aria-current', 'step');
    element('strong', step, translate('ui', 'storyLevel', { level })).className =
      'ui-surface ui-surface--recessed';
    element('small', step, translate('ui', level === 1 ? 'storyLevelPending' : 'storyLevelLocked'));
  }
  const lab = document.createElement('ul');
  lab.className = 'match-modes match-experiments';
  lab.setAttribute('aria-labelledby', heading.id);
  for (const name of [
    'experimentSiege',
    'experimentControl',
    'experimentSurvival',
    'experimentOpenField',
    'experimentZombie',
    'experimentOperations',
    'experimentIsometricRpg',
  ] as const) {
    menuButton(element('li', lab), translate('ui', name), {
      action:
        name === 'experimentOpenField'
          ? () => {
              location.hash = '/survival';
            }
          : undefined,
    });
  }
  back.classList.add('match-back');
  options.append(modes, lab, story, host, enterCode, code, join, back);
  draft.append(start);
  const roomInfo = document.createElement('div');
  roomInfo.className = 'draft-room-info';
  roomInfo.append(status, leave);
  versus.append(roomInfo);
  const pageTitle = {
    entry: 'chooseMode',
    private: 'customGame',
    code: 'enterCode',
    experiments: 'aiSlop',
    story: 'storyMode',
  } as const;
  let page: keyof typeof pageTitle = 'entry';
  const pageTriggers: Partial<Record<keyof typeof pageTitle, HTMLButtonElement>> = {
    experiments,
    story: storyButton,
  };
  function menu(next: keyof typeof pageTitle) {
    const returnTo = next === 'entry' && dialog.open ? pageTriggers[page] : undefined;
    page = next;
    show('entry');
    returnTo?.focus({ preventScroll: true });
  }
  let quickMatch = false;
  function updateToolbar(drafting: boolean, searching = false) {
    overlay.toggleAttribute('data-draft', drafting);
    play.hidden = searching;
    play.textContent = translate('ui', drafting ? 'room' : 'play');
    if (drafting) play.removeAttribute('aria-haspopup');
    else play.setAttribute('aria-haspopup', 'dialog');
    if (searching) queue.show();
    else queue.hide();
    if (location.hash === '#/ready') {
      document.title =
        translate('ui', 'gameName') + ' · ' + translate('ui', drafting ? 'waitingRoom' : 'lobby');
      syncGameUrl();
    }
  }
  function show(stage: 'entry' | 'connecting' | 'waiting' | 'draft') {
    const enteringDraft = stage === 'draft' && group.dataset.stage !== stage;
    if (stage === 'entry') quickMatch = false;
    const room = stage !== 'entry';
    const searching = quickMatch && (stage === 'connecting' || stage === 'waiting');
    updateToolbar(stage === 'draft', searching);
    group.hidden = stage !== 'draft';
    options.hidden = room;
    message.textContent = '';
    document.getElementById('startup-error')!.hidden = true;
    modes.hidden = room || page !== 'entry';
    lab.hidden = room || page !== 'experiments';
    story.hidden = room || page !== 'story';
    host.hidden = enterCode.hidden = room || page !== 'private';
    code.hidden = join.hidden = room || page !== 'code';
    back.hidden = room || page === 'entry';
    group.dataset.stage = stage;
    heading.textContent = room ? translate('raid', 'connecting') : translate('ui', pageTitle[page]);
    if (stage !== 'draft') start.hidden = true;
    draft.hidden = versus.hidden = stage !== 'draft';
    if (stage !== 'draft') {
      window.clearTimeout(clockTimer);
      clock = null;
      seats = [];
      botPicks.length = 0;
      self = 0;
      preview = actions.selected();
      chat.reset();
      closePicker();
    }
    group.classList.toggle('drafting', stage === 'draft');
    parent.classList.toggle('in-room', room);
    join.disabled = code.value.length !== 6;
    if (stage === 'draft' || searching) {
      if (dialog.open) dialog.close();
      if (stage === 'connecting') queue.focus();
      if (enteringDraft) choose.focus({ preventScroll: true });
    } else {
      if (!dialog.open) dialog.showModal();
      const focus =
        room || pageTriggers[page]
          ? heading
          : page === 'code'
            ? code
            : page === 'private'
              ? host
              : custom;
      focus.focus({ preventScroll: true });
    }
  }
  return {
    get matchmaking() {
      return queue.active;
    },
    open() {
      if (!queue.active && !overlay.hasAttribute('data-draft')) menu('entry');
    },
    close() {
      window.clearTimeout(clockTimer);
      updateToolbar(false);
      dialog.close();
      chat.reset();
      closePicker();
    },
    closePicker() {
      window.clearTimeout(clockTimer);
      chat.dialog.close();
      closePicker();
    },
    chat(actor: number, text: string, channel: RaidChatChannel) {
      const n = pickNumber(seats.findIndex((seat) => seat.actor === actor));
      const name = n
        ? translate('ui', 'pickSeat', { n })
        : translate('ui', 'chatPlayer', { actor });
      chat.append(
        actor === self ? translate('raid', 'you') + ' · ' + name : name,
        text,
        channel,
        actor === self,
      );
    },
    pending(entry: RaidEntry) {
      quickMatch = entry === 'quick';
      preview = actions.selected();
      show('connecting');
    },
    waiting() {
      if (group.dataset.stage !== 'waiting') show('waiting');
    },
    reset(reason?: RoomError) {
      show('entry');
      message.textContent = reason ? translate('raid', reason) : '';
    },
    room(
      roomCode: string,
      members: DraftSeat[],
      actor: number,
      isHost: boolean,
      nextClock: DraftClock | null,
      offline = false,
    ) {
      const enteringDraft = group.dataset.stage !== 'draft';
      const ownSeat = seats.findIndex((seat) => seat.actor === self);
      const nextSeat = members.findIndex((seat) => seat.actor === actor);
      if (ownSeat >= 0 && ownSeat % 2 !== nextSeat % 2) chat.reset();
      seats = members;
      self = actor;
      clock = nextClock;
      soloRoom = (!!roomCode || offline) && isHost && seats.length === 1;
      if (!soloRoom) botPicks.length = 0;
      chat.mode(offline);
      show('draft');
      paint();
      paintClock();
      if (enteringDraft && quickMatch) picker.showModal();
      if (enteringDraft && !offline && !seats[nextSeat]?.hero && !seats[nextSeat]?.preferred)
        actions.prefer(preview, loadout.outfit(), loadout.rageLoadout());
      const occupancy = { count: seats.length, capacity: RAID_ROOM_CAPACITY };
      const roomStatus = offline
        ? translate('ui', 'offlinePractice')
        : roomCode
          ? translate('raid', 'roomStatus', { code: roomCode, ...occupancy })
          : translate('raid', 'quickRoomStatus', occupancy);
      if (status.textContent !== roomStatus) {
        if (roomCode && !offline) {
          const invite = document.createElement('span');
          invite.className = 'draft-room-code';
          invite.dataset.copyable = '';
          invite.tabIndex = 0;
          invite.textContent = roomCode;
          invite.onfocus = () => window.getSelection()?.selectAllChildren(invite);
          const [before = '', after = ''] = roomStatus.split(roomCode);
          status.replaceChildren(before, invite, after);
        } else status.textContent = roomStatus;
      }
      start.textContent = translate('raid', soloRoom ? 'startSoloRoom' : 'startRound');
      start.disabled = soloRoom
        ? !isOriginalRaidHero(seats[0]?.hero)
        : !isPlayableRaidRoster(seats);
      start.hidden = quickMatch || !isHost || start.disabled;
      choose.hidden = !start.hidden;
    },
  };
}
