import { HP_PER_SEGMENT, type CombatVitals } from '../presentation/combat/health-display.ts';

interface MeterContext {
  fillStyle: unknown;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}
// The current shield grant sets the scale until it breaks, expires or is replaced.
export function healthMeterPainter(ctx: MeterContext, width: number, height: number) {
  let previous: CombatVitals | undefined;
  let wasAlly: boolean | undefined;
  return (v: CombatVitals, ally: boolean) => {
    if (
      previous &&
      wasAlly === ally &&
      previous.hp === v.hp &&
      previous.max === v.max &&
      previous.barrier === v.barrier &&
      previous.invulnerable === v.invulnerable &&
      previous.reducedDamage === v.reducedDamage &&
      previous.guarding === v.guarding
    )
      return false;
    previous = v;
    wasAlly = ally;
    ctx.clearRect(0, 0, width, height);
    const pad = 2;
    const inner = width - 2 * pad;
    const fillHeight = height - 2 * pad;
    const hpWidth = Math.round((inner * v.hp) / v.max);
    ctx.fillStyle = '#191c22';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#363e46';
    ctx.fillRect(pad, pad, inner, fillHeight);
    ctx.fillStyle = ally ? '#8fd34d' : '#ed644d';
    ctx.fillRect(pad, pad, hpWidth, fillHeight);
    if (v.barrier > 0) {
      const filledWidth = Math.round((inner * v.total) / v.max);
      ctx.fillStyle = '#77ecf3';
      ctx.fillRect(pad + hpWidth, pad, Math.max(1, filledWidth - hpWidth), fillHeight);
    }
    ctx.fillStyle = 'rgba(18,23,27,0.78)';
    for (let hp = HP_PER_SEGMENT; hp < v.max; hp += HP_PER_SEGMENT)
      ctx.fillRect(pad + Math.round((inner * hp) / v.max), pad, 2, fillHeight);
    if (v.reducedDamage) {
      ctx.fillStyle = '#f9cb73';
      ctx.fillRect(0, height - pad, width, pad);
    }
    if (v.guarding) {
      ctx.fillStyle = '#d3aeff';
      ctx.fillRect(0, v.reducedDamage ? height - 2 * pad : height - pad, width, pad);
    }
    if (v.invulnerable) {
      ctx.fillStyle = '#fff1b9';
      ctx.fillRect(0, 0, width, pad);
    }
    return true;
  };
}
