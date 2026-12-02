export function formatSkillCooldown(ticks: number, tickRate: number): string {
  if (ticks <= 0) return '';
  if (ticks >= tickRate) return String(Math.ceil(ticks / tickRate));
  return String(Math.ceil((ticks * 10) / tickRate) / 10);
}
