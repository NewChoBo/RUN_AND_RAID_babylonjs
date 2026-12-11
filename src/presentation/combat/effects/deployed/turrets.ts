import type { Draw, NodeFrame, PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroTurrets } from '#content/combat/hero-fx/catalog.ts';
import type { TurretStyle } from '#content/combat/hero-fx/types.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { hofTurretView, type HofTurretShot } from '#game/heroes/hof/hof-turret-view.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { fixedGroundPoint, flatFxGround } from '../effect-space.ts';
import { fuelGaugeDraws } from '../../hud/fuel-gauge.ts';

/** Node ids of turrets: four for each combat slot, above every other node of a scene. */
export const TURRET_NODE = 4000;
const turretNode = (slot: number, turret: number) => TURRET_NODE + 4 * slot + turret;

/** The model id of a turret. */
export const turretModelId = (url: string) => 'turret.' + url;

/** The part of a turret model a frame turns toward what it shoots. */
const gunPart = 'gun';

/** One player: the hero and the outfit id it wears, such as `hof/western`. */
interface TurretSeat {
  readonly hero: HeroId;
  readonly outfit?: string | null;
}

/**
 * The turret models these players can set down. Each player stands at most one turret in each
 * slot, so a model has as many instances as players who set it down.
 */
export function turretModelSpecs(seats: readonly TurretSeat[]): ModelSpec[] {
  const counts = new Map<string, { gun: string; count: number }>();
  for (const { hero, outfit } of seats) {
    const turrets = heroTurrets(hero, outfit);
    if (!turrets) continue;
    for (const url of new Set(turrets.models)) {
      const held = counts.get(url);
      if (held) held.count++;
      else counts.set(url, { gun: turrets.style.gun, count: 1 });
    }
  }
  return [...counts]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([url, { gun, count }]) => ({
      id: turretModelId(url),
      url,
      asset: url.slice(url.lastIndexOf('/') + 1).replace(/\.[a-z]+$/i, ''),
      scale: 1,
      // The muzzles are measured from the file's origin, which stands on the ground.
      keepOrigin: true,
      ...(count > 1 && { instances: count }),
      aims: { [gunPart]: gun },
    }));
}

/**
 * Loads the turret models of the players a stage shows, as it learns of them, with an instance
 * for each player who can set one down. A model is asked for again only for more instances.
 */
export function createTurretModels(
  prepare: (models: readonly ModelSpec[]) => Promise<AssetReport>,
) {
  const asked = new Map<string, number>();
  const loaded = new Map<string, ModelReport>();
  return {
    want(seats: readonly TurretSeat[]) {
      for (const spec of turretModelSpecs(seats)) {
        const instances = spec.instances ?? 1;
        if ((asked.get(spec.id) ?? 0) >= instances) continue;
        asked.set(spec.id, instances);
        void prepare([spec]).then(
          (report) => {
            const model = report.models[spec.id];
            if (model) loaded.set(spec.id, model);
          },
          () => {},
        );
      }
    },
    model: (id: string) => loaded.get(id),
  };
}

/** What the turrets of a frame are drawn from. */
export interface TurretScene extends CombatEffectScene {
  /** The outfit each slot wears, for the skin of its turrets. */
  readonly outfits: readonly (string | null | undefined)[];
  /** A loaded model by id. A turret whose model has not loaded shows its ring and meters. */
  model(id: string): ModelReport | undefined;
}

/** Where a gun at the foot of `at` fires from at `target`, by its measured height and reach. */
function muzzleOf(
  [height, reach]: readonly [number, number],
  at: { x: number; z: number },
  floor: number,
  target: Vec3,
): Vec3 {
  const base = { x: at.x, y: floor + height, z: at.z };
  const dx = target.x - base.x;
  const dy = target.y - base.y;
  const dz = target.z - base.z;
  const length = Math.hypot(dx, dy, dz) || 1;
  return {
    x: base.x + (dx / length) * reach,
    y: base.y + (dy / length) * reach,
    z: base.z + (dz / length) * reach,
  };
}

