import type { Draw, ShapeDraw, TrailDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { flashOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { lightSprite } from '../draw-kit.ts';
import { createFxHomingSampler, flatFxGround } from '../effect-space.ts';

/** The colours of ice: its bright faces, its body and its deep shade. */
const ice = { bright: '#d9fffc', body: '#96f5ff', deep: '#5cb9e5' } as const;
/** The colour of the frost a circling sword trails. */
const frost = '#80fff0';
/** The points along a sword's wake, from its tip outward. */
const wakeRows = 16;

/** Across a sword's wake the frost is brightest down its middle and gone at its edges. */
const wakeRamp: NonNullable<TrailDraw['ramp']> = (() => {
  const width = 16;
  const rgba = new Uint8Array(width * 4).fill(255);
  for (let pixel = 0; pixel < width; pixel++)
    rgba[pixel * 4 + 3] = Math.round(255 * (1 - Math.abs(((pixel + 0.5) / width) * 2 - 1)));
  return { key: 'frost wake', width, rgba };
})();

const defaultHoming = createFxHomingSampler();

/** A point turned by `yaw` about the upright axis, as a shape turns. */
const turned = (x: number, z: number, yaw: number) => ({
  x: x * Math.cos(yaw) + z * Math.sin(yaw),
  z: -x * Math.sin(yaw) + z * Math.cos(yaw),
});

/**
 * The ice a hero keeps and throws, as draws every driver shows the same. Crystals orbit the hero,
 * each in its own place round the orbit; while it counters, swords circle its hips trailing frost;
 * its shots that follow their targets fly as lances with a glint on the spearhead. A concealed
 * rival's ice is hidden.
 */
export function iceDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, reducedMotion } = scene;
  if (view.result) return [];
  const team = scene.viewerTeam ?? 0;
  const groundAt = scene.groundAt ?? flatFxGround;
  const homing =
    scene.homing ??
    (scene.groundAt ? createFxHomingSampler(undefined, undefined, groundAt) : defaultHoming);
  const draws: Draw[] = [];
  const concealed = (combatant: CombatantView) =>
    combatant.team !== team && (combatant.heroView.concealedUntil ?? 0) > view.tick;
  function solid(
    shape: ShapeDraw['shape'],
    center: Vec3,
    size: Vec3,
    color: string,
    turn: { yaw: number; pitch?: number; roll?: number },
  ) {
    draws.push({ kind: 'shape', shape, center, size, ...turn, ink: { color, opacity: 1 } });
  }

  for (const combatant of view.combatants) {
    const style = heroFx(heroKit(combatant.hero)).ice;
    if (!style) continue;
    const count = combatant.heroView.iceCrystals ?? 0;
    const left = (combatant.heroView.iceBladesUntil ?? 0) - view.tick - subtick;
    if ((!count && left <= 0) || combatant.respawn || combatant.hp <= 0 || concealed(combatant))
      continue;
    const center = positions[combatant.slot] ?? combatant;
    const feet = scene.height(combatant.slot);
    if (left > 0) {
      const counter = style.counter;
      const age = counter.durationTicks - left;
      const spin = reducedMotion ? 0 : -(age * counter.turnRadiansPerSecond) / combatant.tickRate;
      const hips = feet + counter.hipHeightMetres;
      const [wide, thick, long] = counter.bladeScale;
      for (let index = 0; index < counter.bladeCount; index++) {
        const angle = (index * 2 * Math.PI) / counter.bladeCount;
        const at = turned(
          counter.bladeRadiusMetres * Math.cos(angle),
          counter.bladeRadiusMetres * Math.sin(angle),
          spin,
        );
        // The grip stays inward: the sword lies along its circle, tilted onto its edge.
        const yaw = spin + Math.PI / 2 - angle;
        const along = (offset: number): Vec3 => ({
          x: center.x + at.x + Math.sin(yaw) * offset * long,
          y: hips,
          z: center.z + at.z + Math.cos(yaw) * offset * long,
        });
        const turn = { yaw, roll: 0.32 };
        solid(
          'octahedron',
          along(0.455),
          { x: 0.5 * wide, y: 0.26 * thick, z: 2.09 * long },
          ice.bright,
          turn,
        );
        solid(
          'box',
          along(-0.69),
          { x: 0.86 * wide, y: 0.19 * thick, z: 0.1 * long },
          ice.body,
          turn,
        );
        solid(
          'box',
          along(-1.06),
          { x: 0.17 * wide, y: 0.17 * thick, z: 0.51 * long },
          ice.deep,
          turn,
        );
        // The frost curls off behind the tip and fades.
        const rows = Array.from({ length: wakeRows + 1 }, (_, row) => {
          const t = row / wakeRows;
          const bend = -0.045 - 0.29 * t * t;
          const reach = counter.wakeStartMetres + counter.wakeLengthMetres * t;
          const half = counter.wakeHalfWidthMetres * (1 - t);
          const edge = (side: number): Vec3 => {
            const point = turned(
              reach * Math.cos(bend),
              reach * Math.sin(bend) + side * half,
              spin - angle,
            );
            return { x: center.x + point.x, y: hips + 0.04, z: center.z + point.z };
          };
          return { inner: edge(-1), outer: edge(1), alpha: flashOut(t, 1.5), along: t };
        });
        draws.push({
          kind: 'trail',
          rows,
          innerColor: frost,
          outerColor: frost,
          innerOpacity: 0.94,
          outerOpacity: 0.94,
          roughness: 0,
          ramp: wakeRamp,
        });
      }
    }
    if (!count) continue;
    const crystals = style.crystals;
    const phase = reducedMotion
      ? 0
      : ((view.tick + subtick) / combatant.tickRate) * crystals.turnRadiansPerSecond;
    const [x, y, z] = crystals.scale;
    for (let index = 0; index < count; index++) {
      // Each crystal keeps its own place round the orbit as others are spent or restored.
      const angle = phase + (index * 2 * Math.PI) / crystals.capacity;
      solid(
        'octahedron',
        {
          x: center.x + crystals.radiusMetres * Math.cos(angle),
          y: feet + crystals.heightMetres + crystals.bobMetres * Math.sin(angle),
          z: center.z + crystals.radiusMetres * Math.sin(angle),
        },
        { x: 2 * x, y: 2 * y, z: 2 * z },
        ice.body,
        { yaw: -angle, roll: 0.17 },
      );
    }
  }

  for (const recorded of view.homingShots) {
    const lance = heroFx(heroKit(recorded.hero)).ice?.lance;
    if (!lance) continue;
    const { shot, point } = homing.frame(recorded, view.combatants, view.tick, subtick || 1);
    const caster = view.combatants[shot.caster]!;
    const target = typeof shot.target === 'number' ? view.combatants[shot.target] : undefined;
    if (concealed(caster) || (target && concealed(target))) continue;
    let direction = { x: point.x - shot.x, y: point.height - shot.height, z: point.z - shot.z };
    if (Math.hypot(direction.x, direction.y, direction.z) < 1e-5)
      direction = {
        x: shot.x - shot.previous.x,
        y: shot.height - shot.previous.height,
        z: shot.z - shot.previous.z,
      };
    const length = Math.hypot(direction.x, direction.y, direction.z);
    const [dx, dy, dz] =
      length < 1e-5
        ? [0, 0, 1]
        : [direction.x / length, direction.y / length, direction.z / length];
    const tip = subtick ? point : shot;
    const back = (distance: number): Vec3 => ({
      x: tip.x - dx * distance,
      y: tip.height - dy * distance,
      z: tip.z - dz * distance,
    });
    // The lance's length turns onto its flight: a broad spearhead, then a narrow tapered shaft.
    const turn = { yaw: Math.atan2(dx, dz), pitch: Math.acos(Math.max(-1, Math.min(1, dy))) };
    const half = lance.halfLengthMetres;
    const wide = lance.widthScale;
    solid(
      'octahedron',
      back(half * 0.53),
      { x: 2 * wide, y: 1.06 * half, z: 2 * wide },
      ice.bright,
      turn,
    );
    solid(
      'octahedron',
      back(half * 1.53),
      { x: 0.78 * wide, y: 0.94 * half, z: 0.78 * wide },
      ice.deep,
      turn,
    );
    // Light catches the spearhead, leaving the tip and the shaft clear.
    const glint = reducedMotion ? 0 : Math.sin((view.tick - shot.launchTick + subtick) * 0.36);
    draws.push(
      ...lightSprite(
        back(lance.glintBehindTipMetres),
        lance.glintDiameterMetres + lance.glintPulseMetres * glint,
        lance.glintOpacity,
        { color: lance.glintColor, pattern: 'glint' },
      ),
    );
  }
  return draws;
}
