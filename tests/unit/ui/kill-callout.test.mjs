import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocale, setLocale } from '../../../src/content/locales/locale.ts';
import { installUiText } from '../../../src/app/ui-text.ts';
import {
  createKillCalloutTracker,
  isPersonalKnockout,
  KILL_CALLOUT_FADE_SECONDS,
  KILL_CALLOUT_SECONDS,
  KILL_STREAK_WINDOW_SECONDS,
} from '../../../src/presentation/combat/hud/kill-callout.ts';
import {
  createKillCallout,
  killCalloutAnnouncement,
  killCalloutTitle,
} from '../../../src/ui/kill-callout.ts';
import { createRaidBattleActivity } from '../../../src/features/raid/battle/raid-battle-activity.ts';
import { createRaidScoreboard } from '../../../src/features/raid/battle/raid-scoreboard.ts';

installUiText();

function mockDom(t) {
  function node(tag = 'div') {
    const el = {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      dataset: {},
      attributes: {},
      hidden: false,
      textContent: '',
      style: { setProperty() {} },
      parentElement: null,
      offsetWidth: 0,
      classList: {
        add(...names) {
          const set = new Set(el.className.split(/\s+/).filter(Boolean));
          for (const n of names) set.add(n);
          el.className = [...set].join(' ');
        },
      },
      append(...items) {
        for (const item of items) {
          if (item && typeof item === 'object') {
            item.parentElement = el;
            item.remove = () => {
              const idx = el.children.indexOf(item);
              if (idx >= 0) el.children.splice(idx, 1);
              item.parentElement = null;
            };
            item.before = (sibling) => {
              const idx = el.children.indexOf(item);
              if (idx >= 0) {
                sibling.parentElement = el;
                sibling.remove = () => {
                  const i = el.children.indexOf(sibling);
                  if (i >= 0) el.children.splice(i, 1);
                  sibling.parentElement = null;
                };
                el.children.splice(idx, 0, sibling);
              }
            };
          }
          el.children.push(item);
        }
      },
      replaceChildren(...items) {
        el.children.length = 0;
        el.append(...items);
      },
      setAttribute(key, value) {
        el.attributes[key] = String(value);
      },
      getAttribute(key) {
        return el.attributes[key] ?? null;
      },
      hasAttribute(key) {
        return Object.prototype.hasOwnProperty.call(el.attributes, key);
      },
      removeAttribute(key) {
        delete el.attributes[key];
      },
      toggleAttribute(key, force) {
        if (force === undefined) force = !el.hasAttribute(key);
        if (force) el.attributes[key] = '';
        else delete el.attributes[key];
        return force;
      },
    };
    return el;
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: (tag) => node(tag),
      createElementNS: (_ns, tag) => node(tag),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  return { node };
}

function findByClass(root, className) {
  const results = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if ((n.className ?? '').split(/\s+/).includes(className)) results.push(n);
    for (const child of n.children ?? []) walk(child);
  };
  walk(root);
  return results;
}

test('personal callout distinguishes kills, assists, unrelated knockouts and own death', () => {
  const tracker = createKillCalloutTracker();
  const ko = (tick, attacker, victim, assists = []) => ({ tick, attacker, victim, assists });

  // Enemy kills ally, boss kills enemy, local dies -> none should trigger for slot 0.
  let res = tracker.update(
    {
      tick: 30,
      tickRate: 30,
      knockouts: [ko(20, 2, 1), ko(25, null, 3), ko(30, 3, 0)],
    },
    0,
  );
  assert.equal(res.active, null);
  assert.equal(res.triggered, null);
  assert.equal(res.pulseKill, false);
  assert.equal(res.pulseAssist, false);

  // Local slot 0 assists ally slot 1 on enemy slot 2.
  res = tracker.update({ tick: 60, tickRate: 30, knockouts: [ko(60, 1, 2, [0])] }, 0);
  assert.equal(res.triggered?.kind, 'assist');
  assert.equal(res.triggered?.streak, 0);
  assert.equal(res.triggered?.victim, 2);
  assert.equal(res.pulseKill, false);
  assert.equal(res.pulseAssist, true);

  // Local slot 0 scores a kill on enemy slot 3.
  res = tracker.update({ tick: 75, tickRate: 30, knockouts: [ko(75, 0, 3, [1])] }, 0);
  assert.equal(res.triggered?.kind, 'kill');
  assert.equal(res.triggered?.streak, 1);
  assert.equal(res.triggered?.victim, 3);
  assert.equal(res.pulseKill, true);
  assert.equal(res.pulseAssist, false);

  assert.equal(isPersonalKnockout(ko(75, 0, 3, [1]), 0), true);
  assert.equal(isPersonalKnockout(ko(75, 0, 3, [1]), 1), true);
  assert.equal(isPersonalKnockout(ko(75, 0, 3, [1]), 2), false);
  assert.equal(isPersonalKnockout(ko(75, 0, 3, [1]), 3), false);
  assert.equal(isPersonalKnockout(ko(75, null, 3, []), 0), false);
});

