import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import type { CombatantView, CombatPoint, Skill } from '#game/combat/combat-state.ts';
import { CAST_BUFFER_SECONDS } from '#game/combat/skills/cast-buffer.ts';
import { canUseCombatSkill } from '#game/combat/skills/skill-availability.ts';
import type { SkillAimKind } from '#game/combat/skills/skill-input.ts';
import type { SkillInfo } from '#game/combat/skills/skill-rule.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';

/** A skill button held as a stick: where it points on the screen and how far it is pushed. */
export interface AimStick {
  /** Unit direction on the screen. `up` grows toward the top. */
  readonly right: number;
  readonly up: number;
  /** 0 at the edge of the dead zone, 1 at full travel. */
  readonly tilt: number;
  /** Where the thumb is drawn, in pixels from where the contact began. */
  readonly thumbX: number;
  readonly thumbY: number;
}

/**
 * Read a contact that moved (`dx`, `dy`) pixels from where it began on a button `width` wide.
 * Null inside the dead zone: nothing is aimed, and a release there casts nothing.
 */
export function readAimStick(dx: number, dy: number, width: number): AimStick | null {
  const distance = Math.hypot(dx, dy);
  const dead = width * AIM_CONTROLS.dragAimDeadZone;
  const travel = width * AIM_CONTROLS.dragAimTravel;
  if (!(distance > dead) || !(travel > dead)) return null;
  const reach = Math.min(distance, travel);
  return {
    right: dx / distance,
    up: -dy / distance,
    tilt: (reach - dead) / (travel - dead),
    thumbX: (dx / distance) * reach,
    thumbY: (dy / distance) * reach,
  };
}

/** Something a skill can be aimed at, in the simulation's frame. */
export interface AimCandidate<Id> extends CombatPoint {
  readonly id: Id;
}
/** A body on the field as aim reads it. `enemy` is false for the caster and its allies. */
export interface AimBody<Id> extends AimCandidate<Id> {
  readonly enemy: boolean;
}

/** The input of a skill preview and of a cast: a ground point, or a target. */
export interface AimRequest<Id> {
  readonly point: CombatPoint | null;
  readonly target?: Id;
  /** The body the aim is on. A cast with it makes it the hero's last target. */
  readonly focus?: Id;
}

/**
 * What a skill of `kind` may be aimed at among `bodies`, which are alive and seen. A target skill
 * asks `ready` whether it can be cast on a body now. Without `ready`, as while the skill is still
 * cooling and its press will be held, and for the other kinds, a body of the skill's side within
 * `range` counts.
 */
export function aimCandidates<Id>(
  kind: SkillAimKind,
  origin: CombatPoint,
  range: number,
  bodies: readonly AimBody<Id>[],
  ready?: (id: Id) => boolean,
): AimCandidate<Id>[] {
  const targeted = kind === 'target' || kind === 'ward';
  return bodies.filter((body) =>
    targeted && ready
      ? ready(body.id)
      : body.enemy === (kind !== 'ward') &&
        Math.hypot(body.x - origin.x, body.z - origin.z) <= range + 1e-9,
  );
}

const span = (from: CombatPoint, to: CombatPoint) => Math.hypot(to.x - from.x, to.z - from.z);

