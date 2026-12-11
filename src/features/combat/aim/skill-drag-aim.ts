import { t } from '#content/locales/locale.ts';
import type { CombatAim, Skill } from '#game/combat/combat-state.ts';
import {
  createDragAim,
  readAimStick,
  type AimRequest,
  type DragAimSource,
} from '#presentation/combat/aim/drag-aim.ts';
import type { SkillStickActions } from '../../../ui/combat-skill-gestures.ts';
import { aimFeedback, missedAimTarget } from './aim-pad.ts';

/** What a mode's screen gives drag aim: its match to read, its guide to draw and its cast. */
export interface SkillDragAimHost<Id> extends DragAimSource<Id> {
  /** Whether drag aim is the way skills are aimed now. */
  enabled(): boolean;
  /** Whether a press of `skill` is taken now, including one the match would hold. */
  canPress(skill: Skill): boolean;
  /** What `skill` would do with `request`. */
  inspect(skill: Skill, request: AimRequest<Id>): CombatAim;
  /** Draw the aim guide of a held stick, or clear it with null. */
  show(aim: CombatAim | null): void;
  /** Order the cast. Falsy when it did not go out. */
  cast(skill: Skill, request: AimRequest<Id>): unknown;
  /** Tell the player why nothing was cast. */
  feedback(text: string): void;
}

/**
 * Skill buttons aimed by dragging them: the button is the stick, a release casts and a tap
 * casts at the hero's last target or the nearest one. Both the wagon chase and the field use it.
 */
export function createSkillDragAim<Id>(host: SkillDragAimHost<Id>) {
  const aim = createDragAim(host);
  let held: { skill: Skill; dx: number; dy: number; width: number } | null = null;
  /** An instant skill whose button is held down: a chain shows where it would leap. */
  let pressed: Skill | null = null;
  let guiding = false;

  /** Draw what the held stick aims at now. The hero and its targets move under a still thumb. */
  function preview() {
    if (pressed !== null) {
      const shown = host.canPress(pressed) ? host.inspect(pressed, { point: null }) : null;
      if (shown?.links) host.show(shown);
      else if (guiding) host.show(null);
      guiding = !!shown?.links;
      return null;
    }
    const stick =
      held && host.canPress(held.skill) ? readAimStick(held.dx, held.dy, held.width) : null;
    if (stick) host.show(host.inspect(held!.skill, aim.stick(held!.skill, stick)));
    else if (guiding) host.show(null);
    guiding = !!stick;
    return stick;
  }

  function fire(skill: Skill, request: AimRequest<Id> | null) {
    if (!host.canPress(skill)) return;
    if (!request) {
      host.feedback(t('aim', 'noTarget'));
      return;
    }
    const hit = host.inspect(skill, request);
    // A skill about to come off cooldown reads as unavailable; the match holds its press.
    if (hit.status !== 'ready' && hit.status !== 'unavailable') {
      host.feedback(missedAimTarget(hit) ? t('aim', 'noTarget') : aimFeedback(hit).state);
      return;
    }
    if (host.cast(skill, request)) aim.remember(request);
  }

  function drop() {
    held = null;
    pressed = null;
    if (guiding) host.show(null);
    guiding = false;
  }

  return {
    enabled: host.enabled,
    /** Whether a held stick is out of its dead zone, with its aim guide drawn. */
    get aiming() {
      return guiding;
    },
    /**
     * The stick of `skill`'s button. An instant skill is only tapped: it does not move, and while
     * it is held down a chain shows the links it would leap along until it is lifted.
     */
    stick(skill: Skill): SkillStickActions | undefined {
      if (host.kind(skill) === 'pulse') {
        drop();
        pressed = skill;
        preview();
        return { move: () => null, release: drop, cancel: drop };
      }
      return {
        move(dx, dy, width) {
          // Until the thumb leaves the dead zone this is still a tap.
          if (!held && !readAimStick(dx, dy, width)) return null;
          held = { skill, dx, dy, width };
          const stick = preview();
          return stick && { x: stick.thumbX, y: stick.thumbY };
        },
        release(dx, dy, width) {
          drop();
          const stick = readAimStick(dx, dy, width);
          if (stick) fire(skill, aim.stick(skill, stick));
        },
        cancel: drop,
      };
    },
    /** A tap: cast at the last target, the nearest one, or where the hero faces. */
    tap(skill: Skill) {
      drop();
      fire(skill, aim.tap(skill));
    },
    refresh: preview,
    /** A new match began: its targets are not the last one's. */
    forget() {
      drop();
      aim.forget();
    },
  };
}

export type SkillDragAim = Pick<
  ReturnType<typeof createSkillDragAim>,
  'enabled' | 'stick' | 'tap' | 'aiming'
>;
