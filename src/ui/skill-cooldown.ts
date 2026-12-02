export function formatSkillCooldown(ticks: number, tickRate: number): string {
  if (ticks <= 0) return '';
  if (ticks >= tickRate) return String(Math.ceil(ticks / tickRate));
  return String(Math.ceil((ticks * 10) / tickRate) / 10);
}

export function skillCooldownDegrees(ticks: number, duration: number): number {
  return Math.round(360 * Math.min(1, Math.max(0, ticks) / Math.max(1, duration)));
}
