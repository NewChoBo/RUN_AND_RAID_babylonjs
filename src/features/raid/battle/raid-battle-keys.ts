import { RAID_SHORTCUTS } from '#content/raid/battle/controls.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { InputSettings } from '../../../platform/browser/device/preferences.ts';

export type BattleMoveKey = 'left' | 'right' | 'walk' | 'forward';

interface BattleKeyActions {
  readonly phase: 'playing' | 'countdown' | 'paused' | undefined;
  readonly chatOpen: boolean;
  readonly inRoom: boolean;
  readonly blocked: boolean;
  pressMove(action: BattleMoveKey, code: string): void;
  releaseMove(code: string): void;
  jump(down: boolean): void;
  escape(): void;
  chat(): void;
  ping(): void;
  cast(skill: Skill): void;
  /** A skill key was let go: an instant chain held to show its links casts now. */
  release(skill: Skill): void;
  repeat(skill: Skill): void;
}

export function bindRaidBattleKeys(
  canvas: HTMLCanvasElement,
  { forward, left, right, back, jump }: InputSettings['bindings'],
  actions: BattleKeyActions,
) {
  const moves = new Map<string, BattleMoveKey>([
    ['ArrowUp', 'forward'],
    ['ArrowDown', 'walk'],
    ['ArrowLeft', 'left'],
    ['ArrowRight', 'right'],
    [forward, 'forward'],
    [left, 'left'],
    [right, 'right'],
    [back, 'walk'],
  ]);
  moves.delete(jump);
  window.addEventListener('keydown', (event) => {
    const { phase } = actions;
    const code = event.code;
    if (!phase || (phase === 'paused' && code !== 'Escape')) return;
    if (event.ctrlKey || event.metaKey || event.altKey || actions.chatOpen) return;
    if (
      code === 'Enter' &&
      actions.inRoom &&
      (event.target === canvas || event.target === document.body)
    ) {
      event.preventDefault();
      if (!event.repeat) actions.chat();
      return;
    }
    if (code !== 'Escape' && actions.blocked) return;
    const move = moves.get(code);
    if (phase === 'countdown' && !move && code !== 'Escape') return;
    const skill = RAID_SHORTCUTS.skills.findIndex((binding) => binding === code);
    if (!move && code !== jump && code !== RAID_SHORTCUTS.ping && code !== 'Escape' && skill < 0)
      return;
    event.preventDefault();
    if (event.repeat) return;
    if (move) actions.pressMove(move, code);
    else if (code === 'Escape') actions.escape();
    else if (code === jump) actions.jump(true);
    else if (code === RAID_SHORTCUTS.ping) actions.ping();
    else if (event.getModifierState(RAID_SHORTCUTS.repeatModifier)) actions.repeat(skill as Skill);
    else actions.cast(skill as Skill);
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === jump) actions.jump(false);
    const skill = RAID_SHORTCUTS.skills.findIndex((binding) => binding === event.code);
    if (skill >= 0) actions.release(skill as Skill);
    actions.releaseMove(event.code);
  });
}
