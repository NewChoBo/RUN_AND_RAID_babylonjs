import { combatActionFacing, activeCombatAction } from '../combat/combat-facing.ts';
import { heroDefinition } from '../heroes/hero-catalog.ts';
import type { CombatMatch, CombatView, DirectBasicAttack } from '../combat/combat-match.ts';
import type {
  CombatAim,
  CombatantView,
  CombatPoint,
  CombatTarget,
  Skill,
} from '../combat/combat-state.ts';
import type { ShotDirection } from '../combat/projectiles/projectile-contact.ts';
import { feetHeight } from '../combat/combat-floor.ts';
import { canUseCombatSkill } from '../combat/skills/skill-availability.ts';
import { canPressJump, hasAirJump } from '../combat/movement/air-movement.ts';
import { usesSteering } from '../combat/skills/skill-input.ts';
import type { TerrainQuery } from '../terrain/terrain.ts';
import type { VisionRules } from '../vision/vision.ts';
import { createVisionGrid, type VisionGrid, type VisionGround } from '../vision/vision-grid.ts';

/** The four skill keys of a field hero, in slot order. */
export const fieldSkills = ['q', 'w', 'e', 'r'] as const;
export type FieldSkill = (typeof fieldSkills)[number];

/** What a player does on one step of a field: move, jump, attack, cast. */
export interface FieldInput {
  move: CombatPoint;
  aim?: CombatPoint;
  target?: CombatPoint;
  jump: boolean | 'hold' | 'release';
  auto: boolean;
  shoot: boolean;
  /** An explicit press for a free swing or a straight shot at this world bearing. */
  directBasic?: DirectBasicAttack;
  skillDirection?: ShotDirection;
  /** World heading independent of movement for controls with a fixed back camera. */
  facing?: number;
  skill?: FieldSkill;
  skillTarget?: number;
  repeat?: true;
}

/** Tick state copied for hosts that cannot read the match itself. */
export interface FieldSnapshot {
  readonly tick: number;
  readonly runners: readonly Readonly<
    CombatPoint & { hp: number; kills: number; cooldowns: readonly number[] }
  >[];
  readonly height: number;
  readonly damage: number;
  readonly action:
    | Readonly<{
        id: number;
        skill: Skill | 'basic';
        tick: number;
        releaseTick?: number;
        target?: CombatTarget;
      }>
    | undefined;
  readonly hits: readonly Readonly<{
    from: number | null;
    target: CombatTarget;
    amount: number;
    skill?: Skill | 'basic';
  }>[];
}

/** World-space inputs and copied tick state shared by the browser and native hosts. */
export interface FieldSessionView<Input extends FieldInput = FieldInput> {
  readonly playerSlot: number;
  readonly rulesVersion: number;
  readonly tickRate: number;
  step(input: Input): void;
  releaseControls(): void;
  previewSkill(slot: Skill, point: CombatPoint | null, target?: number): CombatAim;
  previewRepeat(slot: Skill): CombatAim | null;
  readSnapshot(): FieldSnapshot;
}

export type FieldAttackControl = 'assisted' | 'direct';

export interface FieldSessionOptions {
  readonly playerSlot?: number;
  readonly directControl?: { facing: number };
  /** The ground with height and obstacles the field stands on. Absent on flat ground. */
  readonly terrain?: TerrainQuery;
  /** The fog of war the field offers, switched on from the field. Absent where none is. */
  readonly fieldVision?: VisionRules;
  /** The ground a fog covers on a field without `terrain`: its extent, all at one height. */
  readonly openGround?: VisionGround;
}

/** Cell sizes of a fog's grid: fine over obstacles, coarser over open ground. */
const sightCells = { terrain: 0.5, open: 1 };

/**
 * One hero played in quarter view over a match: it turns the player's input into the hero's
 * commands, steps the match, and answers what screens read of the hero. A mode builds the match
 * (who stands where, monsters, rules) and adds its own steps through `beforeStep`/`afterStep`.
 */
export class FieldSession<
  Input extends FieldInput = FieldInput,
