import { combatNumberAge, combatNumberStyle } from '#presentation/combat/hud/health-display.ts';
import { uiIcon } from './icons.ts';

/** One change of health to show, as the presentation layer styles it. */
type HealthChange = Parameters<typeof combatNumberStyle>[0];

/** Each label lives for one simulation second, including when several ticks are replayed per frame. */
export function createCombatNumbers(parent: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'combat-numbers';
  layer.setAttribute('aria-hidden', 'true');
  parent.append(layer);
  const labels = new Map<HealthChange, HTMLSpanElement>();
  let viewpoint: number | undefined;
  return function draw(
    changes: readonly HealthChange[],
    tick: number,
    slot: number,
    tickRate: number,
    project: (change: HealthChange) => { x: number; y: number } | null,
  ) {
    if (viewpoint !== slot) {
      viewpoint = slot;
      layer.replaceChildren();
      labels.clear();
    }
    for (const [change, label] of labels) {
      if (changes.includes(change) && combatNumberAge(change, tick, tickRate) < 1) continue;
      label.remove();
      labels.delete(change);
    }
    if (!changes.length) return;
    const stacks = new Map<HealthChange['target'], number>();
    for (let i = changes.length - 1; i >= 0; i--) {
      const change = changes[i]!;
      if (!change.amount) continue;
      const age = combatNumberAge(change, tick, tickRate);
      if (age < 0 || age >= 1) continue;
      if (change.from !== slot && change.target !== slot) continue;
      const anchor = project(change);
      let label = labels.get(change);
      if (!anchor) {
        if (label) label.hidden = true;
        continue;
      }
      if (!label) {
        label = document.createElement('span');
        const style = combatNumberStyle(change, slot);
        const { kind } = style;
        label.className = kind;
        if (kind === 'heal') {
          label.textContent = '+' + change.amount;
        } else {
          const { damage } = style;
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
