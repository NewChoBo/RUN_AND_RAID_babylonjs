import type { BarDraw } from '@run-and-raid/engine-core/contract/frame.ts';

/** One flat piece of a health bar: `[left, top, right, bottom]` as fractions of the bar. */
export interface MeterPart {
  readonly rect: readonly [number, number, number, number];
  readonly color: string;
  readonly opacity: number;
}

/**
 * The pieces of a health bar from back to front, matching the canvas meter of the other
 * drivers: frame, track, health, barrier, the health just lost, division marks and accent edges.
 */
export function meterParts(
  bar: Pick<BarDraw, 'hp' | 'barrier' | 'max' | 'ally' | 'segment' | 'trail' | 'accents'>,
) {
  // The canvas meter is 256 by 32 pixels with a 2 pixel pad.
  const padX = 2 / 256;
  const padY = 2 / 32;
  const inner = 1 - 2 * padX;
  const health = Math.max(0, Math.min(1, bar.hp / bar.max));
  const parts: MeterPart[] = [
    { rect: [0, 0, 1, 1], color: '#191c22', opacity: 1 },
    { rect: [padX, padY, 1 - padX, 1 - padY], color: '#363e46', opacity: 1 },
  ];
  if (health > 0)
    parts.push({
      rect: [padX, padY, padX + inner * health, 1 - padY],
      color: bar.ally ? '#8fd34d' : '#ed644d',
      opacity: 1,
    });
  if (bar.barrier > 0) {
    const filled = Math.min(1, (bar.hp + bar.barrier) / bar.max);
    parts.push({
      rect: [
        padX + inner * health,
        padY,
        padX + inner * Math.max(filled, health + 1 / 256),
        1 - padY,
      ],
      color: '#77ecf3',
      opacity: 1,
    });
  }
  if (bar.trail !== undefined && bar.trail > bar.hp) {
    const from = Math.min(1, (bar.hp + bar.barrier) / bar.max);
    const to = Math.min(1, (bar.trail + bar.barrier) / bar.max);
    if (to > from)
      parts.push({
        rect: [padX + inner * from, padY, padX + inner * to, 1 - padY],
        color: '#f4f7f8',
        opacity: 1,
      });
  }
  if (bar.segment)
    for (let hp = bar.segment; hp < bar.max; hp += bar.segment) {
      const x = padX + (inner * hp) / bar.max;
      parts.push({ rect: [x, padY, x + 2 / 256, 1 - padY], color: '#12171b', opacity: 0.78 });
    }
  for (const [row, color] of (bar.accents?.bottom ?? []).entries())
    parts.push({ rect: [0, 1 - (row + 1) * padY, 1, 1 - row * padY], color, opacity: 1 });
  if (bar.accents?.top) parts.push({ rect: [0, 0, 1, padY], color: bar.accents.top, opacity: 1 });
  return parts;
}
