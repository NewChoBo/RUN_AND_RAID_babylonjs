import type { CrowdControlState } from '../combat/crowd-control.ts';

export interface PawnPosition {
  x: number;
  z: number;
}

export interface PawnState extends PawnPosition, CrowdControlState {
  hp: number;
  respawn: number;
  respawnInvulnerableUntil: number;
  shield: number;
  barrier: { amount: number; readonly capacity?: number; until: number } | null;
  hasteTicks: number;
  controlGuardUntil: number;
}
