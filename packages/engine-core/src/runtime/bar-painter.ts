import type { BarDraw } from '../contract/frame.ts';

/** What the painter reads from a bar; the anchor and size belong to the engine object. */
export type BarLook = Pick<
  BarDraw,
  'hp' | 'barrier' | 'max' | 'ally' | 'segment' | 'trail' | 'accents'
>;

interface MeterContext {
  fillStyle: unknown;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

function sameAccents(a: BarLook['accents'], b: BarLook['accents']) {
  if (a?.top !== b?.top) return false;
  const left = a?.bottom ?? [];
  const right = b?.bottom ?? [];
  return left.length === right.length && left.every((color, index) => color === right[index]);
}

/**
 * Paint a bar onto a 2D canvas, for drivers that show it as a textured quad. Returns false when
 * the bar looks the same as the last one painted.
 */
export function barPainter(ctx: MeterContext, width: number, height: number) {
  let previous: BarLook | undefined;
  return (bar: BarLook) => {
    if (
      previous &&
      previous.ally === bar.ally &&
      previous.hp === bar.hp &&
      previous.max === bar.max &&
      previous.barrier === bar.barrier &&
      previous.segment === bar.segment &&
      previous.trail === bar.trail &&
      sameAccents(previous.accents, bar.accents)
    )
      return false;
    previous = bar;
    ctx.clearRect(0, 0, width, height);
    const pad = 2;
    const inner = width - 2 * pad;
    const fillHeight = height - 2 * pad;
    const hpWidth = Math.round((inner * bar.hp) / bar.max);
    ctx.fillStyle = '#191c22';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#363e46';
    ctx.fillRect(pad, pad, inner, fillHeight);
    ctx.fillStyle = bar.ally ? '#8fd34d' : '#ed644d';
    ctx.fillRect(pad, pad, hpWidth, fillHeight);
    if (bar.barrier > 0) {
      const filledWidth = Math.round((inner * (bar.hp + bar.barrier)) / bar.max);
      ctx.fillStyle = '#77ecf3';
      ctx.fillRect(pad + hpWidth, pad, Math.max(1, filledWidth - hpWidth), fillHeight);
    }
    // What was just lost stays white past the health and the barrier while it drains.
    if (bar.trail !== undefined && bar.trail > bar.hp) {
      const from = Math.round((inner * Math.min(bar.max, bar.hp + bar.barrier)) / bar.max);
      const to = Math.round((inner * Math.min(bar.max, bar.trail + bar.barrier)) / bar.max);
      if (to > from) {
        ctx.fillStyle = '#f4f7f8';
        ctx.fillRect(pad + from, pad, to - from, fillHeight);
      }
    }
    if (bar.segment) {
      ctx.fillStyle = 'rgba(18,23,27,0.78)';
      for (let hp = bar.segment; hp < bar.max; hp += bar.segment)
        ctx.fillRect(pad + Math.round((inner * hp) / bar.max), pad, 2, fillHeight);
    }
    for (const [row, color] of (bar.accents?.bottom ?? []).entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(0, height - (row + 1) * pad, width, pad);
    }
    if (bar.accents?.top) {
      ctx.fillStyle = bar.accents.top;
      ctx.fillRect(0, 0, width, pad);
    }
    return true;
  };
}
