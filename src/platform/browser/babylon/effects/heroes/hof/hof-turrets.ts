import type { CombatView } from '#game/combat/combat-match.ts';
import { ModelMotion } from '../../../actors/model-motion.ts';
import {
  MeshBuilder,
  TransformNode,
  Vector3,
  type InstantiatedEntries,
  type Mesh,
  type Scene,
} from '@babylonjs/core';
import { loadEffectModel } from '../../effect-models.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';

import {
  currentActorPosition,
  fixedGroundPoint,
  flatFxGround,
  type FxGround,
  type FxActorPosition,
  type FxObjectiveContact,
} from '#presentation/combat/effects/effect-space.ts';
import {
  hofTurretView,
  type HofTurretShot,
  type TurretSlot,
} from '#game/heroes/hof/hof-turret-view.ts';
import type { CombatPoint, Team } from '#game/combat/combat-state.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { bindHofBarrel } from './hof-barrel.ts';
import { createHofShotEffects } from './hof-shots.ts';
import { createHofTurretMeters } from './hof-turret-meters.ts';

interface InstalledModel {
  root: TransformNode;
  placed: number;
  barrel?: ReturnType<typeof bindHofBarrel>;
  instances?: InstantiatedEntries;
  motion?: ModelMotion;
  meters?: ReturnType<ReturnType<typeof createHofTurretMeters>>;
}
const kinds = ['gun', 'ice', 'thunder'] as const;
// Attack frame zero, measured from each GLB. Used only before the GPU model arrives.
const restMuzzles = {
  default: [
    [0.65, 0.528],
    [0.656, 0.675],
    [0.654, 0.636],
  ],
  astronaut: [
    [0.644, 0.53],
    [0.649, 0.528],
    [0.65, 0.638],
  ],
  western: [
    [0.722, 0.629],
    [0.722, 0.63],
    [0.804, 0.754],
  ],
} as const;
type TurretSkin = keyof typeof restMuzzles;

/** The skin an outfit id such as `hof/western` names, if it has turrets of its own. */
function turretSkin(outfit: string | undefined): TurretSkin {
  const skin = outfit?.split('/')[1];
  return skin !== undefined && Object.hasOwn(restMuzzles, skin) ? (skin as TurretSkin) : 'default';
}

/** The model of a turret slot for a hero's outfit, from the hero's effect settings. */
export type TurretModel = (
  hero: CombatView['combatants'][number]['hero'],
  outfit: string | undefined,
  slot: TurretSlot,
) => string | undefined;

function fallbackMuzzle(
  skin: TurretSkin,
  kind: TurretSlot,
  x: number,
  z: number,
  target: Vector3,
  floor: number,
) {
  const [height, reach] = restMuzzles[skin][kind];
  const muzzle = new Vector3(x, floor + height, z);
  return muzzle.addInPlace(target.subtract(muzzle).normalize().scaleInPlace(reach));
}

