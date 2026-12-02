import type { PawnPosition } from '../pawn/pawn.ts';

export interface DeployableSpec {
  readonly maxHp: number;
  readonly lifetimeTicks: number;
  readonly contactRadius: number;
}

export interface DeployableVitals {
  readonly team: number;
  readonly maxHp: number;
  readonly expiresAt: number;
  readonly contactRadius: number;
  hp: number;
}

export type DeploymentTargetId = `deployment:${number}:${number}:${number}`;

export function isDeploymentTarget(target: number | string): target is DeploymentTargetId {
  return typeof target === 'string' && target.startsWith('deployment:');
}

export interface Deployable extends Readonly<PawnPosition> {
  readonly id: number;
  readonly targetId: DeploymentTargetId;
  readonly placed: number;
  readonly vitals: DeployableVitals;
  removed?: true;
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
