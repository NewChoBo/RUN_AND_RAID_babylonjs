import type { RaidHealthChange } from '../../../game/raid/raid-view.ts';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import { uiIcon } from '../../../ui/icons.ts';

function numberDamageType({ visual, school }: RaidHealthChange) {
  switch (visual) {
    case 'fire':
    case 'ice':
    case 'poison':
    case 'lightning':
      return visual;
    default:
      return school ?? (visual === 'magic' ? 'magic' : 'physical');
  }
}

/** Each label lives for one simulation second, including when several ticks are replayed per frame. */
export function createRaidCombatNumbers(parent: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'raid-combat-numbers';
  layer.setAttribute('aria-hidden', 'true');
  parent.append(layer);
  const labels = new Map<RaidHealthChange, HTMLSpanElement>();
  let viewpoint: number | undefined;
  return function draw(
    changes: readonly RaidHealthChange[],
    tick: number,
    slot: number,
    project: (change: RaidHealthChange) => { x: number; y: number } | null,
  ) {
    if (viewpoint !== slot) {
      viewpoint = slot;
      layer.replaceChildren();
      labels.clear();
    }
    for (const [change, label] of labels) {
      if (changes.includes(change)) continue;
      label.remove();
      labels.delete(change);
    }
    if (!changes.length) return;
    const stacks = new Map<RaidHealthChange['target'], number>();
    for (let i = changes.length - 1; i >= 0; i--) {
      const change = changes[i]!;
      if (!change.amount) continue;
      const displayTick = change.displayTick ?? change.tick;
      if (tick < displayTick) continue;
      if (change.from !== slot && change.target !== slot) continue;
      const anchor = project(change);
      let label = labels.get(change);
      if (!anchor) {
        if (label) label.hidden = true;
        continue;
      }
      if (!label) {
        label = document.createElement('span');
        const kind = change.amount > 0 ? 'heal' : change.target === slot ? 'taken' : 'dealt';
        label.className = kind;
        if (kind === 'heal') {
          label.textContent = '+' + change.amount;
        } else {
          const damage = numberDamageType(change);
          label.dataset.damage = damage;
          label.append(uiIcon(damage === 'physical' ? 'kill' : `damage-${damage}`));
          if (kind === 'taken') {
            const minus = document.createElement('b');
            minus.textContent = '−';
            label.append(minus);
          }
          label.append(String(-change.amount));
        }
        layer.append(label);
        labels.set(change, label);
      }
      label.hidden = false;
      const age = Math.min(1, Math.max(0, (tick - displayTick) / RAID_HZ));
      const row = stacks.get(change.target) ?? 0;
      stacks.set(change.target, row + 1);
      label.style.left = anchor.x * 100 + '%';
      label.style.top = anchor.y * 100 + '%';
      label.style.setProperty('--row', -row * 1.02 + 'em');
      label.style.setProperty('--rise', -age * 1.3 + 'em');
      label.style.opacity = String(Math.min(1, (1 - age) * 4));
    }
  };
}
