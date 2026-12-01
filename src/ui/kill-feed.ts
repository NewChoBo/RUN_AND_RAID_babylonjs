import { element } from './elements.ts';

export interface KillFeedEntry<Portrait> {
  attacker?: Portrait;
  assist?: Portrait;
  victim: Portrait;
  tone: 'ally' | 'enemy' | 'neutral';
  label: string;
  anchor?: HTMLElement;
  announce?: boolean;
}

export function createKillFeed<Portrait>(
  root: HTMLElement,
  options: {
    label: string;
    renderPortrait: (parent: HTMLElement, portrait: Portrait | undefined) => HTMLElement;
    announcementRoot?: HTMLElement;
  },
) {
  const { label, renderPortrait, announcementRoot = root } = options;
  const list = element('ol', root);
  list.className = 'kill-feed';
  list.setAttribute('aria-label', label);
  const announcements = element('span', announcementRoot);
  announcements.className = 'kill-feed-announcement';
  announcements.setAttribute('role', 'status');
  const attached: HTMLElement[] = [];

  return (entries: readonly KillFeedEntry<Portrait>[]) => {
    for (const detail of attached) detail.remove();
    attached.length = 0;
    list.replaceChildren();
    const anchors = new Set<HTMLElement>();
    const messages: string[] = [];
    for (const [index, entry] of entries.entries()) {
      const anchor = entry.anchor;
      const existingRow = anchor && !anchors.has(anchor) ? anchor.parentElement : null;
      const row = existingRow ?? element('li', list);
      const detail = element('span', row);
      detail.className = 'kill-feed-detail';
      detail.dataset.tone = entry.tone;
      detail.toggleAttribute('data-older-kill', index > 0);
      detail.setAttribute('aria-hidden', 'true');
      if (anchor && existingRow) {
        anchor.before(detail);
        anchors.add(anchor);
        attached.push(detail);
      }
      if (entry.assist !== undefined)
        renderPortrait(detail, entry.assist).classList.add('kill-feed-assist');
      renderPortrait(detail, entry.attacker);
      element('span', detail, '→').className = 'kill-feed-arrow';
      if (!existingRow) {
        row.toggleAttribute('data-older-kill', index > 0);
        renderPortrait(row, entry.victim);
        row.setAttribute('aria-label', entry.label);
      }
      if (entry.announce) messages.push(entry.label);
    }
    if (messages.length || !entries.length) announcements.textContent = messages.join(' ');
  };
}
