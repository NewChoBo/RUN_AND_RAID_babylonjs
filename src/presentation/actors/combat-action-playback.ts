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

/** Seconds of wind-up an attack that lands at once still shows before its strike. */
const instantLead = 2 / 30;

function playing(take: Take | undefined, tick: number) {
  return take && tick < Math.min(take.end, take.cue.cancelledAt ?? Infinity);
}

/** Keep overlapping takes on their own clocks, including when a renderer skips a tick. */
export class CombatActionPlayback {
  private lastId = 0;
  private lastTick = -1;
  private current?: Take;
  private skillPose?: Take;

  endBasicPose() {
    if (this.current?.cue.skill === 'basic') this.current = undefined;
  }

  update(
    actions: readonly CombatAction[],
    slot: number,
    now: number,
    tickRate: number,
    resolve: (cue: CombatAction) => {
      clip: string;
      duration: number;
      start: number;
      /** Seconds into the clip where it strikes, when known. */
      strike?: number;
      finishBeforeAutoBasic?: boolean;
    },
  ) {
    if (now < this.lastTick) {
      this.lastId = 0;
      this.current = undefined;
      this.skillPose = undefined;
    }
    this.lastTick = now;
    for (const cue of actions) {
      if (cue.slot !== slot || cue.id <= this.lastId || cue.tick > now) continue;
      this.lastId = cue.id;
      // A later hop or wave of a cast already posed keeps that pose running.
      if (cue.followUp) continue;
      const { clip, duration, start, strike, finishBeforeAutoBasic } = resolve(cue);
      // The clip strikes on the tick the attack lands: its release, or its first tick when it
      // lands at once. The wind-up before the strike speeds up or slows down to fit.
      const seconds = strike ?? cue.basicContactSeconds;
      const tick = cue.releaseTick ?? (strike === undefined ? undefined : cue.tick);
      const contact =
        seconds !== undefined && tick !== undefined
          ? {
              tick,
              // An attack that lands at once still shows the last instant of its wind-up.
              seconds: Math.min(
                duration * 0.85,
                tick > start ? seconds : Math.max(0, seconds - instantLead),
              ),
            }
          : undefined;
      const remaining = ((duration - (contact?.seconds ?? 0)) * tickRate) / (cue.basicSpeed ?? 1);
      this.current = { cue, clip, start, end: (contact?.tick ?? start) + remaining, contact };
      // Auto attacks bind a target. Manual attacks carry an aim direction and can take over.
      if (cue.skill !== 'basic' || cue.trackedTarget === undefined)
        this.skillPose = finishBeforeAutoBasic ? this.current : undefined;
    }
    if (!playing(this.current, now)) this.current = undefined;
    if (!playing(this.skillPose, now)) this.skillPose = undefined;
    return this.skillPose ?? this.current;
  }
}
