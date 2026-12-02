import type { CombatAction } from '#game/combat/combat-state.ts';

type Take = {
  cue: CombatAction;
  clip: string;
  start: number;
  end: number;
  contact?: { tick: number; seconds: number };
};

export function combatTakeSeconds(take: Take, tick: number, tickRate: number) {
  const speed = take.cue.basicSpeed ?? 1;
  if (!take.contact) return ((tick - take.start) / tickRate) * speed;
  const { tick: release, seconds } = take.contact;
  return tick < release
    ? seconds * ((tick - take.start) / (release - take.start))
    : seconds + ((tick - release) / tickRate) * speed;
}

/** Sample the most recent accepted action. A newly accepted attack supersedes the earlier pose. */
export class CombatActionPlayback {
  private lastId = 0;
  private lastTick = -1;
  private current?: Take;

  endBasicPose() {
    if (this.current?.cue.skill === 'basic') this.current = undefined;
  }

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
      const { clip, duration, start } = resolve(cue);
      const contact =
        cue.basicContactSeconds !== undefined && cue.releaseTick !== undefined
          ? { tick: cue.releaseTick, seconds: Math.min(duration * 0.85, cue.basicContactSeconds) }
          : undefined;
      const remaining = ((duration - (contact?.seconds ?? 0)) * tickRate) / (cue.basicSpeed ?? 1);
      this.current = { cue, clip, start, end: (contact?.tick ?? start) + remaining, contact };
    }
    this.advance(now);
    return this.current;
  }
}
