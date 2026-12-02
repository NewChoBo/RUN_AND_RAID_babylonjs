import type { CombatAction } from '#game/combat/combat-state.ts';

type Take = { cue: CombatAction; clip: string; start: number; end: number };

/** Sample actions at their combat ticks. Skills take priority over overlapping basic attacks. */
export class CombatActionPlayback {
  private lastId = 0;
  private lastTick = -1;
  private current?: Take;

  private advance(tick: number) {
    if (
      this.current &&
      tick >= Math.min(this.current.end, this.current.cue.cancelledAt ?? Infinity)
    )
      this.current = undefined;
  }

  update(
    actions: readonly CombatAction[],
    slot: number,
    now: number,
    tickRate: number,
    resolve: (cue: CombatAction) => { clip: string; duration: number; start: number },
  ) {
    if (now < this.lastTick) {
      this.lastId = 0;
      this.current = undefined;
    }
    this.lastTick = now;
    for (const cue of actions) {
      if (cue.slot !== slot || cue.id <= this.lastId || cue.tick > now) continue;
      this.lastId = cue.id;
      this.advance(cue.tick);
      if (cue.skill === 'basic' && this.current && this.current.cue.skill !== 'basic') continue;
      const { clip, duration, start } = resolve(cue);
      const ticks = (duration * tickRate) / (cue.basicSpeed ?? 1);
      this.current = { cue, clip, start, end: start + ticks };
    }
    this.advance(now);
    return this.current;
  }
}