const lerp = (from: Vec3, to: Vec3, share: number): Vec3 => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
  z: from.z + (to.z - from.z) * share,
});

/** A sphere stretched along a segment, `width` across. */
function streak(from: Vec3, to: Vec3, width: number, color: string): Draw | undefined {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  if (length < 0.001) return;
  return {
    kind: 'shape',
    shape: 'sphere',
    center: lerp(from, to, 0.5),
    size: { x: width, y: length, z: width },
    // The sphere's upright axis tips forward, then turns to the segment.
    yaw: Math.atan2(dx, dz),
    pitch: Math.atan2(Math.hypot(dx, dz), dy),
    surface: 'flat',
    ink: { color, opacity: 1 },
  };
}

const ball = (center: Vec3, radius: number, color: string, opacity = 1): Draw => ({
  kind: 'shape',
  shape: 'sphere',
  center,
  size: { x: 2 * radius, y: 2 * radius, z: 2 * radius },
  yaw: 0,
  surface: 'flat',
  ink: { color, opacity },
});

/** The grains of frost a shard sheds behind it, in its own space: +Z is where it flies. */
const frostGrains = Array.from({ length: 4 }, (_, i) => ({
  at: { x: 0.055 * Math.sin(i * 2.4), y: 0.045 * Math.cos(i * 2.4), z: -0.23 - 0.15 * i },
  radius: 0.074 - 0.011 * i,
}));

/**
 * A turret's round in flight and the flash it leaves the muzzle with: a streak of light from the
 * first slot, a spinning shard of ice from the second. The third slot's current is a beam of its
 * own (`currentDraws`).
 */
function shotDraws(
  style: TurretStyle,
  shot: HofTurretShot,
  age: number,
  now: number,
  from: Vec3,
  to: Vec3,
  reducedMotion: boolean,
): Draw[] {
  const draws: Draw[] = [];
  const flight = shot.impactTick - shot.tick;
  if (age < 0 || age >= Math.max(5, flight) || now >= (shot.cancelledAt ?? Infinity)) return draws;
  if (age < 2.4)
    draws.push(
      ball(
        from,
        style.flash.radii[shot.slot === 0 ? 0 : 1] * (1 - age / 2.4),
        style.flash.colors[shot.slot]!,
      ),
    );
  if (shot.slot === 2) return draws;
  const distance = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  if (distance < 0.01) return draws;
  const duration = flight || Math.max(2, Math.min(5, distance / 2.8));
  if (age >= duration) return draws;
  const travel = age / duration;
  const leading = lerp(from, to, travel);
  if (shot.slot === 0) {
    const { color, width, length } = style.tracer;
    const tracer = streak(
      lerp(from, to, Math.max(0, travel - length / distance)),
      leading,
      width,
      color,
    );
    if (tracer) draws.push(tracer);
    return draws;
  }
  const { shard } = style;
  const turn = reducedMotion ? 0 : travel;
  draws.push(
    {
      kind: 'shape',
      shape: 'octahedron',
      center: leading,
      size: { x: 2 * shard.radius, y: 2 * shard.radius, z: 2 * shard.radius },
      yaw: 0.2 + turn * 3.2,
      pitch: 0.38 + turn * 2.4,
      roll: 0.13,
      ink: { color: shard.color, opacity: shard.opacity },
    },
    {
      kind: 'sprite',
      center: leading,
      width: 0.92 + 0.1 * Math.sin(turn * Math.PI * 2),
      height: 0.92 + 0.1 * Math.sin(turn * Math.PI * 2),
      rotation: 0,
      ink: { color: shard.light, opacity: 0.66, pattern: 'glint', blend: 'add' },
    },
  );
  // The frost trails behind the shard, along its flight, and grows out of the muzzle.
  const forward = {
    x: (to.x - from.x) / distance,
    y: (to.y - from.y) / distance,
    z: (to.z - from.z) / distance,
  };
  const flat = Math.hypot(forward.x, forward.z) || 1;
  const right = { x: forward.z / flat, y: 0, z: -forward.x / flat };
  const up = {
    x: forward.y * right.z - forward.z * right.y,
    y: forward.z * right.x - forward.x * right.z,
    z: forward.x * right.y - forward.y * right.x,
  };
  const scale = Math.min(1, travel * distance);
  for (const { at, radius } of frostGrains)
    draws.push(
      ball(
        {
          x: leading.x + scale * (at.x * right.x + at.y * up.x + at.z * forward.x),
          y: leading.y + scale * (at.x * right.y + at.y * up.y + at.z * forward.y),
          z: leading.z + scale * (at.x * right.z + at.y * up.z + at.z * forward.z),
        },
        radius * scale,
        shard.dust,
        shard.dustOpacity,
      ),
    );
  return draws;
}

