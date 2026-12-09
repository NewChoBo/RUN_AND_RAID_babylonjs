import { canPressJump } from '#game/raid/movement/air-movement.ts';
import {
  raidMovementInput,
  raidSteeringStrength,
} from '#game/raid/movement/raid-movement-input.ts';
import type { RaidCommandName } from '#game/raid/session/raid-command.ts';
import type { RaidTutorial } from '#game/raid/tutorial/raid-tutorial.ts';
import type { RaidBattle } from './raid-battle-state.ts';

type Steering = ReturnType<typeof raidMovementInput>;

interface InputActions {
  /** Whether the screen takes no gameplay input now. */
  blocked(): boolean;
  /** Whether a skill is being aimed. */
  aiming(): boolean;
  /** Send a command for the local runner. Falsy when it was not accepted. */
  order(action: RaidCommandName, payload?: unknown): unknown;
  /** A jump answered the lesson of the tutorial. */
  lessonJumped(lesson: RaidTutorial): void;
  /** A jump was ordered in a match. */
  jumped(): void;
  hidePreview(): void;
}

/**
 * Held movement keys, the movement stick and the jump button of the raid screen, turned into
 * the local runner's move and jump commands.
 */
export function createRaidBattleInput(battle: RaidBattle, actions: InputActions) {
  const pressed = new Map<string, string>();
  const neutral = raidMovementInput(0, 0, false);
  let pad = neutral;
  const jets = new Set<'key' | 'pad'>();

  function steering() {
    const held = [...pressed.values()];
    const lateral = Number(held.includes('right')) - Number(held.includes('left'));
    const walk = held.includes('walk');
    const forward = held.includes('forward');
    if (!lateral && !walk && !forward) return pad;
    const side = Math.max(-1, Math.min(1, pad.side + lateral));
    const padStrength = raidSteeringStrength(pad);
    const x = Math.sin(pad.yaw) * padStrength + lateral;
    const z = Math.cos(pad.yaw) * padStrength + Number(forward) - Number(walk);
    return {
      side,
      brake: walk ? 1 : pad.brake,
      yaw: Math.atan2(x, z),
      steeringStrength: Math.min(1, Math.hypot(x, z)),
    };
  }

  /** Send where the runner is being steered now. */
  function move() {
    if (
      (battle.phase === 'playing' || (battle.phase === 'countdown' && battle.room)) &&
      battle.tutorial?.controls.move !== false
    )
      actions.order('move', steering());
  }

  const steerable = () =>
    (battle.phase === 'playing' || battle.phase === 'countdown') &&
    battle.tutorial?.controls.move !== false;

  return {
    move,
    /** A movement key went down or up. `source` names the key. */
    hold(action: string, down: boolean, source: string) {
      if (!steerable()) return;
      if (down) pressed.set(source, action);
      else pressed.delete(source);
      move();
    },
    holds: (source: string) => pressed.has(source),
    /** The movement stick moved. */
    steer({ side, brake, yaw, steeringStrength }: Steering) {
      if (!steerable() || actions.blocked()) return;
      if (
        pad.side === side &&
        pad.brake === brake &&
        pad.yaw === yaw &&
        pad.steeringStrength === steeringStrength
      )
        return;
      pad =
        side || brake || yaw || steeringStrength ? { side, brake, yaw, steeringStrength } : neutral;
      move();
    },
    /** The jump button: a press without `down`, or a hold that a jet keeps burning under. */
    jump(down?: boolean, source: 'key' | 'pad' = 'pad') {
      const { tutorial } = battle;
      if (down === false) {
        if (jets.delete(source) && !jets.size && battle.phase === 'playing')
          actions.order('jump', false);
        return;
      }
      if (battle.phase !== 'playing' || actions.aiming() || actions.blocked()) return;
      if (tutorial && tutorial.current !== 'match') {
        if (tutorial.controls.jump && actions.order('jump')) actions.lessonJumped(tutorial);
        return;
      }
      const runner = battle.match.combatants[battle.slot]!;
      if (!canPressJump(runner)) return;
      const jet = down === true && runner.jetFuel !== undefined;
      if (jet) jets.add(source);
      actions.order('jump', jet ? true : undefined);
      actions.jumped();
    },
    /** Let go of everything held, and tell the match so. */
    release() {
      const jet = jets.size > 0;
      const moving = pressed.size > 0 || pad !== neutral;
      jets.clear();
      pressed.clear();
      pad = neutral;
      actions.hidePreview();
      if (battle.round) {
        // Send neutral intent even when the local document cannot accept gameplay input.
        if (!battle.paused) {
          if (jet) battle.room?.order('jump', false);
          if (moving) battle.room?.order('move', steering());
        }
      } else {
        if (jet) actions.order('jump', false);
        move();
      }
    },
    /** Forget held movement without sending anything. */
    clearMovement() {
      pressed.clear();
      pad = neutral;
    },
    clearJets() {
      jets.clear();
    },
  };
}

export type RaidBattleInput = ReturnType<typeof createRaidBattleInput>;
