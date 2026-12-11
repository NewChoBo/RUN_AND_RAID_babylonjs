import type { CrowdControlState } from '../combat/crowd-control.ts';
import type { StatEffectState } from '../combat/stat-effects.ts';
import type { SkillId } from '../combat/skills/skill-rule.ts';

export interface PawnPosition {
  x: number;
  z: number;
}

export interface PawnState extends PawnPosition, CrowdControlState, StatEffectState {
  /**
   * Height of the ground the pawn stands on, or took off from while in the air. Its jump and
   * fall heights are above this. Zero on flat ground (docs/architecture/COMBAT.md#지형).
   */
  floor: number;
  /** The last place the pawn stood safely on ground with hazards, where a fall puts it back. */
  footing?: PawnPosition;
  hp: number;
  respawn: number;
  respawnInvulnerableUntil: number;
  /**
   * Until this tick no skill, attack or hazard takes the pawn as its target: an Abyss phase, a
   * Swift finishing blink. Unlike respawn protection, nothing aims at it at all.
   */
  untargetableUntil: number;
  shield: number;
  barrier: {
    amount: number;
    readonly capacity?: number;
    readonly source?: SkillId;
    until: number;
  } | null;
  hasteTicks: number;
  /** How much faster the pawn moves while `hasteTicks` runs, in percent. */
  hastePercent: number;
  controlGuardUntil: number;
  /**
   * Whether the pawn's own rules shrug off crowd control this tick: a spin, a guarded dash, a
   * held orb. Kept for screens, which cannot ask the rules; judgement asks them directly.
   */
  resistingControl: boolean;
}