/**
 * The third slot's current, from the muzzle to what it holds: a white core in an orange glow that
 * swells, both thicker while it overloads, a spark where it touches and a light that runs along it.
 */
function currentDraws(
  style: TurretStyle,
  from: Vec3,
  target: Vec3,
  overload: boolean,
  clock: number,
  reducedMotion: boolean,
): Draw[] {
  const { core, glow, glowOpacity, light } = style.current;
  const wave = reducedMotion ? 0 : Math.sin(clock * 0.36);
  const draws: Draw[] = [
    {
      kind: 'beam',
      from,
      to: target,
      width: overload ? 0.058 : 0.043,
      ink: { color: core, opacity: 1 },
    },
    {
      kind: 'beam',
      from,
      to: target,
      width: (overload ? 0.15 : 0.102) * (1 + 0.09 * wave),
      ink: { color: glow, opacity: glowOpacity },
    },
    ball(target, overload ? 0.15 : 0.072, core),
  ];
  // The current stays a straight line; a highlight runs along it from the muzzle.
  if (!reducedMotion) {
    const phase = (((clock % 16) + 16) % 16) / 16;
    const size = overload ? 0.76 : 0.58;
    draws.push({
      kind: 'sprite',
      center: lerp(from, target, phase),
      width: size,
      height: size,
      rotation: 0,
      ink: {
        color: light,
        opacity: 0.55 * Math.sin(Math.PI * phase),
        pattern: 'halo',
        blend: 'add',
      },
    });
  }
  return draws;
}

/**
 * The turrets a frame shows, and what they fire. Each stands in a ring in its slot's colour with
 * its health and its remaining time over it; once its model has loaded it plays its takes, rising
 * when set down, recoiling when it fires and idling between, and turns its gun to its target, or
 * keeps it where it last aimed. Rounds fly from the muzzle, the current holds its target and a
 * remote blast rings the ground. The guns of a driver that cannot turn parts stay as posed.
 */
