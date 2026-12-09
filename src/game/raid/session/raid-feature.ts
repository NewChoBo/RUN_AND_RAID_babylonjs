import type { CommandHandler, GameFeature } from '../../session/game-feature.ts';
import { heroSkillAimKind } from '../../heroes/hero-catalog.ts';
import type { RaidMatch } from '../raid-match.ts';
import {
  readRaidCommand,
  type RaidCastInput,
  type RaidCommand,
  type RaidCommandName,
} from './raid-command.ts';

export interface RaidPlayer {
  readonly slot: number;
}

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

/** Only the session binding identifies the runner; the payload contains intent. */
export function createRaidFeature(match: RaidMatch): GameFeature<RaidPlayer, RaidCommand> {
  const handle =
    (action: RaidCommandName): CommandHandler<RaidPlayer, RaidCommand> =>
    ({ slot }, payload) => {
      const command = readRaidCommand(action, payload, match.combatants.length);
      return command && applyRaidCommand(match, slot, command)
        ? { ok: true, event: command }
        : { ok: false, error: 'raid.unavailable' };
    };
  return {
    id: 'raid',
    commands: {
      move: handle('move'),
      jump: handle('jump'),
      call: handle('call'),
      cast: handle('cast'),
    },
  };
}
