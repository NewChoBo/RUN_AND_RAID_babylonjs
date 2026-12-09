import type { EliminationEvent } from '#game/combat/damage/elimination-log.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

/** How long a personal kill or assist banner stays visible in simulation seconds. */
export const KILL_CALLOUT_SECONDS = 1.6;
/** Tail of the visibility window during which the banner fades out. */
export const KILL_CALLOUT_FADE_SECONDS = 0.25;
/** Maximum gap between consecutive personal kills to advance a multi-kill streak. */
export const KILL_STREAK_WINDOW_SECONDS = 10;

export type KillCalloutKind = 'kill' | 'assist';

export interface PersonalKillCallout {
  /** Monotonically increasing sequence id so the UI starts a fresh animation per event. */
  readonly id: number;
  readonly kind: KillCalloutKind;
  /** 1 = single kill, 2 = double, 3 = triple, 4 = quadra, 5+ = higher streak; 0 for assist. */
  readonly streak: number;
  readonly victim: number;
  readonly tick: number;
  /** True during the exit fade tail before the banner disappears. */
  readonly leaving: boolean;
}

export interface KillCalloutUpdate {
  readonly active: PersonalKillCallout | null;
  readonly triggered: PersonalKillCallout | null;
  readonly pulseKill: boolean;
  readonly pulseAssist: boolean;
}

export interface KillCalloutView {
  readonly knockouts: readonly EliminationEvent[];
  readonly tick: number;
  readonly tickRate?: number;
}

/** Whether `event` belongs to `observerSlot`'s personal kill or assist callout. */
export function isPersonalKnockout(event: EliminationEvent, observerSlot: number) {
  return (
    event.victim !== observerSlot &&
    (event.attacker === observerSlot || event.assists.includes(observerSlot))
  );
}

const eventKey = (event: EliminationEvent) => `${event.tick}:${event.attacker}:${event.victim}`;

type ActiveCallout = Omit<PersonalKillCallout, 'leaving'>;

/**
 * Tracks personal kills, multi-kill streaks and assists for one viewed slot. Re-rendering the same
 * tick never repeats a callout, and seeking backwards or changing viewpoints clears stale state.
 */
export function createKillCalloutTracker() {
  const seen = new Set<string>();
  let lastNow = -Infinity;
  let lastSlot: number | undefined;
  let lastKillTick = -Infinity;
  let streak = 0;
  let active: ActiveCallout | null = null;
  let nextId = 0;

  function reset() {
    seen.clear();
    lastNow = -Infinity;
    lastSlot = undefined;
    lastKillTick = -Infinity;
    streak = 0;
    active = null;
  }

  /** Mark eliminations up to the current moment as already seen (on seek, reconnect or view swap). */
  function skipPast(view: KillCalloutView, observerSlot: number, elapsedTicks = 0) {
    const now = view.tick + elapsedTicks;
    seen.clear();
    for (const event of view.knockouts) {
      if (event.tick <= now) seen.add(eventKey(event));
    }
    lastNow = now;
    lastSlot = observerSlot;
    lastKillTick = -Infinity;
    streak = 0;
    active = null;
  }

  function update(
    view: KillCalloutView,
    observerSlot: number,
    elapsedTicks = 0,
  ): KillCalloutUpdate {
    const tickRate = view.tickRate ?? authoredCombatHz;
    const now = view.tick + elapsedTicks;
    const durationTicks = Math.round(KILL_CALLOUT_SECONDS * tickRate);
    const fadeTicks = Math.round(KILL_CALLOUT_FADE_SECONDS * tickRate);
    const streakWindowTicks = Math.round(KILL_STREAK_WINDOW_SECONDS * tickRate);

    // Seeking backwards or switching the viewed slot skips past existing eliminations.
    if (lastSlot !== undefined && (observerSlot !== lastSlot || now < lastNow)) {
      skipPast(view, observerSlot, elapsedTicks);
      return { active: null, triggered: null, pulseKill: false, pulseAssist: false };
    }

    const incoming: { event: EliminationEvent; kind: KillCalloutKind }[] = [];
    for (const event of view.knockouts) {
      if (event.tick > now) continue;
      const key = eventKey(event);
      if (seen.has(key)) continue;
      seen.add(key);
      if (event.victim === observerSlot) continue;
      if (event.attacker === observerSlot) incoming.push({ event, kind: 'kill' });
      else if (event.assists.includes(observerSlot)) incoming.push({ event, kind: 'assist' });
    }

    // Chronological order; on the same tick, process assists first so a kill takes the banner.
    if (incoming.length > 1) {
      incoming.sort((a, b) =>
        a.event.tick !== b.event.tick
          ? a.event.tick - b.event.tick
          : a.kind === b.kind
            ? 0
            : a.kind === 'assist'
              ? -1
              : 1,
      );
    }

    let triggered: ActiveCallout | null = null;
    let pulseKill = false;
    let pulseAssist = false;

    for (const { event, kind } of incoming) {
      const fresh = now - event.tick < durationTicks;
      if (kind === 'kill') {
        streak = event.tick - lastKillTick <= streakWindowTicks ? streak + 1 : 1;
        lastKillTick = event.tick;
        if (fresh) {
          pulseKill = true;
          triggered = active = {
            id: ++nextId,
            kind: 'kill',
            streak,
            victim: event.victim,
            tick: event.tick,
          };
        }
      } else if (fresh) {
        pulseAssist = true;
        triggered = active = {
          id: ++nextId,
          kind: 'assist',
          streak: 0,
          victim: event.victim,
          tick: event.tick,
        };
      }
    }

    if (active && now - active.tick >= durationTicks) active = null;

    if (seen.size > 16) {
      const current = new Set(view.knockouts.map(eventKey));
      for (const key of seen) if (!current.has(key)) seen.delete(key);
    }

    lastNow = now;
    lastSlot = observerSlot;

    const withLeaving = (entry: ActiveCallout | null): PersonalKillCallout | null =>
      entry ? { ...entry, leaving: now - entry.tick >= durationTicks - fadeTicks } : null;

    return {
      active: withLeaving(active),
      triggered: withLeaving(triggered),
      pulseKill,
      pulseAssist,
    };
  }

  return { reset, skipPast, update };
}
