import type { RaidPoint, RaidTarget, Team } from '../raid-view.ts';

export interface RaidDeployableSpec {
  readonly maxHp: number;
  readonly lifetimeTicks: number;
  readonly contactRadius: number;
}

export interface RaidDeployableVitals {
  readonly team: Team;
  readonly maxHp: number;
  readonly expiresAt: number;
  readonly contactRadius: number;
  hp: number;
}

export type DeploymentTargetId = `deployment:${number}:${number}:${number}`;

export interface RaidDeployable extends Readonly<RaidPoint> {
  readonly id: number;
  readonly targetId: DeploymentTargetId;
  readonly placed: number;
  readonly vitals: RaidDeployableVitals;
  removed?: true;
}

export type RaidDamageTarget = RaidTarget | DeploymentTargetId;

export function isDeploymentTarget(target: RaidDamageTarget): target is DeploymentTargetId {
  return typeof target === 'string' && target !== 'wagon';
}

/** The simulation reads targets and expires them after hits. The owner decides what they do. */
export interface RaidDeployment {
  readonly items: readonly RaidDeployable[];
  clear(): void;
  expire(tick: number): void;
}

export function deployableActive(deployable: RaidDeployable, tick: number) {
  const { hp, expiresAt } = deployable.vitals;
  return !deployable.removed && hp > 0 && tick < expiresAt;
}

export class RaidDeployables<Details extends object> implements RaidDeployment {
  readonly #items: Array<RaidDeployable & Details> = [];
  #sequence = 0;

  get items(): readonly (RaidDeployable & Details)[] {
    return this.#items;
  }

  place(
    point: RaidPoint,
    tick: number,
    owner: { readonly slot: number; readonly team: Team },
    spec: RaidDeployableSpec,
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

  remove(item: RaidDeployable & Details) {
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
