import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { PracticeInput } from '#game/survivors/practice-session.ts';
import type { FieldSkill } from '#game/session/field-session.ts';
import { survivalFieldDirection } from '#presentation/survivors/survival-camera.ts';

const moveKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowLeft',
  'ArrowDown',
  'ArrowRight',
]);

interface SkillOrder {
  skill: FieldSkill;
  target?: SurvivalPosition;
  /** The runner the skill is aimed at. */
  index?: number;
  /** Cast again with the previous aim. */
  repeat?: true;
}

/**
 * Held movement keys, the movement stick, and the jump and skill orders of the survival field,
 * turned into the command of each tick.
 */
export function createSurvivalFieldInput(
  /** A direction on the screen as one on the ground, for the camera the field is seen with. */
  direction: (right: number, up: number) => SurvivalPosition = survivalFieldDirection,
) {
  const keys = new Set<string>();
  let shot: SurvivalPosition | undefined;
  let stickX = 0;
  let stickY = 0;
  let auto = true;
  let jump: PracticeInput['jump'] = false;
  let order: SkillOrder | undefined;
  let upgrade: FieldSkill | undefined;
  let choose: number | undefined;
  const pressed = (first: string, second: string) => Number(keys.has(first) || keys.has(second));

  return {
    /** A key went down. Falsy when it does not move the hero. */
    press(code: string) {
      if (!moveKeys.has(code)) return false;
      keys.add(code);
      return true;
    },
    lift(code: string) {
      keys.delete(code);
    },
    /** The movement stick moved. `y` grows down the screen. */
    steer(x: number, y: number) {
      stickX = x;
      stickY = y;
    },
    /** Flip automatic attacks. Returns whether they are on now. */
    toggleAuto: () => (auto = !auto),
    /** Jump on the next tick. `hold` keeps a jet burning until `releaseJump`. */
    jump(hold: boolean) {
      jump = hold ? 'hold' : true;
    },
    /** Stop a held jet. A hold that no tick has seen yet becomes a single press. */
    releaseJump() {
      jump = jump === 'hold' ? true : 'release';
    },
    /**
     * Attack toward a direction on the ground while it is held, as at a third-person crosshair.
     * Undefined stops.
     */
    shootToward(next: SurvivalPosition | undefined) {
      shot = next;
    },
    /** Cast a skill on the next tick. */
    cast(next: SkillOrder) {
      order = next;
    },
    /** Spend a skill point on the next tick. */
    upgrade(skill: FieldSkill) {
      upgrade = skill;
    },
    /** Take an offered augment on the next tick. */
    choose(index: number) {
      choose = index;
    },
    /** Forget the held keys and the orders no tick has taken. */
    clear() {
      keys.clear();
      shot = undefined;
      jump = false;
      order = undefined;
      upgrade = undefined;
    },
    /** The command of the next tick. A jump or a skill order goes out once. */
    take(): PracticeInput {
      const command: PracticeInput = {
        move: direction(
          stickX + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
          -stickY + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'),
        ),
        target: order?.target,
        auto,
        shoot: !!shot,
        ...(shot && { aim: shot }),
        jump,
        skill: order?.skill,
        skillTarget: order?.index,
        repeat: order?.repeat,
        ...(upgrade && { upgrade }),
        ...(choose !== undefined && { choose }),
      };
      order = undefined;
      upgrade = undefined;
      choose = undefined;
      jump = false;
      return command;
    },
  };
}

export type SurvivalFieldInput = ReturnType<typeof createSurvivalFieldInput>;
