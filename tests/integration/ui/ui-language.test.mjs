import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getLocale, resolveLocale, setLocale, t } from '../../../src/content/locales/locale.ts';
import { en } from '../../../src/content/locales/en.ts';
import { ko } from '../../../src/content/locales/ko.ts';
import { raidAnimationLabel } from '../../../src/content/locales/raid-animation.ts';
import { characterArt, characterLabel } from '../../../src/content/characters/catalogs/gallery.ts';
import { lobbyTemplates } from '../../../tools/build/lobby-html.js';

test('first visits and unsupported preferences use Korean, and English variants resolve to English', () => {
  for (const value of [null, '', 'ko-KR', 'invalid tag', 'fr']) {
    assert.equal(resolveLocale(value), 'ko');
  }
  assert.equal(resolveLocale('en-US'), 'en');
});

test('translation lookup prefers the active language, then English, then the supplied default or key', (context) => {
  const previous = getLocale();
  const koreanHealth = ko.survivors.health;
  context.after(() => {
    setLocale(previous);
    ko.survivors.health = koreanHealth;
  });

  setLocale('ko');
  assert.equal(t('survivors', 'health', { current: 0, max: 48 }), '체력 0/48');
  ko.survivors.health = '';
  assert.equal(t('survivors', 'health', { current: 12, max: 48 }), 'HP 12/48');
  delete ko.survivors.health;
  assert.equal(t('survivors', 'health', { current: 12 }, 'Default'), 'HP 12/{max}');
  assert.equal(t('animation', 'health'), 'health');
  assert.equal(
    t('animation', 'missing', { name: '<x>$&', lng: 'en' }, '{name} {lng} $t(run)'),
    '<x>$& en $t(run)',
  );
  assert.equal(t('animation', 'missing'), 'missing');

  setLocale('en');
  assert.equal(t('survivors', 'health', { current: 12, max: 48 }), 'HP 12/48');
});

test('every HTML translation marker has UI copy in both languages', () => {
  const pages = [
    ...['index.html', 'game.html', 'library.html'].map(
      (name) => new URL('../../../' + name, import.meta.url),
    ),
    ...Object.values(lobbyTemplates),
  ];
  const previous = getLocale();
  try {
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      for (const [, key] of html.matchAll(/data-i18n(?:-aria|-alt|-placeholder)?="([^"]+)"/g)) {
        assert.ok(Object.hasOwn(en.ui, key), key);
        setLocale('ko');
        assert.match(t('ui', key), /[가-힣]/, key);
        setLocale('en');
        assert.doesNotMatch(t('ui', key), /[가-힣]/, key);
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
    assert.equal(t('raid', 'quickMatch'), '빠른 매칭');
    setLocale('en');
    assert.equal(t('raid', 'quickMatch'), 'Quick match');
    assert.equal(characterLabel('롱샷·칼리'), 'Longshot · Kali');
    assert.equal(characterArt('hammer'), art);
  } finally {
    setLocale(previous);
  }
});

test('room occupancy and elapsed matchmaking time have localized labels', (context) => {
  const previous = getLocale();
  context.after(() => setLocale(previous));
  for (const locale of ['ko', 'en']) {
    setLocale(locale);
    assert.equal(t('raid', 'quickElapsed', { seconds: 13 }), locale === 'ko' ? '13초' : '13s');
    for (const label of ['quickRoomStatus', 'roomStatus']) {
      const message = t('raid', label, { code: 'ABC234', count: 3, capacity: 8 });
      assert.match(message, /3\/8/);
      assert.doesNotMatch(message, /\{\w+\}/);
      if (label === 'roomStatus') assert.match(message, /ABC234/);
    }
  }
});

test('animation IDs have localized labels and unknown clips retain their source names', (context) => {
  const previous = getLocale();
  context.after(() => setLocale(previous));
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
