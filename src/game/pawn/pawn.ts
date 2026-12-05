import type { CrowdControlState } from '../combat/crowd-control.ts';
import type { StatEffectState } from '../combat/stat-effects.ts';
import type { SkillId } from '../combat/skill-rule.ts';

export interface PawnPosition {
  x: number;
  z: number;
}

export interface PawnState extends PawnPosition, CrowdControlState, StatEffectState {
  hp: number;
  respawn: number;
  respawnInvulnerableUntil: number;
  shield: number;
  barrier: {
    amount: number;
    readonly capacity?: number;
    readonly source?: SkillId;
    until: number;
  } | null;
  hasteTicks: number;
  controlGuardUntil: number;
  /**
   * Whether the pawn's own rules shrug off crowd control this tick: a spin, a guarded dash, a
   * held orb. Kept for screens, which cannot ask the rules; judgement asks them directly.
   */
  resistingControl: boolean;
}
