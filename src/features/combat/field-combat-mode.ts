import type { FieldRenderHost } from '../../platform/browser/rendering/field-stage.ts';
import type { FieldMapSource } from '#content/terrain/field-maps.ts';
import type { FieldEntry } from './field-picker.ts';
import type { DirectBasicAttack } from '#game/combat/combat-match.ts';
import type {
  FieldAttackControl,
  FieldInput,
  FieldSkill,
  FieldSession,
} from '#game/session/field-session.ts';
import type { FieldReticle, SkillAimSource } from '#presentation/combat/aim/field-reticle.ts';
import type { CombatPoint, Skill } from '#game/combat/combat-state.ts';
import type { FieldLook } from '#presentation/actors/field-look.ts';
import type { MapBattleState } from '#game/session/map-scenario.ts';

export interface FieldSkillOrder {
  skill: FieldSkill;
  target?: CombatPoint;
  index?: number;
  direction?: FieldInput['skillDirection'];
  repeat?: true;
}

/** Controls a mode brings to a field encounter. Attacks are sampled once per simulation tick. */
export interface FieldCombatMode {
  readonly attacks: 'direct';
  quickCast(source: SkillAimSource, stage: FieldReticle, slot: Skill): FieldSkillOrder | undefined;
  title(): string;
  keyboardHint(): string;
  controls(
    surface: HTMLElement,
    signal: AbortSignal,
    enabled: () => boolean,
    aimShot: () => DirectBasicAttack | undefined,
    releaseInput: (keepMovement?: boolean) => void,
    initialHeading?: number,
    tickRate?: number,
  ): {
    playing(): boolean;
    refresh(): void;
    heading(move: CombatPoint, attacking: boolean, attackYaw?: number): number;
    look(): FieldLook;
    direction(right: number, forward: number): CombatPoint;
    attack(): void;
    takeAttack(): DirectBasicAttack | undefined;
    clear(): void;
  };
}

export type PlayableFieldSession = SkillAimSource &
  Pick<
    FieldSession,
    | 'canUseSkill'
    | 'combatView'
    | 'definition'
    | 'facing'
    | 'fieldVision'
    | 'height'
    | 'hero'
    | 'previewRepeat'
    | 'readHud'
    | 'releaseControls'
    | 'step'
    | 'tick'
    | 'tickRate'
    | 'usesJet'
    | 'vision'
  >;

/** The screen samples input. An online encounter owns the clock for both players. */
export interface FieldEncounter {
  readMapBattle?(): MapBattleState | undefined;
  readonly session: PlayableFieldSession;
  renderer(surface: HTMLElement, label: string): FieldRenderHost;
  readonly online?: { initialHeading: number; release(): void };
  start(sample: () => FieldInput): void;
  /** Rule evaluation at every local simulation step, including ticks between rendered frames. */
  afterStep?(): void;
  ticked(): void;
  readonly progress?: {
    readonly blocked: boolean;
    readonly kills?: number;
    readonly finalDeath?: boolean;
    mount(parent: HTMLElement, changed: () => void): void;
    standings?(): void;
    upgrade?(skill: FieldSkill): void;
    paint(): void;
  };
}

export interface FieldScenario {
  /** A scenario with its own arena or room setup replaces the shared map picker. */
  configure?(parent: HTMLElement): void;
  title(): string;
  open(
    entry: FieldEntry,
    map: FieldMapSource | undefined,
    attacks: FieldAttackControl,
  ): Promise<FieldEncounter>;
}
