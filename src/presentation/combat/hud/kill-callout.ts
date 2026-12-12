import type { EliminationEvent } from '#game/combat/damage/elimination-log.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

/** How long a personal kill or assist banner stays visible in simulation seconds. */
export const KILL_CALLOUT_SECONDS = 1.6;
/** Tail of the visibility window during which the banner fades out. */
export const KILL_CALLOUT_FADE_SECONDS = 0.25;

export type KillCalloutKind = 'kill' | 'assist';

export interface PersonalKillCallout {
  /** Monotonically increasing sequence id so the UI starts a fresh animation per event. */
  readonly id: number;
  readonly kind: KillCalloutKind;
  /** The viewed slot's kills this match including this one, as the original's "2 KILL"; 0 for assist. */
  readonly count: number;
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
  /** Each slot's kills so far. Without it the count starts from the tracker's first update. */
  readonly combatants?: readonly { readonly kills: number }[];
}

/**
 * What the banner shows after a tracker step: the active callout with its victim's hero and name,
 * announced when it has just begun, or nothing when there is none or its victim has no hero.
 */
export function killCalloutDisplay<Hero>(
  step: KillCalloutUpdate,
  heroOf: (slot: number) => Hero | undefined,
  nameOf: (hero: Hero) => string,
) {
  const { active } = step;
  const victim = active && heroOf(active.victim);
  if (!active || victim === undefined || victim === null) return null;
  return {
    id: active.id,
    kind: active.kind,
    count: active.count,
    victim,
    victimName: nameOf(victim),
    leaving: active.leaving,
    announce: step.triggered?.id === active.id,
  };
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
 * Tracks personal kills and assists for one viewed slot and numbers each kill in the match. Re-rendering the same
 * tick never repeats a callout, and seeking backwards or changing viewpoints clears stale state.
 */
export function createKillCalloutTracker() {
  const seen = new Set<string>();
  let lastNow = -Infinity;
  let lastSlot: number | undefined;
  let kills = 0;
  let active: ActiveCallout | null = null;
  let nextId = 0;

  function reset() {
    seen.clear();
    lastNow = -Infinity;
    lastSlot = undefined;
    kills = 0;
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
    kills = view.combatants?.[observerSlot]?.kills ?? 0;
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

    // The match counter already includes every kill read below; number them up to it.
    const total = view.combatants?.[observerSlot]?.kills;
    if (total !== undefined) kills = total - incoming.filter(({ kind }) => kind === 'kill').length;

    let triggered: ActiveCallout | null = null;
    let pulseKill = false;
    let pulseAssist = false;

    for (const { event, kind } of incoming) {
      const fresh = now - event.tick < durationTicks;
      if (kind === 'kill') {
        kills++;
        if (fresh) {
          pulseKill = true;
          triggered = active = {
            id: ++nextId,
            kind: 'kill',
            count: kills,
            victim: event.victim,
            tick: event.tick,
          };
        }
      } else if (fresh) {
        pulseAssist = true;
        triggered = active = {
          id: ++nextId,
          kind: 'assist',
          count: 0,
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
