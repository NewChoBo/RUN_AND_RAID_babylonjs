import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { readBannerDeck } from '../../../src/features/lobby/home/banners.ts';

const shipped = JSON.parse(readFileSync('public/banners.json', 'utf8'));

test('every shipped banner is shown in both languages and points at art that exists', () => {
  for (const locale of ['ko', 'en']) {
    const deck = readBannerDeck(shipped, locale);
    assert.equal(deck.banners.length, shipped.banners.length);
    for (const banner of deck.banners) {
      assert.ok(existsSync('public/' + banner.image.slice(2)), banner.image);
      assert.ok(banner.title);
    }
  }
  assert.notEqual(
    readBannerDeck(shipped, 'ko').banners[0].title,
    readBannerDeck(shipped, 'en').banners[0].title,
  );
});

test('an entry without art or a title is left out and the rest stay', () => {
  const deck = readBannerDeck(
    {
      banners: [
        { image: './assets/a.webp', title: 'A' },
        { image: 'https://elsewhere.example/a.webp', title: 'B' },
        { image: './assets/c.webp' },
        null,
      ],
    },
    'ko',
  );
  assert.deepEqual(
    deck.banners.map((banner) => banner.title),
    ['A'],
  );
  assert.equal(deck.banners[0].layout, 'feature');
});

test('a link goes to a lobby route or an https page and nowhere else', () => {
  const link = (href) =>
    readBannerDeck(
      { banners: [{ image: './assets/a.webp', title: 'A', link: { href, label: 'Go' } }] },
      'ko',
    ).banners[0].link;
  assert.equal(link('#/ready').external, false);
  assert.equal(link('https://example.com').external, true);
  assert.equal(link('javascript:alert(1)'), undefined);
});

test('a missing interval uses the default, zero keeps the banner still, and a tiny one is raised', () => {
  assert.equal(readBannerDeck({}, 'ko').intervalMs, 6000);
  assert.equal(readBannerDeck({ intervalMs: 0 }, 'ko').intervalMs, 0);
  assert.equal(readBannerDeck({ intervalMs: 10 }, 'ko').intervalMs, 2000);
  assert.deepEqual(readBannerDeck('broken', 'ko').banners, []);
});
