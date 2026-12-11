import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import { activeTeamCall } from '#game/raid/raid-view.ts';
import type { RaidPresentationFrame } from './raid-presentation.ts';

/**
 * The raid course as primitives, for a driver that has no part of its own: the team ping.
 */

/** A mark over the target the local team has called. */
export function raidPingDraws({
  view,
  player,
  wagon,
}: Pick<RaidPresentationFrame, 'view' | 'player' | 'wagon'>): Draw[] {
  const call = activeTeamCall(view, player.team);
  if (!call || !('target' in call)) return [];
  const runner = call.target === 'wagon' ? undefined : view.combatants[call.target];
  const target = call.target === 'wagon' ? wagon : runner;
  if (!target) return [];
  return [
    {
      kind: 'shape',
      shape: 'box',
      center: { x: target.x, y: runner ? 3 : 4.3, z: target.z },
      size: { x: 0.18, y: 0.6, z: 0.18 },
      yaw: 0,
      surface: 'flat',
      ink: { color: '#faff72', opacity: 1 },
    },
  ];
}
