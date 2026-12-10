import { element } from './elements.ts';
import { uiIcon } from './icons.ts';
import { uiText } from './text.ts';

export interface KillCalloutDisplay<Portrait> {
  readonly id: number;
  readonly kind: KillCalloutKind;
  readonly streak: number;
  readonly victim: Portrait;
  readonly victimName: string;
  readonly leaving?: boolean;
  readonly announce?: boolean;
}

type KillCalloutKind = 'kill' | 'assist';

export const killCalloutTitle = (kind: KillCalloutKind, streak: number) =>
  uiText().killTitle(kind, streak);

export const killCalloutAnnouncement = (
  kind: KillCalloutKind,
  streak: number,
  victimName: string,
) => uiText().killAnnouncement(kind, killCalloutTitle(kind, streak), victimName);

/**
 * Shared centre-top personal kill/assist callout banner. Mode CSS positions the host when a HUD
 * has a dedicated announcement slot; otherwise it centres itself near the top of `root`.
 */
export function createKillCallout<Portrait>(
  root: HTMLElement,
  options: {
    renderPortrait: (parent: HTMLElement, portrait: Portrait) => void;
    announcementRoot?: HTMLElement;
  },
) {
  const { renderPortrait, announcementRoot = root } = options;
  const host = element('div', root);
  host.className = 'kill-callout';
  host.hidden = true;
  host.setAttribute('aria-hidden', 'true');
  const announcements = element('span', announcementRoot);
  announcements.className = 'kill-callout-announcement';
  announcements.setAttribute('role', 'status');

  let shownId: number | undefined;
  let card: HTMLElement | undefined;

  function clear() {
    shownId = undefined;
    card = undefined;
    host.hidden = true;
    host.replaceChildren();
    delete host.dataset.kind;
    delete host.dataset.streak;
    if (announcements.textContent) announcements.textContent = '';
  }

  function show(entry: KillCalloutDisplay<Portrait> | null) {
    if (!entry) {
      if (shownId !== undefined || announcements.textContent) clear();
      return;
    }
    if (entry.id !== shownId) {
      shownId = entry.id;
      host.replaceChildren();
      host.dataset.kind = entry.kind;
      if (entry.kind === 'kill' && entry.streak >= 2)
        host.dataset.streak = String(Math.min(entry.streak, 4));
      else delete host.dataset.streak;

      card = element('div', host);
      card.className = 'kill-callout-card';
      const portraitSlot = element('span', card);
      portraitSlot.className = 'kill-callout-portrait';
      renderPortrait(portraitSlot, entry.victim);
      const body = element('span', card);
      body.className = 'kill-callout-body';
      const titleRow = element('strong', body);
      titleRow.className = 'kill-callout-title';
      titleRow.append(uiIcon(entry.kind === 'kill' ? 'kill' : 'assist'));
      element('span', titleRow, killCalloutTitle(entry.kind, entry.streak));
      if (entry.victimName) {
        const victim = element('small', body, entry.victimName);
        victim.className = 'kill-callout-victim';
      }
      host.hidden = false;

      if (entry.announce) {
        announcements.textContent = killCalloutAnnouncement(
          entry.kind,
          entry.streak,
          entry.victimName,
        );
      }
    }
    card?.toggleAttribute('data-leaving', Boolean(entry.leaving));
  }

  return { show, clear, element: host };
}