> implements FieldSessionView<Input> {
  readonly match: CombatMatch;
  readonly definition;
  readonly playerSlot: number;
  /** The ground with height and obstacles the field stands on. Absent on the flat field. */
  readonly terrain: TerrainQuery | undefined;
  /** The fog of war the field offers: how far the player's side would see. */
  readonly fieldVision: VisionRules | undefined;
  /** The fog shown now: `fieldVision` while it is switched on, else nothing. Off at the start. */
  vision: VisionRules | undefined = undefined;
  /** Damage the player's side has dealt to others since the field opened. */
  damage = 0;
  readonly #directControl: FieldSessionOptions['directControl'];
  readonly #openGround: VisionGround | undefined;
  #sight: VisionGrid | undefined;

  constructor(
    match: CombatMatch,
    { terrain, fieldVision, openGround, directControl, playerSlot = 0 }: FieldSessionOptions = {},
  ) {
    this.match = match;
    this.playerSlot = playerSlot;
    this.definition = heroDefinition(this.runner.hero);
    this.terrain = terrain;
    this.fieldVision = fieldVision;
    this.#openGround = openGround;
    this.#directControl = directControl;
  }

  /**
   * What the player's side sees, cell by cell, while the fog is on. Ground seen once stays seen
   * before, also after the fog is switched off and on again.
   */
  get sight(): VisionGrid | undefined {
    const rules = this.vision;
    const terrain = this.terrain;
    const open = this.#openGround;
    if (!rules || (!terrain && !open)) return undefined;
    // A map covers the open ground around it too, so the fog reaches past the map's edge.
    const ground: VisionGround =
      terrain && open
        ? {
            bounds: {
              minX: Math.min(terrain.bounds.minX, open.bounds.minX),
              maxX: Math.max(terrain.bounds.maxX, open.bounds.maxX),
              minZ: Math.min(terrain.bounds.minZ, open.bounds.minZ),
              maxZ: Math.max(terrain.bounds.maxZ, open.bounds.maxZ),
            },
            groundAt: (x, z) => terrain.groundAt(x, z),
          }
        : (terrain ?? open)!;
    this.#sight ??= createVisionGrid(ground, rules, {
      cell: terrain ? sightCells.terrain : sightCells.open,
    });
    this.#sight.update(this.match.runners, this.runner.team);
    return this.#sight;
  }

  get runner() {
    return this.match.runners[this.playerSlot]!;
  }
  get hero() {
    return this.runner.hero;
  }
  get position() {
    const { x, z } = this.runner;
    return { x, z };
  }
  /** Height of the hero's feet: the ground it stands on and its jump. */
  get height() {
    return feetHeight(this.runner);
  }
  get tick() {
    return this.match.tick;
  }
  get tickRate() {
    return this.match.tickRate;
  }
  get rulesVersion() {
    return this.match.rulesVersion;
  }
  get combatView(): CombatView & Pick<CombatMatch, 'basicProjectiles'> {
    return this.match;
  }
  positionAfter(runner: CombatantView, ticks: number) {
    return this.match.positionAfter(runner, ticks);
  }
  actionTargetPoint(slot: number, target: CombatTarget) {
    return this.match.actionTargetPoint(slot, target);
  }
  get action() {
    return activeCombatAction(this.match.actions, this.playerSlot, this.tick);
  }
  get facing() {
    return (
      combatActionFacing(this.runner, this.action) ?? this.#directControl?.facing ?? this.runner.yaw
    );
  }

  skillRule(slot: Skill) {
    return this.match.skillRule(this.playerSlot, slot);
  }

  skillRange(slot: Skill) {
    return this.match.skillRange(this.runner.slot, slot).range;
  }

  previewSkill(slot: Skill, point: CombatPoint | null, target?: number) {
    return this.match.previewSkill(this.runner.slot, slot, point, target);
  }

  previewRepeat(slot: Skill) {
    return this.match.previewRepeat(this.runner.slot, slot);
  }

  canUseSkill(slot: Skill) {
    return canUseCombatSkill(this.runner, slot, this.match.skillRule(this.playerSlot, slot));
  }

  get usesJet() {
    return this.runner.jetFuel !== undefined;
  }

  /** Release held thrust even when a paused host cannot step. */
  releaseControls() {
    if (this.usesJet) this.match.jump(this.runner.slot, false);
  }

  readHud() {
    const runner = this.runner;
    return {
      hp: runner.hp,
      maxHp: runner.stats.hp,
      kills: runner.kills,
      respawnTicks: runner.respawn,
      shieldMode: runner.heroView.shieldMode,
      canJump: canPressJump(runner),
      airJump: hasAirJump(runner),
      skills: fieldSkills.map((_, index) => {
        const slot = index as Skill;
        return {
          cooldown: runner.cooldowns[slot]!,
          duration: runner.cooldownDurations[slot]!,
          available: this.canUseSkill(slot),
        };
      }),
    };
  }

  /** Copy tick data for engine hosts. The Babylon effects view consumes a richer in-process view. */
  readSnapshot(): FieldSnapshot {
    const { healthChanges, runners, tick } = this.combatView;
    const { action } = this;
    return {
      tick,
      runners: runners.map(({ x, z, hp, kills, cooldowns }) => ({
        x,
        z,
        hp,
        kills,
        cooldowns: [...cooldowns],
      })),
      height: this.height,
      damage: this.damage,
      action: action && {
        id: action.id,
        skill: action.skill,
        tick: action.tick,
        releaseTick: action.releaseTick,
        target: action.trackedTarget,
      },
      hits: healthChanges
        .filter((change) => change.tick === tick)
        .map(({ from, target, amount, skill }) => ({ from, target, amount, skill })),
    };
  }

  /** Whether the field stands still for this step: a mode's pause or its end. */
  protected held(_input: Input) {
    return false;
  }
  /** A mode's own work after the player's commands and before the match steps. */
  protected beforeStep(_input: Input) {}
  /** A mode's own work after the match steps. */
  protected afterStep() {}

  step(input: Input) {
    if (this.match.result || this.held(input)) return;
    const yaw = this.applyInput(input);
    this.beforeStep(input);
    if (this.#directControl)
      this.match.step(input.directBasic ? this.playerSlot : -1, input.directBasic);
    else this.match.step(input.auto || input.shoot ? this.playerSlot : -1, yaw);
    this.afterStep();
    const runners = this.match.runners;
    const team = this.runner.team;
    for (const change of this.match.healthChanges)
      if (
        change.tick === this.tick &&
        change.amount < 0 &&
        change.from !== null &&
        runners[change.from]?.team === team &&
        (typeof change.target !== 'number' || runners[change.target]?.team !== team)
      )
        this.damage -= change.amount;
  }

  /** Hand the player's movement, jump and skill to the match. The aim's yaw, if shooting. */
  applyInput(input: FieldInput) {
    if (this.#directControl && input.facing !== undefined && Number.isFinite(input.facing))
      this.#directControl.facing = input.facing;
    const { x, z } = input.move;
    const magnitude = Math.min(1, Math.hypot(x, z));
    this.match.applyMovement(this.playerSlot, {
      side: magnitude,
      brake: 0,
      yaw: magnitude ? Math.atan2(x, z) : this.runner.yaw,
      steeringStrength: magnitude,
    });
    if (input.jump === 'release') this.match.jump(this.playerSlot, false);
    else if (input.jump) this.match.jump(this.playerSlot, input.jump === 'hold' ? true : undefined);
    if (input.skill) {
      const slot = fieldSkills.indexOf(input.skill) as Skill;
      const rule = this.match.skillRule(this.playerSlot, slot);
      const point = input.target;
      const cast = (aim?: CombatPoint | ShotDirection | number) => {
        if (!this.#directControl) return this.match.cast(this.playerSlot, slot, aim);
        const yaw = input.skillDirection
          ? Math.atan2(input.skillDirection.dx, input.skillDirection.dz)
          : this.#directControl.facing;
        return this.match.castFacing(this.playerSlot, slot, yaw, aim);
      };
      if (input.repeat) this.match.repeatCast(this.playerSlot, slot);
      else if (rule.kind === 'pulse' || usesSteering(rule)) cast();
      else if (rule.kind === 'target' || rule.kind === 'ward') {
        if (input.skillTarget !== undefined) cast(input.skillTarget);
      } else if (this.#directControl && rule.kind === 'direction' && input.skillDirection) {
        cast(input.skillDirection);
      } else if (point) {
        cast(
          rule.kind === 'direction'
            ? { dx: point.x - this.runner.x, dz: point.z - this.runner.z }
            : point,
        );
      }
    }
    const aim =
      input.aim ??
      (input.target && {
        x: input.target.x - this.runner.x,
        z: input.target.z - this.runner.z,
      });
    return input.shoot && aim ? Math.atan2(aim.x, aim.z) : undefined;
  }
}
