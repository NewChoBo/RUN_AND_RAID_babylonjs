import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import { RAID_ELECTRIC_GRID } from '#game/raid/arena/raid-boss.ts';
import { activeTeamCall } from '#game/raid/raid-view.ts';
import type { RaidPresentationFrame } from './raid-presentation.ts';

/**
 * The raid course as primitives, for a driver that has no part of its own: the boss's lightning
 * cells and the team ping.
 */

/** The boss's lightning: a tile on each marked cell and a bolt where one strikes. */
export function raidHazardDraws({
  view,
  reducedMotion,
}: Pick<RaidPresentationFrame, 'view' | 'reducedMotion'>): Draw[] {
  const draws: Draw[] = [];
  const { width, depth } = RAID_ELECTRIC_GRID;
  for (const cell of view.hazard?.cells ?? []) {
    const striking = cell.phase === 'impact';
    draws.push({
      kind: 'polyline',
      points: [
        { x: cell.x, y: 0.042, z: cell.z - depth / 2 },
        { x: cell.x, y: 0.042, z: cell.z + depth / 2 },
      ],
      closed: false,
      width,
      ink: {
        color: striking ? '#d9faff' : cell.green ? '#98ef48' : '#f5a12b',
        opacity: striking ? 0.85 : 0.38,
      },
    });
    if (!striking || reducedMotion) continue;
    const lean = Math.sin(cell.column + view.tick * 1.7) * 0.11;
    const reach = { x: Math.sin(lean) * 2.9, y: Math.cos(lean) * 2.9 };
    draws.push({
      kind: 'beam',
      from: { x: cell.x - reach.x, y: 2.9 - reach.y, z: cell.z },
      to: { x: cell.x + reach.x, y: 2.9 + reach.y, z: cell.z },
      width: 0.25,
      ink: { color: '#cfffef', opacity: 0.7 },
    });
  }
  return draws;
}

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
