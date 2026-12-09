import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocale, setLocale } from '../../../src/content/locales/locale.ts';
import { practiceRoster } from '../../../src/game/raid/session/raid-draft.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { matchLoadingRoster } from '../../../src/features/raid/loading/match-loading-roster.ts';
import { matchPortraitPosition } from '../../../src/features/raid/characters/presentation/match-portrait.ts';

test('skin illustrations frame their selected champion', () => {
  assert.ok(parseFloat(matchPortraitPosition('longshot', 'thiefguild')) < 35);
  assert.ok(parseFloat(matchPortraitPosition('kali', 'thiefguild')) > 65);
  assert.ok(parseFloat(matchPortraitPosition('alice', 'bug')) > 65);
  assert.ok(parseFloat(matchPortraitPosition('freesia', 'bee')) < 35);
  assert.ok(parseFloat(matchPortraitPosition('flare', 'oriental')) > 85);
  assert.equal(matchPortraitPosition('unmapped'), '50%');
});

test('a private match shows each human in their simulation team with the actual bot fill', (t) => {
  const locale = getLocale();
  t.after(() => setLocale(locale));
  setLocale('en');
  const seats = [
    { actor: 4, hero: 'hammer', outfit: 'hammer/royalguard' },
    { actor: 7, hero: 'longshot' },
  ];
  const round = new RaidRound(seats);
  const heroes = round.match.combatants.map((runner) => runner.hero);
  const humans = seats.map((seat) => ({
    ...seat,
    slot: round.slot(seat.actor),
    name: seat.actor === 7 ? 'Rhea' : '',
  }));
  const cards = matchLoadingRoster(heroes, humans, round.slot(7));
  assert.deepEqual(
    cards.map((card) => card.hero),
    heroes,
  );
  assert.deepEqual(
    cards.map((card) => card.player),
    ['Player 4', 'Bot', 'Rhea · you', 'Bot'],
  );
  assert.equal(cards[0].champion, 'Royal Guard · Hammer');
  assert.equal(cards[0].outfit.id, 'hammer/royalguard');
  assert.equal(cards[2].champion, 'Longshot');
});

test('offline retries label only the chosen runner as human and reject an unrelated skin', (t) => {
  const locale = getLocale();
  t.after(() => setLocale(locale));
  setLocale('ko');
  const heroes = practiceRoster('longshot');
  const cards = matchLoadingRoster(heroes, [{ slot: 0, actor: 1, outfit: 'hammer/royalguard' }], 0);
  assert.deepEqual(
    cards.map((card) => card.hero),
    heroes,
  );
  assert.deepEqual(
    cards.map((card) => card.player),
    ['플레이어 1 · 나', '봇', '봇', '봇'],
  );
  assert.equal(cards[0].champion, '롱샷');
  assert.equal(cards[0].outfit, undefined);
});

test('manual bot picks keep their teams and reserve their heroes before automatic seats are filled', () => {
  const heroes = practiceRoster('hammer', [undefined, 'longshot', 'kali']);
  assert.deepEqual(heroes, ['hammer', 'flare', 'longshot', 'kali']);
  const match = new RaidMatch(heroes);
  assert.deepEqual(
    match.combatants.map(({ hero, team }) => [hero, team]),
    [
      ['hammer', 0],
      ['flare', 0],
      ['longshot', 1],
      ['kali', 1],
    ],
  );
});

test('duplicate, archived and own-hero picks fall back to distinct original bots', () => {
  assert.deepEqual(practiceRoster('hammer', ['kali', 'kali', 'hammer']), [
    'hammer',
    'kali',
    'longshot',
    'flare',
  ]);
  assert.deepEqual(practiceRoster('hammer', ['bird', undefined, 'flare']), [
    'hammer',
    'longshot',
    'alice',
    'flare',
  ]);
  assert.deepEqual(practiceRoster('freesia'), ['freesia', 'hammer', 'longshot', 'flare']);
});