test('consecutive kills within 10 s build a multi-kill streak and reset after the window', () => {
  const tracker = createKillCalloutTracker();
  const hz = 30;
  const windowTicks = KILL_STREAK_WINDOW_SECONDS * hz;
  const durationTicks = Math.round(KILL_CALLOUT_SECONDS * hz);
  const fadeTicks = Math.round(KILL_CALLOUT_FADE_SECONDS * hz);

  const step = (tick, knockouts) => tracker.update({ tick, tickRate: hz, knockouts }, 0);

  // Kill 1 at tick 100
  let r = step(100, [{ tick: 100, attacker: 0, victim: 2, assists: [] }]);
  assert.equal(r.triggered?.streak, 1);
  assert.equal(r.active?.leaving, false);

  // Enters fade tail before expiry, then hides at durationTicks
  r = step(100 + durationTicks - fadeTicks, [{ tick: 100, attacker: 0, victim: 2, assists: [] }]);
  assert.equal(r.triggered, null);
  assert.equal(r.active?.leaving, true);

  r = step(100 + durationTicks, [{ tick: 100, attacker: 0, victim: 2, assists: [] }]);
  assert.equal(r.active, null);

  // Kill 2 at tick 250 (+5s -> Double Kill)
  r = step(250, [{ tick: 250, attacker: 0, victim: 3, assists: [] }]);
  assert.equal(r.triggered?.streak, 2);

  // Kill 3 at tick 550 (+10s exact boundary, e.g. across respawn -> Triple Kill)
  r = step(550, [{ tick: 550, attacker: 0, victim: 2, assists: [] }]);
  assert.equal(r.triggered?.streak, 3);

  // Kill 4 at tick 700 (+5s -> Quadra Kill)
  r = step(700, [{ tick: 700, attacker: 0, victim: 3, assists: [] }]);
  assert.equal(r.triggered?.streak, 4);

  // Kill 5 at tick 800 (+3.3s -> 5x Kill)
  r = step(800, [{ tick: 800, attacker: 0, victim: 2, assists: [] }]);
  assert.equal(r.triggered?.streak, 5);

  // Kill 6 after windowTicks + 1 -> resets to 1
  const afterWindow = 800 + windowTicks + 1;
  r = step(afterWindow, [{ tick: afterWindow, attacker: 0, victim: 3, assists: [] }]);
  assert.equal(r.triggered?.streak, 1);
});

test('re-rendering the same tick never repeats a callout, and same-tick kill overrides assist', () => {
  const tracker = createKillCalloutTracker();
  const events = [
    { tick: 40, attacker: 0, victim: 2, assists: [] },
    { tick: 40, attacker: 1, victim: 3, assists: [0] },
  ];
  const first = tracker.update({ tick: 40, tickRate: 30, knockouts: events }, 0);
  assert.equal(first.triggered?.kind, 'kill');
  assert.equal(first.triggered?.victim, 2);
  assert.equal(first.pulseKill, true);
  assert.equal(first.pulseAssist, true);

  // Re-render at the exact same tick with cloned event objects
  const cloned = events.map((e) => ({ ...e, assists: [...e.assists] }));
  const second = tracker.update({ tick: 40, tickRate: 30, knockouts: cloned }, 0);
  assert.equal(second.triggered, null);
  assert.equal(second.pulseKill, false);
  assert.equal(second.pulseAssist, false);
  assert.equal(second.active?.id, first.active?.id);
});

