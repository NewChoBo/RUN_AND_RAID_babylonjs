import { heroSkillAimKind } from '../../heroes/hero-catalog.ts';
import type { RaidMatch } from '../raid-match.ts';
import type { RaidCastInput, RaidCommand } from './raid-command.ts';

function cast(match: RaidMatch, slot: number, aim: RaidCastInput) {
  const { skill } = aim;
  if ('repeat' in aim) return match.repeatCast(slot, skill);
  const caster = match.combatants[slot];
  if (!caster) return false;
  const kind = heroSkillAimKind(caster.hero, skill);
  if ('dx' in aim)
    return kind === 'direction' && match.cast(slot, skill, { dx: aim.dx, dz: aim.dz });
  if ('target' in aim) return kind === 'target' && match.cast(slot, skill, aim.target);
  if ('ally' in aim) return kind === 'ward' && match.cast(slot, skill, aim.ally);
  if ('x' in aim)
    return (kind === 'field' || kind === 'leap') && match.cast(slot, skill, { x: aim.x, z: aim.z });
  return kind === 'pulse' && match.cast(slot, skill);
}

export function applyRaidCommand(match: RaidMatch, slot: number, command: RaidCommand): boolean {
  const { action, payload } = command;
  switch (action) {
    case 'move':
      return match.applyMovement(slot, payload);
    case 'jump':
      return match.jump(slot, payload ?? undefined);
    case 'call':
      return match.callTarget(slot, payload);
    case 'cast':
      return cast(match, slot, payload);
  }
}
