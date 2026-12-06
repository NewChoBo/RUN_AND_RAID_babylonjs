import { barPainter } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import { healthBarLook, type CombatVitals } from '#presentation/combat/hud/health-display.ts';

/** Paint a combatant's vitals as the shared bar. Returns false when nothing changed. */
export function healthMeterPainter(
  ctx: Parameters<typeof barPainter>[0],
  width: number,
  height: number,
) {
  const paint = barPainter(ctx, width, height);
  return (vitals: CombatVitals, ally: boolean) => paint(healthBarLook(vitals, ally));
}