test('replay backward seek and viewpoint switch skip stale callouts without blocking later kills', () => {
  const tracker = createKillCalloutTracker();
  const killA = { tick: 100, attacker: 0, victim: 2, assists: [] };
  const killB = { tick: 160, attacker: 2, victim: 0, assists: [] };

  // Play forward through tick 100 -> triggers kill for slot 0
  let r = tracker.update({ tick: 100, tickRate: 30, knockouts: [killA] }, 0);
  assert.equal(r.triggered?.kind, 'kill');
  assert.equal(r.triggered?.streak, 1);

  // Seek backwards to tick 110 after reaching tick 140 -> killA is still in knockouts, must NOT fire
  tracker.update({ tick: 140, tickRate: 30, knockouts: [killA] }, 0);
  r = tracker.update({ tick: 110, tickRate: 30, knockouts: [killA] }, 0);
  assert.equal(r.active, null);
  assert.equal(r.triggered, null);
  assert.equal(r.pulseKill, false);

  // Continue forward past tick 115 -> killA still does not re-trigger
  r = tracker.update({ tick: 115, tickRate: 30, knockouts: [killA] }, 0);
  assert.equal(r.active, null);
  assert.equal(r.triggered, null);

  // Seek backwards BEFORE killA (tick 50, empty knockouts) and play forward to tick 100 -> fires fresh
  r = tracker.update({ tick: 50, tickRate: 30, knockouts: [] }, 0);
  assert.equal(r.active, null);
  r = tracker.update({ tick: 100, tickRate: 30, knockouts: [killA] }, 0);
  assert.equal(r.triggered?.kind, 'kill');
  assert.equal(r.triggered?.streak, 1);

  // Switch replay viewpoint to slot 2 at tick 120 -> clears slot 0's active banner
  r = tracker.update({ tick: 120, tickRate: 30, knockouts: [killA] }, 2);
  assert.equal(r.active, null);
  assert.equal(r.triggered, null);

  // Slot 2 scores a kill at tick 160 -> shows callout for viewed slot 2
  r = tracker.update({ tick: 160, tickRate: 30, knockouts: [killA, killB] }, 2);
  assert.equal(r.triggered?.kind, 'kill');
  assert.equal(r.triggered?.victim, 0);

  // Explicit skipPast (e.g. forward seek) ignores already-recorded knockouts
  const killC = { tick: 500, attacker: 2, victim: 1, assists: [] };
  tracker.skipPast({ tick: 510, tickRate: 30, knockouts: [killC] }, 2);
  r = tracker.update({ tick: 510, tickRate: 30, knockouts: [killC] }, 2);
  assert.equal(r.active, null);
  assert.equal(r.triggered, null);
});

test('kill callout UI renders localized banners and announces without double-announcing with kill feed', (t) => {
  const original = getLocale();
  t.after(() => setLocale(original));
  const { node } = mockDom(t);

  setLocale('ko');
  assert.equal(killCalloutTitle('kill', 1), '처치!');
  assert.equal(killCalloutTitle('kill', 2), '더블 킬!');
  assert.equal(killCalloutTitle('kill', 3), '트리플 킬!');
  assert.equal(killCalloutTitle('kill', 4), '쿼드라 킬!');
  assert.equal(killCalloutTitle('kill', 5), '5연속 처치!');
  assert.equal(killCalloutTitle('assist', 0), '어시스트');
  assert.equal(killCalloutAnnouncement('kill', 2, '카이켄'), '더블 킬! 카이켄');
  assert.equal(killCalloutAnnouncement('assist', 0, '카이켄'), '어시스트 · 카이켄');

  setLocale('en');
  assert.equal(killCalloutTitle('kill', 1), 'Kill!');
  assert.equal(killCalloutTitle('kill', 2), 'Double Kill!');
  assert.equal(killCalloutTitle('kill', 3), 'Triple Kill!');
  assert.equal(killCalloutTitle('kill', 4), 'Quadra Kill!');
  assert.equal(killCalloutTitle('kill', 5), '5x Kill!');
  assert.equal(killCalloutTitle('assist', 0), 'Assist');

  setLocale('ko');
  const root = node('section');
  const callout = createKillCallout(root, {
    renderPortrait(parent, hero) {
      const img = node('img');
      img.dataset.hero = hero;
      parent.append(img);
    },
  });

  callout.show({
    id: 1,
    kind: 'kill',
    streak: 2,
    victim: 'kaiken',
    victimName: '카이켄',
    leaving: false,
    announce: true,
  });
  const host = callout.element;
  assert.equal(host.hidden, false);
  assert.equal(host.dataset.kind, 'kill');
  assert.equal(host.dataset.streak, '2');
  const [live] = findByClass(root, 'kill-callout-announcement');
  assert.equal(live.attributes.role, 'status');
  assert.equal(live.textContent, '더블 킬! 카이켄');

  // Same id with leaving=true updates attribute without recreating card or re-announcing
  const card = host.children[0];
  callout.show({
    id: 1,
    kind: 'kill',
    streak: 2,
    victim: 'kaiken',
    victimName: '카이켄',
    leaving: true,
    announce: false,
  });
  assert.equal(host.children[0], card);
  assert.equal(card.hasAttribute('data-leaving'), true);

  // Assist renders without streak attribute
  callout.show({
    id: 2,
    kind: 'assist',
    streak: 0,
    victim: 'alice',
    victimName: '앨리스',
    leaving: false,
    announce: true,
  });
  assert.equal(host.dataset.kind, 'assist');
  assert.equal(host.dataset.streak, undefined);
  assert.equal(live.textContent, '어시스트 · 앨리스');

  // Clearing hides banner and clears status text so the next identical kill re-announces
  callout.show(null);
  assert.equal(host.hidden, true);
  assert.equal(live.textContent, '');

  // Raid battle activity suppresses kill-feed announcement for personal kills & assists
  const activityRoot = node('section');
  const updateActivity = createRaidBattleActivity(activityRoot);
  const combatants = [
    { slot: 0, team: 0, hero: 'hammer', respawn: 0 },
    { slot: 1, team: 0, hero: 'longshot', respawn: 0 },
    { slot: 2, team: 1, hero: 'kaiken', respawn: 300 },
    { slot: 3, team: 1, hero: 'alice', respawn: 0 },
  ];
  const personalKill = { tick: 100, attacker: 0, victim: 2, assists: [1] };
  updateActivity({ tick: 100, knockouts: [personalKill], combatants }, combatants[0]);
  const [feedLive] = findByClass(activityRoot, 'kill-feed-announcement');
  assert.equal(feedLive.textContent, '');

  // Ally's unassisted kill IS announced by the kill feed
  const allyKill = { tick: 120, attacker: 1, victim: 3, assists: [] };
  combatants[3].respawn = 300;
  updateActivity({ tick: 120, knockouts: [personalKill, allyKill], combatants }, combatants[0]);
  assert.equal(feedLive.textContent, '롱샷, 앨리스 처치');
});