export function createTurretFrames() {
  /** Where each turret last aimed, so its gun holds there between targets. */
  const aimed = new Map<string, Vec3>();
  /** Where each round left its muzzle. */
  const origins = new WeakMap<HofTurretShot, Vec3>();
  return (scene: TurretScene): { nodes: NodeFrame[]; draws: Draw[] } => {
    const nodes: NodeFrame[] = [];
    const draws: Draw[] = [];
    const { view, subtick, positions, reducedMotion } = scene;
    const groundAt = scene.groundAt ?? flatFxGround;
    const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
    const now = view.tick + subtick;
    const groundTick = scene.groundTick ?? now;
    const shown = new Set<string>();
    for (const r of view.combatants) {
      const workshop = hofTurretView(r.heroView);
      const look = workshop && heroTurrets(r.hero, scene.outfits[r.slot]);
      if (!workshop || !look) continue;
      const { style, models, muzzles } = look;
      const allied = r.team === (scene.viewerTeam ?? 0);
      const keyFor = (id: number) => r.slot + '/' + id;
      for (const turret of workshop.turrets) {
        const key = keyFor(turret.id);
        shown.add(key);
        const floor = groundAt(turret.x, turret.z);
        const muzzle = muzzles[turret.slot] ?? [0.65, 0.5];
        draws.push({
          kind: 'ring',
          center: { x: turret.x, y: floor + 0.05, z: turret.z },
          radius: 0.54,
          thickness: 0.055,
          ink: { color: style.rings[turret.slot]!, opacity: 0.9 },
        });
        // Its health over it in its side's colour, and under that how long it has left.
        const anchor = { x: turret.x, y: floor + muzzle[0] + style.meterLift, z: turret.z };
        const { vitals } = turret;
        draws.push({
          kind: 'bar',
          anchor,
          width: style.meterWidth,
          thickness: style.meterThickness,
          hp: Math.max(0, vitals.hp),
          barrier: 0,
          max: vitals.maxHp,
          ally: allied,
        });
        draws.push(
          ...fuelGaugeDraws(
            anchor,
            style.meterWidth,
            style.meterThickness,
            (vitals.expiresAt - now) / (vitals.expiresAt - turret.placed),
            scene.camera,
          ),
        );
        // A target it holds now turns the gun; without one the gun stays where it last aimed.
        let target: Vec3 | undefined;
        if (turret.target !== undefined && view.tick - groundTick < 3) {
          if (typeof turret.target !== 'number') {
            const point = scene.objectiveContact?.(turret.target, turret, groundTick);
            if (point) target = { x: point.x, y: 1.9, z: point.z };
          } else {
            const combatant = view.combatants[turret.target];
            if (combatant && !combatant.respawn) {
              const point = positions[combatant.slot] ?? combatant;
              target = { x: point.x, y: 1 + scene.height(combatant.slot), z: point.z };
            }
          }
        }
        if (target) aimed.set(key, target);
        const aim = target ?? aimed.get(key);
        const shot = turret.shot;
        if (turret.slot === 2 && target)
          draws.push(
            ...currentDraws(
              style,
              muzzleOf(muzzle, turret, floor, target),
              target,
              !!shot?.overload && now - shot.tick < 4,
              now,
              reducedMotion,
            ),
          );
        const url = models[turret.slot];
        const model = url === undefined ? undefined : scene.model(turretModelId(url));
        if (!model) continue;
        const length = (clip: string) =>
          model.clips.find(({ name }) => name === clip)?.seconds ?? 0;
        const deployed = (now - turret.placed) / r.tickRate;
        const fired = shot && (now - shot.tick) / r.tickRate;
        const layer: PoseLayer =
          deployed < length('spawn')
            ? { clip: 'spawn', seconds: deployed, loop: false, weight: 1 }
            : fired !== undefined && fired < length('attack')
              ? { clip: 'attack', seconds: fired, loop: false, weight: 1 }
              : { clip: 'run', seconds: deployed, loop: true, weight: 1 };
        nodes.push({
          id: turretNode(r.slot, turret.slot),
          model: turretModelId(url!),
          visible: true,
          position: { x: turret.x, y: floor, z: turret.z },
          yaw: 0,
          pose: [layer],
          ...(aim && { aims: [{ part: gunPart, target: aim }] }),
        });
      }
      for (const shot of workshop.turretShots) {
        const to = { x: shot.x, y: groundAt(shot.x, shot.z) + shot.toY, z: shot.z };
        let from = origins.get(shot);
        if (!from) {
          from = muzzleOf(
            muzzles[shot.slot] ?? [0.65, 0.5],
            shot.from,
            groundAt(shot.from.x, shot.from.z),
            to,
          );
          origins.set(shot, from);
        }
        draws.push(...shotDraws(style, shot, now - shot.tick, now, from, to, reducedMotion));
      }
      for (const blast of workshop.blasts) {
        const age = now - blast.tick;
        if (age < 0 || age >= style.blast.ticks) continue;
        const point = groundPointAfter(blast, Math.max(0, groundTick - blast.tick), r.tickRate);
        draws.push({
          kind: 'ring',
          center: { x: point.x, y: groundAt(point.x, point.z) + 0.12, z: point.z },
          radius: blast.radius,
          thickness: 0.12 * blast.radius,
          ink: {
            color: style.blast.color,
            opacity: style.blast.opacity * (1 - age / style.blast.ticks),
          },
        });
      }
    }
    for (const key of aimed.keys()) if (!shown.has(key)) aimed.delete(key);
    return { nodes, draws };
  };
}
