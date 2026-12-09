import type { FieldSkillOrder } from './field-combat-mode.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { FieldInput as Command } from '#game/session/field-session.ts';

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

/**
 * Held movement keys, the movement stick, and the jump and skill orders of the field,
 * turned into the command of each tick.
 */
export function createFieldInput(
  /** A direction on the screen as one on the ground, for the camera the field is seen with. */
  direction: (right: number, up: number) => CombatPoint,
  direct?: {
    takeAttack(): Command['directBasic'];
    heading(move: CombatPoint, attacking: boolean, attackYaw?: number): number;
  },
) {
  const keys = new Set<string>();
  let stickX = 0;
  let stickY = 0;
  let auto = true;
  let jump: Command['jump'] = false;
  let order: FieldSkillOrder | undefined;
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
    /** Cast a skill on the next tick. */
    cast(next: FieldSkillOrder) {
      order = next;
    },
    /** Forget the held keys and the orders no tick has taken. */
    clear(keepMovement = false) {
      if (!keepMovement) keys.clear();
      jump = false;
      order = undefined;
    },
    /** The command of the next tick. A jump or a skill order goes out once. */
    take(): Command {
      const move = direction(
        stickX + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
        -stickY + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'),
      );
      const directBasic = direct?.takeAttack();
      const attackYaw = order?.direction
        ? Math.atan2(order.direction.dx, order.direction.dz)
        : directBasic?.facing;
      const command: Command = {
        move,
        target: order?.target,
        auto: !direct && auto,
        ...(direct && {
          directBasic,
          facing: direct.heading(move, !!directBasic || !!order, attackYaw),
        }),
        shoot: false,
        jump,
        skill: order?.skill,
        skillTarget: order?.index,
        ...(order?.direction && { skillDirection: order.direction }),
        repeat: order?.repeat,
      };
      order = undefined;
      jump = false;
      return command;
    },
  };
}

export type FieldInput = ReturnType<typeof createFieldInput>;
