import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  defineMessages,
  getLocale,
  resolveLocale,
  setLocale,
} from '../../src/content/locales/locale.ts';
import { raidAnimationLabel } from '../../src/content/locales/raid-animation.ts';
import { uiText } from '../../src/content/locales/ui.ts';
import { raidText } from '../../src/content/locales/run-and-raid.ts';
import { characterArt, characterLabel } from '../../src/content/characters/catalogs/gallery.ts';
import { lobbyTemplates } from '../../tools/build/lobby-html.js';

test('first visits and unsupported preferences use Korean, and English variants resolve to English', () => {
  for (const value of [null, '', 'ko-KR', 'invalid tag', 'fr']) {
    assert.equal(resolveLocale(value), 'ko');
  }
  assert.equal(resolveLocale('en-US'), 'en');
});

test('catalogs keep independent keys, English fallbacks, and plain text interpolation', (t) => {
  const previous = getLocale();
  t.after(() => setLocale(previous));
  const mainText = defineMessages(
    'test-main',
    { label: 'English {name}', empty: '', missing: 'English fallback' },
    { label: '{lng} {count} {name} {extra} $t(missing)', empty: '' },
  );
  const otherText = defineMessages(
    'test-other',
    { label: 'Other English' },
    { label: '다른 번역' },
  );

  setLocale('ko');
  assert.equal(
    mainText('label', { lng: 'en', count: 0, name: '<x>$&' }),
    'en 0 <x>$& {extra} $t(missing)',
  );
  assert.equal(mainText('missing'), 'English fallback');
  assert.equal(mainText('empty'), '');
  assert.equal(otherText('label'), '다른 번역');
  assert.throws(() => mainText('unknown'), /Unknown message key/);

  setLocale('en');
  assert.equal(mainText('label', { name: 'Player' }), 'English Player');
  assert.equal(otherText('label'), 'Other English');
});

test('every HTML translation marker has UI copy in both languages', () => {
  const pages = [
    ...['index.html', 'game.html', 'library.html'].map(
      (name) => new URL('../../' + name, import.meta.url),
    ),
    ...Object.values(lobbyTemplates),
  ];
  const previous = getLocale();
  try {
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      for (const [, key] of html.matchAll(/data-i18n(?:-aria|-alt|-placeholder)?="([^"]+)"/g)) {
        setLocale('ko');
        assert.match(uiText(key), /[가-힣]/, key);
        setLocale('en');
        assert.doesNotMatch(uiText(key), /[가-힣]/, key);
      }
    }
  } finally {
    setLocale(previous);
  }
});

test('the selected language changes room and character labels while preserving original art', () => {
  const previous = getLocale();
  try {
    setLocale('ko');
    const art = characterArt('hammer');
    assert.equal(characterLabel('해머'), '해머');
    assert.equal(raidText('quickMatch'), '빠른 매칭');
    setLocale('en');
    assert.equal(raidText('quickMatch'), 'Quick match');
    assert.equal(characterLabel('롱샷·칼리'), 'Longshot · Kali');
    assert.equal(characterArt('hammer'), art);
  } finally {
    setLocale(previous);
  }
});

test('room occupancy and elapsed matchmaking time have localized labels', (t) => {
  const previous = getLocale();
  t.after(() => setLocale(previous));
  for (const locale of ['ko', 'en']) {
    setLocale(locale);
    assert.equal(raidText('quickElapsed', { seconds: 13 }), locale === 'ko' ? '13초' : '13s');
    for (const label of ['quickRoomStatus', 'roomStatus']) {
      const message = raidText(label, { code: 'ABC234', count: 3, capacity: 8 });
      assert.match(message, /3\/8/);
      assert.doesNotMatch(message, /\{\w+\}/);
      if (label === 'roomStatus') assert.match(message, /ABC234/);
    }
  }
});

test('animation IDs have localized labels and unknown clips retain their source names', (t) => {
  const previous = getLocale();
  t.after(() => setLocale(previous));
  for (const [locale, run, shieldCharge, death] of [
    ['ko', '달리기', '방패 돌진', '사망'],
    ['en', 'Run', 'Shield charge', 'Death'],
  ]) {
    setLocale(locale);
    assert.equal(raidAnimationLabel('run'), run);
    assert.equal(raidAnimationLabel('shieldCharge'), shieldCharge);
    assert.equal(raidAnimationLabel('death'), death);
    assert.equal(raidAnimationLabel('fall'), death);
    assert.equal(raidAnimationLabel('custom_take'), 'custom_take');
  }
});
