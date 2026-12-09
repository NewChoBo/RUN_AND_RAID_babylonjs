import type { CombatModifiers } from './combat-loadout.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import type { PlacedBox } from '../terrain/terrain.ts';

type DeployableDefense = Pick<CombatModifiers, 'armor' | 'magicResistance'>;

export interface DeployableSpec {
  readonly maxHp: number;
  readonly lifetimeTicks: number;
  readonly contactRadius: number;
  readonly defense?: DeployableDefense;
}

export interface DeployableVitals {
  readonly team: number;
  readonly maxHp: number;
  readonly expiresAt: number;
  readonly contactRadius: number;
  readonly defense?: DeployableDefense;
  hp: number;
}

export type DeploymentTargetId = `deployment:${number}:${number}:${number}`;

export function isDeploymentTarget(target: number | string): target is DeploymentTargetId {
  return typeof target === 'string' && target.startsWith('deployment:');
}

export interface Deployable extends Readonly<PawnPosition> {
  readonly box?: PlacedBox;
  readonly hitBoxes?: readonly PlacedBox[];
  readonly id: number;
  readonly targetId: DeploymentTargetId;
  readonly placed: number;
  readonly vitals: DeployableVitals;
  removed?: true;
}

/** A large object can be attacked at its near face; ordinary deployables use their centre. */
export function deployablePoint(item: Deployable, from: PawnPosition) {
  if (!item.box) return item;
  const height =
    ('floor' in from && typeof from.floor === 'number' ? from.floor : item.box.bottom) + 1;
  let nearest = Infinity,
    point: PawnPosition = item;
  for (const box of item.hitBoxes ?? [item.box]) {
    const x = Math.max(box.x - box.halfX, Math.min(box.x + box.halfX, from.x));
    const z = Math.max(box.z - box.halfZ, Math.min(box.z + box.halfZ, from.z));
    const dy = Math.max(0, box.bottom - height, height - box.top);
    const distance = (x - from.x) ** 2 + (z - from.z) ** 2 + dy ** 2;
    if (distance < nearest) {
      nearest = distance;
      point = { x, z };
    }
  }
  return point;
}

/** The simulation reads targets and expires them after hits. The owner decides what they do. */
export interface Deployment {
  readonly items: readonly Deployable[];
  clear(): void;
  expire(tick: number): void;
}

export function deployableActive(deployable: Deployable, tick: number) {
  const { hp, expiresAt } = deployable.vitals;
  return !deployable.removed && hp > 0 && tick < expiresAt;
}

export class Deployables<Details extends object> implements Deployment {
  readonly #items: Array<Deployable & Details> = [];
  #sequence = 0;

  get items(): readonly (Deployable & Details)[] {
    return this.#items;
  }

  place(
    point: PawnPosition,
    tick: number,
    owner: { readonly slot: number; readonly team: number },
    spec: DeployableSpec,
    details: Details,
  ) {
    const id = ++this.#sequence;
    this.#items.push({
      ...details,
      x: point.x,
      z: point.z,
      id,
      targetId: `deployment:${owner.slot}:${tick}:${id}`,
      placed: tick,
      vitals: {
        team: owner.team,
        maxHp: spec.maxHp,
        hp: spec.maxHp,
        expiresAt: tick + spec.lifetimeTicks,
        contactRadius: spec.contactRadius,
        ...(spec.defense && { defense: spec.defense }),
      },
    });
  }

  remove(item: Deployable & Details) {
    const index = this.#items.indexOf(item);
    if (index < 0) return;
    item.removed = true;
    this.#items.splice(index, 1);
  }

  clear() {
    for (const item of this.#items) item.removed = true;
    this.#items.length = 0;
  }

  expire(tick: number) {
    for (let i = this.#items.length - 1; i >= 0; i--) {
      const item = this.#items[i]!;
      if (deployableActive(item, tick)) continue;
      item.removed = true;
      this.#items.splice(i, 1);
    }
  }
}
