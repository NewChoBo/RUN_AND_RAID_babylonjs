import { HEROES } from '../game/raid/heroes/hero-catalog.ts';
import { raidRespawnProtected, type RaidRunner } from '../game/raid/raid-view.ts';

// Original footage shows divisions. The unit here uses restoration HP.
export const HP_PER_SEGMENT = 25;
export function healthMeter(runner: RaidRunner, tick: number) {
  const alive = !runner.respawn && runner.hp > 0;
  const shield =
    alive && runner.barrier && runner.barrier.until > tick && runner.barrier.amount > 0
      ? runner.barrier
      : null;
  const hp = alive ? runner.hp : 0;
  const barrier = shield?.amount ?? 0;
  return {
    hp,
    barrier,
    total: hp + barrier,
    max: HEROES[runner.hero].hp + (shield?.capacity ?? barrier),
    invulnerable: alive && raidRespawnProtected(runner, tick),
    reducedDamage: alive && runner.shield > 0,
    guarding: alive && (runner.heroView.guardUntil ?? 0) > tick,
  };
}
type Vitals = ReturnType<typeof healthMeter>;
interface MeterContext {
  fillStyle: unknown;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}
// The current shield grant sets the scale until it breaks, expires or is replaced.
export function healthMeterPainter(ctx: MeterContext, width: number, height: number) {
  let previous: Vitals | undefined;
  let wasAlly: boolean | undefined;
  return (v: Vitals, ally: boolean) => {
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