/** The nearest candidate away from the caster, else the caster itself if it is one. */
function nearest<Id>(origin: CombatPoint, candidates: readonly AimCandidate<Id>[]) {
  let best: AimCandidate<Id> | undefined;
  let bestDistance = Infinity;
  let self: AimCandidate<Id> | undefined;
  for (const candidate of candidates) {
    const distance = span(origin, candidate);
    if (!distance) self ??= candidate;
    else if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best ?? self;
}

/**
 * The nearest candidate within the cone around `direction`, a unit vector on the ground. The
 * caster itself, when it is a candidate, is taken only if the cone holds no one else.
 */
export function targetInDirection<Id>(
  origin: CombatPoint,
  direction: CombatPoint,
  candidates: readonly AimCandidate<Id>[],
) {
  const cosine = Math.cos((AIM_CONTROLS.dragTargetConeDegrees * Math.PI) / 180);
  return nearest(
    origin,
    candidates.filter((candidate) => {
      const distance = span(origin, candidate);
      return (
        !distance ||
        ((candidate.x - origin.x) * direction.x + (candidate.z - origin.z) * direction.z) /
          distance >=
          cosine - 1e-9
      );
    }),
  );
}

/**
 * The aim of a held stick. A direction skill takes the stick's direction, a placed skill a point
 * as far along it as the stick is tilted, and a target skill the nearest candidate that way.
 * `direction` is the stick's direction on the ground, for the camera the field is seen with.
 */
export function stickAimRequest<Id>(
  kind: SkillAimKind,
  stick: AimStick,
  direction: CombatPoint,
  origin: CombatPoint,
  range: number,
  candidates: readonly AimCandidate<Id>[],
): AimRequest<Id> {
  if (kind === 'pulse') return { point: null };
  const focus = targetInDirection(origin, direction, candidates)?.id;
  if (kind === 'target' || kind === 'ward') return { point: null, target: focus, focus };
  const length = kind === 'direction' ? Math.max(range, 1) : range * stick.tilt;
  return {
    point: { x: origin.x + direction.x * length, z: origin.z + direction.z * length },
    focus,
  };
}

/**
 * The aim of a tap. The hero's last target while it is still a candidate, else the nearest
 * candidate. With neither, a direction skill fires where the hero faces (`facing`, a yaw), and a
 * target or placed skill has nothing to cast at: null.
 */
export function smartCastRequest<Id>(
  kind: SkillAimKind,
  origin: CombatPoint,
  facing: number,
  range: number,
  candidates: readonly AimCandidate<Id>[],
  lastTarget?: Id,
): AimRequest<Id> | null {
  if (kind === 'pulse') return { point: null };
  const chosen =
    (lastTarget === undefined ? undefined : candidates.find(({ id }) => id === lastTarget)) ??
    nearest(origin, candidates);
  const focus = chosen?.id;
  if (kind === 'target' || kind === 'ward')
    return chosen ? { point: null, target: focus, focus } : null;
  if (kind === 'direction' && (!chosen || !span(origin, chosen))) {
    const length = Math.max(range, 1);
    return {
      point: { x: origin.x + Math.sin(facing) * length, z: origin.z + Math.cos(facing) * length },
    };
  }
  return chosen ? { point: { x: chosen.x, z: chosen.z }, focus } : null;
}

/** What drag aim reads of the hero it aims for. A mode answers from its own match. */
export interface DragAimSource<Id> {
  kind(skill: Skill): SkillAimKind;
  origin(): CombatPoint;
  /** The yaw the hero faces. */
  facing(): number;
  range(skill: Skill): number;
  /** What `skill` may be aimed at now. See `aimCandidates`. */
  candidates(skill: Skill): readonly AimCandidate<Id>[];
  /** A direction on the screen as one on the ground, for the camera the field is seen with. */
  direction(right: number, up: number): CombatPoint;
}

/**
 * Drag aim for one hero. The last target is the hero's, not a skill's: a target picked by
 * dragging one skill is what a tap of another casts at.
 */
export function createDragAim<Id>(source: DragAimSource<Id>) {
  let lastTarget: Id | undefined;
  return {
    get lastTarget() {
      return lastTarget;
    },
    /** The aim of `skill` with its button held as `stick`. */
    stick(skill: Skill, stick: AimStick): AimRequest<Id> {
      return stickAimRequest(
        source.kind(skill),
        stick,
        source.direction(stick.right, stick.up),
        source.origin(),
        source.range(skill),
        source.candidates(skill),
      );
    },
    /** The aim of a tap on `skill`, or null when it has nothing to cast at. */
    tap(skill: Skill): AimRequest<Id> | null {
      return smartCastRequest(
        source.kind(skill),
        source.origin(),
        source.facing(),
        source.range(skill),
        source.candidates(skill),
        lastTarget,
      );
    },
    /** A cast with `request` went out. */
    remember(request: AimRequest<Id>) {
      if (request.focus !== undefined) lastTarget = request.focus;
    },
    forget() {
      lastTarget = undefined;
    },
  };
}

/**
 * Whether a press of `skill` is taken now: it can be cast, or its cooldown is short enough that
 * the match holds the press until it ends. docs/architecture/SKILL-INPUT.md
 */
export function canPressSkill(
  combatant: CombatantView,
  skill: Skill,
  rule: SkillInfo,
  tickRate: number,
) {
  return canUseCombatSkill(combatant, skill, rule, secondsToTicks(CAST_BUFFER_SECONDS, tickRate));
}