export function createHofTurrets(
  scene: Scene,
  groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint = fixedGroundPoint,
  actorPosition: FxActorPosition = currentActorPosition,
  objectiveContact: FxObjectiveContact = () => undefined,
  groundAt: FxGround = flatFxGround,
  turretModel: TurretModel = () => undefined,
) {
  const live = new Map<string, InstalledModel>();
  const effects = createHofShotEffects(scene);
  const createMeters = createHofTurretMeters(scene);
  const target = Vector3.Zero(),
    muzzle = Vector3.Zero();
  const inks = ['#f5b54d', '#86deff', '#ff8253'].map((color, i) =>
    effectMaterial(scene, 'Hof ' + kinds[i] + ' shot', color, 0.9),
  );
  const blasts: Mesh[] = [];
  let match: CombatView | undefined;
  function remove(key: string) {
    const item = live.get(key)!;
    item.instances?.dispose();
    item.root.dispose();
    live.delete(key);
  }
  function spawn(
    key: string,
    hero: CombatView['combatants'][number]['hero'],
    outfit: string | undefined,
    slot: TurretSlot,
    placed: number,
  ) {
    const root = new TransformNode('Hof ' + kinds[slot] + ' installation', scene);
    const ring = MeshBuilder.CreateTorus(
      'Hof placement ring',
      { diameter: 1.08, thickness: 0.055, tessellation: 22 },
      scene,
    );
    ring.parent = root;
    ring.position.y = 0.05;
    ring.material = inks[slot]!;
    ring.isPickable = false;
    const item: InstalledModel = { root, placed };
    live.set(key, item);
    const url = turretModel(hero, outfit, slot);
    // Without a model the placement ring and the shots still show where the turret stands.
    if (!url) return item;
    void loadEffectModel(scene, url)
      .then((asset) => {
        if (scene.isDisposed || live.get(key) !== item) return;
        const model = asset.instantiateModelsToScene((name) =>
          ['spawn', 'attack', 'run'].includes(name) ? name : 'Hof ' + kinds[slot] + ' ' + name,
        );
        item.instances = model;
        item.motion = new ModelMotion(model.animationGroups, ['spawn', 'attack', 'run']);
        item.motion.once('attack', 0, 1);
        for (const node of model.rootNodes) {
          for (const mesh of node.getChildMeshes()) {
            mesh.isPickable = false;
            if (/Turret_Gun(?:\.|$)/i.test(mesh.name)) item.barrel = bindHofBarrel(mesh);
          }
          node.parent = root;
        }
      })
      .catch((error) => {
        if (!scene.isDisposed) console.warn('Could not load Hof turret', url, error);
      });
    return item;
  }
  function shotOrigin(item: InstalledModel | undefined, skin: TurretSkin, shot: HofTurretShot) {
    target.set(shot.x, groundAt(shot.x, shot.z) + shot.toY, shot.z);
    if (!item?.barrel)
      return fallbackMuzzle(
        skin,
        shot.slot,
        shot.from.x,
        shot.from.z,
        target,
        groundAt(shot.from.x, shot.from.z),
      );
    item.motion?.once('attack', 0, 1);
    item.barrel.aim(target);
    return item.barrel.muzzle(Vector3.Zero());
  }
  return (
    view: CombatView,
    subtick: number,
    outfits: readonly (string | undefined)[],
    groundTick = view.tick + subtick,
    reducedMotion = false,
    localTeam: Team = 0,
  ) => {
    if (match?.actions !== view.actions) {
      for (const key of live.keys()) remove(key);
      match = view;
    }
    const now = view.tick + subtick,
      visible = new Set<string>();
    let blastCount = 0;
    effects.begin(now, reducedMotion);
    for (const r of view.combatants) {
      const workshop = hofTurretView(r.heroView);
      if (!workshop) continue;
      const outfit = outfits[r.slot];
      const skin = turretSkin(outfit);
      const installations = workshop.turrets;
      const keyFor = (id: number) => r.slot + '/' + id + '/' + skin;
      for (const turret of installations) {
        const key = keyFor(turret.id);
        visible.add(key);
        if (live.has(key) && live.get(key)!.placed !== turret.placed) remove(key);
        const item = live.get(key) ?? spawn(key, r.hero, outfit, turret.slot, turret.placed);
        item.root.position.set(turret.x, groundAt(turret.x, turret.z), turret.z);
        item.meters ??= createMeters(item.root, restMuzzles[skin][turret.slot][0] + 0.56);
        item.meters(turret.vitals, now, turret.placed, r.team === localTeam);
      }
      for (const shot of workshop.turretShots) {
        effects.shot(
          shot,
          now - shot.tick,
          () => shotOrigin(live.get(keyFor(shot.turretId)), skin, shot),
          groundAt(shot.x, shot.z),
        );
      }
      for (const turret of installations) {
        const { motion, barrel } = live.get(keyFor(turret.id))!;
        const shot = turret.shot;
        const deployed = (now - turret.placed) / r.tickRate;
        if (motion) {
          if (deployed < motion.duration('spawn')) motion.once('spawn', deployed, 1);
          else if (shot && (now - shot.tick) / r.tickRate < motion.duration('attack'))
            motion.once('attack', (now - shot.tick) / r.tickRate, 1);
          else motion.loop('run', deployed, 1);
        }
        if (turret.target === undefined || view.tick - groundTick >= 3) continue;
        if (typeof turret.target !== 'number') {
          const point = objectiveContact(turret.target, turret, groundTick);
          if (!point) continue;
          target.set(point.x, 1.9, point.z);
        } else {
          const combatant = view.combatants[turret.target]!;
          if (combatant.respawn) continue;
          const point = actorPosition(combatant, subtick, groundTick < now);
          target.set(point.x, 1 + feetHeight(combatant, subtick), point.z);
        }
        barrel?.aim(target);
        if (turret.slot === 2) {
          const start =
            barrel?.muzzle(muzzle) ??
            fallbackMuzzle(
              skin,
              turret.slot,
              turret.x,
              turret.z,
              target,
              groundAt(turret.x, turret.z),
            );
          effects.beam(start, target, !!shot?.overload && now - shot.tick < 4);
        }
      }
      for (const b of workshop.blasts) {
        const age = now - b.tick;
        if (age >= 12) continue;
        const ring = (blasts[blastCount] ??= MeshBuilder.CreateTorus(
          'Hof remote blast',
          { diameter: 2, thickness: 0.12, tessellation: 40 },
          scene,
        ));
        blastCount++;
        ring.setEnabled(true);
        ring.material = inks[0]!;
        ring.isPickable = false;
        const pos = groundPointAfter(b, Math.max(0, groundTick - b.tick));
        ring.position.set(pos.x, groundAt(pos.x, pos.z) + 0.12, pos.z);
        ring.scaling.set(b.radius, 1, b.radius);
        ring.visibility = 0.72 * (1 - age / 12);
      }
    }
    effects.end();
    for (const key of live.keys()) if (!visible.has(key)) remove(key);
    for (const b of blasts.slice(blastCount)) b.setEnabled(false);
  };
}