test('raid scoreboard pulses local K or A stat on personal kill/assist and clears on skip', (t) => {
  const original = getLocale();
  t.after(() => setLocale(original));
  setLocale('ko');
  const { node } = mockDom(t);
  const root = node('section');
  const scoreboard = createRaidScoreboard(root);

  const makeView = (tick, knockouts, k = 0, a = 0) => ({
    tick,
    knockouts,
    calls: [null, null],
    hazard: null,
    result: null,
    damage: [0, 0],
    combatants: [
      { slot: 0, team: 0, hero: 'hammer', respawn: 0, kills: k, deaths: 0, assists: a },
      { slot: 1, team: 0, hero: 'longshot', respawn: 0, kills: 0, deaths: 0, assists: 0 },
      { slot: 2, team: 1, hero: 'kaiken', respawn: 300, kills: 0, deaths: 1, assists: 0 },
      { slot: 3, team: 1, hero: 'alice', respawn: 0, kills: 0, deaths: 0, assists: 0 },
    ],
  });

  const killEvent = { tick: 90, attacker: 0, victim: 2, assists: [] };
  const view1 = makeView(90, [killEvent], 1, 0);
  scoreboard.update(view1, view1.combatants[0]);

  const [personal] = findByClass(root, 'raid-personal-score');
  const [killChip, , assistChip] = personal.children;
  assert.equal(killChip.dataset.pulse, 'kill');
  assert.equal(assistChip.dataset.pulse, undefined);

  const [calloutLive] = findByClass(root, 'kill-callout-announcement');
  const [feedLive] = findByClass(root, 'kill-feed-announcement');
  assert.equal(calloutLive.textContent, '처치! 카이켄');
  assert.equal(feedLive.textContent, '');

  // Assist pulses A chip
  const assistEvent = { tick: 110, attacker: 1, victim: 3, assists: [0] };
  const view2 = makeView(110, [killEvent, assistEvent], 1, 1);
  scoreboard.update(view2, view2.combatants[0]);
  assert.equal(assistChip.dataset.pulse, 'assist');
  assert.equal(calloutLive.textContent, '어시스트 · 앨리스');

  // Skip clears both active callout and pulses cleanly
  scoreboard.skipCallouts(view2, 0);
  assert.equal(killChip.dataset.pulse, undefined);
  assert.equal(assistChip.dataset.pulse, undefined);
  assert.equal(calloutLive.textContent, '');
  scoreboard.resetCallouts();
});
