import { element, uiButton } from './elements.ts';

/** How rare a card reads: the rarer, the longer it builds up before it turns and the brighter. */
export type DrawCardRarity = 'common' | 'rare' | 'epic';

export interface DrawCard {
  readonly rarity: DrawCardRarity;
  /** The band across the top, such as the kind of card. */
  readonly ribbon: string;
  /** An icon or a picture for the middle of the card. */
  readonly emblem: Element;
  readonly title: string;
  /** A short line under the title, such as `New` or the next level. */
  readonly note: string;
  readonly body: string;
  /** Levels already held and the most there are; the card lights the one it gives. */
  readonly level?: { readonly held: number; readonly max: number };
  /** The key that picks it, shown in a corner. */
  readonly key?: string;
}

/** When the first card turns, and how far apart the next ones turn, in milliseconds. */
const firstTurn = 260;
const turnGap = 240;
/**
 * The extra wait before a card turns while it gathers light, by how much rarer it is than the
 * plainest card of its hand: a hand of equals turns at an even pace.
 */
const rank: Readonly<Record<DrawCardRarity, number>> = { common: 0, rare: 1, epic: 2 };
const buildUpPerRank = 260;
/** How long the picked card shows before the hand reports the pick. */
const pickHold = 420;

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A hand of cards dealt face down that turn over one by one, as a draw does. A pick while cards
 * are still turning shows them all at once instead, so a hurried press never takes an unseen card.
 * The picked card lifts and the others fall back before `onPick` runs.
 */
export function createDrawCards(parent: HTMLElement, onPick: (index: number) => void) {
  const hand = element('div', parent);
  hand.className = 'draw-cards';
  let cards: HTMLButtonElement[] = [];
  let timers: number[] = [];
  let shown = 0;
  let picked = false;

  function stop() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  }
  function turn(card: HTMLButtonElement) {
    if (card.dataset.face === 'up') return;
    card.dataset.face = 'up';
    shown++;
    if (shown === cards.length) hand.dataset.state = 'ready';
  }
  function showAll() {
    stop();
    for (const card of cards) turn(card);
  }

  function pick(index: number) {
    const card = cards[index];
    if (!card || picked) return;
    if (shown < cards.length) {
      showAll();
      return;
    }
    picked = true;
    hand.dataset.state = 'picked';
    for (const [at, other] of cards.entries()) other.dataset.pick = at === index ? 'taken' : 'left';
    const done = () => onPick(index);
    if (reducedMotion()) done();
    else timers.push(window.setTimeout(done, pickHold));
  }

  return {
    element: hand,
    /** Deal `drawn` face down and turn them over in order. */
    deal(drawn: readonly DrawCard[]) {
      stop();
      picked = false;
      shown = 0;
      hand.dataset.state = 'dealing';
      cards = drawn.map((card, index) => {
        const node = uiButton('', { variant: 'card', action: () => pick(index) });
        node.dataset.rarity = card.rarity;
        node.dataset.face = 'down';
        node.style.setProperty('--draw-order', String(index));
        node.setAttribute('aria-label', `${card.title}. ${card.note}. ${card.body}`);
        const inner = element('span', node);
        inner.className = 'draw-card-inner';
        element('span', inner).className = 'draw-card-face draw-card-back';
        const front = element('span', inner);
        front.className = 'draw-card-face draw-card-front';
        element('span', front, card.ribbon).className = 'draw-card-ribbon';
        const emblem = element('span', front);
        emblem.className = 'draw-card-emblem';
        emblem.append(card.emblem);
        element('strong', front, card.title).className = 'draw-card-title';
        element('span', front, card.note).className = 'draw-card-note';
        if (card.level) {
          const pips = element('span', front);
          pips.className = 'draw-card-pips';
          for (let level = 1; level <= card.level.max; level++) {
            const pip = element('i', pips);
            pip.dataset.pip =
              level <= card.level.held ? 'held' : level === card.level.held + 1 ? 'next' : 'open';
          }
        }
        element('span', front, card.body).className = 'draw-card-body';
        if (card.key) element('kbd', front, card.key);
        return node;
      });
      hand.replaceChildren(...cards);
      if (reducedMotion()) {
        showAll();
        return;
      }
      let at = firstTurn;
      const plainest = Math.min(...drawn.map((card) => rank[card.rarity]));
      for (const [index, card] of drawn.entries()) {
        const node = cards[index]!;
        const wait = (rank[card.rarity] - plainest) * buildUpPerRank;
        if (wait) timers.push(window.setTimeout(() => (node.dataset.face = 'charging'), at));
        at += wait;
        timers.push(window.setTimeout(() => turn(node), at));
        at += turnGap;
      }
    },
    pick,
    /** Show every card now, as a press during the deal does. */
    showAll,
    /** Whether every card is face up and none is picked yet. */
    get ready() {
      return shown === cards.length && cards.length > 0 && !picked;
    },
    clear() {
      stop();
      cards = [];
      hand.replaceChildren();
    },
  };
}
